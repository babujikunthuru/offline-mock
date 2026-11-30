from src.nlp_parser import (
    chunk_text,
    extract_definitions,
    extract_keywords,
)


def test_markdown_headings_create_topics_and_sentence_chunks() -> None:
    text = "\n".join(
        f"# Heading {index}\n"
        + (
            f"This section explains a useful computer science concept for topic number {index}. "
            f"It provides several details about the purpose, structure, implementation, and behavior "
            f"of the concept in practical systems. The explanation continues with clear rules, "
            f"common constraints, typical examples, and useful comparisons for understanding. "
            f"For example, developers can examine the behavior in a small system and verify the result. "
            f"This additional explanation ensures that the section has enough meaningful text for "
            f"a focused chunk while keeping the complete discussion under a normal reading limit."
        )
        for index in range(1, 7)
    )

    chunks = chunk_text(text)

    assert len({topic for topic, _ in chunks}) >= 6
    assert all(
        len(chunk.split()) >= 80 or len(chunks) == 1
        for _, chunk in chunks
    )


def test_definition_and_keyword_extraction() -> None:
    text = (
        "A thread is a lightweight unit of execution that runs inside a process."
    )

    definitions = extract_definitions(text)
    keywords = extract_keywords([("Threads", text)], text)

    assert definitions
    assert definitions[0]["term"].lower() == "thread"
    assert "thread" in keywords
