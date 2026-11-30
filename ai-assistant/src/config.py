from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


_VALID_TIERS = {"base", "standard", "high"}
_PROJECT_ROOT = Path(__file__).resolve().parents[1]


def _positive_int(name: str, default: int, *, maximum: int | None = None) -> int:
    raw_value = os.getenv(name)
    if raw_value is None:
        return default
    try:
        value = int(raw_value)
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer.") from exc
    if value < 1 or (maximum is not None and value > maximum):
        bound = f" between 1 and {maximum}" if maximum is not None else " greater than 0"
        raise ValueError(f"{name} must be{bound}.")
    return value


def _models_directory() -> Path:
    configured = Path(os.getenv("MODELS_DIR", str(_PROJECT_ROOT / "models"))).expanduser()
    if not configured.is_absolute():
        configured = _PROJECT_ROOT / configured
    return configured.resolve()


@dataclass(slots=True)
class Settings:
    ai_tier: str
    host: str
    port: int
    models_dir: Path
    max_audio_seconds: int
    max_upload_mb: int
    workers: int

    @classmethod
    def from_env(cls) -> Settings:
        tier = os.getenv("AI_TIER", "base").strip().lower()
        if tier not in _VALID_TIERS:
            allowed = ", ".join(sorted(_VALID_TIERS))
            raise ValueError(f"AI_TIER must be one of: {allowed}.")

        return cls(
            ai_tier=tier,
            host="127.0.0.1",
            port=_positive_int("PORT", 8000, maximum=65535),
            models_dir=_models_directory(),
            max_audio_seconds=_positive_int("MAX_AUDIO_SECONDS", 180),
            max_upload_mb=_positive_int("MAX_UPLOAD_MB", 10),
            workers=_positive_int("WORKERS", 2),
        )


settings = Settings.from_env()
