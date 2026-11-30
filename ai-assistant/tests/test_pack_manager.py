import hashlib
import json
import zipfile
from pathlib import Path
from dataclasses import replace

import pytest

from src import pack_manager
from src.errors import AIServiceError
from src.config import settings


def test_wrong_checksum_installs_nothing(tmp_path: Path, monkeypatch) -> None:
    import_dir = tmp_path / "imports"
    import_dir.mkdir()
    archive = import_dir / "pack.zip"
    with zipfile.ZipFile(archive, "w") as output:
        output.writestr("pack.json", "{}")

    monkeypatch.setattr(
        pack_manager,
        "settings",
        replace(settings, models_dir=tmp_path / "models"),
    )

    with pytest.raises(AIServiceError) as exc:
        pack_manager.install_pack(
            str(archive),
            "0" * 64,
            "model",
        )

    assert exc.value.code == "CHECKSUM_MISMATCH"
    assert not (tmp_path / "models").exists()


def test_zip_slip_is_rejected(tmp_path: Path, monkeypatch) -> None:
    import_dir = tmp_path / "imports"
    import_dir.mkdir()
    archive = import_dir / "evil.zip"
    with zipfile.ZipFile(archive, "w") as output:
        output.writestr("pack.json", "{}")
        output.writestr("../evil.txt", "evil")

    monkeypatch.setattr(
        pack_manager,
        "settings",
        replace(settings, models_dir=tmp_path / "models"),
    )

    sha = hashlib.sha256(archive.read_bytes()).hexdigest()
    with pytest.raises(AIServiceError) as exc:
        pack_manager.install_pack(str(archive), sha, "model")

    assert exc.value.code == "UNSAFE_ARCHIVE"


def test_valid_pack_is_installed(tmp_path: Path, monkeypatch) -> None:
    import_dir = tmp_path / "imports"
    import_dir.mkdir()
    archive = import_dir / "valid.zip"
    payload = b"small model data"
    manifest = {
        "name": "test-pack",
        "version": "1",
        "type": "model",
        "files": [{
            "path": "stt/test.onnx",
            "sha256": hashlib.sha256(payload).hexdigest(),
        }],
    }
    with zipfile.ZipFile(archive, "w") as output:
        output.writestr("pack.json", json.dumps(manifest))
        output.writestr("stt/test.onnx", payload)

    monkeypatch.setattr(
        pack_manager,
        "settings",
        replace(settings, models_dir=tmp_path / "models"),
    )
    sha = hashlib.sha256(archive.read_bytes()).hexdigest()

    result = pack_manager.install_pack(str(archive), sha, "model")

    assert result["installed"] is True
    assert result["files"] == ["stt/test.onnx"]
    assert (tmp_path / "models" / "stt" / "test.onnx").read_bytes() == payload
