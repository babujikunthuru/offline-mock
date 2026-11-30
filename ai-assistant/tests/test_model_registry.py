from concurrent.futures import ThreadPoolExecutor
from threading import Lock

import pytest

from src.model_registry import ModelRegistry


def test_concurrent_load_calls_the_loader_once() -> None:
    registry = ModelRegistry()
    load_count = 0
    count_lock = Lock()
    expected_model = object()

    def loader():
        nonlocal load_count
        with count_lock:
            load_count += 1
        return expected_model

    registry.register("stt", loader)
    with ThreadPoolExecutor(max_workers=8) as executor:
        models = list(executor.map(lambda _: registry.load("stt"), range(16)))

    assert all(model is expected_model for model in models)
    assert load_count == 1
    assert registry.is_loaded("stt") is True
    assert registry.status() == {"stt": True}


def test_unload_clears_the_instance_and_reports_state() -> None:
    registry = ModelRegistry()
    unloaded = []
    registry.register("tts", object, lambda instance: unloaded.append(instance))
    model = registry.load("tts")

    assert registry.unload("tts") is True
    assert unloaded == [model]
    assert registry.is_loaded("tts") is False
    assert registry.unload("tts") is False


def test_loading_unregistered_model_raises_a_controlled_error() -> None:
    registry = ModelRegistry()

    with pytest.raises(Exception) as caught:
        registry.load("missing")

    assert getattr(caught.value, "code", None) == "MODEL_NOT_REGISTERED"
