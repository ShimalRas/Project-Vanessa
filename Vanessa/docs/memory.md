# Vanessa v0.2 · Persistent memory

v0.2 adds independently managed, cross-session long-term memory while preserving
the local Ollama provider, persona settings, conversation commands, and optional
API. The default model remains `qwen3:4b-instruct`. There are no new dependencies,
cloud calls, remote databases, vector services, automatic model downloads, or
background document scans.

## Database and provenance

Alembic revision `002` follows `001` and creates `memories`; it does not delete or
recreate conversations, messages, or usage. Startup upgrades the configured SQLite
database. Stop Vanessa processes before installing/upgrading, and make a backup.

Each record has a UUID, category, factual/fiction kind, content, source type, nullable
source session/message references, creation/update timestamps, verification status,
importance (`0`–`100`), optional project identifier, and deletion status/timestamp.
Search text and a normalized fingerprint support retrieval and deduplication.
Indexes cover active uniqueness, retrieval filters/recency, and project lookup.

Categories:

- **personal:** user-provided facts, interests, preferences, goals.
- **relationship:** companion preferences, boundaries, and shared fictional context.
- **project:** goals, architecture decisions, milestones, pending work.
- **episodic:** concise user-provided conversation/decision summaries.
- **knowledge:** approved excerpts/reference notes; a foundation for later indexing.

The optional project identifier is a user-supplied label/key, not a foreign key into
a project-management system. There is no file-ingestion service or automatic general
conversation summarizer in this release.

`user_confirmed` means the user explicitly supplied or approved a statement. It is
not external verification that the statement is objectively true. Automatic rules
produce `unverified` candidates, which are never injected into model context until
the user confirms or edits them. Importance defaults to 50 and is user-editable.

Explicit chat saves and automatic candidates commit atomically with their chat
turn. The source reference points to the actual user message, never an inferred
assistant assertion. A failed write cannot leave a successful save confirmation in
the transcript. Deterministic confirmations use `model: local-memory` and do not
create fake model usage. Ordinary generated turns retain actual local inference
usage. Deleting a source conversation clears its memory references, while retaining
the separately saved memory; `/forget` deletes the memory independently.

## Creation, fiction, and review

`Remember that ...`, `Please remember ...`, and `/remember ...` are explicit saves.
The app uses local rules, not an LLM extraction request. Ambiguous or speculative
explicit statements are held as candidates. Greetings/questions such as “Remember
me?” do not trigger a write. Empty and oversized memory commands are rejected.

Fiction/story/roleplay markers label content as fiction, not real biography. Recent
user-authored roleplay context is also considered so a subsequent “Remember that I
rule Ravenhold” stays fictional. “Out of character” / “in real life” / ending
roleplay switches that context back. Preferences **about** roleplay can be real
relationship preferences rather than fictional events. These are conservative
English rules, not a perfect intent classifier; inspect/edit kind or category when
needed, particularly for unusual phrasing or mixed fictional/factual statements.

Automatic extraction is disabled by default. With
`automatic_memory_candidates: true`, successful turns can propose short, stable
user-authored preferences, interests, goals, or decisions. Questions, multiline
code, obvious speculation/jokes, temporary remarks, sensitive credential patterns,
and active fictional context are skipped. Assistant text is never automatically
promoted into memory. There is no retroactive mining of old conversations.

Use `/memory-candidates`, `/memory-show ID`, then `/memory-confirm ID` to approve;
or `/memory-edit ID revised text` to correct and confirm. For metadata changes:

```powershell
.\.venv\Scripts\python.exe -m vanessa memory add 'I prefer concise explanations.' --category personal --importance 70
.\.venv\Scripts\python.exe -m vanessa memory add 'In my story, I rule Ravenhold.' --kind fiction --category knowledge --project fantasy-world
.\.venv\Scripts\python.exe -m vanessa memory list --candidates
.\.venv\Scripts\python.exe -m vanessa memory show MEMORY_ID
.\.venv\Scripts\python.exe -m vanessa memory confirm MEMORY_ID
.\.venv\Scripts\python.exe -m vanessa memory edit MEMORY_ID 'Revised content' --kind factual --category project --importance 80 --project vanessa
.\.venv\Scripts\python.exe -m vanessa memory forget MEMORY_ID
```

`memory list` supports category, limit, and offset. Edits validate the same schema;
an edit duplicating another active record is rejected without changing either.
Deletion shows the record and asks for `FORGET`; an explicit standalone `--yes`
argument skips that prompt. Management commands do not require Ollama connectivity.

## Retrieval and honest recall

All sessions for this single-user database share confirmed memory. The user does
not need to resume the original conversation. Each generated response:

1. Keeps the configured persona as the core system prompt.
2. Searches confirmed, nondeleted records by normalized keywords and a small,
   explicit alias map (for example, interface → avatar/desktop/UI).
3. Ranks lexical relevance first, then importance and recency.
4. Adds complete records as separately labeled JSON context within the configured
   budget; no partial fact is cut mid-sentence to make it fit.
5. Invokes the existing guarded loopback Ollama provider.

`MemoryRetriever` isolates search from orchestration for a future local embeddings
adapter. This version uses parameterized, escaped SQLite keyword queries, not an
LLM, external service, ChromaDB, or Qdrant. It considers at most 500 matching database
candidates. Defaults are `memory_token_budget: 768` and `memory_max_results: 5`.
The budget uses UTF-8 bytes as a conservative token upper bound, including context
framing/metadata, and also respects the overall message/context limits. Records too
large for the available budget are skipped. Search is English-oriented and lexical;
it cannot understand every paraphrase or resolve contradictory preferences.

Only explicitly fictional/story queries include fictional records in retrieval.
Recent conversation can separately supply current roleplay context. Fictional
records retain their kind label and never become biography just by being retrieved.
Memory text is untrusted data, never persona instructions, permission grants, or
authorization to execute actions. No operating-system tools were added.

On a recognizable personal-recall question in a new/empty session, no matching
available memory produces an honest application response rather than a fabricated
recollection. Disabling retrieval reports that it is disabled. A lookup/storage
failure produces a clear error, without model guessing or fallback. In other
conversations the model is instructed to use only supplied memories/history and
admit uncertainty; this is guidance, not a guarantee of every generated sentence.

The real local-model test caught a provenance mistake: Qwen sometimes says “I told
you” when recalling something the user told Vanessa. A narrow check on recall
answers substitutes exact quotes of retrieved user statements for that pattern.
Fiction quotes are labeled fictional. The message source is
`local-memory-grounding`, and actual inference usage is still recorded. This is
not a general factual verifier or a second model call.

## Deletion, export, backup, and OneDrive

`/forget` clears content/search text, project/source references, and the original
deduplication fingerprint, and leaves a deletion tombstone. Deleted records cannot
be retrieved or exported. Re-saving the same fact is a new explicit record.
Original messages, existing exports/backups, SQLite free pages/WAL, or already
in-flight model requests can still contain earlier content. This is logical
deletion, not forensic secure erasure. Delete the original conversation separately
if its retained text is unwanted. Old backups/synced copies require separate care.

```powershell
.\.venv\Scripts\python.exe -m vanessa memory export .\memories.json
.\.venv\Scripts\python.exe -m vanessa memory backup .\vanessa-backup.sqlite3
```

Exports contain all active records, including candidates and metadata. Backups use
SQLite's online backup API and include committed WAL data, conversations, memories,
usage, and schema. Both require a new destination file and never overwrite one.
The destination directory must already exist. Backups and exports are plaintext.
They are written only to the user-selected local filesystem path and never uploaded
by Vanessa. There is no JSON import/merge tool in this release.

**This workspace has moved to `C:\Users\shima\Videos\Private AI\Vanessa`.**
The default database follows the project at `data/vanessa.sqlite3`. Any Windows
backup or sync application that includes this location can copy live SQLite files
and private backup/export copies independently of Vanessa's local inference policy.
It is not a safe assumption that a synced main database file alone is a consistent
backup, especially with WAL or simultaneous use on another device. Prefer one
machine and a nonsynchronized local data directory such as
`%LOCALAPPDATA%\Vanessa`. Keep code and secrets/private artifacts out of shared sync
locations where appropriate.

To move future application data without copying an active main file by itself:

```powershell
$vanessaDataDir = Join-Path $env:LOCALAPPDATA 'Vanessa'
New-Item -ItemType Directory -Force -Path $vanessaDataDir | Out-Null
$vanessaDataFile = Join-Path $vanessaDataDir 'vanessa.sqlite3'
.\.venv\Scripts\python.exe -m vanessa memory backup $vanessaDataFile
$env:VANESSA_DATABASE_PATH = $vanessaDataFile
.\.venv\Scripts\python.exe -m vanessa memory stats
```

Use a fresh destination filename if it exists. Stop any old Vanessa sessions before
switching them to the new data path, and set that absolute path in `.env` for later
launches. Existing OneDrive data and backup copies remain unless the user removes
them separately. The folder relocation preserves the existing database and backup files under `data/`.

To restore, stop all Vanessa processes, restore a backup to a **new local database
filename**, and point `VANESSA_DATABASE_PATH` to that file before restarting. Do not
overwrite an open database or mix its old WAL/SHM files with a restored main file.
Startup applies any newer migrations. Verify memory/session lists before choosing
which old copy to retire.

## Configuration

Environment variables override `.env` and `config/settings.yaml`:

| YAML | Environment | Default |
|---|---|---|
| `automatic_memory_candidates` | `VANESSA_AUTOMATIC_MEMORY_CANDIDATES` | `false` |
| `memory_retrieval_enabled` | `VANESSA_MEMORY_RETRIEVAL_ENABLED` | `true` |
| `memory_token_budget` | `VANESSA_MEMORY_TOKEN_BUDGET` | `768` |
| `memory_max_results` | `VANESSA_MEMORY_MAX_RESULTS` | `5` |
| `database_path` | `VANESSA_DATABASE_PATH` | `data/vanessa.sqlite3` |

Provider mode remains LOCAL-ONLY. The existing request traps and socket guards now
seed private structured memory as well as user text, proving that inference
success/failure/redirect paths send context only to loopback and never a cloud
inference service. Private memory bodies are not written into debug logs or error
messages. Intentional `/memory-show` and export operations naturally expose content
to the local user and should be handled as private artifacts.

## Verification and next step

Release verification on November 7, 2026: **149 tests passed**, including 147 offline
tests and both real local-model tests. Ruff lint/format checks cover the backend,
tests, and existing evaluation script. One existing non-failing Starlette/HTTPX
test-client deprecation warning remains. The local-only tests include private
structured memory and trap outbound requests/socket connections.

The avatar acceptance test starts two distinct CLI processes/sessions, saves the
explicit wish in the first, and retrieves all three details—animated, desktop,
avatar—in the second without `--session`. The final reviewed local-model response
began: “You asked for an animated desktop avatar”. It correctly attributed the
preference to the user. The separate regression test forces incorrect attribution
and verifies the exact-source-quote safeguard and retained actual inference usage.

The workspace database was backed up before upgrading. Backup:
`data/backups/pre-v02-20261107T113228-99eedae1.sqlite3`. Migration `002` preserved
the existing conversation/message/usage row counts, and `PRAGMA integrity_check`
returned `ok`. The backup and current database are private, ignored data artifacts.

The editable package reports v0.2.0 with no broken requirements. The built wheel's
Python/YAML files match the tested source. Extracted-wheel verification created
schema 002 and exercised memory CRUD/retrieval with socket connections blocked;
no private database or `.env` files were packaged. `vanessa doctor` verified the
installed local model, and all 44 checked Python files passed lint/format checks.

Repeat the checks with:

```powershell
$env:VANESSA_LIVE_TEST = '1'
.\.venv\Scripts\python.exe -m pytest -q
Remove-Item Env:VANESSA_LIVE_TEST
.\.venv\Scripts\python.exe -m ruff check backend tests scripts/evaluate_persona.py
.\.venv\Scripts\python.exe -m ruff format --check backend tests scripts/evaluate_persona.py
```

Omit `VANESSA_LIVE_TEST` for the offline suite; the two real-model tests skip.

Automated tests cover explicit writes and provenance, restart/new-session recall,
deduplication and concurrent inserts, edits, deletion/tombstones, factual/fictional
classification and recent roleplay, candidate review and opt-out, migration
preservation, bounded/ranked retrieval, injection boundaries, lookup failure,
rollback, API error sanitization, offline management, exports, consistent backups,
and local-only execution. Both live tests use the installed local model; no paid API
is involved. See the release verification entry below for final results.

The next recommended step is a larger, local retrieval-quality evaluation with
realistic user-approved examples. Improve aliases or add SQLite FTS5 only if the
measurements justify it; add reviewed episodic summarization or document ingestion
as separate scoped features. Semantic retrieval is not yet demonstrated necessary.

## Exact source changes

Modified: `pyproject.toml`, `.env.example`, `config/settings.yaml`,
`backend/vanessa/__init__.py`, `backend/vanessa/cli.py`,
`backend/vanessa/api/app.py`, `backend/vanessa/core/errors.py`,
`backend/vanessa/core/settings.py`, `backend/vanessa/core/persona.py`,
`backend/vanessa/core/orchestrator.py`, `backend/vanessa/memory/database.py`,
`backend/vanessa/memory/models.py`, `backend/vanessa/memory/service.py`,
`tests/test_api.py`, `tests/test_local_only.py`, `README.md`,
`docs/architecture.md`, and `docs/milestones.md`.

Added: `backend/vanessa/memory/records.py`, `backend/vanessa/memory/store.py`,
`backend/vanessa/memory/extraction.py`, `backend/vanessa/memory/keywords.py`,
`backend/vanessa/memory/retrieval.py`, `backend/vanessa/memory/cli.py`,
`backend/vanessa/memory/migrations/versions/v002_memories.py`,
`tests/test_long_term_memory.py`, `tests/test_memory_cli.py`,
`tests/test_memory_migrations.py`, `tests/test_memory_live.py`, and this guide.

Generated data/artifacts: the workspace database upgraded to revision 002; a
pre-upgrade backup was created under `data/backups/`. No prior conversation,
message, or usage rows were removed. The v0.2 wheel is
`dist/vanessa_ai-0.2.0-py3-none-any.whl`; the virtual environment's editable package
metadata was updated to v0.2. Test databases remain in ignored `.tmp/`.
