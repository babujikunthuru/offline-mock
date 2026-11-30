from dataclasses import replace
from pathlib import Path

from fastapi.testclient import TestClient

from src import (
    embedding_engine,
    local_llm_adapter,
    pack_manager,
    stt_vad_engine,
    tts_engine,
)
from src.app import app
from src.config import settings

import pytest


def test_health_reports_service_ok_and_models_unloaded() -> None:
    client = TestClient(app, client=("127.0.0.1", 50000))

    response = client.get("/ai/health")

    assert response.status_code == 200
    body = response.json()
    assert body["success"] is True
    assert body["data"]["status"] == "ok"
    assert body["data"]["tier"] == "base"
    assert body["data"]["models"] == {
        "stt": False,
        "vad": False,
        "tts": False,
        "embeddings": False,
        "llm": False,
        "whisper": False,
    }


def test_remote_client_is_rejected_with_failure_envelope() -> None:
    client = TestClient(app, client=("192.0.2.10", 50000))

    response = client.get("/ai/health")

    assert response.status_code == 403
    assert response.json() == {
        "success": False,
        "error": {
            "code": "LOOPBACK_ONLY",
            "message": "This AI service accepts requests only from the local machine.",
        },
    }


def test_invalid_json_uses_failure_envelope_without_traceback() -> None:
    client = TestClient(app, client=("127.0.0.1", 50000))

    response = client.post("/ai/parse-notes", content="{", headers={"content-type": "application/json"})

    assert response.status_code == 422
    body = response.json()
    assert body["success"] is False
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert "traceback" not in response.text.lower()


def test_valid_contract_route_is_a_controlled_not_implemented_response() -> None:
    client = TestClient(app, client=("127.0.0.1", 50000))

    response = client.post("/ai/llm-assist", json={
        "chunk": "A thread is a unit of execution.",
        "answer": "It runs code.",
        "mode": "followup",
    })

    assert response.status_code == 200
    assert response.json()["success"] is True
    assert response.json()["data"]["llm"] is False


def test_invalid_vector_is_validated_before_stub_handler() -> None:
    client = TestClient(app, client=("127.0.0.1", 50000))

    response = client.post("/ai/similarity", json={"answer": "An answer", "chunkVector": [0.1, 0.2]})

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_short_similarity_answer_returns_zero_without_loading_model(
    monkeypatch,
    tmp_path: Path,
) -> None:
    monkeypatch.setattr(
        embedding_engine,
        "settings",
        replace(settings, models_dir=tmp_path),
    )
    client = TestClient(app, client=("127.0.0.1", 50000))

    response = client.post(
        "/ai/similarity",
        json={"answer": "only two", "chunkVector": [0.0] * 384},
    )

    assert response.status_code == 200
    assert response.json()["data"]["similarity"] == 0.0


@pytest.mark.models
def test_missing_embedding_model_returns_503_and_service_stays_alive(
    monkeypatch,
    tmp_path: Path,
) -> None:
    monkeypatch.setattr(
        embedding_engine,
        "settings",
        replace(settings, models_dir=tmp_path),
    )
    client = TestClient(app, client=("127.0.0.1", 50000))

    response = client.post(
        "/ai/similarity",
        json={"answer": "a sufficiently long answer", "chunkVector": [0.0] * 384},
    )

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "MODEL_MISSING"
    assert client.get("/ai/health").status_code == 200


def test_parse_notes_returns_chunks_and_success_envelope(
    monkeypatch,
    tmp_path: Path,
) -> None:
    monkeypatch.setattr(
        embedding_engine,
        "settings",
        replace(settings, models_dir=tmp_path),
    )
    client = TestClient(app, client=("127.0.0.1", 50000))

    response = client.post(
        "/ai/parse-notes",
        json={
            "text": (
                "# Threads\n"
                "A thread is a lightweight unit of execution. "
                "Threads share process resources and make concurrent work possible."
            ),
            "title": "Computer Science",
        },
    )

    assert response.status_code == 200
    body = response.json()
    assert body["success"] is True
    assert "Threads" in body["data"]["topics"]
    assert body["data"]["chunks"][0]["hasDefinition"] is True


@pytest.mark.models
def test_transcribe_missing_models_returns_stt_unavailable(
    monkeypatch,
    tmp_path: Path,
) -> None:
    monkeypatch.setattr(
        stt_vad_engine,
        "settings",
        replace(settings, models_dir=tmp_path),
    )
    client = TestClient(app, client=("127.0.0.1", 50000))

    response = client.post(
        "/ai/transcribe",
        json={
            "audioBase64": "AAAA",
            "sampleRate": 16000,
            "keywords": [],
        },
    )

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "STT_UNAVAILABLE"


def test_wrong_transcribe_sample_rate_is_validated() -> None:
    client = TestClient(app, client=("127.0.0.1", 50000))

    response = client.post(
        "/ai/transcribe",
        json={
            "audioBase64": "AAAA",
            "sampleRate": 8000,
            "keywords": [],
        },
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_llm_assist_base_tier_returns_disabled(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setattr(
        local_llm_adapter,
        "settings",
        replace(settings, ai_tier="base", models_dir=tmp_path),
    )
    client = TestClient(app, client=("127.0.0.1", 50000))

    response = client.post(
        "/ai/llm-assist",
        json={
            "chunk": "A thread is a lightweight unit of execution.",
            "answer": "It runs code.",
            "mode": "followup",
        },
    )

    assert response.status_code == 200
    assert response.json()["data"] == {"text": None, "llm": False}


@pytest.mark.models
def test_synthesize_missing_voice_returns_tts_unavailable(
    monkeypatch,
    tmp_path: Path,
) -> None:
    monkeypatch.setattr(
        tts_engine,
        "settings",
        replace(settings, models_dir=tmp_path),
    )
    client = TestClient(app, client=("127.0.0.1", 50000))

    response = client.post(
        "/ai/synthesize",
        json={"text": "Hello from TalkReady.", "rate": 1.0},
    )

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "TTS_UNAVAILABLE"


def test_tier_switch_updates_health() -> None:
    client = TestClient(app, client=("127.0.0.1", 50000))

    changed = client.post("/ai/tier", json={"tier": "base"})
    health = client.get("/ai/health")

    assert changed.status_code == 200
    assert changed.json()["data"]["tier"] == "base"
    assert health.status_code == 200
    assert health.json()["data"]["requestedTier"] == "base"
    assert health.json()["data"]["activeTier"] == "base"


def test_local_routes_do_not_open_outbound_sockets(monkeypatch) -> None:
    import socket

    def blocked(*args, **kwargs):
        raise AssertionError("Outbound socket connection attempted")

    monkeypatch.setattr(socket, "create_connection", blocked)
    client = TestClient(app, client=("127.0.0.1", 50000))

    assert client.get("/ai/health").status_code == 200
    assert client.post(
        "/ai/parse-notes",
        json={"text": "A process executes program instructions."},
    ).status_code == 200
