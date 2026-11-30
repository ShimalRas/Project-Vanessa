"""Small deterministic workflows; never infer authorization from model/summary text."""

import re
from dataclasses import dataclass
from uuid import uuid4

from sqlalchemy import text as sql

from vanessa.core.continuity import ContinuityStore, WorkflowGrant, fresh, grant_scope
from vanessa.core.control import emit_event
from vanessa.core.errors import NotFoundError
from vanessa.hub.store import HubStore
from vanessa.providers.base import Completion
from vanessa.tools.intent import Intent, normalized, route, unsafe_action
from vanessa.tools.runtime import render_results


def key(value):
    return " ".join(value.casefold().split()).strip(" .")


def title_text(value):
    value = value.strip().strip('"').strip()
    if not 1 <= len(value) <= 200 or unsafe_action(value):
        return None
    if key(value) in {"yes", "okay", "ok", "sure", "do it", "continue", "no", "thanks"}:
        return None
    if re.match(
        r"(?:open|launch|start|run|execute|read|show|search|remember|what|why|how|hello|hi)\b",
        value,
        re.I,
    ):
        return None
    return value


@dataclass
class WorkflowReply:
    completion: Completion
    identifier: str
    status: str
    data: dict


class Workflows:
    def __init__(self, tools, engine):
        self.tools, self.store, self.hub = tools, ContinuityStore(engine), HubStore(engine)

    def emit(self, identifier, status, data):
        emit_event(
            "workflow_state",
            {
                "id": identifier,
                "status": status,
                "project_id": data.get("project_id"),
                "project_name": data.get("project_name"),
                "title": data.get("title"),
                "task_id": data.get("result", {}).get("task_id"),
            },
        )

    def reply(self, identifier, status, data, content):
        self.emit(identifier, status, data)
        return WorkflowReply(Completion(content, "local-workflow"), identifier, status, data)

    def projects(self):
        return self.hub.list("projects", 200)

    def select(self, name, projects):
        original = name.strip()
        exact = [p for p in projects if key(p["name"]) == key(original)]
        if exact:
            return exact[0] if len(exact) == 1 else None
        name = re.sub(r"^(?:my |the |project )", "", original, flags=re.I)
        name = re.sub(r" project$", "", name, flags=re.I)
        from uuid import UUID

        try:
            return self.hub.get("projects", str(UUID(name)))
        except (ValueError, NotFoundError):
            pass
        matches = [p for p in projects if key(p["name"]) == key(name)]
        return matches[0] if len(matches) == 1 else None

    def prepare(self, cid, revision, text, approve):
        value = normalized(text)
        old = self.store.get("hub_workflows", cid)
        context = self.store.get("conversation_context", cid)
        selection = re.fullmatch(r"(?:select|use|work on|switch to) (?:project )?(.+)", value, re.I)
        if selection and not unsafe_action(text) and self.tools.settings.tools_enabled:
            project = self.select(selection[1], self.projects())
            if project:
                return self.reply(
                    str(uuid4()),
                    "selected_project",
                    {"project_id": project["id"], "project_name": project["name"]},
                    f"Using project {project['name']} for this conversation. "
                    "Nothing was opened or changed.",
                )
        if (
            old
            and old["status"] == "collecting"
            and key(value)
            in {"cancel", "cancel task", "never mind", "stop", "forget it", "don't do it"}
        ):
            return self.reply(
                old["id"],
                "cancelled",
                old["data"],
                "Cancelled the pending task. Nothing was created.",
            )
        if unsafe_action(text):
            return None
        asks_progress = bool(
            re.fullmatch(
                r"what(?: has|'s)? changed since (?:(?:my|our|the) )?last (?:approved )?update",
                value,
                re.I,
            )
        )
        if asks_progress or re.fullmatch(
            r"(?:update|draft|refresh) (?:my |this |the |our )?(?:project(?:'s)? )?"
            r"readme(?:\.md)?(?: with (?:our |the |my )?(?:latest )?progress)?",
            value,
            re.I,
        ):
            from vanessa.hub.coworker import ProjectCoworker
            from vanessa.tools.types import ToolFault

            data = {}
            try:
                if not fresh(context, revision, contiguous=False) or not context["data"].get(
                    "project_id"
                ):
                    message = (
                        "Choose a project with 'Use project NAME', then request a README update."
                    )
                else:
                    project = self.hub.get("projects", context["data"]["project_id"])
                    coworker = ProjectCoworker(self.hub.engine, self.tools)
                    if asks_progress:
                        _, _, report = coworker.collect(project["id"], "README.md")
                        items = report["items"]
                        lines = list(report["notices"])
                        if report["baseline_id"]:
                            lines.append(
                                f"{len(items)} changes since the last approved README update."
                            )
                        lines.extend(
                            f"{item['line']} [{item['kind']} {item['source_id']}]"
                            for item in items[:8]
                        )
                        if len(items) > 8:
                            lines.append(f"Showing eight of {len(items)} items.")
                        lines.append("Open View progress sources for the saved records.")
                        return WorkflowReply(
                            Completion("\n".join(lines), "local-workflow"),
                            str(uuid4()),
                            "project_review",
                            {
                                "project_id": project["id"],
                                "project_name": project["name"],
                                "show_progress": True,
                            },
                        )
                    proposal = coworker.propose(project["id"])
                    data = {
                        "project_id": project["id"],
                        "project_name": project["name"],
                        "edit_id": proposal["id"],
                    }
                    message = (
                        f"I prepared a README progress update for {project['name']}. "
                        + " ".join(proposal["progress"]["notices"])
                        + " Open Review file edit to choose items and inspect the diff."
                    )
            except (ToolFault, ValueError, NotFoundError) as exc:
                message = str(exc)
            except OSError:
                message = "The README is unavailable for review. Check the project folder."
            return WorkflowReply(
                Completion(message, "local-workflow"), str(uuid4()), "project_review", data
            )

        start = re.fullmatch(r"(?:add|create) (?:a )?task(?: (?:to|in|for) (.+))?", value, re.I)
        # A detailed single-turn task has a deliberately explicit grammar.
        detailed = re.fullmatch(
            r'(?:add|create) (?:a )?task (?:titled|called) ["\']?(.+?)["\']? '
            r"(?:to|in|for) (?:project )?(.+)",
            value,
            re.I,
        )
        if old and old["status"] in {"executing", "unknown"}:
            with self.hub.engine.connect() as c:
                task_id = c.scalar(
                    sql("SELECT task_id FROM hub_task_operations WHERE operation_id=:id"),
                    {"id": old["id"]},
                )
            if task_id:
                task = self.hub.get("tasks", task_id)
                data = {**old["data"], "result": {"task_id": task_id}}
                return self.reply(
                    old["id"],
                    "completed",
                    data,
                    f"Verified the previous task in local storage: {task['title']} (ID {task_id}). "
                    "No duplicate was created.",
                )
            if (
                start
                or detailed
                or key(value) in {"yes", "do it", "try again", "continue", "did it work"}
            ):
                return self.reply(
                    old["id"],
                    "unknown",
                    old["data"],
                    "The previous task outcome needs review. Inspect tasks and audit "
                    "before retrying; no new task was created.",
                )
            return None
        if (
            not start
            and not detailed
            and old
            and old["status"] == "completed"
            and key(value)
            in {"yes", "do it", "try again", "continue", "did it work", "show the task"}
        ):
            task_id = old["data"].get("result", {}).get("task_id")
            try:
                task = self.hub.get("tasks", task_id)
                content = (
                    f"Verified saved task: {task['title']} (ID {task_id}). "
                    "No duplicate was created."
                )
            except NotFoundError:
                content = (
                    "The previously saved task is no longer available. No new task was created."
                )
            return self.reply(old["id"], "completed", old["data"], content)
        pending = old and old["status"] == "collecting" and fresh(old, revision)
        if not (start or detailed or pending):
            return None
        if not self.tools.settings.tools_enabled or not self.tools.executor.enabled:
            return self.reply(
                old["id"] if old else str(uuid4()),
                "cancelled",
                {},
                "Tools are disabled; no task was created. Enable tools before "
                "starting this workflow.",
            )
        if (
            pending
            and not start
            and not detailed
            and (
                route(text, self.tools.executor.environment)
                or text.rstrip().endswith("?")
                or re.match(r"(?:let's|lets|hello|hi|hey|talk|remember)\b", value, re.I)
            )
        ):
            # A new explicit command interrupts this clarification rather than becoming a title.
            return None
        identifier = str(uuid4()) if start or detailed else old["id"]
        data = {"explicit_task_request": True} if start or detailed else dict(old["data"])
        projects = self.projects()
        project = None
        title = None
        if detailed:
            title = title_text(detailed[1])
            project = self.select(detailed[2], projects)
        elif start:
            name = start[1] or ""
            if key(name) in {
                "my project",
                "the project",
                "project",
                "that project",
                "this project",
                "it",
            }:
                if (
                    context
                    and fresh(context, revision, contiguous=False)
                    and context["data"].get("project_id")
                ):
                    project = self.select(context["data"]["project_id"], projects)
            elif name:
                project = self.select(name, projects)
        else:
            if data.get("project_id"):
                project = self.select(data["project_id"], projects)
                title = title_text(value)
            else:
                project = self.select(value, projects)
                if not project:
                    # Exact project name followed by a sentence separator and a title.
                    candidates = []
                    for p in projects:
                        for separator in [". ", " — ", " - "]:
                            prefix = p["name"] + separator
                            if value.casefold().startswith(prefix.casefold()):
                                candidates.append((p, title_text(value[len(prefix) :])))
                    if len(candidates) == 1:
                        project, title = candidates[0]
        if project:
            data.update(project_id=project["id"], project_name=project["name"])
        elif data.get("project_id"):
            data.pop("project_id", None)
            data.pop("project_name", None)
        if title:
            data["title"] = title
        if not data.get("project_id"):
            names = ", ".join(p["name"] + " [" + p["id"] + "]" for p in projects[:8])
            return self.reply(
                identifier,
                "collecting",
                data,
                "Which project should I add it to, and what is the task title? No "
                "task has been created. "
                + (
                    "Existing projects: " + names
                    if names
                    else "Create a project in Projects first, then tell me its name and "
                    "the task title."
                ),
            )
        if not data.get("title"):
            return self.reply(
                identifier,
                "collecting",
                data,
                f"What's the task title for {data['project_name']}? No task has been created.",
            )
        self.store.stage(cid, revision, identifier, data)
        arguments = {
            "title": data["title"],
            "project_id": data["project_id"],
            "description": "",
            "priority": "normal",
        }
        grant = WorkflowGrant(identifier, cid, revision, data, arguments)
        self.emit(identifier, "awaiting_approval", data)
        try:
            with grant_scope(grant):
                result = self.tools.executor.execute(
                    "create_task", arguments, user_text=text, conversation_id=cid, approve=approve
                )
        except Exception:
            row = self.store.get("hub_workflows", cid)
            self.store.finish(grant, "unknown" if row["status"] == "executing" else "cancelled", {})
            raise
        status = {
            "success": "completed",
            "needs_confirmation": "collecting",
            "unknown": "unknown",
        }.get(result.status, "denied")
        receipt = {
            "task_id": result.data.get("task", {}).get("id"),
            "audit_id": result.audit_id,
            "status": result.status,
        }
        self.store.finish(grant, status, receipt)
        data["result"] = receipt
        return self.reply(
            identifier,
            status,
            data,
            render_results([result], self.tools.settings.tool_max_output_chars),
        )

    def reference(self, cid, revision, text):
        if unsafe_action(text):
            return None
        value = key(normalized(text))
        if value not in {
            "open it",
            "open that",
            "open that application",
            "open that website",
            "open that folder",
        }:
            return None
        row = self.store.get("conversation_context", cid)
        if row and fresh(row, revision, contiguous=False) and row["data"].get("referent"):
            item = row["data"]["referent"]
            return Intent(item["tool"], item["arguments"])
        return Intent(
            clarification="What should I open? Name an approved application, website or directory."
        )

    def save(self, session, message, cid, revision, workflow=None, context=None):
        if workflow and workflow.status in {"selected_project", "project_review"}:
            context = workflow.data
        elif workflow:
            data = {
                **workflow.data,
                "source_message_ids": [*workflow.data.get("source_message_ids", []), message.id][
                    -8:
                ],
            }
            self.store.put(
                session,
                "hub_workflows",
                cid,
                revision + 1,
                data,
                identifier=workflow.identifier,
                status=workflow.status,
            )
            if data.get("project_id"):
                context = {"project_id": data["project_id"], "project_name": data["project_name"]}
        if context:
            self.store.put(session, "conversation_context", cid, revision + 1, context)
