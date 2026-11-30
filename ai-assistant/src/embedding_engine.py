from __future__ import annotations

import hashlib
from collections import OrderedDict
from threading import Lock
from typing import TYPE_CHECKING, Mapping, Protocol, Sequence

from .config import settings
from .errors import AIServiceError
from .model_registry import load, register_model

if TYPE_CHECKING:
    import numpy as np


EMBEDDING_DIMENSION = 384
MAX_SEQUENCE_LENGTH = 256
BATCH_SIZE = 16
CACHE_SIZE = 256


class _Encoding(Protocol):
    ids: list[int]
    attention_mask: list[int]
    type_ids: list[int]


class _Tokenizer(Protocol):
    def encode_batch(self, inputs: list[str]) -> Sequence[_Encoding]: ...


class _ModelInput(Protocol):
    name: str


class _InferenceSession(Protocol):
    def get_inputs(self) -> Sequence[_ModelInput]: ...

    def run(
        self,
        output_names: Sequence[str] | None,
        input_feed: Mapping[str, object],
    ) -> Sequence[object]: ...


class EmbeddingEngine:
    def __init__(
        self,
        session: _InferenceSession,
        tokenizer: _Tokenizer,
        input_names: set[str],
    ) -> None:
        self._session = session
        self._tokenizer = tokenizer
        self._input_names = input_names
        self._cache: OrderedDict[str, tuple[str, np.ndarray]] = OrderedDict()
        self._cache_lock = Lock()

    def embed(self, texts: list[str]) -> np.ndarray:
        import numpy as np

        if not texts:
            return np.empty((0, EMBEDDING_DIMENSION), dtype=np.float32)

        unique_misses: dict[tuple[str, str], None] = {}
        results: list[np.ndarray | None] = [None] * len(texts)
        keys: list[tuple[str, str]] = []
        for index, text in enumerate(texts):
            digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
            key = (digest, text)
            keys.append(key)
            with self._cache_lock:
                cached = self._cache.get(digest)
                if cached is not None and cached[0] == text:
                    self._cache.move_to_end(digest)
                    results[index] = cached[1].copy()
                else:
                    unique_misses[key] = None

        computed: dict[tuple[str, str], np.ndarray] = {}
        missed_items = list(unique_misses)
        for offset in range(0, len(missed_items), BATCH_SIZE):
            batch = missed_items[offset : offset + BATCH_SIZE]
            vectors = self._infer_batch([text for _, text in batch])
            with self._cache_lock:
                for key, vector in zip(batch, vectors, strict=True):
                    digest, text = key
                    stored = vector.astype(np.float32, copy=True)
                    self._cache[digest] = (text, stored)
                    self._cache.move_to_end(digest)
                    while len(self._cache) > CACHE_SIZE:
                        self._cache.popitem(last=False)
                    computed[key] = stored

        for index, key in enumerate(keys):
            if results[index] is None:
                results[index] = computed[key].copy()

        completed: list[np.ndarray] = []
        for result in results:
            if result is None:
                raise RuntimeError("Embedding batch did not produce every requested vector.")
            completed.append(result)
        return np.stack(completed).astype(np.float32, copy=False)

    def _infer_batch(self, texts: list[str]) -> np.ndarray:
        import numpy as np

        encodings = self._tokenizer.encode_batch(texts)
        input_ids = np.asarray([encoding.ids for encoding in encodings], dtype=np.int64)
        attention_mask = np.asarray(
            [encoding.attention_mask for encoding in encodings],
            dtype=np.int64,
        )
        inputs: dict[str, np.ndarray] = {
            "input_ids": input_ids,
            "attention_mask": attention_mask,
        }
        if "token_type_ids" in self._input_names:
            inputs["token_type_ids"] = np.asarray(
                [encoding.type_ids for encoding in encodings],
                dtype=np.int64,
            )

        outputs = self._session.run(None, inputs)
        hidden_states = np.asarray(outputs[0], dtype=np.float32)
        if hidden_states.ndim != 3 or hidden_states.shape[0] != len(texts):
            raise AIServiceError(
                "MODEL_OUTPUT_INVALID",
                "The embedding model returned an invalid output shape.",
                status_code=503,
            )
        if hidden_states.shape[2] != EMBEDDING_DIMENSION:
            raise AIServiceError(
                "MODEL_OUTPUT_INVALID",
                "The embedding model returned an unexpected embedding dimension.",
                status_code=503,
            )

        mask = attention_mask.astype(np.float32, copy=False)[..., np.newaxis]
        token_counts = np.clip(mask.sum(axis=1), a_min=1.0, a_max=None)
        pooled = (hidden_states * mask).sum(axis=1) / token_counts
        norms = np.linalg.norm(pooled, axis=1, keepdims=True)
        norms = np.where(norms > 0.0, norms, 1.0)
        return (pooled / norms).astype(np.float32, copy=False)


def load_embedding_model() -> EmbeddingEngine:
    model_path = settings.models_dir / "embeddings" / "all-MiniLM-L6-v2.onnx"
    tokenizer_path = settings.models_dir / "embeddings" / "tokenizer.json"
    if not model_path.is_file() or not tokenizer_path.is_file():
        raise AIServiceError(
            "MODEL_MISSING",
            "The embedding model or tokenizer is not installed.",
            status_code=503,
        )

    import onnxruntime as ort
    from tokenizers import Tokenizer

    tokenizer = Tokenizer.from_file(str(tokenizer_path))
    pad_token = "[PAD]"
    pad_id = tokenizer.token_to_id(pad_token)
    if pad_id is None:
        raise AIServiceError(
            "MODEL_INVALID",
            "The embedding tokenizer is missing its padding token.",
            status_code=503,
        )
    tokenizer.enable_truncation(max_length=MAX_SEQUENCE_LENGTH)
    tokenizer.enable_padding(pad_id=pad_id, pad_token=pad_token)

    session = ort.InferenceSession(
        str(model_path),
        providers=["CPUExecutionProvider"],
    )
    input_names = {model_input.name for model_input in session.get_inputs()}
    if not {"input_ids", "attention_mask"}.issubset(input_names):
        raise AIServiceError(
            "MODEL_INVALID",
            "The embedding model has an unsupported input signature.",
            status_code=503,
        )
    return EmbeddingEngine(session, tokenizer, input_names)


def embed(texts: list[str]) -> np.ndarray:
    engine = load("embeddings")
    return engine.embed(texts)


def cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    import numpy as np

    left = np.asarray(a, dtype=np.float64).reshape(-1)
    right = np.asarray(b, dtype=np.float64).reshape(-1)
    if left.shape != right.shape:
        raise ValueError("Vectors must have the same dimensions.")
    if left.size == 0:
        return 0.0
    if not np.isfinite(left).all() or not np.isfinite(right).all():
        raise ValueError("Vectors must contain only finite values.")

    left_scale = float(np.max(np.abs(left)))
    right_scale = float(np.max(np.abs(right)))
    if left_scale == 0.0 or right_scale == 0.0:
        return 0.0
    left_normalized = left / left_scale
    right_normalized = right / right_scale
    denominator = float(np.linalg.norm(left_normalized) * np.linalg.norm(right_normalized))
    score = float(np.dot(left_normalized, right_normalized) / denominator)
    return min(1.0, max(0.0, score))


register_model("embeddings", load_embedding_model)
