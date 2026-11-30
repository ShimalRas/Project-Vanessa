"""Serve built public Hub assets on loopback using the existing production ASGI runtime."""

import mimetypes
from pathlib import Path
from urllib.parse import unquote

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

DIST = Path(__file__).resolve().parents[1] / "desktop" / "dist"
CSP = (
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; font-src 'self'; "
    "connect-src 'self' http://127.0.0.1:8765; object-src 'none'; "
    "base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
)


def create_frontend(directory: Path = DIST, backend_port: int = 8765):
    if not 1 <= backend_port <= 65535:
        raise ValueError("Invalid backend loopback port")
    policy = CSP.replace(":8765", f":{backend_port}")
    mimetypes.add_type("application/manifest+json", ".webmanifest")
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    app.add_middleware(
        TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"]
    )

    @app.middleware("http")
    async def public_assets(request: Request, call_next):
        path = unquote(request.url.path)
        relative = Path(path.lstrip("/")) if path != "/" else Path("index.html")
        candidate = (directory / relative).resolve()
        public = relative.parts and (
            relative.parts[0] == "assets"
            or relative.as_posix()
            in {
                "index.html",
                "manifest.webmanifest",
                "hub-icon.svg",
                "hub-icon-192.png",
                "hub-icon-512.png",
            }
        )
        if (
            not public
            or ".." in relative.parts
            or not candidate.is_relative_to(directory.resolve())
        ):
            response = Response("Public frontend asset not found", status_code=404)
        elif request.method not in {"GET", "HEAD"}:
            response = Response("Read-only frontend", status_code=405)
        else:
            response = await call_next(request)
        import os
        from uuid import UUID

        try:
            response.headers["X-Vanessa-Instance"] = str(UUID(os.environ["VANESSA_INSTANCE_ID"]))
        except (KeyError, ValueError):
            pass
        response.headers.update(
            {
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
                "Content-Security-Policy": policy,
            }
        )
        return response

    app.mount("/", StaticFiles(directory=directory, html=True, follow_symlink=False))
    return app


def main():
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=1420)
    parser.add_argument("--backend-port", type=int, default=8765)
    parser.add_argument("--directory", type=Path, default=DIST)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("Invalid frontend port")
    if not (args.directory / "index.html").is_file():
        raise SystemExit("Build the public frontend before starting the Hub.")
    uvicorn.run(
        create_frontend(args.directory, args.backend_port),
        host="127.0.0.1",
        port=args.port,
        access_log=False,
    )


if __name__ == "__main__":
    main()
