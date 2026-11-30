import base64
import io
import wave

import numpy as np

from src.tts_engine import TtsEngine, clean_text


class _AudioChunk:
    def __init__(self, sample_rate: int, audio: np.ndarray) -> None:
        self.sample_rate = sample_rate
        self.audio_int16_array = audio


class _FakeVoice:
    def __init__(self) -> None:
        self.calls = 0

    def synthesize(self, text, syn_config=None):
        self.calls += 1
        length_scale = syn_config.length_scale or 1.0
        duration_samples = max(100, int(5000 * length_scale))
        yield _AudioChunk(
            22050,
            np.ones(duration_samples, dtype=np.int16),
        )


def test_clean_text_expands_abbreviations_and_removes_markdown() -> None:
    cleaned = clean_text("**Hello** `code`; e.g. SQL.")

    assert "Hello" in cleaned
    assert "for example" in cleaned
    assert "sequel" in cleaned
    assert "*" not in cleaned
    assert "`" not in cleaned


def test_tts_output_is_valid_wav_and_repeated_call_uses_cache() -> None:
    voice = _FakeVoice()
    engine = TtsEngine(voice)

    result = engine.synthesize(
        "Hello, this is a test.",
        rate=1.0,
        variance=False,
        seed=42,
    )
    wav_bytes = base64.b64decode(result["audioBase64"])
    with wave.open(io.BytesIO(wav_bytes), "rb") as wav_file:
        assert wav_file.getnchannels() == 1
        assert wav_file.getsampwidth() == 2
        assert wav_file.getframerate() == 22050

    calls_after_first = voice.calls
    engine.synthesize(
        "Hello, this is a test.",
        rate=1.0,
        variance=False,
        seed=99,
    )
    assert voice.calls == calls_after_first


def test_slower_rate_produces_longer_fake_audio() -> None:
    slow = TtsEngine(_FakeVoice()).synthesize(
        "The same sentence.",
        rate=0.8,
        variance=False,
        seed=10,
    )
    fast = TtsEngine(_FakeVoice()).synthesize(
        "The same sentence.",
        rate=1.2,
        variance=False,
        seed=10,
    )

    assert slow["durationSec"] > fast["durationSec"]
