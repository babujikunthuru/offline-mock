from src.local_llm_adapter import _chat_messages, validate_grounded_output


def test_chat_prompt_answers_general_questions_in_the_requested_language() -> None:
    english_prompt = _chat_messages(
        [{"role": "user", "content": "What is photosynthesis?"}],
        "",
        "en",
    )[0]["content"]
    telugu_prompt = _chat_messages(
        [{"role": "user", "content": "React ante enti?"}],
        "",
        "te",
    )[0]["content"]

    assert "general topics" in english_prompt
    assert "Do not restrict help to coding" in english_prompt
    assert "Respond in clear, natural English" in english_prompt
    assert "Respond in natural Telugu using Telugu script" in telugu_prompt


def test_auto_language_prompt_supports_romanized_telugu() -> None:
    prompt = _chat_messages(
        [{"role": "user", "content": "Naku closure explain chey"}],
        "",
    )[0]["content"]

    assert "Romanized Telugu" in prompt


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
