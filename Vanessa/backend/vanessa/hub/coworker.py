"""Project focus and explicitly reviewed local progress edits."""

import difflib
import hashlib
import json
import os
from uuid import uuid4

from sqlalchemy import text

from vanessa.core.errors import ConversationConflict, NotFoundError
from vanessa.hub import progress
from vanessa.hub.edit_files import opened_target, project_folder, read_bytes, target
from vanessa.hub.store import HubStore
from vanessa.memory.models import timestamp
from vanessa.tools.types import ToolFault

START = "<!-- vanessa:project-progress -->"
END = "<!-- /vanessa:project-progress -->"


def progress_content(original, data):
    body = original.decode("utf-8-sig")
    nl = "\r\n" if "\r\n" in body else "\n"
    block = nl.join([START, "## Project progress", "", *progress.selected_lines(data), END])
    if START in body or END in body:
        if body.count(START) != 1 or body.count(END) != 1 or body.index(END) < body.index(START):
            raise ValueError("The existing progress section has ambiguous markers.")
        start, end = body.index(START), body.index(END) + len(END)
        if START not in body.splitlines() or END not in body.splitlines():
            raise ValueError("The progress markers must each occupy their own line.")
        body = body[:start] + block + body[end:]
    else:
        gap = "" if not body or body.endswith(nl * 2) else nl if body.endswith(nl) else nl * 2
        body += gap + block + nl
    return (b"\xef\xbb\xbf" if original.startswith(b"\xef\xbb\xbf") else b"") + body.encode()


def review_digest(proposed, data):
    # Bind identical-looking lines from different saved records to their selected keys.
    return hashlib.sha256(proposed + b"\0" + json.dumps(data, sort_keys=True).encode()).hexdigest()


def review(row):
    name = row["path"]
    diff = difflib.unified_diff(
        row["original"].decode().splitlines(keepends=True),
        row["proposed"].decode().splitlines(keepends=True),
        fromfile="original/" + name,
        tofile="proposed/" + name,
    )
    return {
        **{k: row[k] for k in ("id", "project_id", "workspace", "path", "digest", "status")},
        "progress": progress.public_evidence(json.loads(row["evidence"]))
        if row.get("evidence")
        else None,
        "diff": "".join(
            line if line.endswith("\n") else line + "\n\\ No newline at end of file\n"
            for line in diff
        ),
    }


class ProjectCoworker:
    def __init__(self, engine, tools):
        self.hub = HubStore(engine)
        self.engine = engine
        if not tools or not tools.settings.tools_enabled or not tools.executor.enabled:
            raise ToolFault("tools_disabled", "Enable scoped tools to review project documents.")
        self.executor = tools.executor
        self.env = self.executor.environment

    def tasks(self, project_id):
        with self.engine.connect() as c:
            rows = c.execute(
                text(
                    "SELECT * FROM hub_tasks WHERE project_id=:id "
                    "ORDER BY updated_at DESC,id LIMIT 20"
                ),
                {"id": project_id},
            ).mappings()
            return [self.hub.unpack(row, "tasks") for row in rows]

    def inspect(self, project, tool, **options):
        arguments = {
            "workspace": project["workspace_id"],
            "path": project["repository_path"] or ".",
        }
        arguments.update(options)
        result = self.executor.execute(tool, arguments, allowed_names={tool})
        return {"status": result.status, "message": result.message, "data": result.data}

    def focus(self, project_id):
        project = self.hub.get("projects", project_id)
        files = git = None
        if project["workspace_id"]:
            project_folder(self.env, project)
            files = self.inspect(project, "list_workspace_files")
            git = self.inspect(project, "git_status")
        with self.engine.connect() as c:
            edits = (
                c.execute(
                    text(
                        "SELECT id,path,status FROM project_edits WHERE project_id=:id "
                        "ORDER BY created_at DESC,rowid DESC LIMIT 50"
                    ),
                    {"id": project_id},
                )
                .mappings()
                .all()
            )
        return {
            "project": project,
            "tasks": self.tasks(project_id),
            "files": files,
            "git": git,
            "edits": [dict(e) for e in edits],
        }

    def collect(self, project_id, name):
        with self.engine.connect() as c:
            c.exec_driver_sql("BEGIN")
            project_row = (
                c.execute(text("SELECT * FROM hub_projects WHERE id=:id"), {"id": project_id})
                .mappings()
                .first()
            )
            if not project_row:
                raise NotFoundError("Project not found.")
            project = self.hub.unpack(project_row, "projects")
            workspace, folder, path = target(self.env, project, name)
            scope = {
                "workspace": workspace,
                "folder": str(folder),
                "project_id": project_id,
                "path": path.relative_to(folder).as_posix(),
            }
            previous = progress.baseline(c, scope)
            snapshot = progress.record_snapshot(c, project)
        head = json.loads(previous["evidence"])["snapshot"].get("head") if previous else None
        git = self.inspect(project, "git_recent_commits", limit=8, since_commit=head)
        return scope, path, progress.evidence(project_id, snapshot, previous, git)

    def propose(self, project_id, name="README.md"):
        scope, path, data = self.collect(project_id, name)
        with opened_target(path) as (handle, identity):
            original = read_bytes(handle, self.env.max_file_bytes)
        if not data["items"]:
            raise ValueError(
                "The available project state already matches the last approved baseline. "
                + " ".join(data["notices"])
            )
        proposed = progress_content(original, data)
        if len(proposed) > self.env.max_file_bytes:
            raise ValueError("The proposed document exceeds the configured size limit.")
        row = dict(
            id=str(uuid4()),
            **scope,
            evidence=json.dumps(data),
            identity=identity,
            original=original,
            proposed=proposed,
            digest=review_digest(proposed, data),
            status="pending",
            created_at=timestamp(),
        )
        with self.engine.begin() as c:
            c.exec_driver_sql("BEGIN IMMEDIATE")
            existing = c.scalar(
                text(
                    "SELECT id FROM project_edits JOIN progress_reviews ON edit_id=id "
                    "WHERE evidence=:evidence AND project_id=:project_id "
                    "AND workspace=:workspace "
                    "AND folder=:folder AND path=:path AND identity=:identity AND digest=:digest "
                    "AND original=:original AND status='pending' LIMIT 1"
                ),
                row,
            )
            if existing:
                row["id"] = existing
                return review(row)
            c.execute(
                text(
                    "INSERT INTO project_edits (id,project_id,workspace,folder,path,identity,"
                    "original,proposed,digest,status,created_at) VALUES (:id,:project_id,"
                    ":workspace,:folder,:path,:identity,:original,:proposed,"
                    ":digest,:status,:created_at)"
                ),
                row,
            )
            c.execute(
                text("INSERT INTO progress_reviews(edit_id,evidence) VALUES(:id,:evidence)"), row
            )
        return review(row)

    def lookup(self, project_id, edit_id):
        project = self.hub.get("projects", project_id)
        with self.engine.connect() as c:
            row = (
                c.execute(
                    text(
                        "SELECT e.*,r.evidence FROM project_edits e LEFT JOIN progress_reviews r "
                        "ON r.edit_id=e.id WHERE e.project_id=:p AND e.id=:e"
                    ),
                    {"p": project_id, "e": edit_id},
                )
                .mappings()
                .first()
            )
        if not row:
            raise NotFoundError("Project edit not found.")
        workspace, folder, path = target(self.env, project, row["path"])
        if workspace != row["workspace"] or str(folder) != row["folder"]:
            raise ConversationConflict(
                "The associated project folder changed. Prepare a fresh proposal."
            )
        return dict(row), path

    def select_items(self, project_id, edit_id, digest, keys):
        row, _ = self.lookup(project_id, edit_id)
        if row["status"] != "pending" or not row["evidence"] or digest != row["digest"]:
            raise ConversationConflict("The review changed. Reopen the current diff.")
        data = json.loads(row["evidence"])
        valid = {item["key"] for item in data["items"]}
        chosen = set(keys)
        if not chosen or not chosen <= valid or len(chosen) != len(keys):
            raise ValueError("Choose one or more distinct items from this proposal.")
        data["selected"] = [item["key"] for item in data["items"] if item["key"] in chosen]
        proposed = progress_content(row["original"], data)
        revised = dict(
            row, proposed=proposed, digest=review_digest(proposed, data), evidence=json.dumps(data)
        )
        with self.engine.begin() as c:
            changed = c.execute(
                text(
                    "UPDATE project_edits SET proposed=:proposed,digest=:digest WHERE id=:id "
                    "AND status='pending' AND digest=:old"
                ),
                {**revised, "old": digest},
            ).rowcount
            if changed != 1:
                raise ConversationConflict("Another review changed this proposal. Reopen it.")
            c.execute(
                text("UPDATE progress_reviews SET evidence=:evidence WHERE edit_id=:id"), revised
            )
        return review(revised)

    def change(self, project_id, edit_id, digest, action):
        row, path = self.lookup(project_id, edit_id)
        if digest != row["digest"]:
            raise ConversationConflict("The approval does not match the reviewed proposal.")
        if action == "discard":
            self.transition(row, "pending", "discarded")
            return review(row)

        undo = action == "undo"
        initial, intent, final = (
            ("applied", "undoing", "undone") if undo else ("pending", "applying", "applied")
        )
        source, desired = (
            (row["proposed"], row["original"]) if undo else (row["original"], row["proposed"])
        )
        if row["status"] not in {initial, intent}:
            raise ConversationConflict("This action was already handled or is no longer available.")
        with opened_target(path, writing=True) as (handle, identity):
            if identity != row["identity"]:
                raise ConversationConflict("The file was replaced. Prepare a fresh proposal.")
            current = read_bytes(handle, self.env.max_file_bytes)
            recovering = row["status"] == intent
            if current != source and not (recovering and current == desired):
                raise ConversationConflict("The file changed. Existing changes were preserved.")
            if not recovering:
                # Commit original bytes and the approval receipt before touching the document.
                self.transition(row, initial, intent)
            if current != desired:
                try:
                    self.write_verified(handle, desired)
                except OSError:
                    # Keep the durable intent and original snapshot if recovery itself fails.
                    self.write_verified(handle, source)
                    self.transition(row, intent, initial)
                    raise
            self.transition(row, intent, final)
        return review(row)

    @staticmethod
    def write_verified(handle, value):
        handle.seek(0)
        if handle.write(value) != len(value):
            raise OSError("Incomplete file write.")
        handle.truncate()
        os.fsync(handle.fileno())
        handle.seek(0)
        if handle.read(len(value) + 1) != value:
            raise OSError("File verification failed.")

    def transition(self, row, expected, status):
        with self.engine.begin() as c:
            c.exec_driver_sql("BEGIN IMMEDIATE")
            if row.get("evidence") and status in {"applying", "undoing"}:
                active = progress.baseline(c, row)
                active_id = active["id"] if active else None
                expected_id = (
                    row["id"] if status == "undoing" else json.loads(row["evidence"])["baseline_id"]
                )
                if active_id != expected_id:
                    raise ConversationConflict(
                        "The approved baseline changed. Reopen the latest update."
                    )
            changed = c.execute(
                text(
                    "UPDATE project_edits SET status=:s WHERE id=:id "
                    "AND status=:old AND digest=:digest"
                ),
                {"s": status, "id": row["id"], "old": expected, "digest": row["digest"]},
            ).rowcount
            if changed != 1:
                raise ConversationConflict("Another review changed this proposal. Reopen it.")
            if status == "applied" and row.get("evidence"):
                c.execute(
                    text(
                        "UPDATE progress_reviews SET approved_at=:now,approved_order="
                        "(SELECT coalesce(max(approved_order),0)+1 FROM progress_reviews) "
                        "WHERE edit_id=:id"
                    ),
                    {"now": timestamp(), "id": row["id"]},
                )
            self.hub.event("project_edit_" + status, row["id"], connection=c)
        row["status"] = status
