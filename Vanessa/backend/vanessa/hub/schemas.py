from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class HubInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Milestone(HubInput):
    title: str = Field(min_length=1, max_length=200)
    completed: bool = False
    due_date: date | None = None


class ProjectInput(HubInput):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=6000)
    category: Literal[
        "university",
        "software",
        "ai-research",
        "business",
        "game-development",
        "creative-writing",
        "personal",
    ] = "personal"
    workspace_id: str | None = Field(default=None, max_length=64)
    repository_path: str | None = Field(default=None, max_length=1024)
    notes: str = Field(default="", max_length=12000)
    milestones: list[Milestone] = Field(default_factory=list, max_length=40)
    status: Literal["planned", "active", "paused", "completed", "archived"] = "planned"
    priority: Literal["low", "normal", "high", "urgent"] = "normal"
    deadline: date | None = None
    conversation_ids: list[UUID] = Field(default_factory=list, max_length=30)
    memory_ids: list[UUID] = Field(default_factory=list, max_length=30)


class TaskInput(HubInput):
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=6000)
    project_id: UUID | None = None
    priority: Literal["low", "normal", "high", "urgent"] = "normal"
    status: Literal["todo", "in_progress", "blocked", "done"] = "todo"
    due_date: date | None = None


class RootInput(HubInput):
    workspace_id: str = Field(min_length=1, max_length=64)
    path: str = Field(default=".", min_length=1, max_length=1024)
    label: str = Field(min_length=1, max_length=100)


class ModelInput(HubInput):
    model: str = Field(min_length=1, max_length=200)


class EditSelection(HubInput):
    digest: str = Field(pattern=r"^[a-f0-9]{64}$")
    keys: list[Annotated[str, Field(min_length=1, max_length=100)]] = Field(min_length=1)


class EditDecision(HubInput):
    action: Literal["apply", "undo", "discard"]
    digest: str = Field(pattern=r"^[a-f0-9]{64}$")


class FileInput(HubInput):
    path: str = Field(min_length=1, max_length=1024)
