> Historical reference: v0.7 uses the [Vanessa Hub PWA](hub.md). Native builds are out of the current milestone; character presentation is retired. Preserve these earlier findings and assets for reference.

# v0.4 backend audit · November 9, 2026

Before frontend development, the existing suite independently passed **208 tests,
4 skipped** in 9.77 seconds. Three skips are opt-in local Ollama tests; one needs
Windows symlink privileges. The existing Starlette/HTTPX test warning remains.

The installable Python package is under `backend/vanessa`. `core/orchestrator.py`
builds bounded context with the persona and confirmed memory, routes local inference,
and atomically saves successful turns. `memory/service.py` and `memory/store.py`
own conversation and memory operations. SQLAlchemy/Alembic schema 003 has conversations,
messages, model usage, structured memories, and redacted tool audit records. The CLI
entry point is `vanessa.cli:main`. Configuration comes from YAML/environment, with
the existing local Ollama provider rejecting cloud model metadata before prompts.

`api/app.py` already provides bearer-authenticated health/model status and conversation
CRUD/messages. It has no streaming/cancellation, desktop approval broker, memory API,
or preference API. Reuse its factory and runtime; do not create another database or
copy business logic into a frontend. No database schema change is required for v0.4.

The tool registry exposes closed schemas. The executor independently enforces scope,
READ/CONFIRM/BLOCKED, exact app allowlists, isolation/timeouts, and audit-before-action.
CLI explicit app requests can authorize launch. Desktop requests will additionally
require a visible one-call confirmation, enforced by the backend, including explicit
launch text. Approval decisions cannot alter validated arguments or permissions.

Communication: React/TypeScript/Vite in a Tauri 2 webview calls only the authenticated
loopback FastAPI service at `http://127.0.0.1:8765`. A user-pasted application token is
kept in runtime memory, never a URL or browser persistent storage. Explicit allowed
origins, host checks, CSP, and no shell/filesystem Tauri plugins limit access. Browser
development uses the same API. The backend runs separately for this development build.

Runs use replayable numbered SSE events over authenticated fetch, request IDs for
idempotent submission, cancellation guards before tools/saves, and expiring single-use
approval IDs. In-flight event buffers are bounded and process-local. Reconnecting
replays events; restarting the backend requires reloading persisted conversation
history rather than automatically resubmitting a potentially completed action.
Ollama token events are provisional; final saved/grounded content replaces them.
Tool proposals are never presented as completed actions.

Companion chat will be implemented and verified before expanding to memory, workspace,
and preferences. Rust and Windows native build prerequisites were not found on PATH;
the bundled Node runtime is available. Native build results must be reported separately
from the frontend build and browser verification.
