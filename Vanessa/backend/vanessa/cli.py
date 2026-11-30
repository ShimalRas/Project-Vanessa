import argparse
import json
import logging
import sqlite3
import sys
import unicodedata
from pathlib import Path

from sqlalchemy.exc import SQLAlchemyError

from vanessa import __version__
from vanessa.core.errors import VanessaError
from vanessa.core.orchestrator import Runtime, build_runtime
from vanessa.core.settings import Settings, load_settings
from vanessa.memory.cli import add_memory_parser, handle_chat_memory, run_memory_command
from vanessa.tools.cli import show_tool_command
from vanessa.tools.types import ApprovalRequest

HELP = (
    "/help  /status  /new [title]  /sessions  /resume ID  /history  /quit\n"
    "/remember TEXT  /memories  /memory-search QUERY  /memory-show ID  /memory-edit ID TEXT\n"
    "/forget ID  /memory-stats  /memory-candidates  /memory-confirm ID\n"
    "/memory-export NEW_PATH  /memory-backup NEW_PATH\n"
    "/tools  /permissions  /tool-history  /workspaces"
)


def terminal_text(text: str) -> str:
    """Prevent model output and saved titles from emitting terminal control sequences."""
    return "".join(c for c in text if c in "\n\t" or not unicodedata.category(c).startswith("C"))


def print_sessions(runtime: Runtime) -> None:
    sessions = runtime.store.list()
    if not sessions:
        print("No conversations yet.")
    for session in sessions:
        print(f"{session.id}  {session.updated_at}  {terminal_text(session.title)}")


def print_history(runtime: Runtime, session_id: str) -> None:
    for message in runtime.store.export(session_id)["messages"]:
        print(f"{message['role']}: {terminal_text(message['content'])}\n")


def print_provider_status(settings: Settings) -> None:
    status = settings.provider_status()
    print(
        f"Provider: {status['provider']} | Mode: LOCAL-ONLY | Model: {status['model']}\n"
        f"Endpoint: {status['endpoint']} | Cloud: DISABLED | Automatic fallback: DISABLED\n"
        "Storage: local SQLite"
    )


def chat(runtime: Runtime, args: argparse.Namespace) -> int:
    def approve_tool(request: ApprovalRequest) -> bool:
        print(
            terminal_text(
                f"Tool approval: {request.tool}\n{request.description}\n"
                + json.dumps(request.arguments, ensure_ascii=False)
            )
        )
        if runtime.tools and request.tool == "open_application":
            executable = runtime.tools.executor.environment.applications.get(
                request.arguments.get("application")
            )
            print(terminal_text(f"Configured executable: {executable}"))
        return (
            input("Type LAUNCH to approve this one action, or press Enter to deny: ").strip()
            == "LAUNCH"
        )

    print_provider_status(runtime.settings)
    runtime.router.check()
    session = runtime.store.get(args.session) if args.session else runtime.store.create(args.title)
    print(f"Vanessa {__version__} | local: {runtime.settings.model}")
    print(f"Session: {session.id}\n{HELP}")
    if args.message is not None:
        reply = runtime.orchestrator.chat(session.id, args.message)
        print(f"Vanessa: {terminal_text(reply.content)}")
        return 0
    while True:
        try:
            text = input("\nYou: ").strip()
            if not text:
                continue
            if text in {"/quit", "/exit"}:
                return 0
            if text == "/help":
                print(HELP)
            elif text == "/status":
                print_provider_status(runtime.settings)
            elif text == "/sessions":
                print_sessions(runtime)
            elif text == "/history":
                print_history(runtime, session.id)
            elif text == "/new" or text.startswith("/new "):
                session = runtime.store.create(text[4:].strip() or "New conversation")
                print(f"Session: {session.id}")
            elif text.startswith("/resume "):
                session = runtime.store.get(text[8:].strip())
                print(f"Resumed: {session.id} ({terminal_text(session.title)})")
            elif text == "/remember":
                raise ValueError("Use /remember followed by the information to save.")
            elif text.startswith("/remember "):
                reply = runtime.orchestrator.chat(session.id, text)
                print(f"Vanessa: {terminal_text(reply.content)}")
            elif handle_chat_memory(runtime, text, lambda value: print(terminal_text(value))):
                pass
            elif show_tool_command(
                runtime, text.removeprefix("/"), lambda value: print(terminal_text(value))
            ):
                pass
            elif text.startswith("/"):
                print(f"Unknown command. {HELP}")
            else:
                print("Vanessa is responding...", flush=True)
                reply = runtime.orchestrator.chat(session.id, text, approve_tool=approve_tool)
                print(f"\nVanessa: {terminal_text(reply.content)}")
        except (EOFError, KeyboardInterrupt):
            print("\nChat closed. Saved conversations remain available.")
            return 0
        except (VanessaError, ValueError) as exc:
            print(f"Error: {terminal_text(str(exc))}", file=sys.stderr)


def parser() -> argparse.ArgumentParser:
    result = argparse.ArgumentParser(description="Vanessa: persistent, local-first AI companion")
    result.add_argument("--version", action="version", version=__version__)
    result.add_argument("--home", type=Path, help="Configuration and data directory (default: cwd)")
    commands = result.add_subparsers(dest="command")
    add_memory_parser(commands)
    for name in ("tools", "permissions", "tool-history", "workspaces"):
        tool_parser = commands.add_parser(
            name, help="Inspect tool configuration or redacted audit history"
        )
        if name == "tools":
            tool_parser.add_argument("--json", action="store_true")
    chat_parser = commands.add_parser("chat", help="Start or resume terminal chat")
    chat_parser.add_argument("--session", help="Existing conversation ID")
    chat_parser.add_argument("--title", default="New conversation")
    chat_parser.add_argument("--message", help="Send a single message, then exit")
    commands.add_parser("doctor", help="Check database and installed Ollama model")
    commands.add_parser("status", help="Show local-only policy and check Ollama availability")
    commands.add_parser("sessions", help="List the 100 most recently updated conversations")
    show = commands.add_parser("show", help="Inspect stored conversation messages")
    show.add_argument("session")
    export = commands.add_parser("export", help="Export messages and usage as JSON")
    export.add_argument("session")
    export.add_argument("output", type=Path, help="New file; existing files are never overwritten")
    delete = commands.add_parser("delete", help="Delete a conversation, messages, and usage")
    delete.add_argument("session")
    delete.add_argument("--yes", action="store_true", help="Confirm deletion without a prompt")
    serve = commands.add_parser("serve", help="Run the optional authenticated loopback API")
    serve.add_argument("--port", type=int, default=8765)
    return result


def main(argv: list[str] | None = None) -> int:
    # Windows pipes can default to an ANSI code page even when the console is
    # Unicode. Keep affectionate text, non-English messages, and exports usable.
    for stream in (sys.stdin, sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    args = parser().parse_args(argv)
    if args.command is None:
        args.command, args.session, args.title, args.message = (
            "chat",
            None,
            "New conversation",
            None,
        )
    runtime = None
    logging.basicConfig(
        level=logging.WARNING, format='{"level":"%(levelname)s","event":"%(message)s"}'
    )
    try:
        settings = load_settings(args.home)
        if args.command == "serve":
            try:
                import uvicorn

                from vanessa.api.app import create_app
            except ImportError as exc:
                raise VanessaError(
                    "Install the API extra: python -m pip install -e '.[api]'"
                ) from exc
            if not 1 <= args.port <= 65535:
                raise ValueError("Port must be between 1 and 65535.")
            # Disable URL access logging so transcript IDs aren't written to logs.
            print_provider_status(settings)
            uvicorn.run(create_app(settings), host="127.0.0.1", port=args.port, access_log=False)
            return 0
        runtime = build_runtime(settings)
        match args.command:
            case "chat":
                return chat(runtime, args)
            case "memory":
                return run_memory_command(runtime, args, lambda value: print(terminal_text(value)))
            case "tools" | "permissions" | "tool-history" | "workspaces":
                show_tool_command(
                    runtime,
                    args.command,
                    lambda value: print(terminal_text(value)),
                    as_json=getattr(args, "json", False),
                )
            case "doctor" | "status":
                print_provider_status(settings)
                models = runtime.router.check()
                print(f"Python: {sys.version.split()[0]}\nDatabase: {settings.db_path}")
                print(f"Installed Ollama models: {', '.join(models)}")
                print(
                    f"Ready: {settings.model}. Cloud disabled. "
                    f"Scoped tools enabled: {settings.tools_enabled}."
                )
            case "sessions":
                print_sessions(runtime)
            case "show":
                print_history(runtime, args.session)
            case "export":
                payload = runtime.store.export(args.session)
                with args.output.open("x", encoding="utf-8") as handle:
                    json.dump(payload, handle, ensure_ascii=False, indent=2)
                print(f"Exported: {args.output}")
            case "delete":
                session = runtime.store.get(args.session)
                if not args.yes and input(f"Delete {session.id}? Type DELETE: ") != "DELETE":
                    print("Deletion cancelled.")
                    return 0
                runtime.store.delete(session.id)
                print("Conversation deleted from the active database.")
        return 0
    except (VanessaError, ValueError) as exc:
        print(f"Error: {terminal_text(str(exc))}", file=sys.stderr)
        return 1
    except (SQLAlchemyError, OSError, sqlite3.Error):
        print(
            "Error: local storage or network setup failed. "
            "Check paths, permissions, and disk space.",
            file=sys.stderr,
        )
        return 1
    except (KeyboardInterrupt, EOFError):
        print("\nCancelled.")
        return 130
    finally:
        if runtime:
            runtime.close()
