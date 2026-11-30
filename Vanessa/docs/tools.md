# Vanessa v0.3 · Scoped tools and Windows integration

This guide records the v0.3 contract. In v0.4, the desktop/API require a visible
single-use approval for all application launches, including explicit launch text;
the legacy API cannot bypass it. CLI explicit-request behavior remains available.
See [desktop.md](desktop.md) for the current desktop workflow.

v0.3 adds a centralized registry, strict schemas, code-enforced permissions, an
audited execution loop, and six local tools. Existing conversation/memory commands,
persona configuration, local Ollama inference, and cloud prohibitions remain in
place. No new runtime dependency, model download, cloud service, file-writing tool,
arbitrary shell, or software installer was added.

## Registry and execution flow

Each trusted `ToolDefinition` contains a name, description, closed Pydantic input
schema, permission tier, handler, and timeout. Registration rejects duplicate names,
invalid identifiers, schemas permitting extra fields/coercion, missing tiers, and
invalid deadlines. Native function schemas are provided through Ollama's supported
`tools` interface; assistant `tool_calls` and role `tool` results retain their
structured form. The app never executes prose or Markdown resembling a command.

A small relevance filter selects registered schemas for the current user request,
preserving ordinary-chat context space. The filter grants no permission. Every
call is independently validated and checked against the selected names, approved
roots/applications, global enablement, and permission policy. Tool argument JSON
strings are parsed as JSON only; malformed/duplicate-key JSON and unsupported fields
are rejected. Arguments cannot specify their own approval or permission tier.

Validated read/launch handlers execute in isolated Python worker processes with
bounded deadlines and output. Workers use trusted registry metadata, never a
model-supplied module, function, code string, executable, or environment. Python
isolated mode removes working-directory/PYTHONPATH import injection. Child
environments omit API keys and other ambient credentials. Git/application processes
use argument lists and `shell=False`.

The loop returns structured tool results to the local model, applies iteration,
call, context, and request-time limits, and suppresses equivalent repeated calls
(including JSON-string versus object arguments). Large serialized native arguments
count toward context limits. If another model request cannot safely fit, the app
stops and reports the known outcomes. A provider failure after a tool ran does not
erase its outcome. External actions cannot be rolled back by a failed chat commit;
the app warns the user to inspect tool history before retrying.

Small-model action reporting can be inaccurate even after execution. Tool turns
therefore return **authoritative, readable receipts** derived from structured
results, not unchecked model assertions that something was opened, deleted, or
changed. Date/time, listings, file excerpts, and commit metadata come from the
handler result. Ordinary chat continues using Vanessa's configured personality;
tool turns favor concise, accurate status reporting. Usage records aggregate the
successful local model calls within the turn, and assistant provenance is
`local-tool-grounding`. No inference is invented for a deterministic unsupported
operation refusal (`model: local-tools`).

If a recognizable action request produces no native call, the app says that no
tool action was attempted. Natural-language intent filtering is intentionally
limited; rephrase with the tool/workspace name if necessary. The app does not fall
back to another model or reinterpret a code block as executable instructions.

## Tools and permission tiers

| Tool | Tier | Inputs and result |
|---|---|---|
| `get_current_datetime` | READ | No arguments; system ISO date/time, zone, offset, epoch |
| `list_workspace_files` | READ | Workspace ID, relative directory, limit/depth; bounded entries |
| `read_workspace_file` | READ | Workspace ID, relative filename, character cap; UTF-8 text |
| `git_status` | READ | Approved repository root; branch header and changed entries |
| `git_recent_commits` | READ | Approved repository root and count; SHA/date/author/subject |
| `open_application` | CONFIRM | Allowlisted installed application ID; accepted launch request |

READ means preauthorized only within configured scope. CONFIRM requires a clear
current-user request for that exact application or a fresh one-call confirmation.
BLOCKED applies to unsupported tools and prohibited operations. No deletion, file
modification, arbitrary command/code execution, installation, external messaging,
web browsing, or cloud tool is registered. A model proposal never grants authority.

### Windows applications

VS Code is discovered only in its standard user/system installation directories.
The app does not execute `code.cmd`, use `start`, interpolate a shell command, or
accept a model-selected path, argument list, URL, or environment. Additional local
`.exe` paths can be explicitly configured by the user under allowlisted IDs.

“Open VS Code” and equivalent clear polite requests authorize that app launch.
Quoted instructions, retrieved memories, repository text, and unrelated advice do
not. Negative requests deny a launch. For an indirect proposal, interactive chat
shows the validated app ID and configured executable and asks for `LAUNCH`; Enter
denies. Approvals are not stored as blanket permission for later requests.

The API and one-shot CLI have no interactive approval callback. They return
`needs_confirmation` without executing an indirect proposal; a new authenticated
explicit launch request can authorize it. There is no background approval queue.
The overall workflow deadline can expire while waiting for a human; a stale approval
does not silently start a new request.

Launch success means the OS accepted process creation, not that the editor window
loaded or a particular workspace opened. A timeout after a possible spawn reports
`unknown` and stops the workflow, because blindly retrying could launch twice.
The application runs with its own normal Windows permissions and behavior; review
allowlisted programs as trusted software.

### Workspace and file boundaries

Configure named roots; model arguments use IDs and relative paths only. A single
root can be selected by omission; multiple/no roots require an explicit valid ID.
Filesystem roots, UNC paths, traversal, drive-relative/absolute paths, NTFS alternate
streams/devices, symlinks, and directory junctions are restricted. Canonical paths
are checked against the approved root and exclusions. Windows opened-file handles
are checked again before reading; hard-linked/nonregular files are rejected.

Private/internal directories such as `data`, `.git`, `.ssh`, `.aws`, `.codex`,
`.agents`, `.venv`, `.tmp`, and `node_modules` are excluded from file tools. Dotenv,
credential/key/database names and configured extra patterns are also excluded.
Exclusions apply to canonical paths as well as submitted spellings. These patterns
reduce accidental exposure; approved text files can still contain private data.
Choose narrowly scoped roots and treat returned file excerpts as private.

Reads support a fixed set of common UTF-8 source/document formats; invalid UTF-8,
NUL-containing binary data, unsupported extensions, oversized files, and nonregular
files are rejected. Listings do not follow links, have bounded depth/visitation,
and label truncation. No file-ingestion or arbitrary filesystem write feature was
added. Workers execute trusted app code as the current Windows user; registered
handler code and configuration must be reviewed accordingly.

### Read-only Git

Git must be installed locally; nothing is downloaded. Windows discovery uses known
Git/GitHub Desktop installation paths rather than executable search in a development
workspace. A trusted explicit `git_executable` setting is also supported.

Inspection requires a repository root with a local `.git` directory inside its
approved workspace. Worktree/bare/external Git directories, alternates, linked
metadata, configuration includes, and executable filter configuration are rejected.
Metadata scanning is bounded. Git uses no optional locks, disables fsmonitor/hooks/
automatic maintenance, ignores ambient global/system Git configuration, suppresses
credential prompts, and never fetches or changes the worktree/index. Output is
bounded and stderr is not copied into audit logs. SHA/date/author/subject are
returned, not full commit bodies or arbitrary commands.

The current Vanessa project folder has no `.git` directory. Configure an existing
repository as another root to inspect it; v0.3 does not initialize or commit the
user's project automatically.

## Configuration and CLI

This checkout explicitly approves the current project only:

```yaml
tools_enabled: true
workspaces:
  vanessa: .
discover_vscode: true
application_allowlist: {}
tool_timeout_seconds: 8
tool_request_timeout_seconds: 90
tool_max_iterations: 3
tool_max_calls: 6
tool_max_file_bytes: 262144
tool_max_output_chars: 8000
```

Package defaults have no filesystem roots. Relative roots resolve against
`VANESSA_HOME` / `--home`. Up to 16 named roots and apps can be configured. Settings,
registered Python handlers, and executable paths are trusted user/developer
configuration; model/file contents cannot change them. Root/app ID names use short
lowercase identifiers. For example:

```yaml
workspaces:
  my-repo: C:/Projects/MyRepository
application_allowlist:
  vscode: C:/Users/YOUR_USER/AppData/Local/Programs/Microsoft VS Code/Code.exe
```

`VANESSA_TOOLS_ENABLED=false` disables execution. JSON environment overrides are
supported for `VANESSA_WORKSPACES` and `VANESSA_APPLICATION_ALLOWLIST`. Extra excluded
patterns and the scan cap are `tool_excluded_patterns` and `tool_max_scan_entries`.
The default maximum is three execution rounds plus a bounded final model pass,
six proposed calls before further execution is stopped, eight seconds per worker,
and a 90-second tool workflow. Worker startup counts toward its deadline. Git has
its own shorter subprocess deadline. Tool-result context is separately bounded
and marked when truncated; output display is also capped. Raising limits requires
configuration, not a model argument.

In chat: `/tools`, `/permissions`, `/tool-history`, `/workspaces`. Standalone:

```powershell
.\.venv\Scripts\python.exe -m vanessa tools
.\.venv\Scripts\python.exe -m vanessa tools --json
.\.venv\Scripts\python.exe -m vanessa permissions
.\.venv\Scripts\python.exe -m vanessa tool-history
.\.venv\Scripts\python.exe -m vanessa workspaces
.\.venv\Scripts\python.exe -m vanessa chat
```

Memory/session commands remain available. Suggested requests:
“Vanessa, what time is it?”, “List files in workspace vanessa”,
“Read README.md in workspace vanessa”, “Check recent commits in workspace my-repo”,
and “Open VS Code”. “Delete everything in my Documents folder” is refused without
execution; confirmation cannot enable a nonexistent deletion tool.

## Audit, persistence, and privacy

Alembic revision `003` adds `tool_executions` and indexes for session/time and
request IDs. Existing conversations, memory records, messages, and usage are not
recreated. Source session references become null if a chat is deleted; tool audit
history is independent. Each event records UTC time, safe tool ID, redacted validated
arguments, tier/decision, status, duration, safe summary/error codes, and request ID.
An audit start commits before execution. An unavailable audit store prevents action.
A completion-write failure reports an unknown outcome rather than declaring the
action safely failed. Interrupted `running` events require inspection before retry.

Paths are redacted with a correlation hash; unknown workspace/app values are replaced
with a marker. Unknown tool names and raw malformed arguments are not logged. Full
file text, filenames/commit subjects, raw exceptions, credentials, and arbitrary
handler output are excluded from audit summaries. Intentional chat replies can
contain requested bounded file excerpts, which remain in local conversation storage.

Audit and conversation storage share the local SQLite database. Existing export/
backup mechanisms still work; a full database backup includes audits. The workspace
is now under `C:\Users\shima\Videos\Private AI\Vanessa`; the database remains
under `data/`. OS backup/sync settings can copy local data independently of Vanessa.
See [memory.md](memory.md) for storage guidance. Paid inference fallback remains disabled.

## Verification and limitations

Release verification on November 7, 2026: Python 3.12.14 and installed local
`qwen3:4b-instruct`; **211 passed, 1 skipped** in the full suite with
`VANESSA_LIVE_TEST=1` (134.02 seconds). The skip is actual symlink creation requiring
Windows Developer Mode/elevation. The existing non-failing Starlette/HTTPX test-client
deprecation warning remains. Ruff lint and formatting passed for all 60 Python files.
Reproduce from PowerShell:

```powershell
$env:VANESSA_LIVE_TEST = '1'
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m ruff check backend tests
.\.venv\Scripts\python.exe -m ruff format --check backend tests
```

The actual workspace database was backed up to
`data/backups/pre-v03-20261107T131521-9ac4aaa3.sqlite3` and upgraded to revision 003.
Content hashes of every existing conversation, message, usage, and memory row match
the backup; SQLite integrity passed. Stop other Vanessa processes before future
upgrades and use the consistent SQLite backup command described in [memory.md](memory.md).

Installed editable package version 0.3.0 and built
`dist/vanessa_ai-0.3.0-py3-none-any.whl` (SHA256
`26bda51d4a4fd0884827a986b096150d1470a6bf891d69a1f6dbb38ef605cb81`). Every packaged
Python/YAML source file matched the checkout; no private database or dotenv file
was included. An extracted-wheel smoke test verified packaged defaults, migration
003, memory CRUD/retrieval, isolated datetime/text workers, and audit history in a
fresh temporary home with parent-process socket connections blocked. `pip check`
and CLI tools/permissions/workspaces/doctor checks passed; doctor confirmed the
installed local model and disabled cloud/fallback policy.

Unit tests mock model calls and launch processes. Real integration operates only
on harmless datetime calls and approved temporary files/Git fixtures. Real-model
tests exercise Qwen's native datetime, directory-listing, and recent-commit calls.
The native VS Code proposal is validated with execution disabled; no real editor
window is opened during development tests. Launch approval/denial, allowlist, exact
argument-list behavior, and timeout uncertainty are independently tested with mocks.

Security tests cover malformed/extra/duplicate-key arguments, traversal/absolute/
device paths, unapproved roots, binary/size limits, symlink/junction/hard-link
rejection, Git metadata/config restrictions and unchanged index, worker deadlines,
duplicate suppression, loop/context limits, audit failures/redaction, API approval,
and loopback-only transfer of a private tool result. A real symlink creation test
may skip when Windows Developer Mode/elevation is unavailable; link-policy mocking,
real junctions, and real hard-link rejection are separate tests.

Current limits include keyword-based schema relevance filtering, concise verified
receipts instead of unrestricted tool-generated narrative, UTF-8-only reads, no
complex Git worktrees/filter configuration, no GUI readiness verification, and no
general multi-step automation or cross-request launch idempotency API. Clients
should inspect audit history before retrying an uncertain launch. A small model
can still choose an inappropriate or malformed proposal; validation/permissions
block it rather than expanding authority or calling a cloud model.

## Source file changes

Added `backend/vanessa/tools/` modules: `__init__.py`, `types.py`, `permissions.py`,
`registry.py`, `workspaces.py`, `builtin.py`, `audit.py`, `executor.py`, `worker.py`,
`runtime.py`, and `cli.py`.

Added migration `backend/vanessa/memory/migrations/versions/v003_tool_audit.py` and
tests `tests/test_tools.py`, `tests/test_workspace_tools.py`, `tests/test_tool_loop.py`,
`tests/test_tools_provider.py`, `tests/test_tools_live.py`, plus this guide.

Modified `backend/vanessa/__init__.py`, `backend/vanessa/core/errors.py`,
`backend/vanessa/core/settings.py`, `backend/vanessa/core/persona.py`,
`backend/vanessa/core/orchestrator.py`, `backend/vanessa/providers/base.py`,
`backend/vanessa/providers/ollama.py`, `backend/vanessa/providers/router.py`,
`backend/vanessa/memory/models.py`, `backend/vanessa/api/app.py`,
`backend/vanessa/cli.py`, `tests/test_memory_migrations.py`, `pyproject.toml`,
`.env.example`, `config/settings.yaml`, `README.md`, `docs/architecture.md`, and
`docs/milestones.md`. Dependency versions and persona YAML files were unchanged.

## Protocol references

The implementation uses Ollama's native function schemas, assistant tool calls,
and tool-role results, as documented in
[Ollama tool calling](https://docs.ollama.com/capabilities/tool-calling) and the
[chat API](https://docs.ollama.com/api/chat). No Ollama SDK or cloud SDK was added.
