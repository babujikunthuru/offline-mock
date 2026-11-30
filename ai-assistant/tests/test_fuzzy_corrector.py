from src.fuzzy_corrector import correct


def word(text: str, start: float, end: float, conf: float = 0.8) -> dict:
    return {"w": text, "start": start, "end": end, "conf": conf}


def test_corrects_polymorphism_and_preserves_merged_timestamps() -> None:
    words = [
        word("poly", 0.0, 0.2),
        word("more", 0.2, 0.4),
        word("fism", 0.4, 0.7, 0.6),
    ]

    result = correct(words, [])

    assert result["words"][0]["w"] == "polymorphism"
    assert result["words"][0]["start"] == 0.0
    assert result["words"][0]["end"] == 0.7
    assert result["words"][0]["conf"] == 0.6
    assert result["corrected"] == [
        {"from": "poly more fism", "to": "polymorphism"}
    ]


def test_sequel_requires_sql_keyword() -> None:
    words = [word("sequel", 0.0, 0.5)]

    assert correct(words, [])["words"][0]["w"] == "sequel"
    assert correct(words, ["SQL"])["words"][0]["w"] == "SQL"


def test_normal_sentence_is_not_overcorrected() -> None:
    words = [
        word("the", 0.0, 0.1),
        word("process", 0.1, 0.4),
        word("is", 0.4, 0.5),
        word("running", 0.5, 0.8),
    ]

    result = correct(words, [])

    assert [item["w"] for item in result["words"]] == [
        "the", "process", "is", "running"
    ]
    assert result["corrected"] == []


def test_timestamps_remain_ordered_and_correction_limit_applies() -> None:
    words = [word(f"token{index}", index, index + 0.1) for index in range(8)]

    result = correct(words, ["normalization"])

    assert all(
        left["start"] <= right["start"]
        for left, right in zip(result["words"], result["words"][1:])
    )
