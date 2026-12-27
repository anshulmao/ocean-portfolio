# Article narration
Published text is the accessible equivalent of the article narration.
The player begins as one **Listen to this article** pill and expands only when activated.
Choose Male (M, Paul, default) or Female (F, Jane) from the exact, valid tracks in the article manifest. Both selectors use themed listboxes with keyboard and touch navigation. Choosing another voice
pauses the current voice, resets the progress, and preserves the playback-speed preference;
the newly selected voice does not load until Play.

No model weights, inference calls, or audio downloads occur on normal builds or initial page load.

## Local authoring, only when approved text changes

Use Node 22+ and FFmpeg/FFprobe with libmp3lame on Linux x86-64. The official Kyutai
Pocket TTS CPU runtime is downloaded separately; no Python/GPU/cloud service is required.
Only the two approved, licensed **stock precomputed embeddings** are accepted: `paul`
(Paul is the default) and `jane`. The no-cloning weights are used explicitly.
No raw voice sample, arbitrary cloning, remote inference, credentials, or provider fallback.

Download the official v4.0.1 Linux release:
[Kyutai release archive](https://github.com/kyutai-labs/pocket-tts/releases/download/v4.0.1/pocket-tts-3.3.0-x86_64-unknown-linux-gnu.tar.gz).
Archive SHA-256: `9abff0aa138a804e44052952d8c3bdaae247fb267ca8f4b83fe178897d1a0559`.
The bundled runtime prints version 3.3.0. Extract it into a separate assets directory.

From [Kyutai's official v4.0.1 model config](https://raw.githubusercontent.com/kyutai-labs/pocket-tts/v4.0.1/pocket_tts/config/english_2026-10.yaml)
save `official-config.yaml`. The current full English model uses the ungated
`english_2026-10` checkpoint, revision
`a7056f505a4a8ca72d8b5fb1440071d6f1a35739` in the [no-cloning repository](https://huggingface.co/kyutai/pocket-tts-without-voice-cloning/tree/a7056f505a4a8ca72d8b5fb1440071d6f1a35739/languages/english_2026-10).
Download its `model.safetensors`, `embeddings/paul.safetensors` and
`embeddings/jane.safetensors` to that same assets directory (omit the embeddings/ prefix locally).
Use the official tokenizer at
[revision 00eac05e…](https://huggingface.co/kyutai/pocket-tts-without-voice-cloning/resolve/00eac05ed3d16bdc3f6b5d598874019c34a89214/languages/english_2026-09/tokenizer.json).

All six file hashes are pinned and verified in `tools/render-pocket-narration.mjs`;
the model config is rewritten to use only these local paths. Do not use or download the gated cloning
checkpoint. Never commit the runtime, model, presets or tokenizer into the portfolio.

```sh
POCKET_TTS_DIR=/path/to/pinned-pocket-assets node tools/generate-blog-narration.mjs rim-rush paul
POCKET_TTS_DIR=/path/to/pinned-pocket-assets node tools/generate-blog-narration.mjs rim-rush jane
```

Title and p/h2/quote blocks are extracted in reading order (including inline-linked prose,
but not link URLs or image metadata). The generator passes the complete normalized text to the official
runtime's 50-token chunker and uses the model's recommended temperature 0.3 with one sampler step.
It then normalizes loudness and compresses 48 kbps mono MP3 locally and verifies decoding and duration.
The stochastic waveform is not re-generated on every build; a content/voice/model/config revision
fingerprint and media SHA-256 protect the exact generated asset. A matching existing track skips inference.
Add a second approved preset with its own invocation. Paul remains default when valid; missing, malformed,
stale or corrupt voices are omitted. If all are unavailable the article still reads normally.

Listen to new narration before publication, especially proper nouns, numbers and heading transitions.
Only approved public copy should be committed to a PR preview or external store.
No private draft speech, and no alternative voice without explicit review.

## Storage

The first two tracks each use a small versioned MP3 in the preview repository. Only valid current
versions are copied into dist. At larger scale, use an independently authorized public Vercel Blob store;
manifest URLs must exactly match `https://<store>.public.blob.vercel-storage.com/blog/audio/<slug>-<revision>.mp3`
without query strings, credentials or mutable filenames. Verify remote checksum, duration and range
seeking before replacing a local file. No storage service is created by the authoring tool.

## Attribution and consent

- Pocket TTS runtime: [Kyutai's official release](https://github.com/kyutai-labs/pocket-tts/releases/tag/v4.0.1), MIT.
- Model: [Kyutai Pocket TTS without voice cloning](https://huggingface.co/kyutai/pocket-tts-without-voice-cloning), CC BY 4.0.
- Paul: [VCTK p259 preset source](https://huggingface.co/kyutai/tts-voices/blob/main/vctk/p259_023_enhanced.wav),
  Yamagishi, Junichi; Veaux, Christophe; MacDonald, Kirsten (2019),
  [CSTR VCTK Corpus v0.92](https://doi.org/10.7488/ds/2645), University of Edinburgh, Centre for Speech Technology Research, CC BY 4.0.
- Jane: [VCTK p339 preset source](https://huggingface.co/kyutai/tts-voices/blob/main/vctk/p339_023_enhanced.wav), also from the CSTR VCTK Corpus v0.92, CC BY 4.0.
- Official [voice source and license guide](https://huggingface.co/kyutai/tts-voices).
  Both selected stock presets allow reuse with attribution; Paul maps to the VCTK p259 male speaker (English) and Jane to VCTK p339 female speaker (American English). Jean's EARS source is CC BY-NC and is intentionally not used.
  The release model and preset embeddings were obtained from their official ungated repository.
- These are generated readings conditioned on official presets, not recordings or statements by the author or original voice actors.
  Public articles link discreetly to narration credits; voice actors are credited and no impersonation is implied.
