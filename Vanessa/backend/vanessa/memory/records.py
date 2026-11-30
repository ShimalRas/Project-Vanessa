import hashlib
import re
import unicodedata
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Category = Literal["personal", "relationship", "project", "episodic", "knowledge"]
Kind = Literal["factual", "fiction"]
Verification = Literal["user_confirmed", "unverified"]
CATEGORIES = ("personal", "relationship", "project", "episodic", "knowledge")


def normalize(value: str) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFKC", value).casefold()).strip()


class MemoryDraft(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    content: str = Field(min_length=1, max_length=4000)
    category: Category = "personal"
    kind: Kind = "factual"
    verification: Verification = "user_confirmed"
    importance: int = Field(default=50, ge=0, le=100)
    project_id: str | None = Field(default=None, min_length=1, max_length=100)
    source: Literal["explicit", "manual", "rule_candidate"] = "manual"
    source_session_id: str | None = None
    source_message_id: int | None = Field(default=None, gt=0)

    @field_validator("content", "project_id")
    @classmethod
    def nonblank(cls, value: str | None) -> str | None:
        if value is not None:
            value = value.strip()
            if not value:
                raise ValueError("Memory content and project identifiers cannot be blank")
        return value

    @property
    def fingerprint(self) -> str:
        key = [
            self.category,
            self.kind,
            normalize(self.project_id or ""),
            normalize(self.content).rstrip(".!?"),
        ]
        # Keep punctuation within content: C, C++, and C# must remain distinct.
        return hashlib.sha256("\0".join(key).encode("utf-8")).hexdigest()
