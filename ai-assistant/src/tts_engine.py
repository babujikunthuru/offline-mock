from __future__ import annotations

import base64
import io
import random
import re
import wave
from collections import OrderedDict
from threading import RLock
from typing import Iterable

import numpy as np

from .config import settings
from .errors import AIServiceError
from .model_registry import register_model
from .model_registry import load


CACHE_SIZE = 64
MAX_TEXT_LENGTH = 1000

ABBREVIATIONS = {
    "e.g.": "for example",
    "i.e.": "that is",
    "etc.": "et cetera",
    "vs.": "versus",
    "api": "A P I",
    "sql": "sequel",
    "json": "jay son",
    "oop": "object oriented programming",
    "jvm": "Java virtual machine",
    "cpu": "C P U",
    "ram": "R A M",
    "http": "H T T P",
}


def clean_text(text: str) -> str:
    text = re.sub(r"```.*?```", " ", text, flags=re.DOTALL)
    text = re.sub(r"^#{1,6}\s*", "", text, flags=re.MULTILINE)
    text = re.sub(r"[*_`>\[\](){}]", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"\be\.g\.", "for example", text, flags=re.IGNORECASE)
    text = re.sub(r"\bi\.e\.", "that is", text, flags=re.IGNORECASE)
    for source, replacement in ABBREVIATIONS.items():
        if source in {"e.g.", "i.e."}:
            continue
        text = re.sub(
            rf"\b{re.escape(source)}\b",
            replacement,
            text,
            flags=re.IGNORECASE,
        )
    return text.strip()


def split_cadence_segments(text: str) -> list[str]:
    segments: list[str] = []
    for sentence in re.split(r"(?<=[.!?])\s+", text):
        segments.extend(re.split(r"(?<=,)\s+", sentence))
    return [segment.strip() for segment in segments if segment.strip()]


class TtsEngine:
    def __init__(self, voice: object) -> None:
        self.voice = voice
        self._lock = RLock()
        self._cache: OrderedDict[tuple[str, float, bool], tuple[str, int, float]] = OrderedDict()

    def synthesize(
        self,
        text: str,
        rate: float = 1.0,
        variance: bool = True,
        seed: int | None = None,
    ) -> dict:
        if len(text) > MAX_TEXT_LENGTH:
            raise AIServiceError(
                "TEXT_TOO_LONG",
                f"TTS text exceeds {MAX_TEXT_LENGTH} characters.",
                status_code=413,
            )
        cleaned = clean_text(text)
        if not cleaned:
            raise AIServiceError(
                "EMPTY_TEXT",
                "TTS text contains no speech content.",
                status_code=422,
            )

        rate = max(0.7, min(1.3, float(rate)))
        cache_key = (cleaned, rate, variance)
        with self._lock:
            cached = self._cache.get(cache_key)
            if cached is not None:
                self._cache.move_to_end(cache_key)
                audio_base64, sample_rate, duration = cached
                return {
                    "audioBase64": audio_base64,
                    "sampleRate": sample_rate,
                    "durationSec": duration,
                }

        randomizer = random.Random(seed)
        length_scale = 1.0 / rate
        from piper.config import SynthesisConfig

        chunks: list[np.ndarray] = []
        sample_rate = 22050
        for segment in split_cadence_segments(cleaned):
            segment_rate = length_scale
            if variance:
                segment_rate *= randomizer.uniform(0.95, 1.05)
            segment_rate = max(0.7 / 1.05, min(1.3 * 1.05, segment_rate))

            with self._lock:
                audio_chunks = self.voice.synthesize(
                    segment,
                    syn_config=SynthesisConfig(length_scale=segment_rate),
                )
                for audio_chunk in audio_chunks:
                    sample_rate = int(audio_chunk.sample_rate)
                    audio = np.asarray(audio_chunk.audio_int16_array, dtype=np.int16)
                    if audio.size:
                        chunks.append(audio)

            if segment.endswith(","):
                pause_ms = randomizer.randint(80, 180)
                chunks.append(np.zeros(int(sample_rate * pause_ms / 1000), dtype=np.int16))
            elif re.search(r"[.!?]$", segment):
                pause_ms = randomizer.randint(250, 450)
                chunks.append(np.zeros(int(sample_rate * pause_ms / 1000), dtype=np.int16))

        if not chunks:
            raise AIServiceError(
                "TTS_SYNTHESIS_FAILED",
                "Piper did not produce any audio.",
                status_code=502,
            )

        pcm = np.concatenate(chunks)
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as wav_file:
            wav_file.setnchannels(1)
            wav_file.setsampwidth(2)
            wav_file.setframerate(sample_rate)
            wav_file.writeframes(pcm.astype("<i2", copy=False).tobytes())

        wav_bytes = buffer.getvalue()
        duration = len(pcm) / float(sample_rate)
        audio_base64 = base64.b64encode(wav_bytes).decode("ascii")
        cached_value = (audio_base64, sample_rate, duration)

        with self._lock:
            self._cache[cache_key] = cached_value
            self._cache.move_to_end(cache_key)
            while len(self._cache) > CACHE_SIZE:
                self._cache.popitem(last=False)

        return {
            "audioBase64": audio_base64,
            "sampleRate": sample_rate,
            "durationSec": duration,
        }


def load_tts_model() -> TtsEngine:
    from piper.voice import PiperVoice

    medium = settings.models_dir / "tts" / "piper-en-medium"
    low = settings.models_dir / "tts" / "piper-en-low"
    candidates = (medium, low)
    selected = None
    for directory in candidates:
        onnx_files = list(directory.glob("*.onnx"))
        if onnx_files:
            model_path = onnx_files[0]
            config_path = next(
                (path for path in directory.glob("*.onnx.json")),
                model_path.with_suffix(model_path.suffix + ".json"),
            )
            if config_path.is_file():
                selected = (model_path, config_path)
                break
    if selected is None:
        raise AIServiceError(
            "MODEL_MISSING",
            "The TTS voice is not installed.",
            status_code=503,
        )

    model_path, config_path = selected
    voice = PiperVoice.load(str(model_path), str(config_path), use_cuda=False)
    return TtsEngine(voice)


def synthesize(
    text: str,
    rate: float = 1.0,
    variance: bool = True,
    seed: int | None = None,
) -> dict:
    engine = load("tts")
    return engine.synthesize(text, rate, variance, seed)


register_model("tts", load_tts_model)
