# TalkReady AI Assistant

Local FastAPI microservice for TalkReady. It binds to `127.0.0.1:8000` and rejects requests from non-loopback clients. The service provides health, embeddings, notes parsing, speech, and local LLM routes. Model files are optional to start the service; generation requires an installed local LLM.

## Requirements

- Python 3.10 or newer
- Windows PowerShell or Linux/macOS shell
- 3 GB RAM for base tier; 4-6 GB for standard; 8 GB or more for high
- No model files are required to start or run fallback routes

## Run locally

From this directory, create and activate a virtual environment:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
.\run_ai.ps1
```

On Linux or macOS, activate the environment with:

```sh
source .venv/bin/activate
./run_ai.sh
```

The service reads `AI_TIER` (`base` by default), `PORT` (`8000`), `MODELS_DIR`, `MAX_AUDIO_SECONDS` (`180`), `MAX_UPLOAD_MB` (`10`), and `WORKERS` (`2`) from the environment. The bind address is intentionally fixed to loopback and cannot be changed through an environment variable.

Check `GET http://127.0.0.1:8000/ai/health` for service and model status. Responses use the shared `{ "success": true, "data": ... }` or `{ "success": false, "error": { "code": ..., "message": ... } }` envelope.

`POST /ai/similarity` accepts an `answer` and a 384-value `chunkVector`. Answers shorter than three words return a similarity of `0.0` without loading the embedding model. Longer answers use the local `models/embeddings/all-MiniLM-L6-v2.onnx` and `tokenizer.json`; if either file is missing, the endpoint responds with `MODEL_MISSING` and HTTP 503.

`POST /ai/parse-notes` accepts pasted text or a base64-encoded `.md`, `.txt`, or `.pdf` file. It returns heading-based topics, sentence-safe chunks, keywords, definition/example flags, and 384-value embedding vectors when the embedding model is available.

`POST /ai/transcribe` accepts base64 PCM16 mono audio at 16 kHz. It uses Silero VAD and the streaming sherpa-onnx Zipformer model when installed. Calls with a `sessionId` accumulate audio for incremental decoding and are cleared by `final: true` or after a 10-minute TTL.

STT words are optionally repaired through the fuzzy keyword corrector. It merges 1-4 word mishearings into domain terms, preserves timestamps/confidence, limits corrections to 25% of the answer, and returns an audit list in `corrected`. Acronyms such as SQL and JSON are corrected only when included in the request keywords.

Partial `/ai/transcribe` calls are logged with decode latency. `final: true` re-decodes the complete accumulated session buffer and removes its session from the TTL store.

`POST /ai/synthesize` creates PCM16 mono WAV audio with Piper, human-style pauses, and a 64-entry synthesis cache. Missing voices return `TTS_UNAVAILABLE` with HTTP 503 so browser speech synthesis can be used as a fallback.

`POST /ai/llm-assist` is disabled in base tier and when no GGUF model is available. Standard and high tiers use a lazy llama-cpp-python adapter with strict grounding, a 20-second timeout, and no scoring influence.

`POST /ai/chat/stream` accepts a short user/assistant history, optional interview-question context, and `responseLanguage` (`auto`, `en`, or `te`), then streams actual local LLM tokens as server-sent events. It answers general student questions as well as programming questions, and auto-detects English, Telugu script, and Romanized Telugu. It uses the local model only; base tier, missing GGUF weights, or an unavailable runtime return an explicit service error. Interview context is instruction-only: the assistant cannot submit or evaluate interview answers. Configure `AI_TIER=standard` (or `high`) and fetch the corresponding model pack to enable chat. The default `AI_TIER=base` intentionally has no general-purpose LLM.

`POST /ai/import-pack` imports only allowed `.zip` or `.tar.gz` files, verifies the outer SHA-256 and each `pack.json` inner hash, rejects unsafe archive paths and symlinks, and keeps replaced models in `models/.backup/`. Model/AI packs install under `models/`; notes packs install under `imports/notes-packs/`.

`POST /ai/tier` supports base, standard, and high runtime tiers. The service uses a two-worker bounded pool, structured request IDs/durations, a 10-minute session TTL, a 50-session cap, and a 429 `BUSY` response when the worker queue is saturated.

## Fetching model files

The model fetch scripts are the only model/runtime step that needs internet access. Once the files are present, the AI service runs locally without downloading models at startup.

On Windows PowerShell:

```powershell
.\scripts\fetch_models.ps1 --tier base
.\scripts\fetch_models.ps1 --tier standard
.\scripts\fetch_models.ps1 --tier high
```

On Linux or macOS:

```sh
./scripts/fetch_models.sh --tier base
./scripts/fetch_models.sh --tier standard
./scripts/fetch_models.sh --tier high
```

Each tier includes that tier and all lower tiers. Use `--only <model-or-file-name>` to fetch one entry, for example `--only all-MiniLM-L6-v2`. `--verify-only` checks every manifest entry without downloading (or just the entry selected with `--only`), and `--pin` writes a locally computed SHA-256 for `PIN_ME` entries into `models/manifest.json`. Only use `--pin` after manually verifying the exact upstream file. Both scripts resume partial downloads, skip matching files, delete mismatched files, and print a status table.

The manifest records verified SHA-256 values from upstream Hugging Face LFS metadata where available. Entries without an authoritative SHA-256 remain `PIN_ME`; the scripts warn and report these files as `UNPINNED` until manually checked and pinned. Archives are extracted into their configured model folders after hash verification.

## Tests

```powershell
python -m pytest
python tests/smoke_client.py
```

Model-dependent tests are marked `@pytest.mark.models`. Run unit tests without downloaded models with `python -m pytest -m "not models"`; run all tests after downloading models with `python -m pytest`.

While the server is running, `python tests/smoke_client.py` checks the health, parser, similarity, STT, TTS, LLM fallback, and tier routes.

## API route examples

```powershell
curl.exe http://127.0.0.1:8000/ai/health
curl.exe -X POST http://127.0.0.1:8000/ai/parse-notes -H "Content-Type: application/json" -d "{`"text`":`"# Thread`nA thread is a lightweight unit of execution.`"}"
curl.exe -X POST http://127.0.0.1:8000/ai/tier -H "Content-Type: application/json" -d "{`"tier`":`"base`"}"
```

All routes accept only loopback clients and use the shared success/failure envelope.

## Troubleshooting

- **Model flags remain false:** run `fetch_models.* --tier base|standard|high`, then call `/ai/health`.
- **STT unavailable:** verify the Zipformer files in `models/stt/sherpa-streaming-en/` or switch the UI to text mode.
- **Microphone sample-rate errors:** send PCM16 mono audio at exactly 16000 Hz.
- **Slow CPU:** use base tier, reduce concurrent workers with `WORKERS=1`, and avoid loading standard/high models.
- **TTS unavailable:** browser speech synthesis is the fallback; Piper voice files are optional.

## Hardware tiers

| Tier | Typical RAM | Behavior |
|---|---:|---|
| base | ~3 GB | Streaming STT, low Piper voice, MiniLM embeddings; no LLM |
| standard | 4-6 GB | Base capabilities plus optional 1B-1.5B GGUF LLM |
| high | 8 GB+ | Base/streaming plus Whisper, medium TTS, and optional 3B GGUF LLM |

Model downloads require internet once. After setup, the service performs no outbound runtime network calls. Audio, notes, and transcripts remain local.
