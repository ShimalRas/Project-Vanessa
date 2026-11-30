import os
import subprocess
import time
from dataclasses import replace

import pytest

from vanessa.tools import builtin
from vanessa.tools.runtime import discover_git
from vanessa.tools.types import (
    CommitsInput,
    ListFilesInput,
    ReadFileInput,
    ToolEnvironment,
    ToolFault,
    WorkspaceInput,
)
from vanessa.tools.workspaces import workspace_path


@pytest.fixture
def scope(tmp_path):
    root = tmp_path / "approved"
    root.mkdir()
    (root / "README.md").write_text("approved text", "utf-8")
    (root / ".env").write_text("SECRET=do-not-read", "utf-8")
    (root / "data").mkdir()
    (root / "data/private.txt").write_text("do-not-read", "utf-8")
    (tmp_path / "outside.txt").write_text("outside-private-sentinel", "utf-8")
    return root, ToolEnvironment({"test": str(root)})


@pytest.mark.parametrize(
    "path",
    [
        "../outside.txt",
        "sub/../../outside.txt",
        r"..\outside.txt",
        r"C:\Windows\win.ini",
        r"C:relative.txt",
        r"\\server\share\secret.txt",
        "/etc/passwd",
        "README.md:secret",
        ".env",
        "data/private.txt",
        r"NUL.txt",
    ],
)
def test_traversal_absolute_devices_and_sensitive_paths_are_blocked(scope, path):
    _, environment = scope
    with pytest.raises(ToolFault):
        workspace_path(environment, "test", path)


def test_unapproved_root_and_ambiguous_workspace_fail_closed(scope):
    root, environment = scope
    with pytest.raises(ToolFault, match="not approved"):
        workspace_path(environment, "other", ".")
    two = replace(environment, workspaces={"one": str(root), "two": str(root)})
    with pytest.raises(ToolFault, match="Choose"):
        workspace_path(two, None, ".")


def test_listing_excludes_private_directories_and_bounded_read(scope):
    _, environment = scope
    result = builtin.list_workspace_files(
        ListFilesInput(depth=3), environment, time.monotonic() + 5
    )
    assert [entry["path"] for entry in result["entries"]] == ["README.md"]
    read = builtin.read_workspace_file(
        ReadFileInput(path="README.md", max_chars=4), environment, time.monotonic() + 5
    )
    assert read["text"] == "appr" and read["truncated"]


@pytest.mark.parametrize(
    "content, code", [(b"text\0binary", "binary_file"), (b"\xff\xfe", "unsupported_encoding")]
)
def test_binary_or_unsupported_encoding_is_rejected(scope, content, code):
    root, environment = scope
    (root / "file.txt").write_bytes(content)
    with pytest.raises(ToolFault) as caught:
        builtin.read_workspace_file(
            ReadFileInput(path="file.txt"), environment, time.monotonic() + 5
        )
    assert caught.value.code == code


def test_file_size_and_output_limits(scope):
    root, environment = scope
    (root / "large.txt").write_text("x" * 2000)
    with pytest.raises(ToolFault, match="read-size"):
        builtin.read_workspace_file(
            ReadFileInput(path="large.txt"),
            replace(environment, max_file_bytes=100),
            time.monotonic() + 5,
        )


def test_symlink_outside_scope_and_hard_links_are_not_read(scope, tmp_path):
    root, environment = scope
    try:
        (root / "linked.txt").symlink_to(tmp_path / "outside.txt")
    except OSError:
        pytest.skip("Symlink creation requires Windows Developer Mode or an elevated token")
    with pytest.raises(ToolFault, match="Symlinks"):
        workspace_path(environment, "test", "linked.txt")


def test_hard_links_are_not_read(scope, tmp_path):
    root, environment = scope
    os.link(tmp_path / "outside.txt", root / "hard.txt")
    with pytest.raises(ToolFault, match="hard links"):
        builtin.read_workspace_file(
            ReadFileInput(path="hard.txt"), environment, time.monotonic() + 5
        )


@pytest.mark.skipif(os.name != "nt", reason="Windows junction regression")
def test_windows_junction_outside_root_is_blocked(scope, tmp_path):
    root, environment = scope
    outside = tmp_path / "outside-directory"
    outside.mkdir()
    # Fixed test paths only; no user/model text is interpolated into a shell command.
    result = subprocess.run(
        ["cmd.exe", "/d", "/c", "mklink", "/J", str(root / "junction"), str(outside)],
        capture_output=True,
    )
    if result.returncode:
        pytest.skip("Junction creation unavailable in this environment")
    with pytest.raises(ToolFault, match="junctions"):
        workspace_path(environment, "test", "junction")


def test_link_components_are_rejected_without_symlink_creation_privilege(scope, monkeypatch):
    root, environment = scope
    (root / "logical-link").mkdir()
    monkeypatch.setattr(
        "vanessa.tools.workspaces.is_link", lambda path: path.name == "logical-link"
    )
    with pytest.raises(ToolFault, match="Symlinks"):
        workspace_path(environment, "test", "logical-link/file.txt")


def test_read_only_git_inspection_in_approved_synthetic_repository(scope):
    root, environment = scope
    git = discover_git()
    if not git:
        pytest.skip("Git is not installed")
    for command in (
        ["init"],
        ["config", "user.name", "Vanessa Test"],
        ["config", "user.email", "test@example.invalid"],
        ["add", "README.md"],
        ["commit", "-m", "Harmless fixture commit"],
    ):
        subprocess.run(
            [git, "-C", str(root), *command],
            check=True,
            capture_output=True,
            env={**os.environ, "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull},
        )
    environment = replace(environment, git_executable=git)
    index_before = (root / ".git/index").read_bytes()
    commits = builtin.git_recent_commits(CommitsInput(limit=2), environment, time.monotonic() + 8)
    assert commits["count"] == 1
    assert commits["commits"][0]["subject"] == "Harmless fixture commit"
    (root / "README.md").write_text("Changed test file", "utf-8")
    status = builtin.git_status(WorkspaceInput(), environment, time.monotonic() + 8)
    assert status["branch"] != "unknown"
    assert any(item["path"] == "README.md" for item in status["changed_files"])
    assert (root / ".git/index").read_bytes() == index_before
    original = commits["head"]
    subprocess.run(
        [git, "-C", str(root), "commit", "--allow-empty", "-m", "Next checkpoint"],
        check=True,
        capture_output=True,
        env={**os.environ, "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": os.devnull},
    )
    changes = builtin.git_recent_commits(
        CommitsInput(since_commit=original), environment, time.monotonic() + 8
    )
    assert changes["comparison"] == "range" and changes["head"] != original
    assert [c["subject"] for c in changes["commits"]] == ["Next checkpoint"]
    missing = builtin.git_recent_commits(
        CommitsInput(since_commit="0" * 40), environment, time.monotonic() + 8
    )
    assert missing["comparison"] == "unavailable" and missing["commits"] == []


def test_git_refuses_external_metadata_and_config_includes(scope):
    root, environment = scope
    (root / ".git").mkdir()
    (root / ".git/config").write_text("[include]\npath=../../outside.ini\n", "utf-8")
    with pytest.raises(ToolFault, match="includes"):
        builtin.git_status(WorkspaceInput(), environment, time.monotonic() + 5)
    (root / ".git/config").write_text("[core]\nbare=false\n", "utf-8")
    (root / ".git/commondir").write_text("../../external", "utf-8")
    with pytest.raises(ToolFault, match="External"):
        builtin.git_recent_commits(CommitsInput(), environment, time.monotonic() + 5)
