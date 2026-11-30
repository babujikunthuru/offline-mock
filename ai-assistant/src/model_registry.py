from __future__ import annotations

from dataclasses import dataclass, field
from threading import RLock
from typing import Any, Callable

from .errors import AIServiceError


ModelLoader = Callable[[], Any]
ModelUnloader = Callable[[Any], None]


@dataclass
class _ModelEntry:
    loader: ModelLoader
    unloader: ModelUnloader | None = None
    instance: Any = None
    loaded: bool = False
    lock: RLock = field(default_factory=RLock)


class ModelRegistry:
    """Thread-safe lazy loader registry for optional local models."""

    def __init__(self) -> None:
        self._entries: dict[str, _ModelEntry] = {}
        self._lock = RLock()

    def register(
        self,
        name: str,
        loader: ModelLoader,
        unloader: ModelUnloader | None = None,
    ) -> None:
        if not name.strip():
            raise ValueError("Model name cannot be empty.")
        with self._lock:
            if name in self._entries:
                raise ValueError(f"Model {name!r} is already registered.")
            self._entries[name] = _ModelEntry(loader=loader, unloader=unloader)

    def _entry(self, name: str) -> _ModelEntry:
        with self._lock:
            entry = self._entries.get(name)
        if entry is None:
            raise AIServiceError(
                "MODEL_NOT_REGISTERED",
                f"Model {name!r} is not registered.",
                status_code=404,
            )
        return entry

    def load(self, name: str) -> Any:
        entry = self._entry(name)
        with entry.lock:
            if entry.loaded:
                return entry.instance
            instance = entry.loader()
            if instance is None:
                raise RuntimeError(f"Loader for model {name!r} returned no model.")
            entry.instance = instance
            entry.loaded = True
            return instance

    def unload(self, name: str) -> bool:
        entry = self._entry(name)
        with entry.lock:
            if not entry.loaded:
                return False
            if entry.unloader is not None:
                entry.unloader(entry.instance)
            entry.instance = None
            entry.loaded = False
            return True

    def is_loaded(self, name: str) -> bool:
        entry = self._entry(name)
        with entry.lock:
            return entry.loaded

    def status(self) -> dict[str, bool]:
        with self._lock:
            entries = tuple(self._entries.items())
        result: dict[str, bool] = {}
        for name, entry in entries:
            with entry.lock:
                result[name] = entry.loaded
        return result


model_registry = ModelRegistry()
register_model = model_registry.register
load = model_registry.load
unload = model_registry.unload
is_loaded = model_registry.is_loaded
status = model_registry.status
