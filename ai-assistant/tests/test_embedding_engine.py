from typing import Mapping, Sequence

import numpy as np

from src.embedding_engine import EmbeddingEngine, cosine_similarity


class _Encoding:
    ids = [101, 102]
    attention_mask = [1, 1]
    type_ids = [0, 0]


class _Tokenizer:
    def __init__(self) -> None:
        self.batch_sizes: list[int] = []

    def encode_batch(self, texts: list[str]) -> list[_Encoding]:
        self.batch_sizes.append(len(texts))
        return [_Encoding() for _ in texts]


class _Session:
    def run(
        self,
        output_names: Sequence[str] | None,
        input_feed: Mapping[str, np.ndarray],
    ) -> list[np.ndarray]:
        batch, sequence = input_feed["input_ids"].shape
        hidden = np.ones((batch, sequence, 384), dtype=np.float32)
        return [hidden]


def test_cosine_similarity_clamps_to_zero_and_one() -> None:
    assert cosine_similarity([1.0, 0.0], [-1.0, 0.0]) == 0.0
    assert cosine_similarity([1.0, 0.0], [1.0, 0.0]) == 1.0


def test_cosine_similarity_returns_zero_for_zero_vector() -> None:
    assert cosine_similarity([0.0, 0.0], [1.0, 0.0]) == 0.0


def test_cosine_similarity_handles_large_finite_values() -> None:
    assert cosine_similarity([1e300, 0.0], [1e300, 0.0]) == 1.0


def test_embeddings_batch_at_sixteen_and_cache_256_texts() -> None:
    tokenizer = _Tokenizer()
    engine = EmbeddingEngine(
        _Session(),
        tokenizer,
        {"input_ids", "attention_mask"},
    )
    texts = [f"answer {index}" for index in range(33)]

    vectors = engine.embed(texts)

    assert vectors.shape == (33, 384)
    assert vectors.dtype == np.float32
    assert np.allclose(np.linalg.norm(vectors, axis=1), 1.0)
    assert tokenizer.batch_sizes == [16, 16, 1]

    engine.embed([texts[0]])
    assert tokenizer.batch_sizes == [16, 16, 1]

    engine.embed([f"new answer {index}" for index in range(300)])
    prior_calls = len(tokenizer.batch_sizes)
    engine.embed([texts[0]])
    assert len(tokenizer.batch_sizes) == prior_calls + 1
    assert len(engine._cache) == 256
