from __future__ import annotations

import re
from typing import Iterable

from rapidfuzz.fuzz import ratio


BUILTIN_TERMS = (
    "SQL", "JSON", "API", "OOP", "JVM", "DBMS", "CPU", "RAM", "HTTP",
    "Python", "Java", "polymorphism", "inheritance", "encapsulation",
    "deadlock", "semaphore", "normalization", "database", "thread",
    "process", "algorithm", "interface", "abstraction", "recursion",
)

STOPLIST = {
    "the", "is", "a", "an", "of", "to", "and", "or", "for", "in", "on",
    "with", "at", "be", "as", "like", "have", "has", "was", "were",
    "it", "this", "that", "i", "we", "you", "he", "she", "they",
}

KEYWORD_ONLY_TERMS = {"SQL", "JSON", "API", "OOP", "JVM", "DBMS", "CPU", "RAM", "HTTP"}

TERM_ALIASES = {
    "SQL": ("sequel",),
    "JSON": ("jay son", "jason"),
    "OOP": ("oh oh p", "oop"),
    "API": ("a p i", "ay pee eye"),
}


def _canonicalize(term: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9+#.-]+", " ", term.strip()).strip()
    lower = cleaned.lower()
    if lower in {value.lower() for value in KEYWORD_ONLY_TERMS}:
        return lower.upper()
    for builtin in BUILTIN_TERMS:
        if builtin.lower() == lower:
            return builtin
    return cleaned


def _compact(text: str) -> str:
    return re.sub(r"[^a-z0-9+#]", "", text.lower())


def _phonetic(text: str) -> str:
    text = re.sub(r"[^a-z]", "", text.lower())
    if not text:
        return ""

    replacements = (
        ("sch", "sk"), ("kn", "n"), ("gn", "n"), ("ph", "f"),
        ("sh", "x"), ("ch", "x"), ("th", "0"), ("dg", "j"),
        ("ck", "k"), ("qu", "kw"),
    )
    for source, target in replacements:
        text = text.replace(source, target)

    first = text[0].upper()
    rest = text[1:]
    rest = re.sub(r"[aeiouhw]", "", rest)
    rest = re.sub(r"([bfpv])", "1", rest)
    rest = re.sub(r"[cgjkxq]", "2", rest)
    rest = re.sub(r"[dt]", "3", rest)
    rest = re.sub(r"[l]", "4", rest)
    rest = re.sub(r"[mn]", "5", rest)
    rest = re.sub(r"[r]", "6", rest)
    return first + rest


def _word_value(word: object) -> str:
    if isinstance(word, dict):
        return str(word.get("w", ""))
    return str(getattr(word, "w", word))


def _timestamp(word: object, key: str, default: float) -> float:
    if isinstance(word, dict):
        value = word.get(key, default)
    else:
        value = getattr(word, key, default)
    try:
        return float(value)
    except (TypeError, ValueError):
        return default


def _confidence(word: object) -> float:
    if isinstance(word, dict):
        value = word.get("conf", 0.8)
    else:
        value = getattr(word, "conf", 0.8)
    try:
        return max(0.0, min(1.0, float(value)))
    except (TypeError, ValueError):
        return 0.8


def build_dictionary(keywords: Iterable[str]) -> list[tuple[str, str]]:
    active: dict[str, str] = {}
    active_canonicals: set[str] = set()
    for term in keywords:
        canonical = _canonicalize(term)
        compact = _compact(canonical)
        if compact:
            active[compact] = canonical
            active_canonicals.add(canonical.lower())

    for term in BUILTIN_TERMS:
        canonical = term
        compact = _compact(canonical)
        if canonical.lower() in {value.lower() for value in KEYWORD_ONLY_TERMS}:
            continue
        if compact not in active:
            active[compact] = canonical
    return list(active.values())[:500]


def correct(words: list[object], keywords: list[str]) -> dict:
    if not words:
        return {"words": [], "corrected": []}

    active_values = [str(keyword).strip() for keyword in keywords if str(keyword).strip()]
    dictionary = build_dictionary(active_values)
    exact_terms = {_compact(term) for term in active_values}
    correction_limit = max(1, int(len(words) * 0.25))
    corrections: list[dict] = []
    result: list[dict] = []
    consumed = False
    index = 0

    while index < len(words):
        if len(corrections) >= correction_limit:
            result.extend(
                {
                    "w": _word_value(word),
                    "start": _timestamp(word, "start", 0.0),
                    "end": _timestamp(word, "end", 0.0),
                    "conf": _confidence(word),
                }
                if isinstance(word, dict)
                else {
                    "w": _word_value(word),
                    "start": _timestamp(word, "start", 0.0),
                    "end": _timestamp(word, "end", 0.0),
                    "conf": _confidence(word),
                }
                for word in words[index:]
            )
            break

        matched: tuple[str, str, int] | None = None
        for window_size in range(min(4, len(words) - index), 0, -1):
            window_words = [_word_value(word) for word in words[index:index + window_size]]
            original = " ".join(window_words).strip()
            original_compact = _compact(original)
            if any(token.lower().strip() in STOPLIST for token in window_words):
                continue
            if original_compact in exact_terms:
                continue

            original_key = _phonetic(original)
            best: tuple[str, str, float] | None = None
            for canonical in dictionary:
                canonical_compact = _compact(canonical)
                if not canonical_compact:
                    continue

                threshold = 80.0 if len(canonical_compact) >= 10 else 85.0
                score = float(ratio(original_compact, canonical_compact))
                for alias in TERM_ALIASES.get(canonical.upper(), ()):
                    alias_score = float(ratio(original_compact, _compact(alias)))
                    score = max(score, alias_score)
                phonetic_match = bool(original_key and original_key == _phonetic(canonical))
                if score < threshold and not phonetic_match:
                    continue
                if len(canonical_compact) == 1:
                    continue

                if best is None or score > best[2]:
                    best = (canonical, canonical_compact, score)

            if best is not None:
                canonical, canonical_compact, score = best
                # Require a distinct improvement over the original and prevent stopword rewrites.
                if canonical_compact != original_compact:
                    matched = (original, canonical, window_size)
                    break

        if matched is None:
            word = words[index]
            result.append({
                "w": _word_value(word),
                "start": _timestamp(word, "start", 0.0),
                "end": _timestamp(word, "end", 0.0),
                "conf": _confidence(word),
            })
            index += 1
            continue

        original, canonical, window_size = matched
        merged_words = words[index:index + window_size]
        start = min(_timestamp(word, "start", 0.0) for word in merged_words)
        end = max(_timestamp(word, "end", start) for word in merged_words)
        confidence = min(_confidence(word) for word in merged_words)
        result.append({
            "w": canonical,
            "start": round(start, 3),
            "end": round(end, 3),
            "conf": round(confidence, 3),
        })
        corrections.append({"from": original, "to": canonical})
        index += window_size
        consumed = True

    return {"words": result, "corrected": corrections}
