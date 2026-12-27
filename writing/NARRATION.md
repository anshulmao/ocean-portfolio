# Article narration
Published text remains the primary, accessible equivalent of the narration.
The player is optional and shown only when there is a matching, complete manifest.
No text-to-speech weights, inference, API calls or audio downloads occur during normal builds or on an article page load.

## Generate only when the spoken article changes

Use Python 3.12 in a separate virtual environment, Node 22+, and local FFmpeg/FFprobe
with libmp3lame. This is a stock-voice AI narration, not the author's voice.
The authoring renderer uses Kokoro v1.0 INT8 and runs exclusively on ONNX Runtime CPU.

```sh
python3 -m venv /path/to/narration-venv
/path/to/narration-venv/bin/pip install kokoro-onnx==0.4.9 soundfile==0.13.1 onnxruntime==1.32.0 numpy==2.5.5 espeakng-loader==0.2.4 phonemizer-fork==3.3.2
mkdir -p /path/to/kokoro-assets
# Download these official release assets into that external directory:
# https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0
# kokoro-v1.0.int8.onnx
# voices-v1.0.bin
KOKORO_ASSETS=/path/to/kokoro-assets KOKORO_PYTHON=/path/to/narration-venv/bin/python \
  node tools/generate-blog-narration.mjs rim-rush am_michael
```

The command verifies the pinned asset SHA-256 hashes, renders title and p/h2/quote
blocks (including text with inline links, not their URLs), normalizes and encodes
64 kbps mono MP3, decodes the result to check integrity, probes duration, and
writes the audio file plus separate `writing/audio/<slug>.json`. It skips a
matching existing revision. No remote calls or provider fallbacks occur.
Listen to the output before publishing; revise the explicit pronunciation
rules in `tools/blog-narration.mjs` if necessary, incrementing the script version.
Review pronunciations of proper names and numbers and the transitions between headings.
Preview content and generated audio may be externally accessible to people with the preview link;
do not commit private drafts or private source files.

Only the current content-versioned audio is copied into dist. Stale, missing,
invalid or damaged local files produce no narration player; the article is still readable.
If the text changes, re-run the command after final copy review. Keep or prune
old generated files explicitly based on rollback needs; do not commit model weights.
The page has a keyboard-operable play/pause, seek and speed control. The player
never preloads or autoplays. If media cannot load, readers can retry or read.
An article's visible text serves as the text equivalent; don't introduce new
spoken claims absent from the article.

## Storage on a larger blog

The pilot stores one small versioned file in this repository; previews duplicate
deployment output, so migrate bigger collections to a separately authorized
public Vercel Blob store instead. The manifest accepts only paths of the form
`https://<store>.public.blob.vercel-storage.com/blog/audio/<slug>-<revision>.mp3`
with no credentials or query strings. Upload only approved public narration,
preserve the exact content-addressed object filename and set correct audio/mpeg MIME.
Verify the uploaded bytes match manifest SHA-256, duration and HTTP range seeking
on physical iOS before updating src in the manifest and removing the local MP3.
This pilot does not create a store or incur hosted inference charges.

## Third-party notices

- [Kokoro 82M](https://huggingface.co/hexgrad/Kokoro-82M), Apache-2.0 model.
- [Kokoro ONNX](https://github.com/thewh1teagle/kokoro-onnx), MIT wrapper;
  its README confirms model and stock voice packs under Apache-2.0.
- [Official v1.0 ONNX release assets](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0).
- Local authoring dependencies eSpeak NG and phonemizer are GPL-licensed; none
  of these software packages or model weights ship to site visitors.
- No voice cloning or impersonation. The only published generated artifact
  is a stock voice reading the author's public article.
