"""Open the existing review target by handle; preserve its ACL, streams and identity."""

import os
import stat
from contextlib import contextmanager
from pathlib import Path

from vanessa.tools.types import ToolFault
from vanessa.tools.workspaces import opened_file_path, workspace_path


def project_folder(environment, project):
    workspace = project["workspace_id"]
    if not workspace:
        raise ToolFault("workspace_required", "Associate this project with an approved workspace.")
    _, root, folder = workspace_path(environment, workspace, project["repository_path"] or ".")
    if not folder.is_dir():
        raise ToolFault("not_directory", "Choose a project repository folder.")
    return workspace, root, folder


def target(environment, project, name):
    workspace, root, folder = project_folder(environment, project)
    relative = Path(name.replace("\\", "/"))
    if relative.suffix.lower() not in {".md", ".txt"}:
        raise ToolFault("file_type", "Choose an existing Markdown or plain-text file.")
    # Validate the original input before joining, including drive syntax and '..'.
    if any(
        p in {"", ".", ".."} or p.endswith((" ", ".")) for p in name.replace("\\", "/").split("/")
    ):
        raise ToolFault("path_blocked", "Choose a file relative to the project folder.")
    if ":" in name or relative.is_absolute() or relative.drive:
        raise ToolFault("path_blocked", "Choose a file relative to the project folder.")
    _, _, path = workspace_path(
        environment, workspace, (folder.relative_to(root) / relative).as_posix()
    )
    if not path.is_relative_to(folder) or not path.is_file():
        raise ToolFault("path_blocked", "Choose an existing file inside the project folder.")
    return workspace, folder, path


def _windows_open(path, writing):
    import ctypes
    import msvcrt
    from ctypes import wintypes

    create = ctypes.WinDLL("kernel32", use_last_error=True).CreateFileW
    create.argtypes = [
        wintypes.LPCWSTR,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.LPVOID,
        wintypes.DWORD,
        wintypes.DWORD,
        wintypes.HANDLE,
    ]
    create.restype = wintypes.HANDLE
    # OPEN_EXISTING; deny concurrent writes/deletion even during the preview read.
    handle = create(
        str(path),
        0xC0000000 if writing else 0x80000000,
        0 if writing else 1,
        None,
        3,
        0x00200000,
        None,
    )
    if handle == wintypes.HANDLE(-1).value:
        raise ToolFault(
            "file_unavailable", "The file is busy or unavailable. Close its editor and retry."
        )
    flags = (os.O_RDWR if writing else os.O_RDONLY) | os.O_BINARY
    try:
        return msvcrt.open_osfhandle(handle, flags)
    except BaseException:
        ctypes.windll.kernel32.CloseHandle(wintypes.HANDLE(handle))
        raise


@contextmanager
def opened_target(path, writing=False):
    if os.name == "nt":
        fd = _windows_open(path, writing)
    else:
        fd = os.open(path, (os.O_RDWR if writing else os.O_RDONLY) | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "r+b" if writing else "rb", buffering=0) as handle:
        if os.name != "nt":
            import fcntl

            fcntl.flock(fd, fcntl.LOCK_EX if writing else fcntl.LOCK_SH)
        meta = os.fstat(fd)
        if (
            not stat.S_ISREG(meta.st_mode)
            or meta.st_nlink != 1
            or getattr(meta, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
            or opened_file_path(handle, path) != path
        ):
            raise ToolFault(
                "file_changed", "The document must be a regular, unlinked project file."
            )
        yield handle, f"{meta.st_dev}:{meta.st_ino}"


def read_bytes(handle, limit):
    handle.seek(0)
    value = handle.read(limit + 1)
    if len(value) > limit:
        raise ValueError("The document exceeds the configured edit size limit.")
    if b"\x00" in value:
        raise ValueError("Choose a UTF-8 text document.")
    try:
        value.decode("utf-8")
    except UnicodeDecodeError:
        raise ValueError("Choose a UTF-8 text document.") from None
    return value
