from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from vanessa.memory.records import Category, Kind
from vanessa.memory.service import ConversationInfo


class ProviderState(BaseModel):
    mode: Literal["local-only"]
    provider: Literal["ollama"]
    model: str
    endpoint: str
    cloud_enabled: Literal[False]
    automatic_fallback: Literal[False]
    storage: Literal["local-sqlite"]


class HealthState(ProviderState):
    status: Literal["ok"]
    cloud: Literal[False]


class ModelState(ProviderState):
    selected: str
    available: bool
    models: list[str] = Field(default_factory=list)
    detail: str | None = None


class ReadyState(ProviderState):
    ready: bool


class MessageState(BaseModel):
    id: int
    role: Literal["user", "assistant"]
    content: str
    source: str
    created_at: str


class UsageState(BaseModel):
    provider: str
    model: str
    input_tokens: int
    output_tokens: int
    duration_ms: int
    created_at: str


class ConversationState(BaseModel):
    conversation: ConversationInfo
    messages: list[MessageState]
    usage: list[UsageState]


class CompletionState(BaseModel):
    content: str
    model: str
    input_tokens: int
    output_tokens: int
    duration_ms: int
    tool_calls: list[dict[str, Any]] = Field(default_factory=list)


class AuditState(BaseModel):
    id: str
    request_id: str
    conversation_id: str | None
    timestamp: str
    tool: str
    arguments: dict[str, Any]
    permission: str
    decision: str
    status: str
    duration_ms: int
    summary: dict[str, Any]
    error_code: str | None
    error: str | None


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class RunRequest(Input):
    content: str = Field(min_length=1, max_length=100000)
    request_id: str = Field(pattern=r"^[a-fA-F0-9-]{36}$")


class ApprovalDecision(Input):
    approve: bool


class PendingApproval(BaseModel):
    id: str
    tool: str
    description: str
    arguments: dict[str, Any]
    target: str
    permission: Literal["CONFIRM"]
    expires_in_seconds: float


class RunState(BaseModel):
    stage: str = "initializing"
    tool_name: str = ""
    tool_results: list[dict[str, Any]] = Field(default_factory=list)
    tool_operation: dict[str, Any] = Field(default_factory=dict)
    workflow: dict[str, Any] | None = None
    metrics: dict[str, Any] | None = None
    sources: list[dict[str, str]] = Field(default_factory=list)
    elapsed_ms: int = 0
    id: str
    conversation_id: str
    status: Literal[
        "running", "awaiting_approval", "cancelling", "completed", "cancelled", "failed"
    ]
    last_event_id: int
    pending_approval: PendingApproval | None
    partial: str
    result: dict[str, Any] | None
    error: dict[str, Any] | None


class MemoryCreate(Input):
    content: str = Field(min_length=1, max_length=4000)
    category: Category = "personal"
    kind: Kind = "factual"
    importance: int = Field(default=50, ge=0, le=100)


class MemoryEdit(MemoryCreate):
    pass


class PersonalityPreferences(Input):
    affection: bool
    affection_level: int = Field(ge=0, le=3)
    nurturing_intensity: int = Field(ge=0, le=3)
    playfulness: int = Field(ge=0, le=3)
    assertiveness: int = Field(ge=0, le=3)
    romantic_expressiveness: int = Field(ge=0, le=3)
    technical_formality: int = Field(ge=0, le=3)


class ConversationPreferences(Input):
    history_turns: int = Field(ge=0, le=100)
    temperature: float = Field(ge=0, le=2)
    tools_enabled: bool


class Preferences(BaseModel):
    personality: PersonalityPreferences
    conversation: ConversationPreferences
    privacy: dict[str, str | bool]


class WorkspaceInfo(BaseModel):
    id: str
    path: str


class ToolInfo(BaseModel):
    name: str
    description: str
    permission: Literal["READ", "CONFIRM", "BLOCKED"]
    timeout_seconds: float
    input_schema: dict[str, Any]


class ToolCatalog(BaseModel):
    enabled: bool
    tools: list[ToolInfo]
    applications: list[str]
    capabilities: dict[str, Any] = Field(default_factory=dict)
    desktop_confirmation: bool


class WorkspaceInspection(Input):
    tool: Literal["list_workspace_files", "git_status", "git_recent_commits"]


def uuid_string(value: str) -> str:
    return str(UUID(value))
