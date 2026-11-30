# Vanessa Hub v0.7 · implementation and deployment report

Date: 2026-11-16. Working project: `C:\Users\shima\Videos\Private AI\Vanessa`.
The obsolete OneDrive workspace path is not used by the launcher.

## Delivered outcome

The existing project now provides an installable, locally hosted PWA with the
Neural HUD, shared persistent communication, real telemetry, local intelligence
controls, scoped workspace tools, projects/tasks, knowledge indexing, memory,
settings and backups. Inference remains local-only through the installed Ollama
model. The primary deployment uses existing Python/Uvicorn and Microsoft Edge;
Node is needed only for frontend development/builds. No unsigned launcher or native
executable was generated, and no Windows security protection was disabled.

The PWA was actually installed, launched in standalone mode, connected to its
backend and then uninstalled in a disposable Edge profile. Your normal Edge
profile has not been altered by that test. Installation into your everyday profile
is the remaining user setup step, described below.

## Phase outcomes and file groups

| Phase | Created | Modified / retired | Working behavior and verification |
| --- | --- | --- | --- |
| 1 · audit and migration | Consistent SQLite backup; source ZIP and SHA-256 inventory; `archive/character-v06/`; `archive/native-v06/` | Character renderers/controllers, PiP/chibi entries, outfit/appearance UI and character-only tests retired from active source; original artwork retained | Baseline 225 backend tests passed, 4 skipped; 62 frontend tests passed before retirement. Archived code is byte-checked against the checkpoint. Existing source/data were not reset. |
| 2 · neural HUD | `desktop/src/hub/{neuralState,NeuralCore,useCore,HubAppearanceSettings,HubDashboard,TelemetrySummary,models,useApiData}.ts[x]`, `hub.css` | Existing App, Chat, Connection, Settings, appearance/theme, run client, main entry; retired avatar imports removed | Responsive navigation, real-event core states, static/reduced-motion fallback, shared chat history/stream/cancel/review retry/copy/export/rename, real source links. Decorative identity marks do not assert processing states. |
| 3 · desktop PWA | `desktop/public/manifest.webmanifest`, original SVG/PNG icons, `InstallApp.tsx`, `scripts/{start_hub.py,start-hub.ps1,serve_hub.py}` | HTML entry, package manifests and active PowerShell helper; removed unused Tauri API/CLI dependencies from active manifests | Stable loopback origin, standalone display and Edge installation. Production Python asset serving, authenticated API/Ollama readiness, occupied-port refusal and graceful owned-process shutdown. Native operations are disabled in the helper. |
| 4 · operational modules | `backend/vanessa/hub/{telemetry,routes,store,schemas}.py`; `SystemMonitor`, `IntelligenceCenter`, `ActivityCenter`, `WorkspaceReader` | Existing provider, settings, run event mapping, tool executor events, API routes/preferences | Actual Windows/NVIDIA metrics; installed verified-local-model selection; measured inference metadata; approved file explorer and existing Git tools; preserved exact approval/audit controls; bounded local activity. |
| 5 · organization and knowledge | Migration `v004_hub.py`, `hub/knowledge.py`, `Organization.tsx`, `Knowledge.tsx` | Existing orchestrator and conversation services; Memory Center retains working CRUD with Hub overview; additive source references | Persistent project/task CRUD, milestones/notes/associations, approved-directory UTF-8 text/Markdown FTS5 search, live previews and bounded untrusted chat references. Original SQLite records unchanged. |
| 6 · optional Mini Core | None | Prior character PiP source archived | Deferred as explicitly optional. No Mini Core/PiP controls or placeholder window are advertised. |
| 7 · hardening and delivery | Hub tests, browser tests, operations/report/evidence documents and screenshots | Existing regression selectors adapted to Hub navigation; versions aligned to 0.7.0; historical guides marked as reference | Real browser and local-model checks, installation/shutdown/privacy verification, measured observations and preservation proof. |

The original SVG/CSS design uses JARVIS-style inspiration, including https://jarvis-cv.vercel.app/, without copying third-party code or artwork. Fonts use local system families; no remote font request is needed.

The precise created/modified/retired paths and hashes are in
[the source change manifest](hub-evidence/change-manifest.json). Frozen source is
recoverable from `.tmp/hub-v07-checkpoint-20261116T041107Z/source.zip`. The original
individual archive paths are listed in the same manifest.

## Data preservation and migration

Before source retirement, the project captured 251 source files and used SQLite's
online backup API for `data/backups/pre-v07-20261116T041107Z.sqlite3`. Migration 004
was first rehearsed on a copy. The live database was upgraded only after comparison
proved the old records matched the backup. Integrity and foreign-key checks pass.

| Existing table | Preserved rows |
| --- | ---: |
| conversations | 7 |
| messages | 28 |
| model_usage | 14 |
| memories | 0 |
| tool_executions | 2 |

The zero memory count is the pre-existing count, not a deletion. Hashes of all old
table records match. Existing personality, workspace, conversation settings and
historical visual profile files are preserved; only the active UI theme was
intentionally revised. Original artwork bytes also match the checkpoint.

Revision 004 adds `hub_projects`, `hub_tasks`, `hub_knowledge_roots`,
`hub_documents`, `hub_document_fts` (FTS5), `hub_activity`, `hub_inference`, and
`hub_citations`, plus indexes. No original table is dropped or rewritten.
Project deletion sets task associations to null. Conversation deletion cascades
its own source-reference records. Knowledge removal deletes its cached index only.

See [migration evidence](hub-evidence/migration-verification.json) and
[final preservation evidence](hub-evidence/preservation.json). Backups and index
removal are logical operations, not claims of secure erasure from prior backups.

## Actual checks

| Check | Result |
| --- | --- |
| Complete backend regression run | 236 passed, 4 skipped: 3 explicit opt-in live tests and 1 Windows symlink privilege case |
| Those 3 local Ollama opt-in tests, executed separately | 3 passed: real CLI session restart, cross-session memory recall, approved read-only tool calls |
| Frontend Vitest | 22 passed, including the 14 retained non-character cases and 8 new Hub cases |
| Production Edge acceptance | 10 passed, including live Qwen chat/cancellation, organization, knowledge, mobile layouts and actual standalone PWA installation |
| TypeScript and Vite production build | Passed; no avatar artwork/native API imported into the built app |
| Ruff and Prettier checks | Passed |
| Real local runtime doctor | Ready: qwen3:4b-instruct, local SQLite, scoped tools enabled, cloud/fallback disabled |
| Production supervisor | Authenticated health/model and manifest ready; duplicate start refused; private data paths rejected; token absent from logs/status; graceful API shutdown; pre-existing Ollama preserved |

The Windows symlink-creation test remains skipped because this account lacks the
required privilege. Other traversal, hard-link, junction and simulated link guards
are tested without changing Windows security. A pre-existing Starlette/httpx test
client deprecation warning remains; it does not affect production serving.

Two Edge scenarios deliberately mock an application approval proposal to test the
presentation and exact approve/deny payload. They do not claim to launch a real
Windows application. Backend authorization/audit regressions remain separate.
The live read-only tools test performs actual local time/files/Git operations in
an approved disposable workspace; “native tool calling” here means Ollama's function
calling protocol, not native desktop compilation.

The final Edge fixture is disposable `.tmp/desktop-e2e-*` data, never the user's
SQLite database. No test relies on paid APIs. Existing outbound request traps pass,
page request tests observe no external application requests, and idle HUD testing
observes zero inference requests. 
## Installation and startup verification

[Edge evidence](hub-evidence/pwa-edge-persistent.json) records Microsoft Edge
157.0.4341.42, no installation blockers in a normal persistent test profile,
successful install/launch, `display-mode: standalone`, and authenticated backend
connection. The test installation is removed in cleanup. Incognito contexts report
the expected `in-incognito` blocker; they are not used to claim installation.

[Launcher evidence](hub-evidence/launcher-verification.json) records the real
supervisor checks and graceful shutdown. The frontend is served by trusted
Uvicorn/Starlette rather than Vite preview. An earlier standard-library HTTP hosting
candidate failed Edge reload testing and was replaced before delivery; the final
production-hosted reload and installation checks pass.

No service worker is registered, and Edge tests verify empty service-worker and
Cache Storage lists. API fetches and both servers use `no-store`; private chat,
memories, credentials and indexed content are not placed in a browser cache.
Only appearance preferences are stored in localStorage. PWA installation can retain
its public icon/manifest through Edge's normal application integration.

## Performance observations

The [measured sample](hub-evidence/performance.json) contains a 10-second idle,
reduced-motion observation: main-thread task time, script time, JS heap, DOM nodes,
zero inference requests, and actual telemetry collection time. These are observations
on a busy machine with other applications and Ollama running, not isolated CPU/RAM/
GPU overhead benchmarks. Device-wide RAM/GPU readings must not be attributed to Hub.

The final sample measured 45.5 ms main-thread task time and 21.4 ms script time over 10 s, 4.85 MiB JS heap, 1009 DOM nodes and zero inference requests. Telemetry collection in that sample took 172.0 ms. These are not total browser-process memory measurements.

The production main JavaScript is approximately 448 kB (140 kB gzip), with major
functional panels loaded separately. Core graphics use original SVG/CSS; no 3D
engine, video, animation model calls or background telemetry agent is introduced.
Polling pauses when hidden, uses sequential bounded requests, and retains 30 samples.
Low-resource mode stops core motion and clamps telemetry polling to at least 30 s.

## Native status and preserved diagnostics

No Tauri/Electron compilation or execution attempt was made in this milestone.
No native Vanessa executable/installer is claimed. Original Rust/MSVC prerequisites,
Tauri/Electron code and previous reports are retained. The known 4551 /
`VerifiedAndReputableDesktop` history remains a future reference, not a gate for PWA.

Preserved reports:

- `.tmp/native-recheck-20261110-133449/REPORT.md`
- `.tmp/native-block-20261110-142118/REPORT.md`
- `.tmp/electron-probe-20261110/REPORT.md`

No policy registry changes, security deactivation, signing workaround or new
unsigned launcher was introduced. The final trusted runtime path did not encounter
a new Application Control block.

## Screenshots

Screenshots show the actual implemented UI with disposable fixture records and real
machine telemetry, not production conversations or invented user projects.

- [Hub](screenshots/v07-hub.png) · [Installed app](screenshots/v07-installed-app.png)
- [Projects](screenshots/v07-projects.png) · [Tasks](screenshots/v07-tasks.png)
- [Knowledge](screenshots/v07-knowledge.png) · [System](screenshots/v07-system.png)
- [Communication](screenshots/v07-companion-chat.png) · [Workspace](screenshots/v07-workspace.png)
- [Settings](screenshots/v07-settings.png) · [Memory](screenshots/v07-memory-center.png)
- [Mobile Hub](screenshots/v07-mobile-hub.png) · [Mobile Memory](screenshots/v07-mobile-memory.png)

## Exact launch instructions

```powershell
cd 'C:\Users\shima\Videos\Private AI\Vanessa'
powershell -NoProfile -File .\scripts\start-hub.ps1
```

Paste the terminal's local application token at **http://127.0.0.1:1420/**. Keep the
terminal open. In Edge choose **… → Apps → Install this site as an app**. Installing
the PWA does not start its Python services; run the supervisor before future app
launches. Ctrl+C stops owned services. No inference API key is needed.

To rebuild the web frontend after source changes, use `start-hub.ps1 -Build`.
See [operations](hub.md) for setup, checks, backups and troubleshooting. Verification:

```powershell
.\.venv\Scripts\python.exe -B -m pytest -q
$env:VANESSA_LIVE_TEST='1'
.\.venv\Scripts\python.exe -B -m pytest tests/test_live.py tests/test_memory_live.py tests/test_tools_live.py -q
Remove-Item Env:VANESSA_LIVE_TEST
powershell -NoProfile -File .\scripts\desktop.ps1 -Task test
powershell -NoProfile -File .\scripts\desktop.ps1 -Task format:check
.\.venv\Scripts\python.exe -B -m ruff check backend scripts tests
.\.venv\Scripts\python.exe -B scripts\verify_desktop.py --live
```

## Limits and next work

The optional Mini Core/PiP is deferred. There is no native tray, click-through
window, autostart executable, voice, scheduled reminder engine or arbitrary shell
agent. CPU temperature is unavailable; other sensors are shown only if readable.
Knowledge is bounded keyword retrieval of explicitly indexed text/Markdown, not
whole-disk search or semantic embeddings. Sources open current records rather than
immutable snapshots. Model downloads and cloud inference are unavailable. Large
association pickers show bounded lists; records themselves are paginated.

The next recommended work is normal usage validation in your Edge profile, followed
by user-prioritized usability improvements or optional Mini Core work. Native
compilation is not the next milestone. Original character assets remain archival.

## Primary technical references

- [Microsoft Edge PWA installation/development](https://learn.microsoft.com/en-us/microsoft-edge/progressive-web-apps/how-to/) supports manifest-based installation without requiring a service worker.
- [Chromium PWA DevTools protocol](https://chromedevtools.github.io/devtools-protocol/tot/PWA/) documents the install/launch/user-setting operations used for verification.
- [Windows physical memory API](https://learn.microsoft.com/en-us/windows/win32/api/sysinfoapi/nf-sysinfoapi-globalmemorystatusex) and [power status](https://learn.microsoft.com/en-us/windows/win32/api/winbase/ns-winbase-system_power_status) describe the actual local telemetry sources.
- [NVIDIA monitoring reference](https://docs.nvidia.com/deploy/nvidia-smi/index.html) documents the fixed read-only GPU query.
