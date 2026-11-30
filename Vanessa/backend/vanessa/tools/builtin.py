import json
import os
import re
import stat
import subprocess
import threading
import time
from datetime import datetime
from pathlib import Path

from vanessa.tools.types import ToolEnvironment, ToolFault
from vanessa.tools.workspaces import excluded, is_link, opened_file_path, workspace_path

TEXT_EXTENSIONS = {
    ".py",
    ".md",
    ".txt",
    ".json",
    ".yaml",
    ".yml",
    ".toml",
    ".ini",
    ".cfg",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".css",
    ".html",
    ".svg",
    ".sql",
    ".cs",
    ".java",
    ".c",
    ".h",
    ".cpp",
    ".hpp",
    ".rs",
    ".go",
    ".xml",
    ".csv",
    ".tsv",
}


def check_deadline(deadline: float) -> None:
    if time.monotonic() >= deadline:
        raise ToolFault("timeout", "Tool execution reached its time limit.")


def get_current_datetime(args, environment: ToolEnvironment, deadline: float) -> dict:
    now = datetime.now().astimezone()
    return {
        "iso": now.isoformat(timespec="seconds"),
        "date": now.date().isoformat(),
        "time": now.time().isoformat(timespec="seconds"),
        "timezone": now.tzname(),
        "utc_offset": now.strftime("%z"),
        "unix_timestamp": int(now.timestamp()),
    }


def list_workspace_files(args, environment: ToolEnvironment, deadline: float) -> dict:
    workspace, root, directory = workspace_path(environment, args.workspace, args.path)
    if not directory.is_dir():
        raise ToolFault("not_directory", "The approved path is not a directory.")
    entries, pending = [], [(directory, 1)]
    visited, size, truncated = 0, 0, False
    while pending:
        parent, depth = pending.pop(0)
        check_deadline(deadline)
        workspace_path(environment, workspace, parent.relative_to(root).as_posix())
        with os.scandir(parent) as iterator:
            for entry in iterator:
                check_deadline(deadline)
                visited += 1
                if visited > environment.max_scan_entries:
                    truncated = True
                    break
                path = Path(entry.path)
                relative = path.relative_to(root)
                if excluded(relative, environment) or is_link(path):
                    continue
                _, _, resolved = workspace_path(environment, workspace, relative.as_posix())
                kind = "directory" if resolved.is_dir() else "file"
                item = {"path": relative.as_posix(), "kind": kind}
                cost = len(json.dumps(item))
                if len(entries) >= args.limit or size + cost > environment.max_output_chars - 600:
                    truncated = True
                    break
                entries.append(item)
                size += cost
                if kind == "directory" and depth < args.depth:
                    pending.append((resolved, depth + 1))
        if truncated:
            break
    return {
        "workspace": workspace,
        "entries": sorted(entries, key=lambda item: item["path"]),
        "count": len(entries),
        "truncated": truncated,
    }


def read_workspace_file(args, environment: ToolEnvironment, deadline: float) -> dict:
    workspace, root, path = workspace_path(environment, args.workspace, args.path)
    if path.suffix.casefold() not in TEXT_EXTENSIONS and path.name != ".gitignore":
        raise ToolFault("unsupported_file_type", "Only approved UTF-8 text file types can be read.")
    check_deadline(deadline)
    with path.open("rb") as handle:
        opened = opened_file_path(handle, path)
        if not opened.is_relative_to(root) or excluded(opened.relative_to(root), environment):
            raise ToolFault("outside_workspace", "The opened file is outside the permitted scope.")
        metadata = os.fstat(handle.fileno())
        if not stat.S_ISREG(metadata.st_mode) or metadata.st_nlink > 1:
            raise ToolFault(
                "unsupported_file", "Only regular files without hard links can be read."
            )
        if metadata.st_size > environment.max_file_bytes:
            raise ToolFault("file_too_large", "The file exceeds the configured read-size limit.")
        raw = handle.read(environment.max_file_bytes + 1)
    check_deadline(deadline)
    if len(raw) > environment.max_file_bytes:
        raise ToolFault("file_too_large", "The file exceeds the configured read-size limit.")
    if b"\0" in raw:
        raise ToolFault("binary_file", "Binary files are not supported.")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ToolFault("unsupported_encoding", "The file is not valid UTF-8 text.") from exc
    limit = min(args.max_chars, max(1, environment.max_output_chars - 800))
    return {
        "workspace": workspace,
        "path": path.relative_to(root).as_posix(),
        "text": text[:limit],
        "characters": min(len(text), limit),
        "truncated": len(text) > limit,
    }


def clean_environment() -> dict[str, str]:
    keys = (
        "SYSTEMROOT",
        "WINDIR",
        "USERPROFILE",
        "APPDATA",
        "LOCALAPPDATA",
        "TEMP",
        "TMP",
        "PROGRAMFILES",
        "PROGRAMFILES(X86)",
        "COMSPEC",
        "LANG",
    )
    environment = {key: value for key, value in os.environ.items() if key.upper() in keys}
    system_root = os.environ.get("SYSTEMROOT", "C:\\Windows")
    environment["PATH"] = (
        str(Path(system_root) / "System32") if os.name == "nt" else "/usr/bin:/bin"
    )
    environment["PYTHONIOENCODING"] = "utf-8"
    return environment


def _safe_repository(args, environment: ToolEnvironment, deadline: float) -> tuple[str, Path, Path]:
    workspace, root, repository = workspace_path(environment, args.workspace, args.path)
    gitdir = repository / ".git"
    if not repository.is_dir() or not gitdir.is_dir() or is_link(gitdir):
        raise ToolFault(
            "not_repository",
            "Choose the root of an approved repository with a local .git directory.",
        )
    if (gitdir / "commondir").exists() or (gitdir / "objects/info/alternates").exists():
        raise ToolFault(
            "external_git_metadata", "External Git directories/object stores are not supported."
        )
    count = 0
    for parent, directories, files in os.walk(gitdir, followlinks=False):
        check_deadline(deadline)
        for name in [*directories, *files]:
            path = Path(parent) / name
            count += 1
            if count > environment.max_scan_entries:
                raise ToolFault(
                    "repository_limit", "Repository metadata exceeds the configured scan limit."
                )
            if is_link(path) or not path.resolve(strict=True).is_relative_to(root):
                raise ToolFault("external_git_metadata", "Linked Git metadata is blocked.")
    config = gitdir / "config"
    if config.exists():
        if config.stat().st_size > 65536:
            raise ToolFault(
                "unsafe_git_config", "Repository configuration exceeds the supported limit."
            )
        content = config.read_text(encoding="utf-8")
        if re.search(r"^\s*\[\s*(?:include(?:if)?|filter)(?:\s|\])", content, re.I | re.M):
            raise ToolFault(
                "unsafe_git_config", "Git includes and executable filter configuration are blocked."
            )
    return workspace, repository, gitdir


def _git(
    args, environment: ToolEnvironment, deadline: float, command: list[str]
) -> tuple[str, bytes]:
    workspace, repository, gitdir = _safe_repository(args, environment, deadline)
    if not environment.git_executable:
        raise ToolFault(
            "git_unavailable", "Git is not configured or installed; no installation was attempted."
        )
    executable = Path(environment.git_executable)
    env = clean_environment()
    env.update(
        GIT_CONFIG_NOSYSTEM="1",
        GIT_CONFIG_GLOBAL=os.devnull,
        GIT_CONFIG_SYSTEM=os.devnull,
        GIT_TERMINAL_PROMPT="0",
        GIT_OPTIONAL_LOCKS="0",
    )
    env["PATH"] = str(executable.parent) + os.pathsep + env["PATH"]
    argv = [
        str(executable),
        "--no-pager",
        "--no-optional-locks",
        f"--git-dir={gitdir}",
        f"--work-tree={repository}",
        "-c",
        "core.fsmonitor=false",
        "-c",
        "core.bare=false",
        "-c",
        "core.hooksPath=" + os.devnull,
        "-c",
        "core.untrackedCache=false",
        "-c",
        "maintenance.auto=0",
        "-c",
        "gc.auto=0",
        *command,
    ]
    # A bounded reader avoids unbounded capture_output allocations for large repositories.
    process = subprocess.Popen(
        argv,
        cwd=repository,
        env=env,
        shell=False,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )
    output = []
    cap = environment.max_output_chars * 4 + 4096

    def read():
        output.append(process.stdout.read(cap + 1))
        if len(output[0]) > cap:
            process.kill()

    reader = threading.Thread(target=read, daemon=True)
    reader.start()
    try:
        process.wait(timeout=max(0.01, deadline - time.monotonic() - 0.3))
    except subprocess.TimeoutExpired as exc:
        process.kill()
        process.wait(timeout=1)
        raise ToolFault("timeout", "Git inspection reached its time limit.") from exc
    finally:
        reader.join(timeout=1)
        process.stdout.close()
    raw = output[0] if output else b""
    if len(raw) > cap:
        raise ToolFault("output_limit", "Git output exceeds the configured limit.")
    if process.returncode:
        raise ToolFault("git_failed", "Git inspection failed; no write operation was requested.")
    return workspace, raw


def git_status(args, environment: ToolEnvironment, deadline: float) -> dict:
    workspace, raw = _git(
        args,
        environment,
        deadline,
        [
            "status",
            "--porcelain=v1",
            "-z",
            "--branch",
            "--untracked-files=normal",
            "--ignore-submodules=all",
        ],
    )
    parts = raw.decode("utf-8", errors="replace").split("\0")
    branch = parts.pop(0).removeprefix("## ") if parts and parts[0].startswith("## ") else "unknown"
    changed, index = [], 0
    while index < len(parts) and parts[index]:
        value = parts[index]
        changed.append({"status": value[:2], "path": value[3:]})
        index += 2 if "R" in value[:2] or "C" in value[:2] else 1
    return {
        "workspace": workspace,
        "branch": branch,
        "changed_files": changed[:100],
        "count": len(changed),
        "truncated": len(changed) > 100,
    }


def git_recent_commits(args, environment: ToolEnvironment, deadline: float) -> dict:
    revisions = []
    head = None
    if args.since_commit:
        workspace, raw_head = _git(args, environment, deadline, ["rev-parse", "--verify", "HEAD"])
        head = raw_head.decode("ascii").strip()
        if not re.fullmatch(r"(?:[0-9a-f]{40}|[0-9a-f]{64})", head):
            raise ToolFault("git_failed", "Cannot verify the current commit.")
        try:
            _git(
                args,
                environment,
                deadline,
                ["merge-base", "--is-ancestor", args.since_commit, head],
            )
        except ToolFault as exc:
            if exc.code != "git_failed":
                raise
            return {
                "workspace": workspace,
                "head": head,
                "comparison": "unavailable",
                "commits": [],
                "count": 0,
            }
        revisions = [args.since_commit + ".." + head, "--"]
    workspace, raw = _git(
        args,
        environment,
        deadline,
        [
            "log",
            f"-n{args.limit + 1}",
            "--no-show-signature",
            "--no-decorate",
            "--format=%H%x00%aI%x00%an%x00%s",
            *revisions,
        ],
    )
    commits = []
    for line in raw.decode("utf-8", errors="replace").splitlines():
        parts = line.split("\0", 3)
        if len(parts) == 4:
            commits.append(
                {
                    "sha": parts[0],
                    "date": parts[1],
                    "author": parts[2][:100],
                    "subject": parts[3][:300],
                }
            )
    shown = commits[: args.limit]
    return {
        "workspace": workspace,
        "head": head or (shown[0]["sha"] if shown else None),
        "commits": shown,
        "count": len(shown),
        "truncated": len(commits) > len(shown),
        "comparison": "range" if revisions else "recent",
    }


def open_application(args, environment: ToolEnvironment, deadline: float) -> dict:
    if os.name != "nt":
        raise ToolFault("windows_required", "Application launching is supported only on Windows.")
    executable = environment.applications.get(args.application)
    if (
        not executable
        or not Path(executable).is_file()
        or Path(executable).suffix.casefold() != ".exe"
    ):
        raise ToolFault(
            "application_not_allowed", "That application is not installed and allowlisted."
        )
    check_deadline(deadline)
    process = subprocess.Popen(
        [executable],
        shell=False,
        env=clean_environment(),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        cwd=str(Path(executable).parent),
    )
    return {
        "application": args.application,
        "pid": process.pid,
        "launch_accepted": True,
        "note": "Process launch accepted; window readiness is not verified.",
    }
