import os
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text

from vanessa.api.app import create_app
from vanessa.tools.runtime import build_tool_runtime


@pytest.fixture
def setup(runtime, tmp_path):
    folder = tmp_path / "approved" / "alpha"
    folder.mkdir(parents=True)
    path = folder / "README.md"
    path.write_bytes(b"\xef\xbb\xbf# Original\r\nKeep this line")
    runtime.settings.workspaces = {"workspace": folder.parent}
    runtime.orchestrator.tools = build_tool_runtime(runtime.settings, runtime.engine)
    with TestClient(create_app(runtime.settings, runtime=runtime)) as api:
        api.headers["Authorization"] = "Bearer " + runtime.settings.api_token.get_secret_value()
        p = api.post(
            "/hub/projects",
            json={
                "name": "Alpha",
                "workspace_id": "workspace",
                "repository_path": "alpha",
                "notes": "Shipped first release.",
            },
        ).json()
        api.post(
            "/hub/tasks", json={"title": "Ship release", "project_id": p["id"], "status": "done"}
        )
        api.post("/hub/tasks", json={"title": "Unrelated task"})
        yield api, "/hub/projects/" + p["id"], path


def draft(api, base, path="README.md"):
    response = api.post(base + "/edits", json={"path": path})
    assert response.status_code == 201, response.text
    return response.json()


def decide(api, base, edit, action):
    return api.post(
        f"{base}/edits/{edit['id']}/decision", json={"action": action, "digest": edit["digest"]}
    )


def test_review_apply_verify_restart_undo(setup, runtime):
    api, base, path = setup
    focus = api.get(base + "/focus").json()
    assert [t["title"] for t in focus["tasks"]] == ["Ship release"]
    assert focus["files"]["data"]["entries"][0]["path"] == "alpha/README.md"
    original = path.read_bytes()
    edit = draft(api, base)
    assert path.read_bytes() == original
    assert draft(api, base)["id"] == edit["id"]
    assert "+- Ship release (done)" in edit["diff"] and "Unrelated task" not in edit["diff"]
    assert "Shipped first release." in edit["diff"]
    uri = f"{base}/edits/{edit['id']}"
    assert (
        api.post(uri + "/decision", json={"action": "apply", "digest": "0" * 64}).status_code == 409
    )
    assert (
        api.post(
            uri + "/decision",
            json={"action": "apply", "digest": edit["digest"], "content": "other"},
        ).status_code
        == 422
    )
    response = decide(api, base, edit, "apply")
    assert response.status_code == 200, response.text
    assert response.json()["status"] == "applied"
    value = path.read_bytes()
    assert value.startswith(original + b"\r\n") and b"\n" not in value.replace(b"\r\n", b"")
    assert "already matches" in api.post(base + "/edits", json={"path": "README.md"}).text
    assert decide(api, base, edit, "apply").status_code == 409
    with TestClient(create_app(runtime.settings, runtime=runtime), headers=api.headers) as reopened:
        assert reopened.get(uri).json()["status"] == "applied"
        backup = reopened.get(uri + "/original")
        assert backup.content == original and backup.headers["cache-control"] == "no-store"
        assert decide(reopened, base, edit, "undo").json()["status"] == "undone"
    assert path.read_bytes() == original


def test_refuse_stale_apply_and_undo_and_discard(setup):
    api, base, path = setup
    edit = draft(api, base)
    path.write_text("An external correction.")
    assert decide(api, base, edit, "apply").status_code == 409
    assert path.read_text() == "An external correction."
    assert decide(api, base, edit, "discard").json()["status"] == "discarded"
    assert decide(api, base, edit, "apply").status_code == 409
    edit = draft(api, base)
    assert decide(api, base, edit, "apply").is_success
    path.write_text("Further work")
    assert decide(api, base, edit, "undo").status_code == 409
    assert path.read_text() == "Further work"


@pytest.mark.parametrize(
    "name",
    ["../outside.md", "C:/outside.md", ".env.txt", ".git/note.md", "main.py", "README.md:ads.txt"],
)
def test_path_limits(setup, name):
    api, base, _ = setup
    assert api.post(base + "/edits", json={"path": name}).status_code == 403


def test_file_identity_auth_and_revocation(setup, runtime):
    api, base, path = setup
    edit = draft(api, base)
    assert api.get(base + "/focus", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert decide(api, "/hub/projects/" + str(uuid4()), edit, "apply").status_code == 404
    alias = path.with_name("linked.txt")
    os.link(path, alias)
    assert decide(api, base, edit, "apply").status_code == 403
    alias.unlink()
    new = path.with_name("new.md")
    new.write_bytes(path.read_bytes())
    os.replace(new, path)
    assert decide(api, base, edit, "apply").status_code == 409
    runtime.settings.tools_enabled = False
    assert decide(api, base, edit, "apply").status_code == 403


def test_chat_prepares_scoped_proposal_only(setup, runtime):
    api, base, path = setup
    cid = runtime.store.create().id
    original = path.read_bytes()

    def ask(value):
        return runtime.orchestrator.chat(cid, value).content

    assert "Choose a project" in ask("Update my project's README with our latest progress.")
    ask("Use project Alpha")
    assert "Review file edit" in ask(
        "Vanessa, update my project's README with our latest progress."
    )
    working = api.get(f"/conversations/{cid}/context").json()["working"]
    assert api.get(base + "/edits/" + working["edit_id"]).json()["status"] == "pending"
    assert path.read_bytes() == original and runtime.router.local.calls == []


def test_sources_selection_and_approval_baseline(setup, runtime):
    api, base, path = setup
    project_id = base.rsplit("/", 1)[1]
    task = api.post("/hub/tasks", json={"project_id": project_id, "title": "Verify build"}).json()
    p = {
        "name": "Alpha",
        "workspace_id": "workspace",
        "repository_path": "alpha",
        "milestones": [{"title": "Launch", "completed": False}],
    }
    assert api.put(base, json=p).is_success
    cid = runtime.store.create().id
    runtime.orchestrator.chat(cid, "Use project Alpha")
    ask = "What changed since my last update?"
    assert "No approved baseline" in runtime.orchestrator.chat(cid, ask).content
    first = draft(api, base)
    assert first["progress"]["baseline_id"] is None
    assert "Git history is unavailable" in " ".join(first["progress"]["notices"])
    assert decide(api, base, first, "apply").is_success
    before = path.read_bytes()
    assert api.get(base + "/progress").json()["items"] == []
    assert api.put(
        "/hub/tasks/" + task["id"],
        json={"project_id": project_id, "title": "Verify build", "status": "done"},
    ).is_success
    p["milestones"][0]["completed"] = True
    assert api.put(base, json=p).is_success
    answer = runtime.orchestrator.chat(cid, ask).content
    assert task["id"] in answer and "Verify build (todo) → Verify build (done)" in answer
    second = draft(api, base)
    evidence = second["progress"]
    assert evidence["baseline_id"] == first["id"] and evidence["baseline_at"]
    assert {i["kind"] for i in evidence["items"]} == {"milestone", "task"}
    assert path.read_bytes() == before
    key = "task:" + task["id"]
    url = base + "/edits/" + second["id"] + "/selection"
    for keys in ([key, key], ["task:made-up"], []):
        assert api.put(url, json={"keys": keys, "digest": second["digest"]}).status_code == 422
    revised = api.put(url, json={"keys": [key], "digest": second["digest"]}).json()
    assert revised["progress"]["selected"] == [key] and revised["digest"] != second["digest"]
    assert decide(api, base, second, "apply").status_code == 409
    assert path.read_bytes() == before
    assert decide(api, base, revised, "apply").is_success
    assert "Verify build (todo) → Verify build (done)" in path.read_text(encoding="utf-8-sig")
    assert "open → complete" not in path.read_text(encoding="utf-8-sig")
    assert api.get(base + "/progress").json()["items"] == []
    assert decide(api, base, revised, "undo").is_success
    assert path.read_bytes() == before
    assert api.get(base + "/progress").json()["baseline_id"] == first["id"]


def test_baseline_tracks_reviewed_snapshot_and_is_scoped_to_document(setup):
    api, base, path = setup
    project_id = base.rsplit("/", 1)[1]
    one = draft(api, base)
    api.post("/hub/tasks", json={"project_id": project_id, "title": "After drafting"})
    newer = draft(api, base)
    assert decide(api, base, newer, "discard").is_success
    assert api.get(base + "/progress").json()["baseline_id"] is None
    assert decide(api, base, one, "apply").is_success
    assert "After drafting" in api.get(base + "/progress").json()["items"][0]["line"]
    path.with_name("notes.txt").write_text("Notes")
    assert api.get(base + "/progress", params={"path": "notes.txt"}).json()["baseline_id"] is None


def test_interrupted_receipt_recovers_without_overwriting(setup, runtime):
    api, base, path = setup
    original = path.read_bytes()
    edit = draft(api, base)
    assert decide(api, base, edit, "apply").is_success
    with runtime.engine.begin() as c:
        c.execute(
            text("UPDATE project_edits SET status='applying' WHERE id=:id"), {"id": edit["id"]}
        )
    assert decide(api, base, edit, "apply").json()["status"] == "applied"
    assert decide(api, base, edit, "undo").is_success
    assert path.read_bytes() == original


def test_write_failure_restores_the_original(setup, monkeypatch):
    from vanessa.hub.coworker import ProjectCoworker

    api, base, path = setup
    original = path.read_bytes()
    edit = draft(api, base)
    write = ProjectCoworker.write_verified

    def interrupted(handle, value):
        if value != original:
            handle.seek(0)
            handle.write(b"partial")
            raise OSError("Simulated device failure")
        write(handle, value)

    monkeypatch.setattr(ProjectCoworker, "write_verified", staticmethod(interrupted))
    assert decide(api, base, edit, "apply").status_code == 503
    assert path.read_bytes() == original
    assert api.get(base + "/edits/" + edit["id"]).json()["status"] == "pending"


def test_reassociated_folder_and_malformed_progress_section(setup):
    api, base, path = setup
    edit = draft(api, base)
    original = path.read_bytes()
    other = path.parent.parent / "other"
    other.mkdir()
    (other / path.name).write_bytes(original)
    api.put(base, json={"name": "Alpha", "workspace_id": "workspace", "repository_path": "other"})
    assert decide(api, base, edit, "apply").status_code == 409
    assert path.read_bytes() == original and (other / path.name).read_bytes() == original
    malformed = "See <!-- vanessa:project-progress --> in this example."
    (other / "notes.txt").write_text(malformed)
    assert api.post(base + "/edits", json={"path": "notes.txt"}).status_code == 422
    assert (other / "notes.txt").read_text() == malformed
