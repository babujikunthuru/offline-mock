import base64

import numpy as np

from src import stt_vad_engine
from src.stt_vad_engine import SileroVadEngine, decode_pcm16


class _VadSession:
    def __init__(self, probabilities: list[float]) -> None:
        self.probabilities = iter(probabilities)
        self.state = np.zeros((2, 1, 128), dtype=np.float32)

    def run(self, output_names, input_feed):
        probability = next(self.probabilities, 0.0)
        return [np.asarray([[probability]], dtype=np.float32), self.state]


def test_turn_detection_uses_1500_ms_trailing_silence() -> None:
    probabilities = [0.1] * 5 + [0.9] * 10 + [0.1] * 50
    engine = SileroVadEngine(_VadSession(probabilities))
    audio = np.zeros(65 * 512, dtype=np.float32)

    detected = engine.detect(audio, 1500)

    assert detected["speechDetected"] is True
    assert detected["endOfSpeech"] is True


def test_short_silence_does_not_end_turn() -> None:
    probabilities = [0.1] * 5 + [0.9] * 10 + [0.1] * 25
    engine = SileroVadEngine(_VadSession(probabilities))
    audio = np.zeros(40 * 512, dtype=np.float32)

    detected = engine.detect(audio, 1500)

    assert detected["speechDetected"] is True
    assert detected["endOfSpeech"] is False


def test_decode_rejects_wrong_rate_and_trims_odd_byte() -> None:
    payload = np.asarray([1, 2, 3], dtype="<i2").tobytes() + b"\x00"
    encoded = base64.b64encode(payload).decode("ascii")

    audio = decode_pcm16(encoded, 16000)

    assert len(audio) == 3

    try:
        decode_pcm16(encoded, 8000)
    except Exception as exc:
        assert exc.code == "SAMPLE_RATE_UNSUPPORTED"
    else:
        raise AssertionError("Expected SAMPLE_RATE_UNSUPPORTED")


def test_session_store_keeps_concurrent_buffers_separate() -> None:
    store = stt_vad_engine.SessionStore()
    first = np.ones(1600, dtype=np.float32)
    second = np.ones(1600, dtype=np.float32) * 2

    combined_a = store.append("session-a", first)
    combined_b = store.append("session-b", second)

    assert combined_a[0] == 1
    assert combined_b[0] == 2
    store.remove("session-a")
    store.remove("session-b")


def test_session_store_append_and_final_removal() -> None:
    store = stt_vad_engine.SessionStore()
    first = np.ones(800, dtype=np.float32)
    second = np.ones(800, dtype=np.float32)

    combined = store.append("final-session", first)
    combined = store.append("final-session", second)
    assert len(combined) == 1600

    store.remove("final-session")
    assert store.append("final-session", first).shape == first.shape


def test_session_store_caps_at_fifty_sessions() -> None:
    store = stt_vad_engine.SessionStore()
    first = np.ones(800, dtype=np.float32)

    for index in range(55):
        store.append(f"session-{index}", first)
    store.clean_expired()

    assert len(store._sessions) == 50
