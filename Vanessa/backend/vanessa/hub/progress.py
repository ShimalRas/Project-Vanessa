"""Compare frozen local project records and build selectable, inspectable evidence."""

import hashlib
import json
from collections import Counter

from sqlalchemy import text


def clean(value):
    return " ".join(value.split()).replace("<!--", "&lt;!--")


def baseline(connection, scope):
    return (
        connection.execute(
            text(
                "SELECT e.id,r.evidence,r.approved_at FROM progress_reviews r "
                "JOIN project_edits e ON e.id=r.edit_id WHERE e.project_id=:project_id "
                "AND e.workspace=:workspace AND e.folder=:folder AND e.path=:path "
                "AND r.approved_order IS NOT NULL AND e.status IN ('applied','undoing') "
                "ORDER BY r.approved_order DESC LIMIT 1"
            ),
            scope,
        )
        .mappings()
        .first()
    )


def record_snapshot(connection, project):
    # Include older linked tasks outside the recent-tasks HUD page.
    rows = connection.execute(
        text(
            "SELECT id,json_extract(data,'$.title'),json_extract(data,'$.status') FROM hub_tasks "
            "WHERE project_id=:id ORDER BY updated_at DESC,id"
        ),
        {"id": project["id"]},
    )
    milestones = {}
    for title, total in Counter(m["title"] for m in project["milestones"]).items():
        done = sum(m["completed"] for m in project["milestones"] if m["title"] == title)
        milestones[title] = {"done": done, "total": total}
    return {
        "name": project["name"],
        "status": project["status"],
        "notes": project["notes"],
        "tasks": {id: {"title": title, "status": status} for id, title, status in rows},
        "milestones": milestones,
    }


def milestone_state(value):
    if value["total"] == 1:
        return "complete" if value["done"] else "open"
    return f"{value['done']} of {value['total']} complete"


def task_state(task):
    return f"{clean(task['title'])} ({task['status'].replace('_', ' ')})"


def evidence(project_id, snapshot, previous, git):
    prior = json.loads(previous["evidence"])["snapshot"] if previous else {}
    items = []
    notices = []

    def add(kind, key, line, source_id, before, after):
        items.append(
            {
                "key": kind + ":" + key,
                "line": line,
                "kind": kind,
                "source_id": source_id,
                "before": before,
                "after": after,
            }
        )

    if not previous or (prior["name"], prior["status"]) != (snapshot["name"], snapshot["status"]):
        current = f"{clean(snapshot['name'])} ({snapshot['status']})"
        old = f"{clean(prior['name'])} ({prior['status']})" if previous else ""
        add(
            "project",
            "status",
            current if not old else f"{old} → {current}",
            project_id,
            old,
            current,
        )
    if prior.get("notes", "") != snapshot["notes"]:
        add(
            "project",
            "notes",
            clean(snapshot["notes"]) or "Project notes cleared.",
            project_id,
            prior.get("notes", ""),
            snapshot["notes"],
        )
    for title in dict.fromkeys([*snapshot["milestones"], *prior.get("milestones", {})]):
        old = prior.get("milestones", {}).get(title)
        value = snapshot["milestones"].get(title)
        if value == old:
            continue
        before = milestone_state(old) if old else ""
        after = milestone_state(value) if value else "no longer listed"
        label = clean(title)
        state = f"{before} → {after}" if before else after
        add(
            "milestone",
            hashlib.sha256(title.encode()).hexdigest(),
            f"- {label} ({state})",
            project_id,
            before,
            after,
        )
    for id in dict.fromkeys([*snapshot["tasks"], *prior.get("tasks", {})]):
        old = prior.get("tasks", {}).get(id)
        value = snapshot["tasks"].get(id)
        if value == old:
            continue
        before = task_state(old) if old else ""
        after = task_state(value) if value else "no longer linked"
        line = f"- {before} → {after}" if before else f"- {after}"
        add("task", id, line, id, before, after)
    data = git["data"] if git["status"] == "success" else {}
    snapshot["head"] = data.get("head")
    if not snapshot["head"]:
        # A temporary Git outage must not erase the last verified comparison point.
        snapshot["head"] = prior.get("head")
        notices.append("Git history is unavailable. Commit changes could not be checked.")
    elif previous and (not prior.get("head") or data.get("comparison") != "range"):
        notices.append("Git history cannot be compared with the approved commit.")
        head = snapshot["head"]
        add(
            "commit",
            head,
            f"- Git comparison point: {head[:12]}",
            head,
            prior.get("head") or "",
            "Current verified HEAD; earlier commit changes are unknown.",
        )
    else:
        for commit in data.get("commits", []):
            sha = commit["sha"]
            line = f"- {sha[:12]} {clean(commit['subject'])}"
            add(
                "commit",
                sha,
                line,
                sha,
                "",
                f"{commit['date']} · {commit['author']} · {commit['subject']}",
            )
        if data.get("truncated"):
            notices.append("Only the most recent eight commits are shown.")
    if not previous:
        notices.insert(
            0, "No approved baseline exists for this document. These are current records."
        )
    return {
        "baseline_id": previous["id"] if previous else None,
        "baseline_at": previous["approved_at"] if previous else None,
        "snapshot": snapshot,
        "items": items,
        "selected": [item["key"] for item in items],
        "notices": notices,
    }


def public_evidence(data):
    return {k: v for k, v in data.items() if k != "snapshot"}


def selected_lines(data):
    selected = set(data["selected"])
    lines = [
        "### Changes since the last approved update"
        if data["baseline_id"]
        else "### Current project snapshot"
    ]
    for kind, heading in [
        ("project", ""),
        ("milestone", "Milestones"),
        ("task", "Tasks"),
        ("commit", "Commits"),
    ]:
        group = [
            item["line"]
            for item in data["items"]
            if item["key"] in selected and item["kind"] == kind
        ]
        if group:
            lines.extend(["", heading, *group] if heading else ["", *group])
    return lines
