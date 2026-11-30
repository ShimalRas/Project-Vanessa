# Vanessa Hub v0.8 — Computer interaction foundation

This increment supplies the interaction, intent routing and capability-awareness layer for the v0.8 cognitive milestone. It extends the existing Python/Ollama PWA; it does not implement unspecified cognitive features or introduce another desktop framework.

## Cause of the YouTube failure

The registry previously contained six tools and no website/browser tool. Edge and YouTube did not select any schemas. The direct-launch permission parser supported neither “open up” nor trailing pet names. A request with no selected schemas received a persona instruction saying no tools were available and that Vanessa could not browse. The original behavior therefore had registry, routing, configuration and prompt causes, independently of Qwen3's tool-selection reliability.

## Implemented registry

Every tool uses a closed, strict Pydantic input schema. There are now 22 registered tools:

| Area | Tools | Boundary |
| --- | --- | --- |
| Browser | `open_website`, `open_browser`, `web_search` | Approved Edge/Chrome executable IDs or explicitly approved system HTTP(S) association; HTTP(S) validation, no credentials/control characters or arbitrary arguments. Search opens Google results only. |
| Applications | `open_application`, `list_approved_applications`, `check_application_running` | Exact configured installed executable IDs; process observations compare full executable images without elevation. |
| Files | `list_workspace_files`, `read_workspace_file`, `open_approved_folder`, `open_approved_file`, `search_workspace_files` | Existing approved roots, private-path exclusions, bounded scanning/text, traversal and link checks. Folder opening requests Explorer. File opening is a read-only Hub text preview, never OS file execution. Search is a bounded literal filename search, not unrestricted content search. |
| Git | `git_status`, `git_recent_commits` | Existing bounded read-only Git implementation; no hooks or arbitrary commands. |
| System | `get_current_datetime`, `get_system_information`, `get_resource_usage`, `get_system_uptime`, `get_battery_status` | Actual local APIs, shared Hub telemetry sampler/cache, null for missing sensors. First CPU sample cannot supply a utilization delta. |
| Productivity | `list_projects`, `create_task`, `search_knowledge`, `save_memory` | Existing Hub/knowledge/memory stores. Creating a task requires an existing project, an explicitly requested title and confirmation. Memory tool content must exactly match the current user's explicit Remember request. |

Existing atomic Remember handling remains the preferred chat memory path, preserving fiction classification, uncertainty, provenance and all stored memories. The tool adapter adds no automatic fact extraction or new filesystem grants. No database migration was required.

## Routing and awareness

Conservative whole-utterance parsing covers the requested YouTube/Edge, VS Code, clock, resource, approved-directory and capability requests, including polite prefixes and affectionate terms. Unknown or complex requests retain native local Ollama tool selection. “Add a task to my project” asks for project and title rather than fabricating them. Negated direct launches acknowledge that nothing was attempted. Quoted, hypothetical, fictional and negated proposals cannot obtain execution permission merely because a model requests a tool.

The runtime builds a live capability snapshot distinguishing READ, CONFIRM, disabled, temporarily unavailable and unimplemented operations. Only relevant schemas are supplied to inference. Clear deterministic commands use zero inference calls. Eco keeps every core persona/preference/boundary instruction, but includes only the first two illustrative tone examples to make room for capability context; other profiles keep all examples. Context truncation guards and reserved output capacity remain intact. The configured default is Balanced / 8192 tokens.

## Configuration and permission behavior

`config/settings.yaml` contains explicit installed application paths for this machine: VS Code, Edge, Notepad, Calculator and Steam. Edge is the configured browser. Chrome and Spotify can be added with exact existing `.exe` paths when installed/approved; neither is installed or approved automatically. `browser_allowlist`, `default_browser`, `allow_default_browser`, `website_aliases`, and `automatic_tools` are configurable. Aliases initially include YouTube, Google, GitHub, Gmail and Spotify.

`default` as a browser argument means the approved Windows system association. A direct command without a browser uses the configured default, currently Edge. An explicit Edge request always selects Edge. A model cannot pass command flags or an executable path instead of an approved ID.

Desktop launches require the existing single-use confirmation by default. `automatic_tools: []` retains that behavior. A user may add named low-risk launch tools to this list; automatic permission is granted only when the exact current request deterministically matches the proposed tool and arguments. Consequential task/memory tools cannot be included in this policy. The existing terminal behavior permitting a clear explicit application request remains supported. READ scope is never expanded by approval.

Validation occurs before approval, and the durable redacted audit must start before execution. Audit outage prevents execution. Audit arguments do not retain URLs, searches, file contents, task text or memory contents. Unknown outcomes stop the model loop and advise inspection before retrying. Windows policy blocks are reported, never bypassed.

## Neural HUD

Real selected-tool, permission, start and result events drive the HUD. The Core enters `tool_running` only on actual handler execution. Approval cards show the validated destination/target. Receipts show status, permission/decision, elapsed milliseconds, error code and inspectable bounded structured results; only actual success has a success icon. Run snapshots retain the last ten receipts so fast commands and reconnects cannot lose them. Existing durable audit records remain available separately.

A launch result means the OS accepted a request. It does not establish window readiness, a newly created window, or page loading. `check_application_running` observes approved executable images; inaccessible processes and wrappers remain limitations. No browser page content, accessibility tree, screen capture, keyboard control or page-load verifier was added.

## Verification and evidence

See `v08-live-computer-acceptance.json` for the completed 15-case live API run with the installed local `qwen3:4b-instruct`, context 8192, real approvals and a disposable database. The seven requested phrases all passed. Their deterministic routes used zero inference calls. A separate complex current-time request used two actual Ollama completions and returned the real tool result. Malformed credential-bearing URLs and malformed ports were blocked; arbitrary executable requests, hypothetical/quoted/ambiguous requests and explicit permission denial did not launch applications.

Windows accepted YouTube in Edge, VS Code and approved-directory Explorer launches. Exact configured Edge and Code executable images were observed afterward. Browser page loading and new-window readiness were not verified. Chrome, the Windows default association, Notepad, Calculator and Steam were not live-launched by acceptance testing; handlers/default association also have controlled unit tests.

The acceptance client encountered a stale HTTP connection after completed launches. Audits and process images were inspected before continuing. The harness now uses fresh connections, retries only read-only state polling, and can resume completed cases without repeating their launches.

The original Hub already occupied ports 8765/1420. UI verification now selects free loopback ports, uses a separate production-style build under `.tmp`, a disposable DB, explicit nonce identity checks and an exact matching CSP/CORS configuration. It leaves the running Hub and production assets untouched. Production defaults remain 8765/1420, and the configurable build-time API endpoint rejects non-loopback endpoints and credentials.

Final verification: the full backend run passed 309 tests with four expected skips; the final focused computer suite passed 63 checks (including one additional case added afterward). All three opt-in live Ollama regressions passed. Frontend: 30 unit checks passed. Edge: all 12 production PWA checks passed, followed by a passing focused test of the final selected-tool banner, denial receipt and audit refresh. Python lint/format, frontend formatting and the final production build passed. The complete database and existing non-deployment settings compare unchanged against the backup. See `v08-verification.json` for exact run scopes and evidence.

Earlier UI attempts exposed isolated-fixture CSP/port mismatches and an older test's empty-audit assumption; these were corrected. A read-only socket reset in the Performance Center check was resolved with GET-only test retries. No action POST is retried automatically. The final full Edge run passed all checks. Baseline before changes: 246 backend passed, four skipped; backup `.tmp/v08-checkpoint-20261116-165847` contains source ZIP, SQLite online backup and per-table logical hashes.

## Activate the update

The existing running backend retains imported code until restarted. Finish any active request, stop the existing Hub terminal with Ctrl+C, then from the project directory run:

```powershell
powershell -NoProfile -File .\scripts\start-hub.ps1
```

If using separately started backend/frontend terminals, stop both owned services first. The starter refuses duplicate services and checks local Ollama before starting. It prints the new session application token; this is a local Hub token, not a cloud key. Refresh/reopen the installed PWA after restart. Historical conversations, personality settings and memories remain in the original database. Do not stop or reconfigure the Ollama service merely to activate this code update.

## Limitations

No arbitrary shell, installation, deletion/file writing, page reading, page-load/window verification, messaging, credentials, screen/keyboard automation, cloud inference or security-policy modifications. File previews support approved bounded text, not arbitrary binary documents. Task creation needs an existing project and supplied title; complex project resolution still depends on the local model and approval. Large complex tool-schema requests may exceed Eco's 4096-token window and require Balanced or a larger profile; no history is deleted or silently truncated.

Win32 process observation follows Microsoft's documented [QueryFullProcessImageNameW](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-queryfullprocessimagenamew) and [EnumProcesses](https://learn.microsoft.com/en-us/windows/win32/api/psapi/nf-psapi-enumprocesses) interfaces. HTTP(S) system-default launch uses Python's documented [os.startfile](https://docs.python.org/3.12/library/os.html#os.startfile) behavior, which supplies no window/page readiness guarantee.
