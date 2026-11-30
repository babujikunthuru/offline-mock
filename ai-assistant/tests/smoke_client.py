from __future__ import annotations

import base64
import json
import sys
import urllib.error
import urllib.request


BASE_URL = "http://127.0.0.1:8000"


def request(method: str, path: str, payload: dict | None = None) -> tuple[bool, int, str]:
    data = None
    headers = {"Accept": "application/json"}
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(
        BASE_URL + path,
        data=data,
        headers=headers,
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            body = response.read().decode("utf-8")
            return response.status < 400, response.status, body
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8")
        return False, exc.code, body
    except Exception as exc:
        return False, 0, str(exc)


def main() -> int:
    routes = [
        ("health", "GET", "/ai/health", None),
        ("parse text", "POST", "/ai/parse-notes", {
            "text": "# Thread\nA thread is a lightweight unit of execution.",
        }),
        ("similarity", "POST", "/ai/similarity", {
            "answer": "A thread is a small unit of execution.",
            "chunkVector": [0.0] * 384,
        }),
        ("transcribe", "POST", "/ai/transcribe", {
            "audioBase64": base64.b64encode(b"\x00\x00" * 1600).decode("ascii"),
            "sampleRate": 16000,
            "keywords": ["thread"],
        }),
        ("synthesize", "POST", "/ai/synthesize", {
            "text": "Welcome to your interview.",
            "rate": 1.0,
        }),
        ("llm assist", "POST", "/ai/llm-assist", {
            "chunk": "A thread is a lightweight unit of execution.",
            "answer": "It runs code.",
            "mode": "followup",
        }),
        ("import pack", "POST", "/ai/import-pack", {
            "filePath": "missing-pack.zip",
            "sha256": "0" * 64,
            "packType": "model",
        }),
        ("tier", "POST", "/ai/tier", {"tier": "base"}),
    ]

    failures = 0
    for name, method, path, payload in routes:
        passed, status, body = request(method, path, payload)
        print(f"{name:12} {'PASS' if passed else 'FAIL'} HTTP {status}")
        if not passed:
            print(body[:300])
            failures += 1
    print(f"\nSmoke summary: {len(routes) - failures}/{len(routes)} routes passed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
