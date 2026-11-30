import importlib.util
from pathlib import Path

from fastapi.testclient import TestClient


def module(name):
    path = Path(__file__).resolve().parents[1] / "scripts" / name
    spec = importlib.util.spec_from_file_location(name, path)
    result = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


def test_production_host_serves_only_public_assets_and_does_not_cache(tmp_path):
    public = tmp_path / "public"
    public.mkdir()
    (public / "assets").mkdir()
    (public / "index.html").write_text("<title>Hub</title>")
    (public / "manifest.webmanifest").write_text('{"name":"Hub"}')
    (public / "assets/app.js").write_text("export default 1;")
    (tmp_path / ".env").write_text("PRIVATE_SENTINEL")
    app = module("serve_hub.py").create_frontend(public)
    with TestClient(app) as client:
        for _ in range(3):
            assert client.get("/").status_code == 200
            assert client.get("/assets/app.js").text == "export default 1;"
        manifest = client.get("/manifest.webmanifest")
        assert manifest.headers["content-type"].startswith("application/manifest+json")
        assert manifest.headers["cache-control"] == "no-store"
        assert "frame-ancestors 'none'" in manifest.headers["content-security-policy"]
        for path in [
            "/.env",
            "/data/vanessa.sqlite3",
            "/conversations",
            "/assets/%2e%2e/%2e%2e/.env",
            "/assets/",
        ]:
            r = client.get(path)
            assert r.status_code == 404
            assert "PRIVATE_SENTINEL" not in r.text
        assert client.post("/").status_code == 405
        assert client.get("/", headers={"Host": "attacker.invalid"}).status_code == 400


def test_existing_hub_reuse_matches_both_instances_and_never_stores_credentials(
    tmp_path, monkeypatch
):
    import json
    from uuid import uuid4

    import httpx

    launcher = module("start_hub.py")
    instance = str(uuid4())
    (tmp_path / ".tmp").mkdir()
    status = tmp_path / ".tmp/hub-service-status.json"
    status.write_text(json.dumps({"instance_id": instance}))
    real_client = httpx.Client
    headers = {"X-Vanessa-Instance": instance}

    def response(request):
        assert "authorization" not in request.headers
        if request.url.port == 1420:
            return httpx.Response(200, json={"name": "VANESSA HUB"}, headers=headers)
        return httpx.Response(401, json={"detail": "Token required"}, headers=headers)

    monkeypatch.setattr(
        launcher.httpx,
        "Client",
        lambda **kw: real_client(transport=httpx.MockTransport(response), **kw),
    )
    assert launcher.existing_hub(tmp_path)
    status.write_text(json.dumps({"instance_id": str(uuid4())}))
    assert not launcher.existing_hub(tmp_path)
    status.write_text(json.dumps({"instance_id": instance, "stopped_utc": "stopped"}))
    assert not launcher.existing_hub(tmp_path)


def test_instance_header_is_non_secret_and_authentication_still_required(runtime, monkeypatch):
    from uuid import uuid4

    from vanessa.api.app import create_app

    instance = str(uuid4())
    monkeypatch.setenv("VANESSA_INSTANCE_ID", instance)
    with TestClient(create_app(runtime.settings, runtime=runtime)) as client:
        response = client.get("/health")
        assert response.status_code == 401
        assert response.headers["X-Vanessa-Instance"] == instance
        assert runtime.settings.api_token.get_secret_value() not in response.text
