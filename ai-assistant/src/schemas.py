from __future__ import annotations

from typing import Any, Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, Field, FiniteFloat, model_validator


T = TypeVar("T")


class SuccessEnvelope(BaseModel, Generic[T]):
    success: Literal[True] = True
    data: T


class ErrorDetail(BaseModel):
    code: str
    message: str


class FailureEnvelope(BaseModel):
    success: Literal[False] = False
    error: ErrorDetail


class RequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ModelFlags(BaseModel):
    stt: bool
    vad: bool
    tts: bool
    embeddings: bool
    llm: bool
    whisper: bool


class HealthResponse(BaseModel):
    status: Literal["ok"]
    tier: Literal["base", "standard", "high"]
    models: ModelFlags
    version: str


class ParseNotesRequest(RequestModel):
    text: str | None = Field(default=None, min_length=1)
    fileBase64: str | None = Field(default=None, min_length=1)
    filename: str | None = Field(default=None, max_length=255)
    title: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def require_one_source(self) -> ParseNotesRequest:
        if (self.text is None) == (self.fileBase64 is None):
            raise ValueError("Provide exactly one of text or fileBase64.")
        return self


class Definition(BaseModel):
    term: str
    definition: str


class ParsedChunk(BaseModel):
    topic: str
    text: str
    wordCount: int = Field(ge=0)
    keywords: list[str]
    hasDefinition: bool
    hasExample: bool
    definitions: list[Definition]
    embedding: list[float]


class ParseNotesResponse(BaseModel):
    topics: list[str]
    chunks: list[ParsedChunk]


class TranscribeRequest(RequestModel):
    audioBase64: str = Field(min_length=1)
    sampleRate: Literal[16000]
    keywords: list[str] = Field(default_factory=list, max_length=500)
    sessionId: str | None = Field(default=None, max_length=200)
    final: bool = False


class TranscribedWord(BaseModel):
    w: str
    start: float = Field(ge=0)
    end: float = Field(ge=0)
    conf: float = Field(ge=0, le=1)


class Correction(BaseModel):
    from_: str = Field(alias="from")
    to: str


class TranscribeResponse(BaseModel):
    text: str
    words: list[TranscribedWord]
    corrected: list[Correction]
    speechDetected: bool
    endOfSpeech: bool


class SynthesizeRequest(RequestModel):
    text: str = Field(min_length=1, max_length=1000)
    rate: float = Field(default=1.0, ge=0.7, le=1.3)
    variance: bool = True


class SynthesizeResponse(BaseModel):
    audioBase64: str
    sampleRate: int = Field(gt=0)
    durationSec: float = Field(ge=0)


class SimilarityRequest(RequestModel):
    answer: str
    chunkVector: list[FiniteFloat] = Field(min_length=384, max_length=384)


class SimilarityResponse(BaseModel):
    similarity: float = Field(ge=0, le=1)


class LLMAssistRequest(RequestModel):
    chunk: str = Field(min_length=1)
    answer: str
    mode: Literal["followup", "say_it_better"]
    style: str | None = None
    missedKeywords: list[str] = Field(default_factory=list)


class LLMAssistResponse(BaseModel):
    text: str | None
    llm: bool


class ChatMessage(RequestModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=10000)


class ChatRequest(RequestModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=20)
    interviewContext: str = Field(default="", max_length=3000)
    responseLanguage: Literal["auto", "en", "te"] = "auto"

    @model_validator(mode="after")
    def validate_chat_turns(self) -> ChatRequest:
        if self.messages[-1].role != "user":
            raise ValueError("The final chat message must be from the user.")
        if sum(len(message.content) for message in self.messages) > 12000:
            raise ValueError("The conversation context is too long.")
        if any(
            previous.role == current.role
            for previous, current in zip(self.messages, self.messages[1:])
        ):
            raise ValueError("Chat roles must alternate between user and assistant.")
        return self


class ChatResponse(BaseModel):
    text: str = Field(min_length=1, max_length=10000)


class ImportPackRequest(RequestModel):
    filePath: str = Field(min_length=1, max_length=4096)
    sha256: str = Field(pattern=r"^[a-fA-F0-9]{64}$")
    packType: Literal["model", "ai", "notes"]


class ImportPackResponse(BaseModel):
    installed: bool
    packType: Literal["model", "ai", "notes"]
    files: list[str]
    sha256: str


class TierRequest(RequestModel):
    tier: Literal["base", "standard", "high"]


class TierResponse(BaseModel):
    tier: Literal["base", "standard", "high"]
    models: ModelFlags
