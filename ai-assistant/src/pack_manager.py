from __future__ import annotations

import hashlib
import json
import logging
import os
import shutil
import tarfile
import tempfile
import zipfile
from pathlib import Path, PurePosixPath

from .config import settings
from .errors import AIServiceError
from . import model_registry


logger = logging.getLogger("ai_assistant")
BLOCK_SIZE = 1024 * 1024
MAX_PACK_BYTES = 500 * 1024 * 1024
MAX_UNPACKED_BYTES = 750 * 1024 * 1024


def _project_root() -> Path:
    return settings.models_dir.parent.resolve()


def _allowed_roots() -> list[Path]:
    import_dir = (_project_root() / "imports").resolve()
    roots = [import_dir]
    configured = os.getenv("IMPORT_ALLOWED_DIRS", "")
    for raw in configured.split(os.pathsep):
        if raw.strip():
            roots.append(Path(raw.strip()).expanduser().resolve())
    return roots


def resolve_import_path(file_path: str) -> Path:
    candidate = Path(file_path).expanduser()
    if not candidate.is_absolute():
        candidate = (_project_root() / candidate).resolve()
    else:
        candidate = candidate.resolve()

    if not any(
        candidate == root or root in candidate.parents
        for root in _allowed_roots()
    ):
        raise AIServiceError(
            "PATH_NOT_ALLOWED",
            "The pack file is outside the allowed import directories.",
            status_code=403,
        )
    if not candidate.is_file():
        raise AIServiceError(
            "PACK_NOT_FOUND",
            "The requested pack file does not exist.",
            status_code=404,
        )
    return candidate


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(BLOCK_SIZE), b""):
            digest.update(block)
    return digest.hexdigest()


def verify_file_sha(path: Path, expected: str) -> str:
    actual = sha256_file(path)
    if actual.lower() != expected.lower():
        raise AIServiceError(
            "CHECKSUM_MISMATCH",
            "The pack checksum does not match.",
            status_code=400,
        )
    return actual


def _safe_relative(member_name: str) -> PurePosixPath:
    member = PurePosixPath(member_name)
    if member.is_absolute() or ".." in member.parts or not member.parts:
        raise AIServiceError(
            "UNSAFE_ARCHIVE",
            "The pack contains an unsafe archive path.",
            status_code=400,
        )
    if member_name.endswith("/"):
        return member
    return member


def _extract_zip(archive: Path, temp_dir: Path) -> list[Path]:
    extracted: list[Path] = []
    total = 0
    with zipfile.ZipFile(archive, "r") as source:
        for member in source.infolist():
            relative = _safe_relative(member.filename)
            unix_mode = (member.external_attr >> 16) & 0xFFFF
            if unix_mode and (unix_mode & 0o170000) == 0o120000:
                raise AIServiceError(
                    "UNSAFE_ARCHIVE",
                    "Symbolic links are not allowed in model packs.",
                    status_code=400,
                )
            if member.is_dir():
                (temp_dir / Path(*relative.parts)).mkdir(parents=True, exist_ok=True)
                continue
            total += member.file_size
            if total > MAX_UNPACKED_BYTES:
                raise AIServiceError(
                    "PACK_TOO_LARGE",
                    "The unpacked pack exceeds the size limit.",
                    status_code=413,
                )
            output = temp_dir / Path(*relative.parts)
            output.parent.mkdir(parents=True, exist_ok=True)
            with source.open(member, "r") as src, output.open("wb") as dst:
                shutil.copyfileobj(src, dst, length=BLOCK_SIZE)
            extracted.append(output)
    return extracted


def _extract_tar(archive: Path, temp_dir: Path) -> list[Path]:
    extracted: list[Path] = []
    total = 0
    with tarfile.open(archive, "r:gz") as source:
        for member in source:
            relative = _safe_relative(member.name)
            if member.issym() or member.islnk():
                raise AIServiceError(
                    "UNSAFE_ARCHIVE",
                    "Symbolic links are not allowed in model packs.",
                    status_code=400,
                )
            if member.isdir():
                (temp_dir / Path(*relative.parts)).mkdir(parents=True, exist_ok=True)
                continue
            if not member.isfile():
                continue
            total += member.size
            if total > MAX_UNPACKED_BYTES:
                raise AIServiceError(
                    "PACK_TOO_LARGE",
                    "The unpacked pack exceeds the size limit.",
                    status_code=413,
                )
            output = temp_dir / Path(*relative.parts)
            output.parent.mkdir(parents=True, exist_ok=True)
            src = source.extractfile(member)
            if src is None:
                continue
            with src, output.open("wb") as dst:
                shutil.copyfileobj(src, dst, length=BLOCK_SIZE)
            extracted.append(output)
    return extracted


def _verify_pack_manifest(temp_dir: Path, extracted: list[Path]) -> list[str]:
    manifest_path = temp_dir / "pack.json"
    if not manifest_path.is_file():
        raise AIServiceError(
            "INVALID_PACK",
            "The archive does not contain pack.json.",
            status_code=400,
        )
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise AIServiceError(
            "INVALID_PACK",
            "pack.json is not valid JSON.",
            status_code=400,
        ) from exc

    files = manifest.get("files")
    if not isinstance(files, list):
        raise AIServiceError(
            "INVALID_PACK",
            "pack.json must contain a files array.",
            status_code=400,
        )

    file_names: list[str] = []
    for item in files:
        if not isinstance(item, dict):
            raise AIServiceError("INVALID_PACK", "Invalid pack file entry.", 400)
        relative = str(item.get("path", "")).replace("\\", "/")
        safe = _safe_relative(relative)
        expected = str(item.get("sha256", ""))
        if not expected or len(expected) != 64:
            raise AIServiceError(
                "INVALID_PACK",
                "Every packed file must include a 64-character sha256.",
                400,
            )
        packed_file = temp_dir / Path(*safe.parts)
        if not packed_file.is_file():
            raise AIServiceError(
                "INVALID_PACK",
                f"Pack file is missing: {relative}",
                400,
            )
        verify_file_sha(packed_file, expected)
        file_names.append(relative)

    if len(extracted) == 0:
        raise AIServiceError("INVALID_PACK", "The pack contains no files.", 400)
    return file_names


def _backup_and_replace(source: Path, destination: Path) -> None:
    backup_root = settings.models_dir / ".backup"
    backup_root.mkdir(parents=True, exist_ok=True)
    if destination.exists():
        backup = backup_root / destination.name
        if backup.exists():
            shutil.rmtree(backup)
        if destination.is_dir():
            shutil.copytree(destination, backup)
        else:
            shutil.copy2(destination, backup)
    destination.parent.mkdir(parents=True, exist_ok=True)
    if source.is_dir():
        if destination.exists():
            shutil.rmtree(destination)
        shutil.copytree(source, destination)
    else:
        shutil.move(str(source), str(destination))


def refresh_model_registry() -> None:
    for name in ("embeddings", "vad", "tts", "stt", "whisper", "llm"):
        try:
            model_registry.unload(name)
        except AIServiceError:
            pass


def install_pack(file_path: str, sha256: str, pack_type: str) -> dict:
    archive = resolve_import_path(file_path)
    if archive.stat().st_size > MAX_PACK_BYTES:
        raise AIServiceError(
            "PACK_TOO_LARGE",
            "The pack exceeds the 500 MB size limit.",
            status_code=413,
        )
    verified_sha = verify_file_sha(archive, sha256)

    suffixes = "".join(archive.suffixes).lower()
    if suffixes.endswith(".tar.gz"):
        extract = _extract_tar
    elif archive.suffix.lower() == ".zip":
        extract = _extract_zip
    else:
        raise AIServiceError(
            "UNSUPPORTED_PACK",
            "Only .zip and .tar.gz packs are supported.",
            status_code=415,
        )

    with tempfile.TemporaryDirectory(prefix="talkready-pack-", dir=str(_project_root())) as temp:
        temp_dir = Path(temp)
        extracted = extract(archive, temp_dir)
        file_names = _verify_pack_manifest(temp_dir, extracted)

        if pack_type == "notes":
            destination = _project_root() / "imports" / "notes-packs"
        elif pack_type == "ai":
            destination = settings.models_dir / "llm"
        else:
            destination = settings.models_dir

        destination.mkdir(parents=True, exist_ok=True)
        for relative in file_names:
            source = temp_dir / PurePosixPath(relative)
            if not source.is_file():
                continue
            target = destination / Path(*PurePosixPath(relative).parts)
            _backup_and_replace(source, target)

        refresh_model_registry()
        logger.info(
            "Installed %s pack %s from %s",
            pack_type,
            archive.name,
            archive,
        )

    return {
        "installed": True,
        "packType": pack_type,
        "files": file_names,
        "sha256": verified_sha,
    }
