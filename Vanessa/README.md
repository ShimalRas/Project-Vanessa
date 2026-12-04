# VANESSA HUB · v0.9.1

Vanessa Hub is a locally hosted, installable personal intelligence PWA. The neural
HUD puts Vanessa’s luminous system core at the center of orbiting app functions, alongside your existing chat, affectionate persona, SQLite memory,
scoped development tools, real Windows telemetry, local model controls, projects,
tasks, and approved Markdown/text knowledge sources.

Inference uses the installed Ollama model `qwen3:4b-instruct` on loopback. Cloud
inference, paid fallback, automatic model downloads and outbound telemetry remain
disabled. No inference API key is required. A separate local application token
protects the backend and stays in browser memory only.

Native compilation is removed from this milestone. Tauri/Electron sources,
original artwork and previous Application Control diagnostics are preserved.
The Hub uses an abstract, CSS-rendered intelligence core rather than a character
avatar. Function navigation orbits the core; no avatar model or rendering service
is used.
Windows security protections have not been changed.

v0.7.1 adds the **Performance Center**: persistent Eco/Balanced/Advanced/Extended
profiles, actual Ollama load/unload controls, keep-alive and measured model/GPU,
RAM, TTFT and throughput information. Balanced defaults to **8192 tokens** and
was verified at 100% GPU placement on this machine. Experimental KV-cache settings
remain opt-in research, not automatic defaults. See the
[performance measurements and verification](docs/performance-v071.md).

## Open and install Vanessa Hub

Use PowerShell in the actual project folder:

```powershell
cd 'C:\Users\shima\Videos\Private AI\Vanessa'
powershell -NoProfile -File .\scripts\start-hub.ps1
```

The launcher verifies the installed local Ollama model, starts the authenticated
Python backend and production frontend, then opens Microsoft Edge at
**http://127.0.0.1:1420/**. Paste the local application token printed in that
terminal. To have the launcher copy the token after services are ready, use
`powershell -NoProfile -File .\scripts\start-hub.ps1 -CopyToken`; then paste it
into the connection form. This opt-in copy does not save the token to a file, but
Windows clipboard history or sync may retain it. Keep the terminal open; Ctrl+C
stops the services it started. A running Ollama service is reused and left running.

If startup reports that the `vanessa` Python package is missing from `.venv`, run
`powershell -NoProfile -File .\scripts\setup.ps1` once from the project folder, then
start the Hub again.

In Edge, choose **… → Apps → Install this site as an app** (or the address bar
install icon). Pin the installed app through Windows if desired. Installing the
PWA does **not** start Python: run the launcher before opening the installed app.
Use the same `127.0.0.1:1420` origin consistently. Reloading requires the token
again; conversations and memories remain saved.

The production frontend is already built. After changing frontend source:

```powershell
powershell -NoProfile -File .\scripts\start-hub.ps1 -Build
```

See the [Hub operations guide](docs/hub.md) for setup, backup, knowledge indexing,
model selection, privacy boundaries and troubleshooting. The
[v0.7 implementation report](docs/hub-v07-report.md) records phase changes,
migration proof, actual tests, PWA verification and remaining limitations.

The original CLI remains available:

The project already has an isolated Python 3.12 environment with dependencies installed.
In PowerShell:

```powershell
cd 'C:\Users\shima\Videos\Private AI\Vanessa'
.\.venv\Scripts\python.exe -m vanessa doctor
.\.venv\Scripts\python.exe -m vanessa chat
```

Ollama must be running. Open the Ollama application if it is stopped. `ollama list`
shows the exact installed model tags. Start `ollama serve` only if no instance is
already listening on port 11434. Model availability is checked before terminal chat
starts; Vanessa does not download models automatically.

Save the session ID displayed at startup to resume it later:

```powershell
.\.venv\Scripts\python.exe -m vanessa sessions
.\.venv\Scripts\python.exe -m vanessa chat --session YOUR_SESSION_ID
```

Provider policy is displayed on chat/API startup and by `vanessa status` or
`vanessa doctor`. The status includes the model, loopback endpoint, local SQLite
storage, `LOCAL-ONLY`, `Cloud: DISABLED`, and `Automatic fallback: DISABLED`.
`vanessa status` checks availability and exits with an error if Ollama is offline;
the disabled-cloud policy is still shown.

In chat: `/help`, `/status`, `/new [title]`, `/sessions`, `/resume ID`, `/history`, `/quit`.
Memory commands are described below and included in `/help`.
Ctrl+C or Ctrl+D/EOF closes chat. A successful exchange is committed before its
answer is displayed. If inference fails or is interrupted before saving, neither
half of that exchange is added. Retrying will not replay a stored failed prompt.

One-shot messages are also supported:

```powershell
.\.venv\Scripts\python.exe -m vanessa chat --title 'Project planning' --message 'Hello Vanessa.'
```

## Setup on a fresh checkout

Requirements: Python 3.12+, Ollama, and an installed instruction model. Initial
dependency installation needs internet access; subsequent local chat does not.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.lock -e '.[api,dev]'
.\.venv\Scripts\python.exe -m vanessa doctor
```

Alternatively, run `powershell -NoProfile -File .\scripts\setup.ps1`.
The script uses a supplied `-Python 'C:\path\to\python.exe'`, an existing project
environment, the Codex-bundled Python runtime when present, or Python on PATH.
It installs project dependencies only inside `.venv`; it does not install Python
or change system settings. The bundled runtime is the base of the current `.venv`;
recreate the environment if that runtime is moved or removed.

`requirements-dev.lock` records the exact dependency set used here, including API
and development extras. A smaller installation is `python -m pip install -e .`;
the optional API needs `.[api]`, and tests/lint need `.[api,dev]`.
On Linux/macOS use `.venv/bin/python` in place of `.venv\Scripts\python.exe`.

## Configuration and personality

Configuration priority is environment variables, `.env`, `config/settings.yaml`,
then built-in defaults. All environment names start with `VANESSA_`; see
[.env.example](.env.example). `--home PATH` (before the subcommand) or
`VANESSA_HOME` selects a different configuration/data directory. Otherwise the
current working directory is used. Relative paths resolve against that directory.
The CLI never prints secret values in configuration errors.

- [config/persona.yaml](config/persona.yaml): affection, nurturing, playfulness,
  assertiveness, romance, technical formality, pet names, and playful possessiveness.
  Set `affection: false` or `affection_level: 0` for warm companionship without
  romantic framing. Light, consensual playful possessiveness is enabled by default
  and can be disabled separately. Parent-style terms require an invitation in the
  supplied conversation and can be disabled with `mommy_dynamic: disabled`.
  Missing fields inherit packaged defaults; changes apply at the next launch.
- [config/settings.yaml](config/settings.yaml): model tag, timeout, context budget,
  output cap, and database path. The Ollama endpoint is restricted to HTTP loopback
  addresses. Proxies and HTTP redirects are disabled; there is no cloud fallback.
- `VANESSA_MODEL`: use an exact name from `ollama list`.
- `VANESSA_REQUEST_TIMEOUT`: raise this for slow CPU inference (default 180 seconds).

`VANESSA_INFERENCE_MODE=local-only`, `VANESSA_PROVIDER=ollama`, and
`VANESSA_CLOUD_ENABLED=false` record the initial-release policy explicitly.
Other modes/providers and cloud enablement are rejected. Local failure produces
an error rather than a fallback request. Before every inference request, Vanessa
checks the installed model metadata and rejects remote/cloud-backed Ollama aliases
and models with no local size. It never automatically pulls a missing model.

For additional protection in the separately running Ollama server, Ollama supports
`OLLAMA_NO_CLOUD=1` or `disable_ollama_cloud: true` in its server configuration;
restart Ollama after changing it. Vanessa does not change global Ollama settings.
See [Ollama's local-only configuration](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features).

The same persona configuration is used for every exchange. Desktop personality
controls persist supported overrides in `config/persona-preferences.yaml`; conversation
controls use `config/desktop-settings.yaml`. Original persona and settings files
remain intact, and environment overrides take precedence on restart.
She is instructed to be
affectionate without coercion, transparent about being an AI, technically precise,
and honest about uncertainty and capabilities. These instructions guide a model;
they cannot guarantee every generated answer. v0.3 enforces tool permissions in code:
model-generated text or a romantic persona never grants operating-system access.

## Scoped tools and Windows integration

Vanessa currently has 22 registered tools across browser, application, workspace,
Git, system, and Hub productivity workflows. Read tools are bounded to approved
roots and local system information. Browser actions are limited to validated
HTTP(S) URLs and approved browser applications; search opens Google results and
does not read page contents. Task creation and memory saves use their existing
validation and confirmation rules.

This checkout explicitly approves only `vanessa: .` in `config/settings.yaml`.
Other installed homes default to no filesystem roots. `/workspaces` shows the actual
approved roots. Traversal, absolute/model-supplied paths, symlinks/junctions, hard-link
reads, secrets, private data directories, and binary files are restricted.

Try “Vanessa, what time is it?” or “List files in workspace vanessa.” Git inspection
requires a real repository root with a local `.git` directory; the current Vanessa
folder is not automatically initialized as a Git repository.

“Open VS Code” explicitly authorizes that allowlisted launch. An indirect model
proposal requires a one-call `LAUNCH` confirmation in interactive chat; denial or no
confirmation does not launch anything. The desktop always displays a one-call
approval before a launch. API requests outside that workflow return
`needs_confirmation`, including explicit launch text. The one-shot CLI retains
explicit-request authorization.
Launch acceptance confirms process creation, not verified window readiness.

Use `/tools`, `/permissions`, `/tool-history`, and `/workspaces`, or:

```powershell
.\.venv\Scripts\python.exe -m vanessa tools
.\.venv\Scripts\python.exe -m vanessa tools --json
.\.venv\Scripts\python.exe -m vanessa permissions
.\.venv\Scripts\python.exe -m vanessa tool-history
.\.venv\Scripts\python.exe -m vanessa workspaces
```

Tools are validated and audited before execution. Isolated workers have execution
deadlines, output limits, and stripped credential environments. The loop limits
iterations/calls and suppresses equivalent duplicate calls. Tool data stays separate
from system instructions. Verified receipts report actual outcomes rather than
trusting model prose about actions. Vanessa has no arbitrary shell/code execution,
deletion, installation, messaging, page-content reading, or cloud tool. Project
progress edits are restricted to approved project files and require review and
approval before writing. See the [computer interaction guide](docs/v08-computer-interaction.md)
and [project edit tests](tests/test_project_coworker.py) for current boundaries.

Intensity controls use `0`–`3`: off/minimal, subtle, balanced, expressive. Technical
formality instead runs from casual (`0`) to formal (`3`), with technical precision
required at every level. The new defaults favor expressive affection and nurturing,
balanced playfulness/assertiveness, and conversational technical explanations.
See [the personality guide](docs/personality.md) for settings and the recorded
local-model before/after evaluation.

## Conversations and privacy

SQLite stores conversations, ordered messages, UTC timestamps, sources, and local
model usage counts at `data/vanessa.sqlite3`. Alembic applies versioned migrations
on startup. Successful turns and their usage records are committed atomically.
Optimistic revision checks reject conflicting concurrent replies instead of
interleaving their history. A conflict requires resending the message.

The most recent 12 complete turns are considered for each request. Oldest turns
are dropped to fit character and conservative UTF-8 context budgets; the full
transcript remains in SQLite. Context windows are bounded, so stored conversations
are not the same as unlimited model recall. v0.2 retrieves selected confirmed memories
across sessions. Automatic candidate extraction is optional and disabled by default;
there is no automatic approval, retroactive history mining, or general LLM summarizer.

Inspect, export, or delete a conversation:

```powershell
.\.venv\Scripts\python.exe -m vanessa show YOUR_SESSION_ID
.\.venv\Scripts\python.exe -m vanessa export YOUR_SESSION_ID .\conversation.json
.\.venv\Scripts\python.exe -m vanessa delete YOUR_SESSION_ID
```

Exports include messages, metadata, and usage, and never overwrite existing files.
Deletion requires typing `DELETE` (or an explicit `--yes` argument). Deleting a
conversation also deletes its message and usage rows. Independently saved memories
remain, with deleted source references set to null; use `/forget` to remove them.
This is logical deletion,
not a secure disk erase; it does not remove exports, backups, or synced copies.
Individual structured memories can be edited. Conversation transcript editing is
not implemented.

**This workspace is now at `C:\Users\shima\Videos\Private AI\Vanessa`.**
The default database remains `data/vanessa.sqlite3` inside this project. If Windows
or another backup/sync application includes this location, it can copy that data
independently of Vanessa. `VANESSA_DATABASE_PATH` can select another absolute local
path outside synced folders. SQLite and JSON exports are plaintext. Use Windows
account permissions and disk encryption as appropriate. Do not share `.env`,
transcripts, or the database. These are excluded from source control. There is no
telemetry implemented by Vanessa and no prompt/response content logging.

## Persistent memory

Say this in one session:

```text
Remember that I want Vanessa to have an animated desktop avatar.
```

Vanessa saves it locally and confirms the committed write. Close the application,
start a new chat, and ask:

```text
What did I tell you about your future interface?
```

No original session ID is required. The memory categories are personal,
relationship, project, episodic, and knowledge. Factual and fictional content have
separate labels; candidates are excluded from response context until confirmed.
Retrieved content is user data, separate from persona instructions. The local model
cannot approve its own memories or execute instructions embedded in them.

| Chat command              | Purpose                                                                    |
| ------------------------- | -------------------------------------------------------------------------- |
| `/remember TEXT`          | Explicitly save a fact, preference, decision, or labeled fictional context |
| `/memories`               | List up to 100 active records, including review candidates                 |
| `/memory-search QUERY`    | Search memories                                                            |
| `/memory-show ID`         | Inspect a record and provenance                                            |
| `/memory-edit ID TEXT`    | Edit and confirm a record                                                  |
| `/memory-candidates`      | List unverified candidates                                                 |
| `/memory-confirm ID`      | Approve a candidate for retrieval                                          |
| `/forget ID`              | Confirm deletion and clear the record's content                            |
| `/memory-stats`           | Show counts and categories                                                 |
| `/memory-export NEW_PATH` | Export active records, including candidates, as JSON                       |
| `/memory-backup NEW_PATH` | Create a consistent backup of the complete SQLite database                 |

Standalone commands also work without a running Ollama server:

```powershell
.\.venv\Scripts\python.exe -m vanessa memory add 'I prefer Python.' --category personal
.\.venv\Scripts\python.exe -m vanessa memory list
.\.venv\Scripts\python.exe -m vanessa memory search 'future interface'
.\.venv\Scripts\python.exe -m vanessa memory edit MEMORY_ID 'I prefer Python for scripts.'
.\.venv\Scripts\python.exe -m vanessa memory stats
.\.venv\Scripts\python.exe -m vanessa memory export .\memories.json
.\.venv\Scripts\python.exe -m vanessa memory backup .\vanessa-backup.sqlite3
```

Enable `automatic_memory_candidates: true` in `config/settings.yaml` to propose
conservative user-authored preferences/goals/decisions after successful turns.
It does not silently confirm them. Joke/speculation/temporary/fiction/credential
patterns are skipped. Explicit uncertain statements are candidates for review.
Set `memory_retrieval_enabled: false` to stop injecting saved memories without
deleting them. `memory_token_budget` defaults to 768 conservative token units;
`memory_max_results` defaults to 5.

Exports and backups never overwrite existing files. `/forget` clears structured
content and excludes it from search/retrieval/export; original chat text, existing
exports/backups, SQLite free pages/WAL, and OneDrive copies may still contain it.
Do not copy a live SQLite main file as a backup: the backup command includes
committed WAL data consistently. See [docs/memory.md](docs/memory.md) for migration,
privacy, backup/restore, the exact file list, verification, and known limitations.

## Optional local API

The API binds to `127.0.0.1:8765` through the supported CLI. It accepts only the
documented local desktop/development origins, has no public documentation endpoints,
and requires a bearer token for all routes. Unexpected hosts/origins are rejected.
Generate a token and put it in `.env` as `VANESSA_API_TOKEN` (at least 24 characters):

```powershell
.\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(32))"
.\.venv\Scripts\python.exe -m vanessa serve
```

Supply `Authorization: Bearer YOUR_TOKEN` to each request.

| Method | Path                                | Purpose                                                   |
| ------ | ----------------------------------- | --------------------------------------------------------- |
| GET    | `/health`                           | App liveness and configured model; does not run inference |
| GET    | `/model-status`                     | Provider policy, Ollama availability, and installed model |
| POST   | `/conversations`                    | Create with `{"title":"Project planning"}`                |
| GET    | `/conversations?limit=100&offset=0` | List conversations                                        |
| GET    | `/conversations/{id}`               | Export conversation, messages, and usage                  |
| POST   | `/conversations/{id}/messages`      | Send `{"content":"Hello Vanessa"}`                        |
| DELETE | `/conversations/{id}`               | Explicitly delete conversation and usage                  |

Responses use 401 for authentication failures, 404 for missing sessions, 409 for
concurrent-turn conflicts, 422 for invalid inputs, and 503 for provider/storage
failures. Successful messages return content, model name, token counts, and duration.
Chat endpoints share the same memory handling. Explicit saves and empty recall
answers are application responses labeled `model: local-memory`, with no inference
usage recorded. A source-quote correction after inference retains actual usage and
is marked `local-memory-grounding` in stored message provenance.
Desktop runs add authenticated SSE streaming, cancellation, replay, and single-use
approvals; memory, workspace, audit, and preference endpoints are documented in
[docs/desktop.md](docs/desktop.md). This single-user API is intended for trusted local
clients; do not publish it to a network or bypass the loopback binding.

`/health` exposes the configured provider policy without contacting Ollama.
`/model-status` returns `mode`, `provider`, `model`, `endpoint`, `cloud_enabled`,
`automatic_fallback`, `storage`, and `available`. If Ollama is unavailable, it
returns HTTP 503 with the same policy fields and an error; cloud remains disabled.

## Tests and project layout

```powershell
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check backend tests
.\.venv\Scripts\python.exe -m ruff format --check backend tests
```

Regular tests use temporary databases and a fake model/HTTP transport. They need
no Ollama server or network connection. An opt-in smoke test uses the real local
model in separate application processes and verifies saved-context recall:

```powershell
$env:VANESSA_LIVE_TEST = '1'
.\.venv\Scripts\python.exe -m pytest -q tests/test_live.py
Remove-Item Env:VANESSA_LIVE_TEST
```

`tests/test_local_only.py` exercises the production runtime with every HTTP request
trapped and real socket connections blocked. It verifies loopback-only inference,
local persistence, ignored ambient cloud credentials/proxies, failure without
fallback, blocked cloud redirects/aliases, rejected cloud settings, and rejected
nonlocal routes. CLI/API tests also check that provider policy stays visible when
Ollama is offline.

Source modules live in `backend/vanessa`: `core/` builds prompts and orchestrates
exchanges, `providers/` isolates inference, `memory/` owns storage and migrations,
`api/` exposes the optional backend, and `cli.py` provides terminal interaction.
Packaged persona defaults allow installation without a source checkout.

See [docs/architecture.md](docs/architecture.md) for design decisions and
[docs/milestones.md](docs/milestones.md) for the current release scope.

### v0.8 computer interaction foundation

Approved browser/application launches, bounded workspace previews/search, real system telemetry and controlled Hub productivity tools now share deterministic intent routing, dynamic capability awareness, confirmation and redacted auditing. The Neural HUD shows real operations and retained receipts. See [implementation and verification](docs/v08-computer-interaction.md) for configuration, live Windows results, limits and restart instructions. Existing local data and PWA deployment are preserved.

### v0.8.1 continuity and reliable task workflows

Conversation-scoped project/resource references and pending task details now survive follow-ups and restart. Task creation requires exact fresh approval, verifies the saved row and uses an atomic operation receipt to prevent accidental replay. Older user-message excerpts are sourced, bounded and separate from confirmed memories. The HUD has an inspectable context panel; the launcher can safely reopen its verified running instance without duplicate services or saving credentials. See [implementation and acceptance](docs/v081-continuity.md).

### v0.9.1 progress since approval

Select a project in chat and ask **What changed since my last update?** to inspect
its README report. **View progress sources** opens the saved records. In a draft,
choose the items to publish, then use **Preview selected changes** and **Approve
and save**. The review includes task states, milestone completion, project notes
and up to eight local commits. It reports missing or incomparable Git history.

The first approval establishes a baseline for that project and document. Each
verified save advances it to the complete snapshot used for the draft, including
items you chose to omit from the README. Changes made after drafting appear in
the next comparison. Undo restores the previous baseline. Older v0.9 reviews
retain their backups and undo support.

### v0.9 project coworker

In Projects, associate a project with an approved workspace and its repository folder.
Open **Project focus** to see its notes, 20 most recently updated tasks, scoped files
and available Git status. Choose **Draft progress update** for an existing UTF-8
Markdown or text file. The default target is `README.md`.

In chat, say “Use project NAME”, then “Vanessa, update my project’s README with our
latest progress.” **Review file edit** opens the same diff. The draft uses saved
project records and the available Git branch. Approving the diff writes the file
and verifies the saved bytes. Later drafts update the marked progress section.

Under **Project focus → Recent file reviews**, reopen an applied edit for **Undo
file edit → Restore original** or download the original bytes. Undo checks the
current file and preserves subsequent edits. Proposals, approvals and original
bytes are stored in the local Hub database. After an interrupted write, reopen
the review to verify the outcome. If the file differs from both versions, use
the original download for manual recovery.
