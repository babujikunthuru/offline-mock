from __future__ import annotations

import base64
import binascii
import time
from dataclasses import dataclass
from threading import RLock

import numpy as np

from .config import settings
from .errors import AIServiceError
from .model_registry import load, register_model


FRAME_SAMPLES = 512
SESSION_TTL_SECONDS = 600
START_THRESHOLD = 0.50
END_THRESHOLD = 0.35
MIN_SPEECH_SECONDS = 0.25


def _missing_model(name: str) -> None:
    raise AIServiceError(
        "MODEL_MISSING",
        f"The {name} model is not installed.",
        status_code=503,
    )


class SileroVadEngine:
    def __init__(self, session: object) -> None:
        self.session = session
        self._lock = RLock()

    def detect(self, audio: np.ndarray, trailing_silence_ms: int = 1500) -> dict:
        trailing_silence_ms = max(1500, min(2000, trailing_silence_ms))
        probabilities: list[float] = []
        state = np.zeros((2, 1, 128), dtype=np.float32)
        sample_rate = np.asarray(16000, dtype=np.int64)

        for start in range(0, len(audio), FRAME_SAMPLES):
            frame = audio[start:start + FRAME_SAMPLES].astype(np.float32, copy=False)
            if len(frame) < FRAME_SAMPLES:
                frame = np.pad(frame, (0, FRAME_SAMPLES - len(frame)))
            with self._lock:
                outputs = self.session.run(
                    None,
                    {
                        "input": frame.reshape(1, -1),
                        "sr": sample_rate,
                        "state": state,
                    },
                )
            probabilities.append(float(np.asarray(outputs[0]).reshape(-1)[0]))
            if len(outputs) > 1:
                state = np.asarray(outputs[1], dtype=np.float32)

        in_speech = False
        speech_detected = False
        speech_start = 0.0
        speech_start_frame: int | None = None
        last_speech_frame: int | None = None
        segments: list[tuple[float, float]] = []

        for index, probability in enumerate(probabilities):
            frame_time = index * FRAME_SAMPLES / 16000.0
            if not in_speech and probability >= START_THRESHOLD:
                if speech_start_frame is None:
                    speech_start_frame = index
                candidate_time = speech_start_frame * FRAME_SAMPLES / 16000.0
                if frame_time - candidate_time >= 0:
                    in_speech = True
                    speech_detected = True
                    speech_start = candidate_time
                    last_speech_frame = index
            elif in_speech:
                if probability >= END_THRESHOLD:
                    last_speech_frame = index
                elif last_speech_frame is not None:
                    trailing_seconds = (
                        index - last_speech_frame
                    ) * FRAME_SAMPLES / 16000.0
                    if trailing_seconds * 1000 >= trailing_silence_ms:
                        end = min(
                            len(audio) / 16000.0,
                            (last_speech_frame + 1) * FRAME_SAMPLES / 16000.0,
                        )
                        if end - speech_start >= MIN_SPEECH_SECONDS:
                            segments.append((round(speech_start, 3), round(end, 3)))
                        in_speech = False
                        speech_start_frame = None

        duration = len(audio) / 16000.0
        if in_speech:
            if duration - speech_start >= MIN_SPEECH_SECONDS:
                segments.append((round(speech_start, 3), round(duration, 3)))

        end_of_speech = bool(segments) and (
            duration - segments[-1][1] >= trailing_silence_ms / 1000
        )
        return {
            "speechDetected": speech_detected,
            "endOfSpeech": end_of_speech,
            "speechSegments": segments,
            "frameProbabilities": probabilities,
        }


def load_vad_model() -> SileroVadEngine:
    import onnxruntime as ort

    model_path = settings.models_dir / "vad" / "silero_vad.onnx"
    if not model_path.is_file():
        _missing_model("voice activity detection")
    session = ort.InferenceSession(
        str(model_path),
        providers=["CPUExecutionProvider"],
    )
    return SileroVadEngine(session)


class StreamingSttEngine:
    def __init__(self, recognizer: object) -> None:
        self.recognizer = recognizer
        self._lock = RLock()

    def transcribe(self, audio: np.ndarray) -> dict:
        with self._lock:
            stream = self.recognizer.create_stream()
            stream.accept_waveform(16000, audio.astype(np.float32, copy=False))
            while self.recognizer.is_ready(stream):
                self.recognizer.decode_stream(stream)
            result = self.recognizer.get_result(stream)

        text = str(getattr(result, "text", "")).strip()
        duration = len(audio) / 16000.0
        word_tokens = getattr(result, "words", None)
        timestamps = getattr(result, "timestamps", None)
        confidences = getattr(result, "confidences", None)
        words: list[dict] = []

        if word_tokens:
            for index, token in enumerate(word_tokens):
                start = (
                    float(timestamps[index])
                    if timestamps is not None and index < len(timestamps)
                    else min(duration, index * 0.3)
                )
                end = (
                    float(timestamps[index + 1])
                    if timestamps is not None and index + 1 < len(timestamps)
                    else min(duration, start + 0.25)
                )
                conf = (
                    float(confidences[index])
                    if confidences is not None and index < len(confidences)
                    else 0.8
                )
                words.append({
                    "w": str(token),
                    "start": round(max(0.0, min(duration, start)), 3),
                    "end": round(max(0.0, min(duration, max(start, end))), 3),
                    "conf": round(max(0.0, min(1.0, conf)), 3),
                })
        elif text:
            text_words = text.split()
            seconds_per_word = duration / max(len(text_words), 1)
            for index, token in enumerate(text_words):
                start = index * seconds_per_word
                words.append({
                    "w": token,
                    "start": round(start, 3),
                    "end": round(min(duration, start + seconds_per_word), 3),
                    "conf": 0.8,
                })
        return {
            "text": text,
            "words": words,
            "confidenceEstimated": not bool(confidences),
        }


def load_stt_model() -> StreamingSttEngine:
    import sherpa_onnx

    model_dir = settings.models_dir / "stt" / "sherpa-streaming-en"
    required = (
        model_dir / "tokens.txt",
        model_dir / "encoder-epoch-99-avg-1.int8.onnx",
        model_dir / "decoder-epoch-99-avg-1.int8.onnx",
        model_dir / "joiner-epoch-99-avg-1.int8.onnx",
    )
    if not all(path.is_file() for path in required):
        _missing_model("streaming speech recognition")

    recognizer = sherpa_onnx.OnlineRecognizer.from_transducer(
        tokens=str(required[0]),
        encoder=str(required[1]),
        decoder=str(required[2]),
        joiner=str(required[3]),
        num_threads=2,
        sample_rate=16000,
        decoding_method="greedy_search",
        enable_endpoint_detection=False,
        provider="cpu",
    )
    return StreamingSttEngine(recognizer)


def load_whisper_model() -> object:
    model_dir = settings.models_dir / "stt" / "whisper-tiny-en"
    required_names = (
        "tiny.en-encoder.int8.onnx",
        "tiny.en-decoder.int8.onnx",
        "tiny.en-tokens.txt",
    )
    if not all((model_dir / name).is_file() for name in required_names):
        _missing_model("Whisper speech recognition")

    import sherpa_onnx

    return sherpa_onnx.OfflineRecognizer.from_whisper(
        encoder=str(model_dir / "tiny.en-encoder.int8.onnx"),
        decoder=str(model_dir / "tiny.en-decoder.int8.onnx"),
        tokens=str(model_dir / "tiny.en-tokens.txt"),
        num_threads=2,
        provider="cpu",
    )


@dataclass
class _Session:
    audio: np.ndarray
    updated_at: float


class SessionStore:
    def __init__(self, ttl_seconds: int = SESSION_TTL_SECONDS) -> None:
        self.ttl_seconds = ttl_seconds
        self._sessions: dict[str, _Session] = {}
        self._lock = RLock()

    def append(self, session_id: str, audio: np.ndarray) -> np.ndarray:
        now = time.monotonic()
        with self._lock:
            self._clean_locked(now)
            existing = self._sessions.get(session_id)
            combined = audio.copy() if existing is None else np.concatenate(
                (existing.audio, audio)
            )
            self._sessions[session_id] = _Session(combined, now)
            return combined.copy()

    def remove(self, session_id: str) -> None:
        with self._lock:
            self._sessions.pop(session_id, None)

    def clean_expired(self) -> int:
        now = time.monotonic()
        with self._lock:
            before = len(self._sessions)
            self._clean_locked(now)
            expired = before - len(self._sessions)
            if len(self._sessions) > 50:
                oldest = sorted(
                    self._sessions,
                    key=lambda session_id: self._sessions[session_id].updated_at,
                )[: len(self._sessions) - 50]
                for session_id in oldest:
                    del self._sessions[session_id]
            return expired

    def _clean_locked(self, now: float) -> None:
        expired = [
            session_id
            for session_id, session in self._sessions.items()
            if now - session.updated_at > self.ttl_seconds
        ]
        for session_id in expired:
            del self._sessions[session_id]


sessions = SessionStore()


def decode_pcm16(audio_base64: str, sample_rate: int) -> np.ndarray:
    if sample_rate != 16000:
        raise AIServiceError(
            "SAMPLE_RATE_UNSUPPORTED",
            "Only 16 kHz audio is supported.",
            status_code=415,
        )
    try:
        payload = base64.b64decode(audio_base64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise AIServiceError(
            "INVALID_BASE64",
            "audioBase64 is not valid base64.",
            status_code=400,
        ) from exc
    if len(payload) % 2:
        payload = payload[:-1]
    if len(payload) == 0:
        return np.empty(0, dtype=np.float32)
    duration = len(payload) / 2 / 16000.0
    if duration > settings.max_audio_seconds:
        raise AIServiceError(
            "AUDIO_TOO_LONG",
            f"Audio exceeds the {settings.max_audio_seconds} second limit.",
            status_code=413,
        )
    pcm = np.frombuffer(payload, dtype="<i2")
    return np.clip(pcm.astype(np.float32) / 32768.0, -1.0, 1.0)


def detect(audio: np.ndarray, trailing_silence_ms: int = 1500) -> dict:
    vad = load("vad")
    return vad.detect(audio, trailing_silence_ms)


def transcribe(
    audio: np.ndarray,
    session_id: str | None = None,
    final: bool = False,
) -> dict:
    if session_id:
        audio = sessions.append(session_id, audio)

    vad_result = detect(audio)
    if not vad_result["speechDetected"]:
        if final and session_id:
            sessions.remove(session_id)
        return {
            "text": "",
            "words": [],
            "speechDetected": False,
            "endOfSpeech": vad_result["endOfSpeech"],
        }

    stt = load("stt")
    result = stt.transcribe(audio)
    result.update({
        "speechDetected": True,
        "endOfSpeech": vad_result["endOfSpeech"],
    })
    if final and session_id:
        sessions.remove(session_id)
    return result


register_model("stt", load_stt_model)
register_model("vad", load_vad_model)
register_model("whisper", load_whisper_model)
