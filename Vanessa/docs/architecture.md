# Foundation architecture

Terminal or authenticated local API → orchestrator → ModelRouter →
LocalOllamaProvider → loopback Ollama `/api/chat`.

The orchestrator loads a conversation snapshot and a fixed configured persona.
It processes explicit saves or retrieves bounded, relevant, confirmed structured
memories, prunes complete old turns to fit context, and generates a local completion,
then saves the successful exchange and usage in one database transaction. No
write transaction is held while the model is running. A revision comparison
rejects stale replies if the conversation was modified or deleted meanwhile.
The model provider interface takes typed messages and returns a typed completion;
personality and storage do not depend on Ollama response details.

## Decisions

- Python 3.12, Pydantic settings, YAML, HTTPX, SQLAlchemy, and Alembic provide the
  foundation. FastAPI/Uvicorn and pytest/Ruff are optional extras. The terminal
  interface intentionally uses the standard library rather than a UI framework.
- SQLite uses foreign keys, a busy timeout, WAL, ordered message indexes, and
  versioned migrations. Schema v001 contains conversations, messages, and usage.
  Schema v002 adds the independently managed `memories` table and its indexes;
  existing tables are preserved. Schema v003 adds independent, redacted tool audit
  records. Task scheduling remains future work.
- Explicit saves and opt-in automatic candidate writes use the same transaction
  as the corresponding user/assistant turn, with user-message provenance. No
  inference or model-usage record is invented for a deterministic save confirmation.
  Optional candidate extraction never approves its own facts.
- `MemoryRetriever` is a replaceable interface. The first adapter uses local SQLite
  keyword filtering, a few explicit UI/voice aliases, relevance/importance/recency
  ranking, and a conservative UTF-8 budget. Only confirmed active records qualify;
  fictional context is labeled and excluded from ordinary biography queries.
  Context is supplied separately as user-role JSON under trusted data-only rules.
- If the local model reverses who told whom during a memory-recall answer, a narrow
  grounding check substitutes quotes of the retrieved user statements. Actual
  inference usage is retained and the assistant message records the intervention.
  This is not a general hallucination detector.
- Startup applies forward migrations with Alembic's programmatic API. Stop all
  Vanessa processes before upgrades and back up the database with SQLite's backup
  API, or copy it while all processes are stopped. Never copy only an active
  WAL-mode database file. Start one upgraded instance before other clients.
- SQLite data is not encrypted by the app. OneDrive sync is a separate data flow
  from model routing. The README makes this visible because of this workspace's
  location. Source-control exclusion does not prevent sync or backups.
- `ModelRouter` accepts only `local`; no cloud provider, fallback, API credential
  handling, arbitrary shell, scheduler, or background task executor is active.
  v0.3 exposes explicitly scoped local read tools and allowlisted app launches.
  No cloud provider is implemented in v0.4. Any future implementation must add
  explicit cloud transmission permissions
  before any private context is eligible for routing.
- Initial development releases enforce `inference_mode: local-only`,
  `provider: ollama`, and `cloud_enabled: false`. Other providers/modes and cloud
  enablement are rejected, including configuration changes after initialization.
  Provider status is shown in terminal startup, `/status`, `vanessa status`, and
  the authenticated API. Offline model status retains the disabled-cloud policy.
- Before every chat request the provider rechecks `/api/tags` without sending
  conversation text. Missing models, remote-model/host metadata, cloud tags, and
  zero-size model entries are rejected before inference. Transport ignores
  proxies and never follows redirects. Regression tests trap production HTTP
  calls and disallow actual socket connections, including local-failure paths.
  The separately managed local Ollama process is a trusted dependency; its own
  cloud features can additionally be disabled through its server configuration.
- Prompts are behavior guidance, never a permission system. The v0.3 registry
  provides native Ollama tool schemas; the executor independently checks strict
  arguments, selected tools, workspace/application scope, and READ/CONFIRM/BLOCKED
  permissions. Retrieved documents and tool results remain untrusted data.
- `ToolRuntime` bounds native model/tool iterations, calls, context, and elapsed
  time. Handlers run in isolated Python workers with deadlines and bounded output.
  The local SQLite audit must record an execution start before a handler can run.
  Completion failures and uncertain launches stop the workflow and report known
  outcomes. Readable tool receipts derive from actual structured results, preventing
  unverified model prose from inventing successful actions. No shell/code parser
  or automatic paid fallback is involved. See [tools.md](tools.md) for boundaries.
- The API requires an explicitly configured random token, permits only named local
  desktop/development origins, rejects unexpected hosts/origins, and binds only to
  loopback via the CLI. It is a single-user
  development API; TLS, multi-user authorization, deployment, and rate limiting
  are outside this release. Authenticated deletion is itself the explicit action.
- CLI model calls are synchronous with a configurable network timeout. Ctrl+C stops
  the terminal client and prevents a pending unsaved exchange from being stored;
  Ollama may continue its inference briefly. Desktop requests use one bounded worker
  with real Ollama NDJSON token streaming and replayable authenticated SSE events.
  Per-request cancellation guards prevent later tools and unsaved-turn commits;
  the transport is closed when possible. Completed actions cannot be rolled back.
  There is no automatic action retry or failover.
- Desktop approval IDs bind to validated arguments and one active run. All API
  application launches require approval; the legacy message endpoint cannot bypass
  this requirement. The existing CLI retains explicit-current-request authorization.
  Settings updates serialize with active runs and persist whitelisted YAML overrides.
  The original persona/configuration and schema 003 database stay intact.

## Extension path

v0.2 implements structured memory CRUD, review, source/fiction classification,
normalized deduplication, retrieval, export, and consistent database backup.
Next evaluate retrieval quality on a larger local case set and add SQLite FTS5
only if keyword scans need improvement. v0.3 adds scoped file/Git inspection with
approved roots and canonical-path/link boundary checks, plus allowlisted Windows
application launches. Broader automation needs separate permission and reliability
design; the current small model cannot grant itself additional authority.
General summaries, expiration, and future local embeddings must retain provenance
and user control; generated summaries must not become verified biography by default.

v0.4 adds a React/TypeScript/Vite interface and configured Tauri 2 shell using the
same authenticated local API. The frontend never opens the database or executes
tools itself. Rust/Cargo and MSVC are missing here; native compilation/sidecar
packaging remains unverified. Voice, animation, and scheduling remain future work.
Cloud inference remains disabled. See [desktop.md](desktop.md).

## API references

The provider uses Ollama's documented `/api/chat` schema (non-streaming for CLI,
NDJSON streaming for desktop) and
usage fields: [Ollama chat API](https://docs.ollama.com/api/chat).
Installed-model preflight uses [Ollama's model list](https://docs.ollama.com/api/tags)
and the `remote_model`/`remote_host` fields in its
[API types](https://github.com/ollama/ollama/blob/main/api/types.go).
Server-level cloud disabling is documented in the
[Ollama FAQ](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features).
Storage follows explicit per-operation session boundaries:
[SQLAlchemy session basics](https://docs.sqlalchemy.org/en/20/orm/session_basics.html).
The optional API is tested through the application lifespan:
[FastAPI testing](https://fastapi.tiangolo.com/tutorial/testing/).


## v0.7 Hub and PWA deployment

```mermaid
flowchart LR
  Edge[Edge installed PWA / browser] --> Static[Python Uvicorn public assets · 1420]
  Edge --> API[Authenticated loopback API · 8765]
  API --> Runtime[Existing Vanessa runtime / persona / permissions]
  Runtime --> Ollama[Verified local Ollama · 11434]
  Runtime --> DB[(Existing SQLite + additive Hub tables)]
  Runtime --> Tools[Approved read tools / confirmed application requests]
```

The supervisor starts one API process and one public-asset server; there is only one
conversation/memory store and no second intelligence backend. `vanessa.hub` owns
organization, knowledge, inference metadata and telemetry services. The existing
orchestrator performs bounded reference retrieval and persists source IDs in the
same transaction as successful chat turns. Documents are untrusted data, never
permissions or system instructions. The existing tool authorization/audit path is
retained. The React core consumes actual SSE stages; SVG/CSS never invokes Ollama.

Static hosting exposes only the production build, applies a loopback CSP/no-store
policy, and cannot serve source/data/API paths. No service worker is registered.
Installed PWA windows use the same origin and authenticated API as browser windows.
Native sources and old character controllers are historical references, absent
from the production frontend imports. See [operations](hub.md) and the
[implementation report](hub-v07-report.md).
