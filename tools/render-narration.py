"""Authoring-only, pinned local Kokoro speech renderer; no network or API."""
import argparse
import hashlib
import importlib.metadata
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

import numpy as np
import onnxruntime as ort
import soundfile as sf
from kokoro_onnx import Kokoro

MODEL_SHA = {
    "kokoro-v1.0.int8.onnx": "6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb",
    "voices-v1.0.bin": "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
}
VOICES = {"af_heart": "en-us", "am_michael": "en-us", "bf_emma": "en-gb"}


def verify(path):
    with path.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != MODEL_SHA[path.name]:
            raise ValueError("Wrong Kokoro release asset: " + path.name)


def phoneme_chunks(engine, text, lang):
    """Split only on sentence/word boundaries when necessary; never truncate."""
    phonemes = engine.tokenizer.phonemize(text, lang)
    if not phonemes.strip():
        raise ValueError("Empty speech chunk: " + text[:40])
    if len(phonemes) <= 400:
        return [phonemes]
    sentences = re.split(r"(?<=[.!?;])\s+", text)
    words = sentences if len(sentences) > 1 else text.split()
    if len(words) < 2:
        raise ValueError("Cannot split oversized speech chunk without truncation")
    middle = len(words) // 2
    return phoneme_chunks(engine, " ".join(words[:middle]), lang) + phoneme_chunks(engine, " ".join(words[middle:]), lang)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--assets", required=True, type=Path)
    parser.add_argument("--voice", required=True, choices=VOICES)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    if importlib.metadata.version("kokoro-onnx") != "0.4.9":
        raise ValueError("Install pinned kokoro-onnx==0.4.9")
    for name in MODEL_SHA:
        verify(args.assets / name)
    paragraphs = json.load(sys.stdin)
    if not isinstance(paragraphs, list) or not paragraphs or not all(isinstance(line, str) and line.strip() for line in paragraphs):
        raise ValueError("Expected normalized article text blocks")
    # No remotely backed execution provider. Bound CPU parallelism for modest machines.
    session_options = ort.SessionOptions()
    session_options.intra_op_num_threads = min(4, os.cpu_count() or 1)
    session_options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(args.assets / "kokoro-v1.0.int8.onnx"),
                                   sess_options=session_options, providers=["CPUExecutionProvider"])
    engine = Kokoro.from_session(session, str(args.assets / "voices-v1.0.bin"))
    audio = []
    for position, paragraph in enumerate(paragraphs):
        for chunk in phoneme_chunks(engine, paragraph, VOICES[args.voice]):
            samples, rate = engine.create(chunk, voice=args.voice, speed=1.0,
                                          lang=VOICES[args.voice], is_phonemes=True, trim=False)
            if rate != 24000 or samples.size < 100 or not np.isfinite(samples).all():
                raise ValueError("Invalid generated audio")
            audio.extend([samples, np.zeros(2400, dtype=np.float32)])
        audio.append(np.zeros(3600, dtype=np.float32))
        print(f"{position + 1}/{len(paragraphs)} text blocks rendered", file=sys.stderr, flush=True)
    combined = np.concatenate(audio)
    if np.max(np.abs(combined)) < 0.01:
        raise ValueError("Generated silence")
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / "speech.wav"
        sf.write(path, combined, 24000, subtype="PCM_16")
        # Preserve volume across paragraphs; avoid clipping and unnecessary stereo.
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(path),
                        "-af", "loudnorm=I=-18:TP=-1.5:LRA=7", "-ar", "24000", "-ac", "1",
                        "-c:a", "libmp3lame", "-b:a", "64k", str(args.output)], check=True)
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(args.output),
                        "-f", "null", "-"], check=True)


if __name__ == "__main__":
    main()
