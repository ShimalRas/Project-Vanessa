from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field


class PermissionTier(StrEnum):
    READ = "READ"
    CONFIRM = "CONFIRM"
    BLOCKED = "BLOCKED"


class ToolInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class EmptyInput(ToolInput):
    pass


class WorkspaceInput(ToolInput):
    workspace: str | None = Field(
        default=None,
        max_length=64,
        description="Configured workspace ID; omit only if one is configured",
    )
    path: str = Field(
        default=".",
        min_length=1,
        max_length=1024,
        description="Relative path inside that workspace; no absolute paths or ..",
    )


class ListFilesInput(WorkspaceInput):
    limit: int = Field(default=100, ge=1, le=500)
    depth: int = Field(default=1, ge=1, le=3)


class ReadFileInput(WorkspaceInput):
    max_chars: int = Field(default=4000, ge=1, le=16000)


class CommitsInput(WorkspaceInput):
    since_commit: str | None = Field(default=None, pattern=r"^(?:[0-9a-f]{40}|[0-9a-f]{64})$")
    limit: int = Field(default=5, ge=1, le=20)


class OpenApplicationInput(ToolInput):
    application: str = Field(
        min_length=1,
        max_length=64,
        description="Allowlisted application ID, such as vscode; no paths/arguments",
    )


class ToolResult(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tool: str
    status: Literal[
        "success",
        "failed",
        "blocked",
        "denied",
        "needs_confirmation",
        "not_attempted",
        "timed_out",
        "unknown",
    ]
    message: str
    data: dict[str, Any] = Field(default_factory=dict)
    error_code: str | None = None
    duration_ms: int = 0
    audit_id: str | None = None
    permission: str = ""
    decision: str = ""


class ToolFault(Exception):
    def __init__(self, code: str, message: str):
        self.code, self.message = code, message
        super().__init__(message)


@dataclass(frozen=True)
class ToolEnvironment:
    workspaces: dict[str, str] = field(default_factory=dict)
    applications: dict[str, str] = field(default_factory=dict)
    git_executable: str | None = None
    max_file_bytes: int = 262144
    max_output_chars: int = 8000
    max_scan_entries: int = 5000
    excluded_patterns: tuple[str, ...] = ()
    browsers: dict[str, str] = field(default_factory=dict)
    website_aliases: dict[str, str] = field(default_factory=dict)
    allow_default_browser: bool = False
    default_browser: str = "default"
    automatic_tools: tuple[str, ...] = ()


@dataclass(frozen=True)
class ApprovalRequest:
    tool: str
    description: str
    arguments: dict[str, Any]


class BrowserInput(ToolInput):
    browser: str = Field(default="default", min_length=1, max_length=64)


class WebsiteInput(BrowserInput):
    destination: str = Field(min_length=1, max_length=2048)


class SearchInput(BrowserInput):
    query: str = Field(min_length=1, max_length=500)


class SearchFilesInput(ListFilesInput):
    query: str = Field(min_length=1, max_length=200)


class KnowledgeInput(ToolInput):
    query: str = Field(min_length=1, max_length=500)


class CreateTaskInput(ToolInput):
    title: str = Field(min_length=1, max_length=200)
    project_id: str = Field(min_length=36, max_length=36)
    description: str = Field(default="", max_length=6000)
    priority: Literal["low", "normal", "high", "urgent"] = "normal"


class SaveMemoryInput(ToolInput):
    content: str = Field(min_length=1, max_length=2000)
