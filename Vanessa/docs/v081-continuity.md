# Vanessa Hub v0.8.1 — Conversation continuity and task workflows

## Delivered

The existing local Ollama PWA now has durable conversation-scoped working context, a bounded task workflow, inspectable older-history excerpts, and safe startup reuse. The 22 existing tools, personality controls, memories, projects, task API, permission/audit system and HUD remain in place. No model downloads, cloud inference, native compilation or Windows security changes were introduced.

The first requested workflow is complete:

1. “Add a task to my project.” asks for the missing project and title.
2. “Vanessa Hub. Test the approval flow.” resolves the exact existing project and literal task title.
3. The normal single-use approval card displays that project, its ID and the exact task title.
4. Approval creates the task through the existing strict tool executor and Hub service.
5. Vanessa reads the committed task back and reports verified storage, with its ID in the real tool receipt.
6. “Try again” returns the verified previous task instead of creating a duplicate.

Project and title may arrive in separate turns. Pending details survive page reload and a full Python backend process restart. A complete single-turn form is also supported: `Add a task called Test approval to project Vanessa Hub`. Duplicate names require an exact existing project ID. Name lookup is bounded to 200 recent projects; an explicit UUID can resolve an older project directly.

`Use project Vanessa Hub` selects a conversation focus. “Add a task to that project” can use it. “Open it” can refer to the last successfully requested approved application, website, browser or folder. Scope and permissions are checked again; neither previous permission nor a vague follow-up grants automatic launch access. Normal model conversations also receive the explicitly selected focus as a bounded reference, never as authorization.

## Data and approval boundaries

Migration 006 adds four tables: `conversation_context`, `hub_workflows`, `hub_task_operations`, and `conversation_summaries`. It does not rewrite earlier data tables. A consistent source/database backup and a separately migrated verification copy are retained under `.tmp/v081-checkpoint-20261127-144714`.

Working references expire after 30 minutes or 20 subsequent turns. Pending task clarifications additionally require contiguous conversation revisions; a different topic or command interrupts the clarification. Cancel/never mind and the context panel's Cancel pending task control abandon collecting workflows without creating tasks. The existing active-run cancellation and single-use approval controls remain authoritative.

The workflow controller accepts details only from actual current user messages and its own durable state. Assistant prose, retrieved files, memories and summaries cannot start or authorize a workflow. Model tool arguments cannot inject an internal workflow grant. Current tool disablement, input validation, approved scopes, redacted audit, cancellation and fresh approval still apply.

Immediately before execution, the controller claims the workflow against the current conversation revision. A stale approval cannot create a task. The task and operation receipt commit in the same SQLite transaction. A process crash or failed verification after commit can recover that receipt without replaying the write. Unknown outcomes with no receipt require inspection rather than automatic retry. Approval tokens are never persisted or reused after a backend restart.

## Conversation summaries

The new summary is a deterministic extractive digest, not model-generated semantic synthesis. It contains at most 12 older user-message excerpts, each capped at 180 characters, with original message IDs and truncation flags. Obvious sensitive-keyword entries are excluded. It is explicitly labelled unverified history and stays separate from confirmed memories and automatic memory extraction.

Prompt budgeting retains core personality/current input/output reserve, then recent complete turns, retrieved memories and Hub references before spending remaining room on older excerpts. Excerpts never authorize tools. All original conversations remain stored; no history is deleted to save context. Summaries add no inference calls. The context panel links excerpts to original rendered messages and shows the selected project and pending workflow.

## Startup and reconnect

The existing launcher now assigns a non-secret instance UUID to its owned backend and frontend. It stores only that identifier and ordinary service metadata in the existing status file. Matching headers from both local services and the expected manifest are required before a subsequent launch reuses the running Hub. The application token still remains in process/browser memory only and is not added to disk or URLs.

```powershell
powershell -NoProfile -File .\scripts\start-hub.ps1
# Explicitly reopen only an already verified running Hub:
powershell -NoProfile -File .\scripts\start-hub.ps1 -OpenExisting -AppWindow
```

A matching running instance is reused without duplicate Python/Ollama processes or a new token. Unrelated, incomplete or older services without matching identity are left untouched and reported. Use the token in the original terminal. Existing SSE reconnect resumes the same request and never resends an action; page reload still needs the token again. Retaining that behavior preserves credential privacy.

## Validation

Final verification passed: 333 backend tests (four expected skips), 32 frontend unit tests, all 13 Edge PWA checks, all three existing opt-in live Ollama regressions, and nine process-restart acceptance checks. A final focused tool/workflow run passed 58 tests. Python lint/format, frontend formatting and the production build passed. The real database was subsequently upgraded to 006 by the production launcher; every pre-existing data table still matches its pre-build logical hash. Reopening the live Hub with `-OpenExisting -NoOpen` successfully reused the matching backend/frontend instance without starting duplicates. Exact scopes and evidence are in `v081-verification.json`. `v081-live-continuity.json` records the actual local API acceptance across a full backend process stop/start, including exact approval, one saved task, denial, duplicate suppression, source excerpts and real local-model inference afterward. Browser acceptance covers the task flow after page reload and its visible HUD/approval/receipt. Existing regressions cover local-only inference, personality, tools, memory, projects, telemetry, context profiles, PWA installation and cancellation.

The original Hub was not stopped for development. Tests use disposable homes/databases and free loopback ports. The existing installed Ollama was restarted for live checks after its previous service was no longer available; its conservative local-only settings remain single-request/single-loaded-model with 8192-token context. No experimental GPU settings were applied.

## Limits

This is a bounded project-task workflow and explicit resource follow-up layer. It is not an unrestricted autonomous planner. Arbitrary multi-step computer automation, browser page reading/window readiness, shell access, scheduled actions, file writes and cloud inference remain unavailable. Ambiguous names and missing details ask for clarification; conservative hypothetical/negation filters may require rephrasing a title or using the existing Task Center. Project creation remains in the existing Projects interface. Unknown actions without a durable receipt require manual inspection. Older excerpts are a bounded aid, not complete semantic recall.


## Activation

The completed build was opened in Edge using the production launcher after all acceptance checks. The local application token is displayed only in its startup terminal. Keep that terminal open; subsequent launcher invocations can reuse the matching instance. The existing data is upgraded in place with the tested additive migration.
