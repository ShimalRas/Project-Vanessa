"""Bounded, process-local desktop runs with replay and single-use approvals."""

import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict
from threading import Condition, Event, RLock
from uuid import uuid4

from vanessa.core.control import RequestCancelled, RequestControl, request_scope
from vanessa.core.errors import ConversationConflict, NotFoundError, VanessaError

TERMINAL = {"completed", "cancelled", "failed"}


class Run:
    def __init__(self, conversation_id: str, content: str, request_id: str, activity=None):
        self.id = request_id
        self.conversation_id = conversation_id
        self.content = content
        self.status = "running"
        self.stage = "initializing"
        self.tool_name = ""
        self.tool_results = []
        self.tool_operation = {}
        self.workflow = None
        self.metrics = None
        self.sources = []
        self.finished = None
        self.activity = activity
        self.created = time.monotonic()
        self.events = deque(maxlen=2048)
        self.sequence = 0
        self.condition = Condition(RLock())
        self.pending = None
        self.approval_ready = Event()
        self.approved = False
        self.approval_deadline = 0.0
        self.partial = ""
        self.result = None
        self.error = None
        self.control = RequestControl(self.emit, request_id=request_id)

    def emit(self, event: str, data: dict):
        with self.condition:
            stages = {
                "started": "initializing",
                "memory_retrieval_started": "memory_retrieval",
                "memory_retrieval_completed": "initializing",
                "inference_started": "thinking",
                "delta": "responding",
                "tool_result": "initializing",
                "tool_started": "tool_running",
                "approval_required": "awaiting_approval",
                "approval_resolved": "initializing",
                "completed": "task_completed",
                "failed": "error",
                "cancelled": "standby",
            }
            if event in stages:
                self.stage = stages[event]
            if event in {"tool_selected", "tool_started"}:
                self.tool_name = str(data.get("tool", ""))[:64]
            if event in {"tool_selected", "tool_permission", "tool_started"}:
                self.tool_operation = {**self.tool_operation, **data}
            if event == "workflow_state":
                self.workflow = data
            if event == "tool_result":
                self.tool_results = [*self.tool_results, data][-10:]
            if event == "inference_metrics":
                self.metrics = data
            if event == "hub_sources":
                self.sources = data.get("sources", [])
            if self.activity:
                from sqlalchemy.exc import SQLAlchemyError

                try:
                    if event == "inference_metrics":
                        self.activity.record_inference(data)
                    mapping = {
                        "started": "request_started",
                        "completed": "request_completed",
                        "failed": "request_failed",
                        "cancelled": "request_cancelled",
                        "memory_retrieval_completed": "memory_retrieved",
                        "tool_started": "tool_started",
                        "approval_required": "approval_required",
                        "approval_resolved": "approval_resolved",
                    }
                    kind = mapping.get(event)
                    if event == "tool_result":
                        kind = (
                            "tool_completed" if data.get("status") == "success" else "tool_failed"
                        )
                    if kind:
                        self.activity.event(kind, self.id)
                except SQLAlchemyError:
                    pass
            self.sequence += 1
            if event == "delta":
                self.partial = (self.partial + data["text"])[:262144]
            self.events.append({"id": self.sequence, "event": event, "data": data})
            self.condition.notify_all()

    def snapshot(self):
        with self.condition:
            return {
                "id": self.id,
                "conversation_id": self.conversation_id,
                "status": self.status,
                "last_event_id": self.sequence,
                "stage": self.stage,
                "tool_name": self.tool_name,
                "tool_results": self.tool_results,
                "tool_operation": self.tool_operation,
                "workflow": self.workflow,
                "metrics": self.metrics,
                "sources": self.sources,
                "elapsed_ms": max(
                    0, int(((self.finished or time.monotonic()) - self.created) * 1000)
                ),
                "pending_approval": self.pending,
                "partial": self.partial,
                "result": self.result,
                "error": self.error,
            }

    def batch(self, after: int):
        with self.condition:
            if self.events and after < self.events[0]["id"] - 1:
                return [{"id": self.sequence, "event": "snapshot", "data": self.snapshot()}]
            return [event for event in self.events if event["id"] > after]

    def wait(self, after: int):
        with self.condition:
            if self.sequence <= after and self.status not in TERMINAL:
                self.condition.wait(0.5)


class RunManager:
    def __init__(self, runtime, activity=None):
        self.runtime = runtime
        self.activity = activity
        self.lock = RLock()
        self.runs: dict[str, Run] = {}
        self.pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="vanessa-desktop")
        self.closed = False
        self.model_operation = None

    def busy(self):
        return any(run.status not in TERMINAL for run in self.runs.values())

    def require_idle(self):
        if self.busy() or self.model_operation:
            raise ConversationConflict("Finish or cancel the active request before this operation.")

    def get(self, run_id: str) -> Run:
        with self.lock:
            run = self.runs.get(run_id)
            if run is None:
                raise NotFoundError(
                    "Run expired or backend restarted. Reload conversation and audit history; "
                    "do not automatically resend an action."
                )
            return run

    def submit(self, conversation_id: str, content: str, request_id: str) -> Run:
        content = content.strip()
        if not content or len(content) > self.runtime.settings.max_input_chars:
            raise ValueError("Message is empty or exceeds the configured input limit.")
        self.runtime.store.get(conversation_id)
        with self.lock:
            if self.closed:
                raise ConversationConflict("Backend is shutting down.")
            if request_id in self.runs:
                run = self.runs[request_id]
                if run.conversation_id != conversation_id or run.content != content:
                    raise ConversationConflict("Request ID was already used for different content.")
                return run
            self.require_idle()
            for key, old in list(self.runs.items()):
                if old.status in TERMINAL and (
                    time.monotonic() - old.created > 900 or len(self.runs) >= 32
                ):
                    del self.runs[key]
            run = Run(conversation_id, content, request_id, self.activity)
            self.runs[run.id] = run
            run.emit("started", {"run_id": run.id, "conversation_id": conversation_id})
            self.pool.submit(self._work, run)
            return run

    def _approval(self, run: Run, request):
        run.control.check()
        env = self.runtime.tools.executor.environment
        args = request.arguments
        target = env.applications.get(args.get("application"), "Validated local resource")
        if request.tool in {"open_website", "open_browser", "web_search"}:
            from vanessa.tools.urls import approved_browser, destination_url

            browser = approved_browser(args.get("browser", "default"), env)
            destination = (
                destination_url(args["destination"], env)
                if "destination" in args
                else args.get("query", "Browser start page")
            )
            target = f"{browser}: {destination} (launch only; page not verified)"
        elif request.tool == "open_approved_folder":
            from vanessa.tools.workspaces import workspace_path

            _, _, path = workspace_path(env, args.get("workspace"), args.get("path", "."))
            target = str(path)
        elif request.tool == "create_task":
            from vanessa.hub.store import HubStore

            project = HubStore(self.runtime.engine).get("projects", args["project_id"])
            target = (
                f"Create task '{args['title']}' in project {project.get('name')} "
                f"({args['project_id']})"
            )
        elif request.tool == "save_memory":
            target = "Save explicitly requested memory: " + args["content"]
        with run.condition:
            run.approved = False
            run.approval_ready.clear()
            run.pending = {
                "id": str(uuid4()),
                "tool": request.tool,
                "description": request.description,
                "arguments": request.arguments,
                "target": target,
                "permission": "CONFIRM",
                "expires_in_seconds": min(60, self.runtime.settings.tool_request_timeout_seconds),
            }
            run.approval_deadline = time.monotonic() + run.pending["expires_in_seconds"]
            run.status = "awaiting_approval"
            run.emit("approval_required", run.pending)
        expires = run.approval_deadline
        while not run.approval_ready.wait(0.1):
            if run.control.cancelled.is_set() or time.monotonic() >= expires:
                break
        with run.condition:
            accepted = (
                run.approved and not run.control.cancelled.is_set() and time.monotonic() < expires
            )
            run.pending = None
            run.status = "cancelling" if run.control.cancelled.is_set() else "running"
            run.emit("approval_resolved", {"approved": accepted})
            return accepted

    def decide(self, run_id: str, approval_id: str, approve: bool):
        run = self.get(run_id)
        with run.condition:
            if (
                run.status != "awaiting_approval"
                or not run.pending
                or run.pending["id"] != approval_id
                or run.approval_ready.is_set()
                or run.control.cancelled.is_set()
                or time.monotonic() >= run.approval_deadline
            ):
                raise ConversationConflict(
                    "Approval expired, resolved, or is not part of this run."
                )
            run.approved = approve
            run.approval_ready.set()
        return run.snapshot()

    def cancel(self, run_id: str):
        run = self.get(run_id)
        if run.status in TERMINAL:
            return run.snapshot()
        if not run.control.cancel():
            raise ConversationConflict("Response already committed. Reload conversation history.")
        with run.condition:
            if run.status not in TERMINAL:
                run.status = "cancelling"
                run.approval_ready.set()
                run.emit(
                    "cancelling", {"message": "Stopping; completed tools cannot be rolled back."}
                )
        return run.snapshot()

    def _work(self, run: Run):
        try:
            with request_scope(run.control):
                reply = self.runtime.orchestrator.chat(
                    run.conversation_id,
                    run.content,
                    source="desktop",
                    approve_tool=lambda request: self._approval(run, request),
                )
            with run.condition:
                run.result, run.status = asdict(reply), "completed"
                run.emit("completed", {"result": run.result})
        except RequestCancelled:
            with run.condition:
                run.status = "cancelled"
                run.emit(
                    "cancelled",
                    {"message": "Cancelled. Unsaved text discarded; inspect tool audit."},
                )
        except Exception as exc:
            message = (
                str(exc)
                if isinstance(exc, (VanessaError, ValueError))
                else "Local request failed. Reload history before retrying an action."
            )
            with run.condition:
                run.error = {"code": "request_failed", "message": message, "retryable": False}
                run.status = "failed"
                run.emit("failed", run.error)
        finally:
            with run.condition:
                run.finished = time.monotonic()
                if run.status == "completed":
                    run.partial = ""
                if len(run.events) > 256:
                    run.events = deque(list(run.events)[-256:], maxlen=2048)
                run.pending = None
                run.condition.notify_all()

    def close(self):
        with self.lock:
            self.closed = True
            for run in self.runs.values():
                if run.status not in TERMINAL:
                    run.control.cancel()
                    run.approval_ready.set()
        self.pool.shutdown(wait=True, cancel_futures=True)
