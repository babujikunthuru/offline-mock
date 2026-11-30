from __future__ import annotations

import base64
import binascii
import math
import re
from collections import Counter
from pathlib import Path

from pypdf import PdfReader

from .config import settings
from .embedding_engine import embed
from .errors import AIServiceError


STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "because", "been", "but", "by",
    "can", "did", "do", "does", "for", "from", "had", "has", "have", "he", "her",
    "his", "how", "i", "if", "in", "into", "is", "it", "its", "may", "more",
    "of", "on", "or", "our", "she", "should", "so", "that", "the", "their",
    "them", "then", "there", "these", "they", "this", "to", "too", "up", "use",
    "used", "using", "was", "we", "were", "what", "when", "where", "which",
    "who", "will", "with", "would", "you", "your",
}

HEADING_RE = re.compile(r"(?m)^#{1,3}\s+(.+?)\s*$")
SENTENCE_RE = re.compile(r"(?s).*?[.!?](?:\s+|$)|.+$")
DEFINITION_RE = re.compile(
    r"\b([A-Za-z][A-Za-z0-9+#./ -]{0,80}?)\s+"
    r"(?:is\s+(?:a|an|the)\b|refers\s+to\b|means\b|is\s+defined\s+as\b)"
    r"\s*(.{5,180})",
    re.IGNORECASE,
)


def decode_text_file(file_base64: str, filename: str) -> str:
    try:
        payload = base64.b64decode(file_base64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise AIServiceError("INVALID_BASE64", "fileBase64 is not valid base64.", 400) from exc

    max_bytes = settings.max_upload_mb * 1024 * 1024
    if len(payload) > max_bytes:
        raise AIServiceError(
            "UPLOAD_TOO_LARGE",
            f"The uploaded file exceeds the {settings.max_upload_mb} MB limit.",
            413,
        )

    suffix = Path(filename).suffix.lower()
    if suffix not in {".md", ".txt", ".pdf"}:
        raise AIServiceError(
            "UNSUPPORTED_FILE",
            "Only .md, .txt, and .pdf files are supported.",
            415,
        )
    if suffix == ".pdf":
        import io

        try:
            reader = PdfReader(io.BytesIO(payload))
            text = "\n".join((page.extract_text() or "") for page in reader.pages)
        except Exception as exc:
            raise AIServiceError(
                "INVALID_DOCUMENT",
                "The PDF could not be read.",
                400,
            ) from exc
    else:
        text = None
        for encoding in ("utf-8-sig", "utf-16", "cp1252", "latin-1"):
            try:
                text = payload.decode(encoding)
                break
            except UnicodeDecodeError:
                continue
        if text is None:
            raise AIServiceError("INVALID_TEXT_ENCODING", "The text file encoding is unsupported.", 400)

    if not text or not text.strip():
        raise AIServiceError(
            "EMPTY_DOCUMENT",
            "The document contains no extractable text.",
            422,
        )
    return text.strip()


def _sentences(text: str) -> list[str]:
    text = re.sub(r"[ \t]+", " ", text).strip()
    found = SENTENCE_RE.findall(text)
    return [sentence.strip() for sentence in found if sentence.strip()]


def _word_count(text: str) -> int:
    return len(re.findall(r"\b[\w'-]+\b", text, flags=re.UNICODE))


def generate_topic(text: str) -> str:
    sentence = _sentences(text)[0] if _sentences(text) else text
    words = re.findall(r"[A-Za-z0-9][A-Za-z0-9_-]*", sentence)
    title = " ".join(words[:8]).strip()
    return title or "General"


def split_sections(text: str) -> list[tuple[str, str]]:
    matches = list(HEADING_RE.finditer(text))
    if not matches:
        return [(generate_topic(text), text)]

    sections: list[tuple[str, str]] = []
    for index, match in enumerate(matches):
        start = match.end()
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        body = text[start:end].strip()
        if body:
            sections.append((match.group(1).strip(), body))

    if not sections:
        return [(generate_topic(text), text)]
    return sections


def split_section(topic: str, text: str) -> list[tuple[str, str]]:
    sentences = _sentences(text)
    if not sentences:
        return [(topic, text.strip())] if text.strip() else []

    chunks: list[str] = []
    current: list[str] = []
    current_count = 0
    for sentence in sentences:
        sentence_count = _word_count(sentence)
        if current and current_count + sentence_count > 200:
            chunks.append(" ".join(current).strip())
            current = [sentence]
            current_count = sentence_count
        else:
            current.append(sentence)
            current_count += sentence_count

    if current:
        chunks.append(" ".join(current).strip())

    # Merge every short remainder (including a heading's small final section)
    # into the preceding chunk instead of cutting in the middle of a sentence.
    merged: list[str] = []
    for chunk in chunks:
        count = _word_count(chunk)
        if count < 80 and merged:
            merged[-1] = f"{merged[-1]} {chunk}".strip()
        else:
            merged.append(chunk)

    # If a single section has fewer than 80 words, preserve it as the topic chunk.
    return [(topic, chunk) for chunk in merged if chunk.strip()]


def chunk_text(text: str) -> list[tuple[str, str]]:
    chunks: list[tuple[str, str]] = []
    for topic, section in split_sections(text):
        chunks.extend(split_section(topic, section))

    return chunks


def _rake_terms(text: str) -> list[str]:
    phrase_parts = re.split(
        r"[,;:.!?()/\[\]{}\"'\n]|\b(?:"
        + "|".join(sorted(STOPWORDS, key=len, reverse=True))
        + r")\b",
        text.lower(),
    )
    candidates: list[str] = []
    word_frequency: Counter[str] = Counter()
    word_degree: Counter[str] = Counter()
    for part in phrase_parts:
        words = re.findall(r"[a-z][a-z0-9+#.-]*", part)
        words = [word for word in words if word not in STOPWORDS and len(word) > 1]
        if not words:
            continue
        for word in words:
            word_frequency[word] += 1
            word_degree[word] += len(words) - 1

    for part in phrase_parts:
        words = re.findall(r"[a-z][a-z0-9+#.-]*", part)
        words = [word for word in words if word not in STOPWORDS and len(word) > 1]
        if words:
            candidates.append(" ".join(words))
        else:
            continue

    scores: dict[str, float] = {}
    for candidate in candidates:
        words = candidate.split()
        scores[candidate] = sum(
            (word_degree[word] + word_frequency[word]) / max(word_frequency[word], 1)
            for word in words
        )
    return list(dict.fromkeys(sorted(scores, key=scores.get, reverse=True)))


def extract_keywords(all_chunks: list[tuple[str, str]], chunk_text: str) -> list[str]:
    chunk_terms = re.findall(r"[a-z][a-z0-9+#.-]*", chunk_text.lower())
    chunk_frequency = Counter(
        term for term in chunk_terms
        if term not in STOPWORDS and len(term) > 1
    )

    document_frequency: Counter[str] = Counter()
    for _, text in all_chunks:
        terms = {
            term for term in re.findall(r"[a-z][a-z0-9+#.-]*", text.lower())
            if term not in STOPWORDS and len(term) > 1
        }
        document_frequency.update(terms)

    document_count = max(len(all_chunks), 1)
    tfidf: dict[str, float] = {}
    for term, frequency in chunk_frequency.items():
        idf = math.log((document_count + 1) / (document_frequency[term] + 1)) + 1.0
        tfidf[term] = frequency * idf

    rake = _rake_terms(chunk_text)
    selected: list[str] = []
    for phrase in rake:
        if len(selected) >= 8:
            break
        for term in phrase.split():
            if term not in selected:
                selected.append(term)

    for term in sorted(tfidf, key=tfidf.get, reverse=True):
        if term not in selected:
            selected.append(term)
        if len(selected) >= 8:
            break

    return [term.lower() for term in selected[:8]]


def extract_definitions(text: str) -> list[dict[str, str]]:
    definitions: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for match in DEFINITION_RE.finditer(text):
        term = re.sub(r"\s+", " ", match.group(1)).strip(" .,-")
        term = re.sub(r"^(?:a|an|the)\s+", "", term, flags=re.IGNORECASE)
        definition = re.sub(r"\s+", " ", match.group(2)).strip(" .")
        if not term or not definition:
            continue
        key = (term.lower(), definition.lower())
        if key not in seen:
            seen.add(key)
            definitions.append({"term": term, "definition": definition})
    return definitions


def parse(text: str, title: str | None = None) -> dict:
    chunks = chunk_text(text)
    if not chunks:
        raise AIServiceError(
            "EMPTY_DOCUMENT",
            "The document contains no usable text.",
            422,
        )

    topics = list(dict.fromkeys(topic for topic, _ in chunks))
    vectors: list[list[float]] = [[] for _ in chunks]
    try:
        imported_embeddings = embed([chunk_text for _, chunk_text in chunks])
        for index, vector in enumerate(imported_embeddings):
            vectors[index] = [float(value) for value in vector.tolist()]
    except AIServiceError as exc:
        if exc.code != "MODEL_MISSING":
            raise
    except Exception:
        vectors = [[] for _ in chunks]

    parsed_chunks: list[dict] = []
    for index, (topic, chunk) in enumerate(chunks):
        lower = chunk.lower()
        has_example = bool(
            re.search(r"\bfor example\b|\be\.g\.\b|\bsuch as\b|\bfor instance\b", lower)
            or "```" in chunk
        )
        definitions = extract_definitions(chunk)
        parsed_chunks.append(
            {
                "topic": topic,
                "text": chunk,
                "wordCount": _word_count(chunk),
                "keywords": extract_keywords(chunks, chunk),
                "hasDefinition": bool(definitions),
                "hasExample": has_example,
                "definitions": definitions,
                "embedding": vectors[index],
            }
        )

    if title:
        topics = [title, *[topic for topic in topics if topic != title]]
    return {"topics": topics, "chunks": parsed_chunks}
