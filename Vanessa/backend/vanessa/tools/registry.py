import re
from collections.abc import Callable
from dataclasses import dataclass

from vanessa.tools.types import PermissionTier, ToolEnvironment, ToolInput


@dataclass(frozen=True)
class ToolDefinition:
    name: str
    description: str
    input_model: type[ToolInput]
    permission: PermissionTier
    handler: Callable
    timeout_seconds: float = 5


class ToolRegistry:
    def __init__(self):
        self._tools: dict[str, ToolDefinition] = {}

    def register(self, tool: ToolDefinition) -> None:
        if not re.fullmatch(r"[a-z][a-z0-9_]{0,63}", tool.name):
            raise ValueError("Tool names must be short lowercase identifiers.")
        if tool.name in self._tools:
            raise ValueError("Tool is already registered.")
        if not issubclass(tool.input_model, ToolInput):
            raise ValueError("Tools must use the closed, strict ToolInput schema.")
        if tool.input_model.model_config.get(
            "extra"
        ) != "forbid" or not tool.input_model.model_config.get("strict"):
            raise ValueError("Tool input schemas must forbid extra fields and coercion.")
        if not 0 < tool.timeout_seconds <= 30 or not tool.description.strip():
            raise ValueError("Tools need a description and a timeout between 0 and 30 seconds.")
        if not isinstance(tool.permission, PermissionTier) or not callable(tool.handler):
            raise ValueError("Tools need an explicit permission tier and trusted handler.")
        self._tools[tool.name] = tool

    def get(self, name: str) -> ToolDefinition | None:
        return self._tools.get(name)

    def definitions(self) -> list[ToolDefinition]:
        return list(self._tools.values())

    def schemas(self, names: set[str], environment: ToolEnvironment) -> list[dict]:
        result = []
        for tool in self.definitions():
            if tool.name not in names or tool.permission == PermissionTier.BLOCKED:
                continue
            schema = tool.input_model.model_json_schema()
            if "workspace" in schema.get("properties", {}) and environment.workspaces:
                schema["properties"]["workspace"] = {
                    "type": "string",
                    "enum": list(environment.workspaces),
                    "description": "Approved workspace ID; omit only when one is configured",
                }
            if "application" in schema.get("properties", {}) and environment.applications:
                schema["properties"]["application"]["enum"] = list(environment.applications)
            if "browser" in schema.get("properties", {}):
                schema["properties"]["browser"]["enum"] = list(environment.browsers) + (
                    ["default"] if environment.allow_default_browser else []
                )
            result.append(
                {
                    "type": "function",
                    "function": {
                        "name": tool.name,
                        "description": tool.description,
                        "parameters": schema,
                    },
                }
            )
        return result


def select_tools(text: str) -> set[str]:
    """A schema relevance filter, not a permission grant. Every call is still checked."""
    selected = set()
    if re.search(
        r"\b(?:time|date|timezone|clock|datetime|weekday)\b|\b(?:what|which) day\b", text, re.I
    ):
        selected.add("get_current_datetime")
    if re.search(
        r"\b(?:file|files|workspace|directory|folder|repository|repo|project|commits?|git|branch)\b",
        text,
        re.I,
    ):
        selected.update(
            {"list_workspace_files", "read_workspace_file", "git_status", "git_recent_commits"}
        )
    if re.search(r"\b[\w./\\-]+\.(?:py|md|txt|json|yaml|yml|toml|ts|js|cs|java|sql)\b", text, re.I):
        selected.update({"list_workspace_files", "read_workspace_file"})
    if re.search(r"\b(?:vscode|vs code|visual studio code|editor|application)\b", text, re.I):
        selected.add("open_application")
    if re.search(
        r"\b(?:edge|chrome|browser|website|youtube|google|github|gmail|spotify|https?)\b",
        text,
        re.I,
    ):
        selected.update({"open_browser", "open_website", "web_search"})
    if re.search(
        r"\b(?:applications?|apps?|vscode|vs code|notepad|calculator|steam|spotify|edge|chrome)\b",
        text,
        re.I,
    ):
        selected.update(
            {"open_application", "list_approved_applications", "check_application_running"}
        )
    if re.search(r"\b(?:folder|directory|files?|workspace)\b", text, re.I):
        selected.update({"open_approved_folder", "open_approved_file", "search_workspace_files"})
    if re.search(r"\b(?:cpu|ram|gpu|resources?|system|uptime|battery)\b", text, re.I):
        selected.update(
            {
                "get_resource_usage",
                "get_system_information",
                "get_system_uptime",
                "get_battery_status",
            }
        )
    if re.search(r"\bprojects?\b", text, re.I):
        selected.add("list_projects")
    if re.search(r"\b(?:add|create)\b.*\btask\b", text, re.I):
        selected.update({"list_projects", "create_task"})
    if re.search(r"\b(?:knowledge|notes|documentation)\b", text, re.I):
        selected.add("search_knowledge")
    if re.search(r"\bremember\b", text, re.I):
        selected.add("save_memory")
    return selected
