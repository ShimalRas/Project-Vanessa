# Vanessa Hub operations · v0.7

## Launch on this computer

```powershell
cd 'C:\Users\shima\Videos\Private AI\Vanessa'
powershell -NoProfile -File .\scripts\start-hub.ps1
```

This uses the existing `.venv/Scripts/python.exe` and installed Ollama. Production
hosting uses the existing Uvicorn/Starlette environment on loopback, serving only
`desktop/dist` public assets at port 1420. The authenticated backend uses port
8765 and the existing `data/vanessa.sqlite3` database. No native build, new binary,
Node process, internet access, model download or security-policy change is needed
at runtime. Startup paths resolve relative to the script, so moving the project
folder does not retain the obsolete OneDrive path.

The supervisor refuses occupied frontend/backend ports rather than killing other
processes or starting another database writer. It reuses Ollama on 11434 or starts
the installed `AppData/Local/Programs/Ollama/ollama.exe serve` with loopback binding
and cloud disabled. A newly started Ollama can take up to 90 seconds for GPU
initialization. Metadata is checked before launch and again before each inference;
cloud-backed models fail closed. Startup will not install missing software/models.

After authenticated health and manifest readiness pass, Edge opens and the
terminal prints a random local **application token**. This is not a paid API key.
Paste it into the connection form. It is not written to launcher status/log files,
URLs, localStorage, IndexedDB or service-worker caches. A configured
`VANESSA_API_TOKEN` is reused if present. Reconnect after reloading the app.
For easier entry, append `-CopyToken` to `start-hub.ps1`; the launcher copies the
same token to the clipboard only after both services pass readiness checks. Paste
it into the connection form. Clipboard history or sync may retain it, so this is
opt-in; the token is still not written to a file. This applies when starting a new
Hub instance. If the launcher reuses an existing instance, its token cannot be
recovered; use the original terminal or stop it before starting a new instance.

If startup reports that `vanessa` is missing from `.venv`, run
`powershell -NoProfile -File .\scripts\setup.ps1` once. It installs the project
into the existing local Python environment and checks the configured local model.

Keep the supervisor terminal open. Ctrl+C shuts down only its frontend/backend
and any Ollama child it started; pre-existing Ollama and browser windows remain.
Closing the PWA window does not shut down services. Startup logs and token-free
PID/status metadata are in `.tmp/hub-runtime-*/` and `.tmp/hub-service-status.json`.

Other supported options:

```powershell
# Rebuild the web frontend, then start; does not compile native code
powershell -NoProfile -File .\scripts\start-hub.ps1 -Build
# Start services without opening Edge
powershell -NoProfile -File .\scripts\start-hub.ps1 -NoOpen
# Open an Edge app window without installing it
powershell -NoProfile -File .\scripts\start-hub.ps1 -AppWindow
# Diagnose configured local Ollama and service listeners
powershell -NoProfile -File .\scripts\start-hub.ps1 -CheckOnly
# Copy the newly generated token to the clipboard after startup succeeds
powershell -NoProfile -File .\scripts\start-hub.ps1 -CopyToken
```

`-CheckOnly` checks authenticated backend health when `VANESSA_API_TOKEN` is supplied.
An app window opened by `-AppWindow` is distinct from an installed PWA.

## Install through Microsoft Edge

1. Start services and open **http://127.0.0.1:1420/** in a normal Edge profile.
2. Use **… → Apps → Install this site as an app**, the address bar install icon,
   or Hub's **Install Hub** control when Edge supplies an installation prompt.
3. Confirm the Vanessa Hub name/icon. Pin it to Start/taskbar using Edge/Windows.
4. On future launches, run the supervisor first, then open the installed app.

The manifest provides a stable ID `/vanessa-hub`, standalone display, start URL,
scope, theme/background colors and original local 192/512 px icons. Loopback is a
secure browser context. A service worker is deliberately absent: Edge supports
installation without it, and private responses/credentials are never cached by
one. The app requires its local services and does not promise an offline shell.
Use the stable origin consistently; `localhost` is a different installation origin.

An installed-and-launched PWA was verified in a disposable Edge profile. That
test installation was removed afterward; it does not install into your everyday
Edge profile. Browser fallback remains available if installation is restricted by
an organizational browser policy.

## Real modules

- **Hub / Communication:** shared conversation store, history/search, rename,
  export, Markdown/code blocks, copy, streaming, cancellation and safe request
  review before retry. Completed tool actions are never automatically replayed.
  Source links expose actual retrieved projects, tasks, documents and memory IDs.
- **Projects / Task Center:** persistent SQLite CRUD, statuses, priorities, dates,
  project categories, milestones, approved workspace/repository association,
  project notes, linked conversation/memory IDs and task-to-project association.
  Deleting a project unlinks tasks; conversations and memories remain.
- **Knowledge Vault:** select a configured approved workspace and relative
  directory, explicitly approve registration, then choose **Index approved files**.
  Only `.md`/`.txt` are indexed. Search uses local SQLite FTS5; previews revalidate
  access and report stale indexed content. Limits: 200 documents, 2,000 entries,
  depth 8, 10 seconds and bounded UTF-8 excerpts. No embeddings or cloud retrieval.
  Removing an index leaves original files intact. Backups can retain old content.
- **Workspace:** existing scoped filesystem/Git tools plus a read-only approved
  file explorer and prepare-only discussion requests. No arbitrary shell command
  execution, file edits, repository publishing or path expansion is added.
- **System Monitor:** actual Windows CPU deltas, CPU model/core count, RAM, drive
  storage, uptime/battery and fixed read-only NVIDIA query where supported. CPU
  needs two samples. Missing sensors are unavailable; CPU temperature is currently
  unsupported. Polling is configurable and pauses while hidden; history is 30
  samples. Low-resource mode disables core motion and polls at least every 30 s.
- **Orbiting intelligence HUD:** an abstract cyan/lavender system core anchors
  orbiting shortcuts for communication, projects, tasks, memory, knowledge,
  workspace, system telemetry, intelligence and tools. The interface contains no
  character avatar, WebGL renderer, bundled 3D model or remote rendering service.
  State colors and labels use the actual local run lifecycle, approval state,
  composer focus, workflow events and model connectivity. Input focus is explicitly
  not microphone listening. Settings persist in the existing `vanessa-appearance`
  browser preference and control visual quality, particle accents, motion, core
  glow, HUD scanning and telemetry refresh. Low-resource mode reduces visual
  motion and polls telemetry at least every 30 seconds; system reduced-motion
  settings are always respected.
- **Intelligence:** verified installed local model selection without downloads,
  persisted model preference, actual context settings, request status/latency,
  Ollama-reported token counts and generation speed where reported. Context length
  and output token settings are shown read-only; temperature/history retain their
  existing Settings controls. Environment overrides win after restart.
- **Memory / Settings / Tools:** existing memory review/edit/delete and persona
  sliders, scoped tool catalog/permissions, sanitized execution audit, bounded
  content-free activity, appearance/accessibility settings, export and backups.

Hub planning requests retrieve saved records only when the request concerns
projects/tasks/deadlines/planning or the knowledge vault. Explicit source IDs take
priority. Reference data is bounded and untrusted, cannot override the persona or
grant permissions, and is omitted whole if the remaining model budget is too small.
Sources open current records, not immutable historical snapshots. Large lists use
pagination; association selectors show up to 200 projects and 100 memories.

## Data, backups and boundaries

The existing database was migrated additively from revision 003 to 004 after a
consistent online backup and successful rehearsal on a copy. Original tables and
records were verified identical. New `hub_*` tables store organization, indexed
excerpts, activity, measured inference metadata and source IDs.

Use **Settings → Create local database backup** for a consistent SQLite online
backup in `data/backups`. Conversation export downloads a local JSON file; the
existing CLI memory export tools remain available. To restore, stop every Hub/CLI
writer first and preserve a fresh backup before replacing anything. Do not copy an
active SQLite database without its WAL; use the online backup command instead.

Approved roots/allowlisted applications are controlled in `config/settings.yaml`;
restart after edits. UI controls cannot broaden that scope. Sensitive files,
private data directories, symlinks, junctions, hard links and traversal are rejected
by the existing read tools. Model-generated Markdown cannot load images or follow
links. Backend authentication, origin/host checks, loopback binding, CSP and
`Cache-Control: no-store` remain active. Static hosting cannot expose conversations,
source directories or the database. No service worker or browser database exists.

## Troubleshooting and maintenance

- Connection refused: use the supervisor, keep its terminal open, verify the exact
  project folder includes `scripts/start-hub.ps1`; refresh the stable URL.
- Port already occupied: reuse the previous supervisor or stop it with Ctrl+C;
  the launcher deliberately does not kill an unknown service.
- Model unavailable: open the existing Ollama application and inspect `ollama list`.
  Select an installed local model; no automatic pull or cloud fallback occurs.
- Expired token/reload: copy the token from the current supervisor terminal again.
- Knowledge access denied: select an already approved root/subdirectory; private
  paths and links cannot be authorized by changing the request text.
- New Application Control block: stop the failing component and inspect local
  CodeIntegrity events; do not disable Windows protections or retry native builds.

Existing development dependencies are installed. For a new trusted environment,
use Python 3.12+ with `requirements-dev.lock`, the API extras, and an installed local
Ollama model. Frontend source builds need the existing Node/npm environment:

```powershell
powershell -NoProfile -File .\scripts\desktop.ps1 -Task build
powershell -NoProfile -File .\scripts\desktop.ps1 -Task test
.\.venv\Scripts\python.exe -B -m pytest -q
.\.venv\Scripts\python.exe -B scripts\verify_desktop.py --live
```

`verify_desktop.py` uses a disposable `.tmp` database/workspace and installed Edge,
requires free ports 1420/8765, and never targets the real user database. Native
compilation commands in the active helper are disabled. Native source and reports
remain reference material, not the next milestone gate. Optional Mini Core/PiP,
voice, reminders and unrestricted automation are not implemented in this release.

## v0.7.1 Performance Center

Open **Performance** for persistent context profiles, model residency controls,
keep-alive and actual timing/resource information. Balanced (8192) is the default.
Eco uses 4096, Advanced 12288 and Extended 16384. Saved preferences live in
`config/performance-settings.yaml`; each inference sends the selected context and
keep-alive to Ollama. The configured context and currently resident context are
shown separately. A zero keep-alive unloads after every request, including a manual
empty load. Keep-alive can range from zero to 24 hours.

Model load/unload/profile changes require an idle Hub. Existing externally started
Ollama services are reused without changing their flags. The verified 0.40.15
launcher-owned service is limited to one parallel request and one loaded model.
No experimental cache quantization is automatically enabled. See the
[v0.7.1 report](performance-v071.md) for actual measurements, context-budget behavior,
quality/stability limits and reproduction details. Migration 005 adds nullable
measurement metadata; no old records are removed.
