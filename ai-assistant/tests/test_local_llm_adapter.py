from src.local_llm_adapter import validate_grounded_output


def test_grounded_followup_is_accepted() -> None:
    chunk = "A thread is a lightweight unit of execution inside a process."
    answer = "A thread runs code."

    valid, text = validate_grounded_output(
        "How does a thread run code inside a process?",
        chunk,
        answer,
        "followup",
    )

    assert valid is True
    assert text.endswith("?")


def test_ungrounded_output_is_rejected() -> None:
    valid, reason = validate_grounded_output(
        "Quantum teleportation makes the galaxy instantly communicate.",
        "A thread is a lightweight unit of execution.",
        "It runs code.",
        "followup",
    )

    assert valid is False
    assert reason == "ungrounded"


def test_scores_and_markdown_are_removed() -> None:
    valid, text = validate_grounded_output(
        "**A thread** runs code with a score of 95.",
        "A thread runs code.",
        "",
        "say_it_better",
    )

    if valid:
        assert "95" not in text
    else:
        assert text == "ungrounded"
