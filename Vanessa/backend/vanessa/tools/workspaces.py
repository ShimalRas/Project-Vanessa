import fnmatch
import os
from pathlib import Path, PureWindowsPath

from vanessa.tools.types import ToolEnvironment, ToolFault

BLOCKED_PARTS = {
    ".git",
    ".ssh",
    ".aws",
    ".codex",
    ".agents",
    ".venv",
    ".tmp",
    "data",
    "node_modules",
    "__pycache__",
    ".vscode",
    ".idea",
}
BLOCKED_NAMES = {"auth.json", "credentials", "credentials.json", "id_rsa", "id_ed25519"}


def is_link(path: Path) -> bool:
    return path.is_symlink() or path.is_junction()


def excluded(path: Path, environment: ToolEnvironment) -> bool:
    for part in path.parts:
        name = part.casefold()
        if (
            name in BLOCKED_PARTS
            or name in BLOCKED_NAMES
            or name.startswith(".env")
            or name.startswith("secrets.")
            or name.endswith((".pem", ".key", ".sqlite3", ".db"))
            or any(
                fnmatch.fnmatch(name, pattern.casefold())
                for pattern in environment.excluded_patterns
            )
        ):
            return True
    return False


def workspace_path(
    environment: ToolEnvironment, workspace: str | None, relative: str
) -> tuple[str, Path, Path]:
    if workspace is None:
        if len(environment.workspaces) != 1:
            raise ToolFault(
                "workspace_required", "Choose a configured workspace ID using /workspaces."
            )
        workspace = next(iter(environment.workspaces))
    if workspace not in environment.workspaces:
        raise ToolFault("workspace_not_approved", "That workspace is not approved.")
    windows = PureWindowsPath(relative)
    if (
        windows.is_absolute()
        or windows.drive
        or windows.is_reserved()
        or relative.startswith(("/", "\\"))
        or "\x00" in relative
        or ":" in relative
    ):
        raise ToolFault(
            "path_blocked", "Only relative paths inside an approved workspace are allowed."
        )
    parts = relative.replace("\\", "/").split("/")
    if ".." in parts:
        raise ToolFault("path_traversal", "Parent-directory traversal is blocked.")
    local = Path(*[part for part in parts if part not in {"", "."}])
    if excluded(local, environment):
        raise ToolFault(
            "sensitive_path", "Private data, credential, and internal directories are excluded."
        )
    root = Path(environment.workspaces[workspace])
    candidate = root
    for part in local.parts:
        candidate /= part
        if is_link(candidate):
            raise ToolFault("link_blocked", "Symlinks and directory junctions are not supported.")
    try:
        resolved = candidate.resolve(strict=True)
        if not resolved.is_relative_to(root):
            raise ToolFault("outside_workspace", "Path is outside the approved workspace.")
        if excluded(resolved.relative_to(root), environment):
            raise ToolFault("sensitive_path", "Resolved private/internal paths are excluded.")
    except (OSError, RuntimeError) as exc:
        raise ToolFault("path_unavailable", "The approved path is unavailable.") from exc
    return workspace, root, resolved


def opened_file_path(handle, fallback: Path) -> Path:
    """Check the opened handle before reading, including Windows junction/symlink races."""
    if os.name == "nt":
        import ctypes
        import msvcrt
        from ctypes import wintypes

        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        function = kernel.GetFinalPathNameByHandleW
        function.argtypes = [wintypes.HANDLE, wintypes.LPWSTR, wintypes.DWORD, wintypes.DWORD]
        function.restype = wintypes.DWORD
        buffer = ctypes.create_unicode_buffer(32768)
        length = function(msvcrt.get_osfhandle(handle.fileno()), buffer, len(buffer), 0)
        if length == 0 or length >= len(buffer):
            raise ToolFault("path_unavailable", "Cannot verify the opened file's location.")
        value = buffer.value
        if value.startswith("\\\\?\\UNC\\"):
            value = "\\\\" + value[8:]
        elif value.startswith("\\\\?\\"):
            value = value[4:]
        return Path(value).resolve(strict=True)
    descriptor = Path(f"/proc/self/fd/{handle.fileno()}")
    if descriptor.exists():
        return descriptor.resolve(strict=True)
    return fallback.resolve(strict=True)
