"""Fixed Windows operations. No shell, model paths, page reading or CLI passthrough."""

import ctypes
import os
import subprocess
import time
from pathlib import Path
from urllib.parse import urlencode

from vanessa.tools.builtin import clean_environment, list_workspace_files, read_workspace_file
from vanessa.tools.types import ListFilesInput, ToolFault
from vanessa.tools.urls import approved_browser, destination_url
from vanessa.tools.workspaces import workspace_path


def windows_only():
    if os.name != "nt":
        raise ToolFault("platform_unavailable", "This operation requires Windows.")


def launch(executable, arguments=()):
    windows_only()
    try:
        proc = subprocess.Popen(
            [str(executable), *arguments],
            shell=False,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            cwd=str(Path(executable).parent),
            env=clean_environment(),
        )
    except OSError as exc:
        raise ToolFault(
            "windows_policy_blocked" if getattr(exc, "winerror", None) == 4551 else "launch_failed",
            "Windows did not accept the launch; security protections were unchanged.",
        ) from exc
    return {
        "pid": proc.pid,
        "launch_accepted": True,
        "window_verified": False,
        "note": "Launch accepted. Window readiness and page loading are not verified.",
    }


def browser_launch(browser, environment, url=None):
    windows_only()
    browser = approved_browser(browser, environment)
    if browser == "default":
        # Only our validated HTTP(S) URL reaches the OS protocol association.
        try:
            os.startfile(url or "https://www.google.com/")
        except OSError as exc:
            raise ToolFault(
                "launch_failed", "The approved default browser could not be launched."
            ) from exc
        result = {
            "launch_accepted": True,
            "window_verified": False,
            "note": "Default HTTP(S) handler invoked; page loading is not verified.",
        }
    else:
        result = launch(environment.browsers[browser], [url] if url else [])
    return {**result, "browser": browser, "url": url, "page_verified": False}


def open_website(args, environment, deadline):
    return browser_launch(args.browser, environment, destination_url(args.destination, environment))


def open_browser(args, environment, deadline):
    return browser_launch(args.browser, environment)


def web_search(args, environment, deadline):
    url = "https://www.google.com/search?" + urlencode({"q": args.query})
    result = browser_launch(args.browser, environment, destination_url(url, environment))
    return {
        **result,
        "contents_read": False,
        "note": "Search results requested in browser; contents were not read or verified.",
    }


def list_approved_applications(args, environment, deadline):
    return {
        "applications": list(environment.applications),
        "browsers": list(environment.browsers),
        "default_browser_approved": environment.allow_default_browser,
    }


def check_application_running(args, environment, deadline):
    windows_only()
    if args.application not in environment.applications:
        raise ToolFault("application_not_allowed", "That application is not approved.")
    from ctypes import wintypes

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    psapi = ctypes.WinDLL("psapi", use_last_error=True)
    psapi.EnumProcesses.argtypes = [
        ctypes.POINTER(wintypes.DWORD),
        wintypes.DWORD,
        ctypes.POINTER(wintypes.DWORD),
    ]
    psapi.EnumProcesses.restype = wintypes.BOOL
    kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
    kernel.OpenProcess.restype = wintypes.HANDLE
    kernel.QueryFullProcessImageNameW.argtypes = [
        wintypes.HANDLE,
        wintypes.DWORD,
        wintypes.LPWSTR,
        ctypes.POINTER(wintypes.DWORD),
    ]
    kernel.QueryFullProcessImageNameW.restype = wintypes.BOOL
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    values = (wintypes.DWORD * 4096)()
    size = wintypes.DWORD()
    if not psapi.EnumProcesses(values, ctypes.sizeof(values), ctypes.byref(size)):
        raise ToolFault("process_query_failed", "Windows process enumeration failed.")
    matches = []
    inaccessible = 0
    expected = str(Path(environment.applications[args.application]).resolve()).casefold()
    for pid in values[: size.value // ctypes.sizeof(wintypes.DWORD)]:
        if time.monotonic() >= deadline:
            raise ToolFault("timeout", "Process observation exceeded its time budget.")
        handle = kernel.OpenProcess(0x1000, False, pid)
        if not handle:
            inaccessible += 1
            continue
        try:
            buffer = ctypes.create_unicode_buffer(32768)
            length = wintypes.DWORD(len(buffer))
            if kernel.QueryFullProcessImageNameW(handle, 0, buffer, ctypes.byref(length)):
                if buffer.value.casefold() == expected:
                    matches.append(pid)
            else:
                inaccessible += 1
        finally:
            kernel.CloseHandle(handle)
    return {
        "application": args.application,
        "running": bool(matches),
        "pids": matches[:100],
        "window_verified": False,
        "inaccessible_processes": inaccessible,
        "scan_truncated": size.value == ctypes.sizeof(values),
        "note": "Exact configured executable image observation; inaccessible "
        "processes and wrappers cannot be ruled out.",
    }


def open_approved_folder(args, environment, deadline):
    _, _, path = workspace_path(environment, args.workspace, args.path)
    if not path.is_dir():
        raise ToolFault("not_directory", "The approved path is not a directory.")
    exe = Path(os.environ.get("SYSTEMROOT", "C:/Windows")) / "explorer.exe"
    return {**launch(exe, [str(path)]), "workspace": args.workspace, "path": args.path}


def open_approved_file(args, environment, deadline):
    # Read-only Hub preview avoids executing script/document associations.
    return {
        **read_workspace_file(args, environment, deadline),
        "view": "hub_preview",
        "note": "Opened a bounded read-only text preview in Vanessa Hub.",
    }


def search_workspace_files(args, environment, deadline):
    result = list_workspace_files(
        ListFilesInput(workspace=args.workspace, path=args.path, depth=args.depth, limit=500),
        environment,
        deadline,
    )
    entries = [e for e in result["entries"] if args.query.casefold() in e["path"].casefold()]
    return {
        **result,
        "entries": entries[: args.limit],
        "count": min(len(entries), args.limit),
        "truncated": result.get("truncated", False) or len(entries) > args.limit,
        "note": "Literal filename search within bounded approved listing, not file contents.",
    }
