from __future__ import annotations

import argparse
import json
from dataclasses import asdict
from pathlib import Path
from typing import TYPE_CHECKING

from pydantic import ValidationError

from vanessa.memory.database import backup_database
from vanessa.memory.extraction import classify
from vanessa.memory.records import CATEGORIES, MemoryDraft

if TYPE_CHECKING:
    from collections.abc import Callable

    from vanessa.core.orchestrator import Runtime
    from vanessa.memory.store import MemoryInfo


def add_memory_parser(commands) -> None:
    group = commands.add_parser("memory", help="Manage local long-term memories without inference")
    actions = group.add_subparsers(dest="memory_command", required=True)
    add = actions.add_parser("add", help="Save an explicit memory")
    add.add_argument("content")
    add.add_argument("--category", choices=CATEGORIES)
    add.add_argument("--kind", choices=("factual", "fiction"))
    add.add_argument("--importance", type=int, default=50)
    add.add_argument("--project", help="Optional project identifier/label")
    listing = actions.add_parser("list")
    listing.add_argument("--category", choices=CATEGORIES)
    listing.add_argument("--candidates", action="store_true")
    listing.add_argument("--limit", type=int, default=100)
    listing.add_argument("--offset", type=int, default=0)
    search = actions.add_parser("search")
    search.add_argument("query")
    search.add_argument("--limit", type=int, default=20)
    for command in ("show", "confirm", "forget"):
        action = actions.add_parser(command)
        action.add_argument("memory_id")
        if command == "forget":
            action.add_argument("--yes", action="store_true")
    edit = actions.add_parser("edit", help="Edit and confirm one memory")
    edit.add_argument("memory_id")
    edit.add_argument("content")
    edit.add_argument("--category", choices=CATEGORIES)
    edit.add_argument("--kind", choices=("factual", "fiction"))
    edit.add_argument("--importance", type=int)
    edit.add_argument("--project")
    edit.add_argument("--clear-project", action="store_true")
    actions.add_parser("stats")
    for command in ("export", "backup"):
        action = actions.add_parser(command)
        action.add_argument("output", type=Path)


def render_memory(row: MemoryInfo) -> str:
    return (
        f"{row.id}  {row.category}/{row.kind}  {row.verification}  importance={row.importance}"
        f"\n  {row.content}"
    )


def run_memory_command(runtime: Runtime, args, emit: Callable[[str], None] = print) -> int:
    store = runtime.memories
    try:
        match args.memory_command:
            case "add":
                data = classify(args.content, explicit=True).model_dump()
                data.update(source="manual", importance=args.importance, project_id=args.project)
                if args.category:
                    data["category"] = args.category
                if args.kind:
                    data["kind"] = args.kind
                row = store.add(MemoryDraft(**data))
                emit("Saved memory:\n" + render_memory(row))
            case "list" | "search":
                rows = (
                    store.search(args.query, limit=args.limit)
                    if args.memory_command == "search"
                    else store.list(
                        category=args.category,
                        candidates=args.candidates,
                        limit=args.limit,
                        offset=args.offset,
                    )
                )
                for row in rows:
                    emit(render_memory(row))
                if not rows:
                    emit("No matching memories.")
            case "show":
                emit(json.dumps(asdict(store.get(args.memory_id)), ensure_ascii=False, indent=2))
            case "edit":
                changes = {
                    key: getattr(args, key)
                    for key in ("category", "kind", "importance")
                    if getattr(args, key) is not None
                }
                if args.clear_project and args.project:
                    raise ValueError("Use --project or --clear-project, not both.")
                if args.clear_project or args.project is not None:
                    changes["project_id"] = None if args.clear_project else args.project
                emit(
                    "Updated memory:\n"
                    + render_memory(store.edit(args.memory_id, args.content, **changes))
                )
            case "confirm":
                emit("Confirmed memory:\n" + render_memory(store.confirm(args.memory_id)))
            case "forget":
                row = store.get(args.memory_id)
                if not args.yes:
                    emit(render_memory(row))
                    if input("Forget this memory? Type FORGET: ") != "FORGET":
                        emit("Deletion cancelled.")
                        return 0
                store.delete(row.id)
                emit(
                    "Memory deleted and content cleared. "
                    "Original chats, exports, and backups remain."
                )
            case "stats":
                emit(json.dumps(store.stats(), indent=2))
            case "export":
                store.export_to(args.output)
                emit(f"Exported local memories: {args.output}")
            case "backup":
                backup_database(runtime.engine, args.output)
                emit(f"Backed up the complete SQLite database: {args.output}")
        return 0
    except ValidationError as exc:
        raise ValueError(
            "Invalid memory: use nonblank text up to 4000 characters and importance 0-100."
        ) from exc


def handle_chat_memory(runtime: Runtime, value: str, emit: Callable[[str], None]) -> bool:
    command, _, rest = value.partition(" ")
    rest = rest.strip()
    no_args = {
        "/memories": {
            "memory_command": "list",
            "category": None,
            "candidates": False,
            "limit": 100,
            "offset": 0,
        },
        "/memory-candidates": {
            "memory_command": "list",
            "category": None,
            "candidates": True,
            "limit": 100,
            "offset": 0,
        },
        "/memory-stats": {"memory_command": "stats"},
    }
    if command in no_args:
        if rest:
            raise ValueError(f"{command} takes no arguments.")
        args = no_args[command]
    elif command == "/memory-search":
        args = {"memory_command": "search", "query": rest, "limit": 20}
    elif command in {"/memory-show", "/memory-confirm", "/forget"}:
        args = {
            "memory_command": {
                "/memory-show": "show",
                "/memory-confirm": "confirm",
                "/forget": "forget",
            }[command],
            "memory_id": rest,
            "yes": False,
        }
    elif command == "/memory-edit":
        memory_id, _, content = rest.partition(" ")
        if not content.strip():
            raise ValueError("Use /memory-edit MEMORY_ID revised text.")
        args = {
            "memory_command": "edit",
            "memory_id": memory_id,
            "content": content.strip(),
            "category": None,
            "kind": None,
            "importance": None,
            "project": None,
            "clear_project": False,
        }
    elif command in {"/memory-export", "/memory-backup"}:
        if not rest:
            raise ValueError(f"Use {command} NEW_OUTPUT_PATH.")
        args = {"memory_command": command.removeprefix("/memory-"), "output": Path(rest.strip('"'))}
    else:
        return False
    run_memory_command(runtime, argparse.Namespace(**args), emit)
    return True
