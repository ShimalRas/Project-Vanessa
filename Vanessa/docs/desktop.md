> Historical reference: v0.7 uses the [Vanessa Hub PWA](hub.md). Native builds are out of the current milestone; character presentation is retired. Preserve these earlier findings and assets for reference.

# Vanessa v0.5 · Desktop companion development

The React/TypeScript interface is implemented and builds with Vite. It communicates
with the existing Python backend through an authenticated loopback API. Tauri 2
configuration, Rust entry points, capabilities, window settings, and placeholder
icons are provided. **Native compilation and a standalone installer are not complete**:
this computer now has WebView2, Rust/Cargo, and MSVC/Windows SDK build tools, but
Windows Application Control rejects compiler-generated Rust build scripts with
error 4551. The v0.6 minimum floating-window source is prepared but has not passed
its native verification gate. See [desktop-companion.md](desktop-companion.md).

The independent pre-change audit is in [desktop-audit.md](desktop-audit.md). Existing
Python services were extended; the database schema remains 003. Conversations,
memories, persona identity, local-only inference, tool boundaries, and CLI commands
are preserved. No cloud SDK or paid API was added or invoked.

## Launch on Windows

From the project directory, with Ollama running, keep two PowerShell terminals open:

```powershell
cd 'C:\Users\shima\Videos\Private AI\Vanessa'

# Terminal 1: backend; copy its application token into the interface
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-desktop-backend.ps1

# Terminal 2: browser development interface
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task dev
```

Open **http://127.0.0.1:1420**. The helper binds the backend to **127.0.0.1:8765**,
selects this project as `--home`, and creates a random application token unless a
valid `VANESSA_API_TOKEN` already exists in its process environment. The token is
printed only to that terminal for the user; it is not written to a file. Keep it
private. Close terminals with Ctrl+C when finished. Disconnecting/reloading the
interface leaves an active backend request running; use Stop to cancel deliberately.

The existing Python environment and downloaded frontend dependencies are ready here.
For a fresh checkout, follow README Python setup (`.[api,dev]`), install Node.js
22.12+ or 24 LTS with npm, then run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task install
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task build
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task preview
```

`install` uses `npm ci` and the committed lockfile. The script finds standard Node/npm
or this machine's bundled Node plus workspace-local npm. It uses the Windows system
certificate store; it does not disable TLS verification. Rollup is pinned to its
official `@rollup/wasm-node` package because Windows Application Control initially
blocked the native `.node` module. Normal operation uses downloaded local assets,
system fonts, and the installed model; no internet connection is required.

For the **native development window**, install the official Tauri Windows prerequisites
(current stable Rust with the MSVC target, Visual Studio C++ build tools/Windows SDK,
and WebView2), reopen PowerShell, keep the Python backend running, and run:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task info
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task tauri

# Future native executable build, after prerequisites; bundling remains disabled
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task native-build
```

Do not run the separate Vite server simultaneously with `tauri dev`: Tauri starts
it through `beforeDevCommand`. The configured main window is resizable, initially
1400×900, minimum 720×600, with the Vanessa title and monogram icon. Backend connection,
authentication, model-offline, and request errors have explicit UI states.

## Project folder relocation

The current project is `C:\Users\shima\Videos\Private AI\Vanessa`. Reopen this
folder in the IDE: an existing chat or terminal may still retain the old working
directory. The PowerShell launch helpers derive the project root from their own
location, and the database/workspace settings use relative paths.

After this move, Python's editable import path and Windows entry-point launchers
were repaired offline in the existing environment. Installed dependencies and
`data/` were preserved. Future moves require repairing/recreating the Python
virtual environment because its editable path and executable launchers contain
absolute paths. Run `python -m pip`/`python -m pytest` through the project's Python
when diagnosing environment problems. Historical build reports retain their
original paths as evidence; they are not launch configuration.

The native companion is still awaiting successful native verification. Moving the
folder does not establish that the previously recorded Windows Application Control
4551 block is resolved; security protections were not changed.

## Implemented interface

- **Companion:** warm dark lavender/rose custom components, reusable local portrait avatar,
  Markdown/code blocks, user/assistant messages, actual local-model streaming,
  provisional-draft labels, cancellation, readable final grounded receipts, history
  search, new/resume controls, keyboard send/newlines, focus states, and responsive
  navigation. Remote Markdown images and external navigation are disabled.
- **Workspace:** approved named roots, bounded file listings, readable branch/change
  summaries and recent commits, optional structured result details, registered tool
  schemas/permissions, pending approvals, and sanitized read-only audit history.
  Inspection calls only three fixed READ handlers. No shell/executable/path field
  can be supplied through this endpoint.
- **Memory Center:** real SQLite listing/search/category filtering, add/edit, importance,
  factual versus fiction labels, verification/source/timestamps, source conversation
  links, pagination, and explicit deletion confirmation. Deletion clears that memory's
  text; source chats, exports, backups, SQLite free pages/WAL, and sync copies are separate.
- **Settings:** functional affection/nurturing/playfulness/assertiveness/romance/formality
  controls; history turns, temperature, and scoped-tools enablement; model/provider
  status; visual identity preview, avatar visibility/size, theme/text size, side panel
  visibility; local-storage/privacy guidance. Workspace/allowlist
  editing is accurately labeled configuration-only and requires a backend restart.
  Cloud enablement, voice, microphone access, Live2D, scheduling, and broad automation
  are not exposed as working features.

v0.5 adds a reusable portrait renderer and eight expression states: idle,
affectionate, playful, thoughtful, happy, concerned, speaking-ready, and
listening-ready. The v0.4 names remain accepted aliases. Thoughtful is wired to
active requests; the other poses can be previewed in Settings. These are fictional
presentation states. No microphone input, speech, animation, or floating window is added.

The [visual identity specification](visual-identity.md) and editable
[visual profile](../config/visual-profile.json) define Vanessa's original
silver-white-haired, crimson-eyed appearance. Three original SVG foundation
portraits are bundled locally. Settings now controls avatar visibility/size, side
panel visibility, and refined lavender/rose themes. Future full-body/chibi slots
use the same expression vocabulary. See [avatar-foundation.md](avatar-foundation.md)
for the current implementation, configuration contract, screenshots, and validation.

Supported personality overrides are atomically persisted to
`config/persona-preferences.yaml`; original persona YAML stays intact. Conversation
preferences use `config/desktop-settings.yaml`. Both are honored on restart, including
the CLI. Environment variables override saved settings at startup. Preference changes
are blocked while a request is active so a turn uses one consistent configuration.
Only visual preferences (theme/text size, avatar visibility/size, and companion
panel visibility) go into webview localStorage. Tokens, messages, and memories do not.

## API and approval contract

All routes require `Authorization: Bearer <application token>`. No token is put into
a URL. Origins are explicitly restricted to local Vite/Tauri origins; unexpected
hosts/origins are rejected. CORS alone is not authentication. The Tauri shell includes
no filesystem, shell, process, opener, or HTTP plugins; normal fetch reaches only the
fixed loopback API. CSP restricts remote scripts, images, fonts, connections, and forms.
This is a single-user development service, not a public/multi-user deployment design.

| Method | Path | Capability |
|---|---|---|
| GET | `/health`, `/ready`, `/model-status` | Liveness, database/model readiness, provider policy |
| GET/POST | `/conversations` | List/search (`q`, bounded pagination) / create |
| GET/DELETE | `/conversations/{id}` | Existing conversation/usage export / explicit delete |
| POST | `/conversations/{id}/messages` | Legacy synchronous chat; cannot bypass confirmation |
| POST | `/conversations/{id}/runs` | Start/recover an idempotent request with UUID `request_id` |
| GET | `/runs`, `/runs/{id}` | Active runs / authoritative run snapshot |
| GET | `/runs/{id}/events?after=N` | Numbered SSE event replay through authenticated fetch |
| DELETE | `/runs/{id}` | Cancel a request and deny unresolved approvals |
| POST | `/runs/{id}/approvals/{approval_id}` | One decision: `{"approve":true}` or false |
| GET/POST | `/memories` | List/search/category/pagination / add confirmed manual memory |
| PUT/DELETE | `/memories/{id}` | Validated edit / clear memory content |
| GET | `/workspaces`, `/tools`, `/audit` | Approved roots, tool permissions, sanitized read-only history |
| POST | `/workspaces/{id}/inspect` | Fixed READ operation from the supplied literal tool enum |
| GET | `/preferences` | Supported personality/conversation preferences and privacy information |
| PUT | `/preferences/personality`, `/preferences/conversation` | Persist whitelisted supported fields |

Requests/responses have explicit schemas. Errors have `detail` plus
`error: {code, message, retryable}`; validation errors never echo private input bodies.
Availability errors retain the local-only policy. As before, 401/403 protect access,
404 means absent/expired resources, 409 conflicts, 422 validation, and 503 unavailable
local storage/model. Messages and memories reuse existing services and transactions.

Desktop launches **always require backend confirmation**, including “Open VS Code.”
The approval card shows the tool, action, validated arguments, configured executable
target, permission tier, and approve/deny controls. Its ID is bound to one run and
expires after at most 60 seconds (or a shorter tool request budget). The decision
endpoint cannot change arguments, approve another run, replay a resolved approval,
or expand a blocked operation. The legacy API returns `needs_confirmation` for
launches instead of providing a bypass. Existing CLI explicit-request behavior remains.
Approval waiting is separately bounded; an expired executor budget prevents the
action even if a late approval arrives. Supported server launch paths disable access
logs so private search query strings are not copied into ordinary request logs.

Ollama's native stream is consumed only after installed-local-model preflight. Plain
chat sends actual token events. Tool-turn raw prose is withheld; validated results
and authoritative final receipts prevent invented completion claims. Provisional
streaming text is replaced by final saved/grounded content. Cancellation closes an
active response when possible, guards subsequent tools, and orders atomically against
the final chat commit. Ollama can continue computing briefly; a worker already executing
may finish within its timeout. Cancellation cannot undo completed actions. Inspect audit
history before retrying uncertain launches. Late cancellation of a committed turn returns
a conflict rather than falsely claiming the turn was discarded.

The manager allows one active desktop request, at most 32 retained runs, and 2048 events
per run with bounded output. Completed runs older than 15 minutes are pruned on later
submissions. Reconnecting snapshots/replays the same request; the frontend never
automatically resends a POST/action. If the event cursor is too old, a snapshot replaces
missing deltas. If the backend restarts, in-flight buffers/approvals are lost and clients
must reload durable conversation/audit history. This is not a persistent job scheduler
or cross-process idempotency system. CLI and other independent processes retain the
existing SQLite revision/conflict handling.

## Data preservation and verification

A consistent SQLite backup was created at
`data/backups/pre-v04-20261109T083051-625129f8.sqlite3`. No migration was needed for v0.4.
Automated GUI tests use a new `.tmp/desktop-e2e-*` home and harmless approved repository;
they never use the user's database. The test server refuses homes outside this project's
`.tmp` and requires a nonce identity before any browser test can run.

Final release verification · **November 9, 2026**:

- Full Python suite with `VANESSA_LIVE_TEST=1`: **228 passed, 1 skipped** in 224.56s.
  The skip requires Windows symlink creation privileges; junction, hard-link, and
  mocked link-policy checks passed. The existing Starlette/HTTPX harness warning remains.
- Frontend: **14 tests passed** across three Vitest files. Playwright browser specs
  are explicitly excluded from the unit runner. TypeScript and Vite production builds
  passed; optional management screens are loaded as separate chunks.
- **All 5 end-to-end scenarios passed** against the final production frontend (4.6m),
  including actual local Qwen chat, restart/history, a native streamed datetime call
  returning the real system time, and cancellation without a saved cancelled exchange.
  Real approved-file/Git fixtures, memory CRUD/search, preference persistence, responsive
  layout, and simulated approval presentation also passed. Browser page requests stayed
  on loopback in the network-trapped management scenario.
- Ruff lint/formatting passed for all 68 checked Python files; Prettier checks passed
  for frontend source, tests, and configuration. `pip check` found no broken requirements.
- Installed editable version **0.4.0** and built
  `dist/vanessa_ai-0.4.0-py3-none-any.whl` (81,921 bytes; SHA256
  `cc2759d210fb0fa17771904fd6f0d14d77f0df671be99b7405cc8b324cbd7b1c`).
  Every packaged Python/YAML file matched source, with no private database/dotenv file.
  Extracted-wheel checks passed for defaults, schema 003, memory/retrieval, authenticated
  API/run/SSE, and isolated datetime/text workers with parent inference networking blocked.
- The CLI reports 0.4.0; doctor confirmed local `qwen3:4b-instruct`, disabled cloud/fallback,
  and existing storage. Permissions/workspaces commands passed. Content hashes of all
  original conversation, message, model-usage, memory, and audit rows were unchanged;
  SQLite integrity and schema 003 passed after development.
- Tauri CLI configuration inspection succeeded and placeholder icons were generated.
  Native build was attempted and failed at missing Cargo; Rust compilation, native window
  testing, signing, and installer testing were **not performed**. WebView2 is installed,
  while Rust/Cargo/MSVC prerequisites are absent. No user security settings were weakened.

Run checks from PowerShell:

```powershell
# Backend regression tests; opt in to the already-installed local model
$env:VANESSA_LIVE_TEST = '1'
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check backend tests scripts/desktop_test_server.py scripts/verify_desktop.py
.\.venv\Scripts\python.exe -m ruff format --check backend tests scripts/desktop_test_server.py scripts/verify_desktop.py

# Frontend TypeScript/production build and component/transport tests
powershell -File .\scripts\desktop.ps1 -Task build
powershell -File .\scripts\desktop.ps1 -Task test

# End-to-end: stops only servers it starts; refuses occupied ports 8765/1420
# Uses installed Edge in a fresh headless test profile; no browser download needed
.\.venv\Scripts\python.exe .\scripts\verify_desktop.py --live
```

Approval presentation uses mocked proposals in browser tests;
the real API/executor approve/deny/expiry/cancel behavior is independently tested with
mocked process launches. No actual VS Code window was launched during development.

Screenshots contain **fixture data only**, captured from Edge's browser renderer,
not a compiled Tauri window:

- [Companion home](screenshots/v04-companion-home.png)
- [Actual local-model chat](screenshots/v04-companion-chat.png)
- [Actual local datetime tool](screenshots/v04-local-tool.png)
- [Memory Center](screenshots/v04-memory-center.png)
- [Workspace inspection](screenshots/v04-workspace.png)
- [Settings](screenshots/v04-settings.png)
- [Responsive memory view](screenshots/v04-mobile-memory.png)
- [Mocked approval presentation](screenshots/v04-approval-fixture.png)

## Dependency and file manifest

Frontend runtime dependencies: React/React DOM, Tauri API definitions, lucide-react
icons, react-markdown, and remark-gfm. Development dependencies: TypeScript, Vite,
React Vite plugin, Tauri CLI, React type definitions, Vitest, jsdom, Testing Library
React/user-event/jest-dom, Playwright Test, and Prettier. Rollup's WASM override is
explicit. `desktop/package.json` documents ranges; `desktop/package-lock.json` pins
resolved packages/integrities. Rust dependencies are `tauri` and `tauri-build` v2;
Cargo resolution/lockfile remain pending native toolchain installation and verification.
Python runtime dependency requirements are unchanged; FastAPI/Uvicorn remain the existing
API extra. Node/npm/Rust/MSVC/WebView2 are development/system prerequisites, not runtime
network services. No CDN, remote font, cloud inference SDK, or telemetry library is used.

Added frontend files under `desktop/`: package/lock/config files, `index.html`,
`public/vanessa.svg`, `src/{main,App,api,appearance,types,useRun}`, theme/styles,
components `Avatar`, `Connection`, `Chat`, `Markdown`, `ApprovalCard`, `Modal`,
`MemoryCenter`, `Workspace`, `ToolResultView`, `Settings`, tests under `src/test/`,
and `e2e/desktop.spec.ts`. Tauri files are `src-tauri/{Cargo.toml,build.rs,tauri.conf.json}`,
`src-tauri/src/{main,lib}.rs`, `src-tauri/capabilities/main-window.json`, and generated
placeholder icon assets derived from the local SVG.

Added Python files `backend/vanessa/api/{desktop,runs,schemas}.py`,
`backend/vanessa/core/{control,preferences}.py`, and `tests/test_desktop_api.py`.
Added scripts `desktop.ps1`, `start-desktop-backend.ps1`, `desktop_test_server.py`,
and `verify_desktop.py`. Added this guide, `desktop-audit.md`, and the screenshots.

Modified Python files: `backend/vanessa/{__init__.py,api/app.py}`, core
`{orchestrator,persona,settings}.py`, provider `ollama.py`, memory `{service,store}.py`,
and tools `{permissions,executor,runtime}.py`. Modified `pyproject.toml`, `.gitignore`,
`.env.example`, `README.md`, `docs/architecture.md`, `docs/tools.md`, and
`docs/milestones.md`. Persona YAML, existing migrations, and runtime dependency
requirements were preserved. Generated `.venv`, `.tools`, `.tmp`, build outputs,
node_modules, and private preference/data files are excluded from source control.

## Remaining limits and next milestone

Native Tauri compilation, native window behavior, Rust dependency resolution, signing,
installer creation, and sidecar lifecycle are untested because prerequisites are absent.
The browser interface/production frontend are usable now. Context/output limits and
Qwen's small-model/tool relevance limitations remain. Memory search exposes the top
100 ranked matches; conversation lists are paginated and transcript export currently
loads the saved transcript. There is no durable offline request queue, multi-user
authorization, public hosting, automatic app launch retry, advanced animation, or voice.

Recommended next milestone: **verify the Windows native build and signed backend
sidecar lifecycle**. Freeze Cargo dependencies after a successful build; package Python
separately (for example with PyInstaller), register only that trusted sidecar binary,
and have Rust start/monitor/stop it. Exchange a per-launch random secret through a private
pipe, or provide a narrowly scoped native request proxy; do not embed a static bearer
token in frontend assets. Keep local SQLite in a nonsynchronized per-user data directory
with explicit backup/import/migration handling, never inside application resources.
Use scoped Tauri capabilities, verify child cleanup and port conflicts, then test/sign
the installer on a clean Windows machine. None of this future packaging is claimed
complete in this release.

## References

[Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/),
[Tauri capabilities](https://v2.tauri.app/security/capabilities/), and
[Ollama chat streaming](https://docs.ollama.com/api/chat) informed the integration.
