# Vanessa development milestones

## v0.1 · Local foundation

Implemented:

- Isolated Python environment and installable package, dependency snapshot, CLI,
  PowerShell setup helper, and environment/YAML settings.
- Verified installed `qwen3:4b-instruct` model and loopback-only Ollama provider.
- Persistent, configurable Vanessa persona with affection controls and explicit
  AI transparency, autonomy, fictional context, and truthful-capability guidance.
- Conversation sessions, inspect/export/delete operations, bounded recent
  context, SQLite migrations/indexes, and successful local model usage records.
- Atomic user/assistant exchanges, concurrent-turn conflict detection, readable
  model/configuration errors, and no prompt content logging.
- Optional token-protected FastAPI backend and automated offline/real-model tests.

Main files: `pyproject.toml`, `requirements-dev.lock`, `.env.example`,
`config/*.yaml`, `backend/vanessa/{cli,main}.py`,
`backend/vanessa/{core,providers,memory,api}/`, `tests/`, `scripts/setup.ps1`,
`README.md`, and `docs/`.

Not included: structured long-term memories or transcript editing, embeddings,
summaries, file/repository tools, OpenAI/cloud services, desktop UI, voice,
streaming, scheduling, automation, or a model-enforced permission system.

The next recommended task is **v0.2 structured personal-memory CRUD**, with
explicit user approval for remembered facts, provenance, fiction classification,
and inspect/edit/delete/export controls. Add scoped read-only repository inspection
only after that service and its path boundaries are tested.

## Validation · November 7, 2026

Environment: Python 3.12.14, Windows PowerShell, installed Ollama model
`qwen3:4b-instruct`. No cloud credentials were configured or used.

- `VANESSA_LIVE_TEST=1 python -m pytest -q`: **49 passed**. This includes 48
  isolated tests and one real-model test that launches two separate terminal
  processes and verifies Vanessa's identity and conversation recall after restart.
- `python -m ruff check backend tests`: passed.
- `python -m ruff format --check backend tests`: all 30 Python files formatted.
- `python -m vanessa doctor`: database and installed model checks passed.
- Built `dist/vanessa_ai-0.1.0-py3-none-any.whl`; loaded its extracted package in
  a separate directory and verified packaged persona defaults, Alembic migrations,
  and creating/retrieving a persistent session.
- Launched the actual Uvicorn server on an ephemeral loopback port and verified
  unauthenticated rejection, authenticated health, creation, export, and deletion.
  The server was stopped after verification.

One non-failing warning remains: the installed Starlette test client deprecates
HTTPX in favor of HTTPX2. It affects the API test harness, not local chat or API
runtime. The dependency snapshot preserves the versions that passed these checks.

In this managed execution environment, Python-created temporary directories are
inaccessible to sandboxed test runs. Dependency setup and the full pytest runs
completed successfully with execution escalation; this is an environment
restriction, not an application workaround. Normal terminal use needs no such
test-run escalation.

## Local-only policy update · November 7, 2026

- Added explicit local-only/Ollama/cloud-disabled configuration with validation
  on startup and assignment. Paid provider credentials do not activate inference.
- Added visible provider policy to chat/API startup, `/status`, `vanessa status`,
  `/health`, and `/model-status`. Offline status retains disabled-cloud/fallback
  fields while reporting Ollama's unavailability.
- Added per-turn installed-model preflight to block cloud-backed Ollama aliases
  before sending conversation text. Missing/invalid models and local failures do
  not trigger downloads or fallback.
- Recorded initial-release requirements in `AGENTS.md` for future development.
- Validation: **70 offline tests passed**, one real-model test skipped in the
  offline suite; the **real-model restart test separately passed** using local
  `qwen3:4b-instruct`. This is 71 passing tests across both runs. The 22 additional
  regressions include trapped HTTP requests, blocked real socket connections,
  cloud credentials/proxies, cloud settings/routes, cloud-backed model metadata,
  redirects, failures without fallback, and visible offline provider status.
- `vanessa status` verified the installed local model and displayed LOCAL-ONLY,
  Cloud DISABLED, Automatic fallback DISABLED, and local SQLite storage. Ruff lint
  and formatting checks passed for all 31 Python files. The previously noted
  non-failing Starlette test-harness deprecation warning remains.

## v0.2 · Persistent memory

Implemented five memory categories, separate factual/fictional records, explicit
saves, opt-in reviewed candidates, normalized deduplication, metadata/provenance,
ranked/bounded cross-session retrieval, memory CRUD/search/stats, JSON export, and
online SQLite backup. Version 002 adds a memory table and indexes without replacing
v001 tables. The installed local model and paid-cloud prohibition are unchanged.

Validation: **149 tests passed**, including the original local chat restart test
and the new two-session animated-desktop-avatar acceptance test. Existing database
row counts were preserved through an actual backed-up upgrade, and SQLite integrity
passed. See [memory.md](memory.md) for the exact file list, commands, privacy and
OneDrive guidance, verification details, limitations, and the recommended next step.

## v0.3 · Scoped tools and Windows integration

Added a strict Pydantic tool registry, READ/CONFIRM/BLOCKED policy, native Ollama
tool-call loop, isolated workers, bounded execution/output/context, redacted audit,
and CLI inspection commands. Six tools provide actual datetime, approved file
listing/text reads, read-only Git status/recent commits, and allowlisted application
launches. VS Code is detected locally. Direct current-user launch requests authorize
that application; indirect proposals require fresh confirmation. Unsupported
deletion/shell/install requests cannot gain permission. Verified tool receipts
report actual outcomes even when the model's follow-up prose is inaccurate.

Existing persona, memory/session commands, local-only model policy, and dependencies
are preserved. Schema 003 adds audit records; the actual SQLite upgrade preserved
all previous table contents against a consistent pre-upgrade backup and passed
integrity checking.

Validation on November 7, 2026: **211 tests passed, 1 skipped** with real local-model
tests enabled. Native date, approved file, and temporary-repository commit calls
passed. The model's VS Code proposal was validated with execution disabled; launch
permissions/arguments/timeouts were tested with mocks, without opening a real window.
Actual junction/hard-link rejection passed; creating a real symlink lacked Windows
privileges and skipped. Existing Starlette test-client deprecation warning remains.
Ruff lint and formatting passed (60 Python files).

Installed and built v0.3.0. The extracted wheel passed source/defaults/migration
parity, fresh-database memory CRUD/retrieval, datetime/file worker, and audit smoke
checks without parent-process networking. CLI inspection/doctor and dependency
consistency checks passed.

See [tools.md](tools.md) for the full changed-file manifest, safe run commands,
configuration, backup path, permissions, audit privacy, and current limitations.
Before broader automation, expand local-model intent/reliability evaluation and
design explicit user-visible approval and retry handling for uncertain actions.

## v0.4 · Desktop companion platform

Implemented a React/TypeScript/Vite companion interface and Tauri 2 Windows shell
configuration on the existing Python API. Added actual Ollama token streaming,
bounded replayable runs, cancellation guards, expiring one-call approvals enforced
by the backend, memory CRUD/search/filtering, scoped workspace/Git inspection,
sanitized audits, and persistent supported personality/conversation preferences.
The interface includes responsive warm dark themes, Markdown/code, conversation
history/search, avatar presentation states, and explicit permission/error states.
No paid/cloud inference, automatic fallback, voice, or arbitrary shell was added.

Verification on November 9, 2026: **228 backend tests passed, 1 skipped** with original
live Ollama tests enabled; **14 frontend tests** and **5 end-to-end browser scenarios**
passed. The latter exercised real local chat, restart/history, streamed datetime tool
execution, cancellation, real API memory/preferences, and harmless approved Git/file
fixtures. Approval launches were mocked; no real editor window opened. Ruff/Prettier,
TypeScript/Vite builds, extracted-wheel smoke checks, CLI doctor/permissions/workspaces,
and dependency consistency passed. Existing data content hashes were unchanged and
SQLite integrity/schema 003 passed. A consistent pre-v0.4 backup is retained locally.

Installed and built Python package 0.4.0. Frontend production files are built.
**Native Tauri compilation and a standalone installer are not complete**: the actual
build attempt stopped at missing Cargo; Rust/MSVC prerequisites are absent (WebView2
is present). Native window behavior, signing, and sidecar packaging remain untested.
The verified browser development interface is usable now.

See [desktop.md](desktop.md) for exact Windows launch commands, screenshots, full
changed-file/dependency manifest, API/approval/reconnection semantics, backup details,
test commands, results, and limits. Next milestone: verify the native Windows build
and implement a signed Python sidecar with secure per-launch authentication and
explicit existing-data migration/backup handling.

## v0.5 · Visual identity and avatar foundation

Implemented the original silver-white-haired, crimson-eyed visual identity through
three local SVG portrait variants, a reusable avatar component, and eight shared
expression slots. The component resolves only bundled assets and falls back from
expression/form art to the base portrait, then an accessible monogram. Main views,
conversation headers/messages, the profile, connection screen, and Settings use it.

Visual settings now persist avatar visibility/size, companion panel visibility,
theme, and conversation text size. Lavender/rose themes have refined colors,
readability, and portrait treatments. Separate build-time character/theme JSON
configuration prepares portrait, full-body, and chibi forms; unfilled forms fall
back locally. No floating window, audio, microphone, lip sync, Live2D, cloud service,
runtime download, or new permission is introduced. Backend implementations and
conversation/memory storage remain intact; version metadata is aligned to 0.5.0.

November 10, 2026 validation: **32 frontend tests**, **3 production-build browser
scenarios**, and **225 backend tests** passed. Four backend tests were skipped
(three opt-in live Ollama cases and one Windows symlink privilege case). TypeScript,
Vite production build, Prettier, local asset/configuration checks, and existing
outbound-request/socket traps passed. Browser checks used synthetic API responses
and observed no external page requests. The native installer remains unverified.

See [avatar-foundation.md](avatar-foundation.md) for the full source manifest,
configuration contract, artwork status, screenshots, test commands, and limits.
Recommended next milestone: **v0.6 · Desktop Companion Mode**, after verifying the
native Windows build, with original chibi/full-body assets and explicit floating
presence, placement, visibility, and focus/click-through behavior.

## v0.6 · Desktop Companion Mode (in progress; native gate blocked)

Audited the existing shell and backend and prepared the minimum independent
`vanessa-companion` window: hidden/unfocused startup, transparent frameless source,
original static chibi-style placeholder, native-only show/hide/open/drag controls,
local persisted positions, DPI/work-area clamping, scoped capabilities, and a
separate HTML/React/CSS entry. No animation, mini chat, tray, or complete companion
preferences have been layered onto this unverified native checkpoint.

With explicit user approval, installed Microsoft C++ Build Tools/Windows SDK and
a project-local Rust toolchain. Cargo dependencies and lockfile were created.
The actual build progressed past missing prerequisites and frontend compilation,
but Windows Application Control blocked generated Rust build scripts with error
4551. No native executable could be built or launched; native rendering, dragging,
taskbar/focus behavior, and resource usage are unverified. Security policy was not
changed or bypassed. Version metadata remains 0.5.0 pending a complete v0.6 release.

Frontend tests passed 40 cases, four production-build browser scenarios passed,
and backend regressions passed 225 with four expected skips. These do not replace
native verification. Continue at the native gate in an
approved build environment before implementing stages C–F. See
[desktop-companion.md](desktop-companion.md) for source manifest, exact commands,
blocker evidence, and the verification matrix.


## v0.7 · Vanessa Hub PWA (primary milestone delivered)

The native/character roadmap above is historical. The active desktop route is a
locally hosted installable PWA; no further Tauri/Electron compilation was attempted.

Implemented the neural HUD and event-driven core, shared communication interface,
real Windows/NVIDIA telemetry, verified installed-local-model selection, approved
workspace explorer, persistent projects/tasks/milestones, scoped Markdown/text
FTS5 knowledge indexing and citations, memory management, privacy/appearance
settings, content-free activity, backups and a supervised Python service launcher.
Original persona, conversations and memory records were preserved and verified.
Migration 004 adds Hub tables; the existing records are unchanged.

Actual Edge installation, standalone launch, authenticated connectivity and removal
were verified in a disposable profile. Real local Qwen chat, cancellation, CLI
restart persistence, cross-session memory and read-only tools passed. Native source,
artwork and Application Control diagnostics remain recoverable. Optional Mini Core
is deferred; it does not gate the primary PWA. See [the v0.7 report](hub-v07-report.md)
for complete verification, phase manifest, screenshots and launch instructions.


## v0.7.1 · Performance Center and GPU optimization

Implemented persistent four-profile context selection with Balanced 8192 default,
real Ollama residency/placement and TTFT/throughput measurements, keep-alive and
load/unload controls, explicit context budgeting without deleting history,
status request coalescing and bounded replay memory. Verified installed Ollama
0.40.15 and ran isolated Flash Attention/f16/Q8/Q4 experiments; experimental KV
precision remains disabled as an automatic default. See
[the actual performance report](performance-v071.md) for evidence and limitations.

## v0.8 · Computer interaction foundation

Expanded the registry to 22 scoped tools for approved browser/application launches,
workspace inspection, Git, system information, and Hub productivity. Deterministic
intent routing and capability awareness select relevant tools; desktop actions use
the existing single-use confirmation and redacted audit path. Browser search opens
Google results only and does not read page contents. See
[the implementation guide](v08-computer-interaction.md) and
[verification evidence](v08-verification.json).

## v0.8.1 · Conversation continuity and task workflows

Added durable conversation-scoped project references and pending task details,
explicit task approval, verified writes with idempotent operation receipts, and
bounded source-linked excerpts from older user messages. The launcher can reuse a
verified running instance without duplicating services. Validation recorded 333
backend tests, 32 frontend tests, 13 Edge PWA checks, and three live local-model
regressions; see [continuity details](v081-continuity.md) and
[verification evidence](v081-verification.json).

## v0.9 · Project coworker

Added a project-focus view and a reviewed file-edit workflow for approved project
Markdown/text files. Drafts use saved project records and available local Git
metadata; applying requires approval and verifies the written bytes. Stored
originals support guarded undo or download-based recovery. See the current
[project coworker overview](../README.md#v09-project-coworker) and its
[focused regression tests](../tests/test_project_coworker.py).

## v0.9.1 · Progress sources and review baselines

Added progress-source selection and project/document-scoped baselines. Reviews can
compare task states, milestone completion, project notes, and available local
commits; selected changes are previewed before approval. A successful save records
the full reviewed snapshot, including items omitted from the published update, and
undo restores the prior baseline. See the
[release workflow](../README.md#v091-progress-since-approval) and
[project coworker tests](../tests/test_project_coworker.py).
