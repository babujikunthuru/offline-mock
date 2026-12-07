from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import queue
import threading
import time
import uuid
from contextlib import asynccontextmanager
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from typing import Any, AsyncIterator

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, StreamingResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import (
    embedding_engine,
    fuzzy_corrector,
    local_llm_adapter,
    nlp_parser,
    stt_vad_engine,
    pack_manager,
    tts_engine,
)
from .config import settings
from .errors import (
    AIServiceError,
    ai_service_error_handler,
    failure_envelope,
    http_exception_handler,
    success_envelope,
    unexpected_error_handler,
    validation_error_handler,
)
from .model_registry import status as model_status
from .schemas import (
    ImportPackRequest,
    LLMAssistRequest,
    ParseNotesRequest,
    SimilarityRequest,
    SynthesizeRequest,
    TierRequest,
    TranscribeRequest,
    ChatRequest,
)


logger = logging.getLogger("ai_assistant")
SERVICE_VERSION = "0.1.0"
WORKER_LIMIT = settings.workers
WORKER_SEMAPHORE = asyncio.Semaphore(WORKER_LIMIT)
LLM_SEMAPHORE = asyncio.Semaphore(1)
WORKER_POOL = ThreadPoolExecutor(
    max_workers=WORKER_LIMIT,
    thread_name_prefix="talkready",
)
REQUESTED_TIER = settings.ai_tier
ACTIVE_TIER = settings.ai_tier
_REGISTERED_ENGINES = (
    embedding_engine,
    local_llm_adapter,
    stt_vad_engine,
    tts_engine,
)


def _is_loopback(client_host: str | None) -> bool:
    if not client_host:
        return False
    try:
        address = ipaddress.ip_address(client_host)
    except ValueError:
        return False
    if address.is_loopback:
        return True
    mapped_address = getattr(address, "ipv4_mapped", None)
    return bool(mapped_address and mapped_address.is_loopback)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    async def session_cleanup_loop() -> None:
        while True:
            await asyncio.sleep(60)
            stt_vad_engine.sessions.clean_expired()

    cleanup_task = asyncio.create_task(session_cleanup_loop())
    logger.info(
        "AI assistant starting: tier=%s model_availability=%s",
        settings.ai_tier,
        model_status(),
    )
    try:
        yield
    finally:
        cleanup_task.cancel()
        WORKER_POOL.shutdown(wait=False)
        logger.info("AI assistant stopped.")


app = FastAPI(
    title="TalkReady AI Assistant",
    version=SERVICE_VERSION,
    lifespan=lifespan,
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)
app.add_exception_handler(AIServiceError, ai_service_error_handler)
app.add_exception_handler(RequestValidationError, validation_error_handler)
app.add_exception_handler(StarletteHTTPException, http_exception_handler)
app.add_exception_handler(Exception, unexpected_error_handler)


@app.middleware("http")
async def loopback_only(request: Request, call_next):
    request_id = request.headers.get("x-request-id", uuid.uuid4().hex)
    started = time.perf_counter()
    request.state.request_id = request_id
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > 12 * 1024 * 1024:
                return JSONResponse(
                    status_code=413,
                    content=failure_envelope(
                        "REQUEST_TOO_LARGE",
                        "The request body exceeds the size limit.",
                    ),
                    headers={"X-Request-ID": request_id},
                )
        except ValueError:
            pass
    client_host = request.client.host if request.client else None
    if not _is_loopback(client_host):
        return JSONResponse(
            status_code=403,
            content=failure_envelope(
                "LOOPBACK_ONLY",
                "This AI service accepts requests only from the local machine.",
            ),
            headers={"X-Request-ID": request_id},
        )
    if WORKER_SEMAPHORE.locked() and request.url.path in {
        "/ai/similarity",
        "/ai/transcribe",
        "/ai/synthesize",
        "/ai/parse-notes",
    }:
        try:
            await asyncio.wait_for(WORKER_SEMAPHORE.acquire(), timeout=0.01)
        except TimeoutError:
            return JSONResponse(
                status_code=429,
                content=failure_envelope(
                    "BUSY",
                    "The AI worker queue is busy.",
                ),
                headers={"Retry-After": "1", "X-Request-ID": request_id},
            )
        acquired = True
    else:
        acquired = False
    try:
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        return response
    finally:
        if acquired:
            WORKER_SEMAPHORE.release()
        logger.info(
            "request_id=%s route=%s duration_ms=%.1f",
            request_id,
            request.url.path,
            (time.perf_counter() - started) * 1000,
        )


@app.get("/ai/health")
async def health() -> dict:
    return success_envelope(
        {
            "status": "ok",
            "tier": ACTIVE_TIER,
            "requestedTier": REQUESTED_TIER,
            "activeTier": ACTIVE_TIER,
            "models": model_status(),
            "version": SERVICE_VERSION,
        }
    )


@app.post("/ai/parse-notes")
async def parse_notes(request: ParseNotesRequest) -> dict:
    loop = asyncio.get_running_loop()
    if request.fileBase64 is not None:
        text = await loop.run_in_executor(
            None,
            nlp_parser.decode_text_file,
            request.fileBase64,
            request.filename or "document.txt",
        )
    else:
        text = request.text
        if text is None or not text.strip():
            raise AIServiceError(
                "EMPTY_DOCUMENT",
                "The document contains no usable text.",
                status_code=422,
            )

    result = await loop.run_in_executor(
        None,
        nlp_parser.parse,
        text,
        request.title,
    )
    return success_envelope(result)


@app.post("/ai/transcribe")
async def transcribe(request: TranscribeRequest) -> dict:
    started_at = time.perf_counter()
    loop = asyncio.get_running_loop()
    try:
        audio = await loop.run_in_executor(
            None,
            stt_vad_engine.decode_pcm16,
            request.audioBase64,
            request.sampleRate,
        )
        result = await loop.run_in_executor(
            None,
            stt_vad_engine.transcribe,
            audio,
            request.sessionId,
            request.final,
        )
    except AIServiceError as exc:
        if exc.code in {"MODEL_MISSING", "MODEL_NOT_REGISTERED"}:
            raise AIServiceError(
                "STT_UNAVAILABLE",
                "The speech recognition model is not installed.",
                status_code=503,
            ) from exc
        raise
    corrected_result = fuzzy_corrector.correct(result.get("words", []), request.keywords)
    result["words"] = corrected_result["words"]
    result["text"] = " ".join(word["w"] for word in corrected_result["words"]).strip()
    result["corrected"] = corrected_result["corrected"]
    result.pop("confidenceEstimated", None)
    elapsed_ms = (time.perf_counter() - started_at) * 1000
    logger.info(
        "transcribe final=%s session=%s duration_ms=%.1f",
        request.final,
        bool(request.sessionId),
        elapsed_ms,
    )
    return success_envelope(result)


@app.post("/ai/synthesize")
async def synthesize(request: SynthesizeRequest) -> dict:
    loop = asyncio.get_running_loop()
    try:
        result = await loop.run_in_executor(
            None,
            tts_engine.synthesize,
            request.text,
            request.rate,
            request.variance,
            None,
        )
    except AIServiceError as exc:
        if exc.code in {"MODEL_MISSING", "MODEL_NOT_REGISTERED"}:
            raise AIServiceError(
                "TTS_UNAVAILABLE",
                "The local TTS voice is not installed.",
                status_code=503,
            ) from exc
        raise
    return success_envelope(result)


@app.post("/ai/similarity")
async def similarity(request: SimilarityRequest) -> dict[str, Any]:
    if len(request.answer.split()) < 3:
        return success_envelope({"similarity": 0.0})

    loop = asyncio.get_running_loop()
    answer_vector = await loop.run_in_executor(
        None,
        embedding_engine.embed,
        [request.answer],
    )
    score = embedding_engine.cosine_similarity(
        answer_vector[0],
        request.chunkVector,
    )
    return success_envelope({"similarity": score})


@app.post("/ai/llm-assist")
async def llm_assist(request: LLMAssistRequest) -> dict:
    loop = asyncio.get_running_loop()
    result = await loop.run_in_executor(
        None,
        local_llm_adapter.assist,
        request.chunk,
        request.answer,
        request.mode,
        request.missedKeywords,
        20.0,
    )
    return success_envelope(result)


@app.post("/ai/chat")
async def chat(request: ChatRequest) -> dict:
    loop = asyncio.get_running_loop()
    result = await loop.run_in_executor(
        None,
        local_llm_adapter.chat,
        [message.model_dump() for message in request.messages],
        request.interviewContext,
        request.responseLanguage,
    )
    return success_envelope(result)


@app.post("/ai/chat/stream")
async def chat_stream(request: ChatRequest) -> StreamingResponse:
    loop = asyncio.get_running_loop()
    messages = [message.model_dump() for message in request.messages]
    stream = await loop.run_in_executor(
        WORKER_POOL,
        local_llm_adapter.chat_stream,
        messages,
        request.interviewContext,
        request.responseLanguage,
    )
    tokens: queue.Queue[tuple[str, str] | None] = queue.Queue(maxsize=32)
    stopped = threading.Event()

    def enqueue(item: tuple[str, str] | None) -> None:
        while not stopped.is_set():
            try:
                tokens.put(item, timeout=0.1)
                return
            except queue.Full:
                continue

    def produce() -> None:
        try:
            for token in stream:
                enqueue(("delta", token))
        except Exception:
            logger.exception("Local LLM chat stream failed.")
            enqueue(("error", "AI_GENERATION_FAILED"))
        finally:
            enqueue(None)

    async def events():
        producer = loop.run_in_executor(WORKER_POOL, produce)
        try:
            while True:
                item = await loop.run_in_executor(None, tokens.get)
                if item is None:
                    break
                kind, value = item
                if kind == "delta":
                    yield f"data: {json.dumps({'delta': value}, ensure_ascii=False)}\n\n"
                else:
                    yield f"event: error\ndata: {json.dumps({'code': value})}\n\n"
            await producer
            yield "event: done\ndata: {}\n\n"
        finally:
            stopped.set()
            try:
                tokens.put_nowait(None)
            except queue.Full:
                pass

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/ai/import-pack")
async def import_pack(request: ImportPackRequest) -> dict:
    loop = asyncio.get_running_loop()
    result = await loop.run_in_executor(
        None,
        pack_manager.install_pack,
        request.filePath,
        request.sha256,
        request.packType,
    )
    return success_envelope(result)


@app.post("/ai/tier")
async def set_tier(request: TierRequest) -> dict:
    global ACTIVE_TIER, REQUESTED_TIER
    REQUESTED_TIER = request.tier

    stt_vad_engine.sessions.clean_expired()
    if request.tier == "base":
        for name in ("llm", "whisper"):
            try:
                from .model_registry import unload
                unload(name)
            except AIServiceError:
                pass
        ACTIVE_TIER = "base"
        estimated_mb = 300
    elif request.tier == "standard":
        ACTIVE_TIER = "standard"
        estimated_mb = 4000
    else:
        ACTIVE_TIER = "high"
        estimated_mb = 8000

    settings.ai_tier = request.tier
    logger.warning(
        "Tier switch requested=%s active=%s estimated_memory_mb=%d",
        REQUESTED_TIER,
        ACTIVE_TIER,
        estimated_mb,
    )
    return success_envelope(
        {
            "tier": ACTIVE_TIER,
            "models": model_status(),
        }
    )
