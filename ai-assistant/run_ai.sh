#!/usr/bin/env sh
set -eu

ROOT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PYTHON="$ROOT_DIR/.venv/bin/python"

if [ ! -x "$PYTHON" ]; then
    echo "Virtual environment not found. Run: python3 -m venv .venv" >&2
    exit 1
fi

cd "$ROOT_DIR"
exec "$PYTHON" -m uvicorn src.app:app --host 127.0.0.1 --port 8000
