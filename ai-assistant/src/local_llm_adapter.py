from __future__ import annotations

import concurrent.futures
import os
import re
from threading import RLock

from .config import settings
from .errors import AIServiceError
from .model_registry import load, register_model, unload


GROUNDING_PROMPT = (
    "Generate one short follow-up question or 'Say it better' rewrite using ONLY "
    "facts from the provided note chunk. If the chunk does not contain the "
    "information, say nothing extra. Do not add outside knowledge. Keep it under "
    "60 words. Do not give a score."
)

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "because", "been", "but", "by",
    "for", "from", "how", "does", "do", "did", "if", "in", "is", "it", "of", "on", "or", "that",
    "the", "their", "this", "to", "with", "was", "were", "what", "which",
}


def strip_markdown(text: str) -> str:
    text = re.sub(r"```.*?```", " ", text, flags=re.DOTALL)
    text = re.sub(r"[*_`>#{}\[\]()]", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def validate_grounded_output(
    text: str,
    chunk: str,
    answer: str,
    mode: str,
) -> tuple[bool, str]:
    text = strip_markdown(text)
    text = re.sub(r"\b\d+(?:\.\d+)?%?\b", "", text)
    text = re.sub(r"\s+", " ", text).strip()

    if not text:
        return False, "ungrounded"
    if len(text.split()) > 60:
        return False, "ungrounded"

    source_words = set(
        re.findall(r"[a-z0-9+#.-]+", f"{chunk} {answer}".lower())
    )
    source_roots = {
        re.sub(r"(?:s|es|ed|ing)$", "", word)
        for word in source_words
        if len(word) > 3
    }
    content_words = [
        word for word in re.findall(r"[a-z0-9+#.-]+", text.lower())
        if word not in STOPWORDS and len(word) > 2
    ]
    if content_words:
        ungrounded = sum(
            word not in source_words
            and re.sub(r"(?:s|es|ed|ing)$", "", word) not in source_roots
            for word in content_words
        )
        if ungrounded / len(content_words) > 0.40:
            return False, "ungrounded"

    if mode == "followup" and not text.rstrip().endswith("?"):
        return False, "ungrounded"
    if mode == "say_it_better":
        sentence_count = len([part for part in re.split(r"[.!?]+", text) if part.strip()])
        if sentence_count < 3 or sentence_count > 5:
            return False, "ungrounded"
    return True, text


class LocalLlmAdapter:
    def __init__(self, model: object) -> None:
        self.model = model
        self._lock = RLock()

    def generate(self, chunk: str, answer: str, mode: str, missed_keywords: list[str]) -> str:
        if mode == "followup":
            instruction = (
                "Ask one short spoken-style follow-up question that uses the note "
                "chunk and student answer. End with a question mark."
            )
        else:
            instruction = (
                "Write a 3-5 sentence improved spoken answer using only note chunk "
                "facts. Include these terms when they are in the chunk: "
                f"{', '.join(missed_keywords)}."
            )

        messages = [
            {"role": "system", "content": GROUNDING_PROMPT},
            {
                "role": "user",
                "content": (
                    f"{instruction}\n\nNote chunk:\n{chunk}\n\n"
                    f"Student answer:\n{answer}"
                ),
            },
        ]

        with self._lock:
            response = self.model.create_chat_completion(
                messages=messages,
                max_tokens=180,
                temperature=0.2,
                stop=["\n\n"],
            )
        choices = response.get("choices", [])
        if not choices:
            return ""
        message = choices[0].get("message", {})
        return str(message.get("content", "")).strip()


def load_llm_model() -> LocalLlmAdapter:
    if settings.ai_tier not in {"standard", "high"}:
        raise AIServiceError(
            "LLM_NOT_ACTIVE",
            "The local LLM is not active for this tier.",
            status_code=200,
        )

    model_dir = settings.models_dir / "llm"
    gguf_files = sorted(model_dir.glob("*q4*.gguf"))
    if not gguf_files:
        raise AIServiceError(
            "MODEL_MISSING",
            "No local GGUF LLM is installed.",
            status_code=503,
        )

    try:
        from llama_cpp import Llama
    except (ImportError, ModuleNotFoundError) as exc:
        raise AIServiceError(
            "MODEL_UNAVAILABLE",
            "llama-cpp-python is not available.",
            status_code=503,
        ) from exc

    model = Llama(
        model_path=str(gguf_files[0]),
        n_ctx=2048,
        n_threads=min(4, max(1, os.cpu_count() or 1)),
        n_gpu_layers=0,
        verbose=False,
    )
    return LocalLlmAdapter(model)


def assist(
    chunk: str,
    answer: str,
    mode: str,
    missed_keywords: list[str] | None = None,
    timeout_seconds: float = 20.0,
) -> dict:
    if settings.ai_tier == "base":
        return {"text": None, "llm": False}

    try:
        adapter = load("llm")
    except AIServiceError as exc:
        if exc.code in {"LLM_NOT_ACTIVE", "MODEL_MISSING", "MODEL_UNAVAILABLE"}:
            return {"text": None, "llm": False}
        raise

    try:
        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as executor:
            future = executor.submit(
                adapter.generate,
                chunk,
                answer,
                mode,
                missed_keywords or [],
            )
            raw_text = future.result(timeout=timeout_seconds)
    except concurrent.futures.TimeoutError:
        return {"text": None, "llm": True}

    valid, value = validate_grounded_output(raw_text, chunk, answer, mode)
    if not valid:
        return {"text": None, "llm": True}
    return {"text": value, "llm": True}


def unload_llm() -> None:
    unload("llm")


register_model("llm", load_llm_model)
