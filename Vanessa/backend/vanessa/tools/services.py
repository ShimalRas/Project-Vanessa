"""In-process adapters reuse the Hub database and shared telemetry sampler."""

import json
import platform
import time
from uuid import UUID

from vanessa.hub.knowledge import KnowledgeVault
from vanessa.hub.schemas import TaskInput
from vanessa.hub.store import HubStore
from vanessa.memory.extraction import explicit_memory
from vanessa.memory.store import MemoryStore
from vanessa.tools.executor import ProcessRunner
from vanessa.tools.types import ToolFault, ToolResult

SYSTEM_TOOLS = {
    "get_system_information",
    "get_resource_usage",
    "get_system_uptime",
    "get_battery_status",
}
SERVICE_TOOLS = SYSTEM_TOOLS | {"list_projects", "create_task", "search_knowledge", "save_memory"}


def service_handler(args, environment, deadline):
    raise ToolFault("service_unavailable", "This tool requires the running Hub service adapter.")


class ServiceRunner:
    def __init__(self, engine, telemetry):
        self.engine, self.telemetry = engine, telemetry
        self.process = ProcessRunner()

    def run(self, definition, arguments, environment, deadline):
        name = definition.name
        if name not in SERVICE_TOOLS:
            return self.process.run(definition, arguments, environment, deadline)
        if time.monotonic() >= deadline:
            raise ToolFault("timeout", "Tool request budget expired.")
        message = "Tool completed."
        if name in SYSTEM_TOOLS:
            sample = self.telemetry.sample()
            fields = {
                "get_resource_usage": [
                    "sampled_at",
                    "cpu_percent",
                    "cpu_status",
                    "ram",
                    "gpu",
                    "backend_process",
                ],
                "get_system_information": ["cpu_model", "logical_cores", "ram", "gpu", "source"],
                "get_system_uptime": ["sampled_at", "uptime_seconds"],
                "get_battery_status": ["sampled_at", "battery"],
            }[name]
            data = {key: sample.get(key) for key in fields}
            if name == "get_system_information":
                data["operating_system"] = platform.system() + " " + platform.release()
            if name == "get_battery_status" and data["battery"] is None:
                message = "No battery reading is available (desktop or unsupported sensor)."
        elif name == "list_projects":
            data = {
                "projects": [
                    {k: p.get(k) for k in ["id", "name", "status", "priority"]}
                    for p in HubStore(self.engine).list("projects", 10)
                ]
            }
        elif name == "create_task":
            payload = TaskInput(
                title=arguments.title,
                description=arguments.description,
                project_id=UUID(arguments.project_id),
                priority=arguments.priority,
            )
            from vanessa.core.continuity import workflow_grant

            grant = workflow_grant()
            task = HubStore(self.engine).save(
                "tasks", payload.model_dump(mode="json"), operation_id=grant.id if grant else None
            )
            verified = HubStore(self.engine).get("tasks", task["id"])
            data = {"task": verified, "verified_in_storage": True}
            message = "Task saved and verified in local storage."
        elif name == "search_knowledge":
            data = {
                "documents": KnowledgeVault(self.engine, environment).search(arguments.query, 5)
            }
        else:
            draft = explicit_memory("Remember that " + arguments.content)
            memory = MemoryStore(self.engine).add(draft)
            data = {
                "memory_id": memory.id,
                "verification": memory.verification,
                "kind": memory.kind,
            }
        if len(json.dumps(data).encode("utf-8")) > environment.max_output_chars * 3:
            # Never retry a write: preserve its identifier while bounding large returned records.
            if name == "create_task":
                data = {
                    "task": {"id": data["task"]["id"], "title": data["task"]["title"]},
                    "truncated": True,
                }
            else:
                data = {"truncated": True, "note": "Service result exceeded the display budget."}
        return ToolResult(tool=name, status="success", message=message, data=data)
