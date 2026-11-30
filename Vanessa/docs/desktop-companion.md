> Historical reference: v0.7 uses the [Vanessa Hub PWA](hub.md). Native builds are out of the current milestone; character presentation is retired. Preserve these earlier findings and assets for reference.

# v0.6 Desktop Companion Mode · native checkpoint blocked

**Status: implementation in progress. v0.6 is not complete.** The audit and minimum
floating-window source are prepared. Native compilation is blocked by Windows
Application Control before Vanessa's Rust code can be compiled. Following the
requested stage order, animations, mini chat, full companion settings, and tray
integration have not been added on top of an unverified native foundation.

## Audit and prerequisites

See [desktop-companion-audit.md](desktop-companion-audit.md) for the existing system
and reuse decisions. The original persona, memory, tools, local API, and model
remain intact. No second backend, model instance, assistant identity, or database
was introduced. No user conversations or memories were edited.

With the user's explicit approval, development prerequisites were installed:

- Microsoft Visual Studio 2022 Build Tools **17.14.44**, including the C++ workload.
- MSVC tools **14.44.35207** and Windows SDK **10.0.26100.0**.
- Rust **1.99.1** and Cargo, under ignored `.tools/rustup` / `.tools/cargo`.
  The official Rust bootstrap checksum was verified before installation, and Rust
  was installed without modifying the user's permanent PATH.
- Cargo dependencies were downloaded and `desktop/src-tauri/Cargo.lock` created.
  It resolves Tauri **2.12.5**, tauri-build **2.7.4**; installed JavaScript API/CLI
  are **2.12.4**. The native package's minimum Rust version now reflects Tauri's
  declared minimum of **1.90**.

The helper script discovers the project-local Rust toolchain and initializes the
installed Microsoft compiler/SDK environment for native tasks. It does not dump
environment variables or write credentials to disk.

These installations are development actions. Normal Vanessa runtime paths do not
download dependencies, pull models, or call cloud services.

## The native build blocker

The actual command `scripts/desktop.ps1 -Task native-build` passed frontend
TypeScript/Vite compilation, then failed while executing Cargo build scripts:

```text
could not execute process .../release/build/quote-.../build-script-build
An Application Control policy has blocked this file. (os error 4551)

could not execute process .../release/build/proc-macro2-.../build-script-build
An Application Control policy has blocked this file. (os error 4551)
```

The optional Rust formatter `cargo-fmt` was blocked by the same policy. Compiler
and Cargo version/fetch commands work, but this does not establish that generated
build tools can execute. No Vanessa native executable or installer was produced.

This is an operating-system execution-policy restriction, not a source-code or
missing-dependency diagnosis. No Windows security setting, trust rule, file name,
or file location was changed to evade it. Continuation needs an administrator-
approved build environment that permits the Rust build workflow. Do not treat a
browser preview as a substitute for the requested native verification gate.

## Minimum window source

`desktop/src-tauri/tauri.conf.json` declares exactly one companion:

| Setting | Value |
| --- | --- |
| Label | `vanessa-companion` |
| Entry | `companion.html` |
| Logical dimensions | 220 × 300 |
| Initial state | Hidden, unfocused |
| Background | Transparent; zero-alpha webview color |
| Decorations/shadow | Disabled |
| User resizing | Disabled |
| Always on top | Disabled at this checkpoint |
| Taskbar entry | Hidden |

The companion has a separate HTML/React/CSS entry. It never imports the main
window's opaque theme/background styles. Assets are emitted as bundled files
instead of inline data URLs, matching its strict image policy. There is no iframe
or remote navigation target.

The Rust close handler hides the companion instead of destroying it. Until the
tray stage can be implemented and verified, closing the main native window exits
the native shell so it cannot become an inaccessible background application.
The existing separately launched backend/Ollama services are not owned or killed
by this shell.

Native source controls are Show, Hide, Reset Position, drag, and Open Vanessa.
Open Vanessa restores/focuses the existing main window; Show does not request
keyboard focus. Repeated Show/Hide reuses configured windows and never creates
a JavaScript window. A launch button is available before backend authentication
in the native connection screen, allowing visual verification without credentials.

Positions use physical monitor work areas, negative origins, and DPI-scaled
margins. Restored locations are clamped, with primary-monitor recovery for a
disconnected display. Movement/scale listeners settle positions with a debounced
timer and are cleaned up when hidden/unmounted. Position data uses only the local
`vanessa-companion-position` webview storage key. No token or conversation content
is stored there.

The 220 × 300 rectangle is deliberately tight. Precise per-pixel hit testing is
not implemented; transparent gaps inside that rectangle can intercept input.
Global click-through is not enabled, so it cannot make the character permanently
unreachable. Native interaction behavior remains unverified.

## Components, assets, and settings

- `DesktopCompanionAvatar`: a real, original transparent SVG chibi-style
  placeholder, resolved through the v0.5 local asset registry, with accessible
  monogram fallback. No third-party character art was copied.
- `CompanionWindow`: static rendering, explicit drag/open/hide controls, local
  errors, and listener cleanup. It makes no backend or inference request.
- `DesktopCompanionSettings`: native-only Show/Hide/Reset controls. In ordinary
  browser mode they are disabled and accurately explain the native requirement.

Animation/expression switching, full-body appearance, raster resolution selection,
mini chat, tray controls, startup/enable settings, always-on-top controls, greeting
preferences, and notifications are still pending the native gate. They are not
exposed as decorative working switches. The existing v0.5 settings remain functional.

Finished chibi/full-body artwork is still needed. The new SVG is explicitly a
static foundation placeholder; existing v0.5 portraits remain unchanged.

## Validation and native verification matrix

- Frontend: **40 tests passed**, including eight new bridge/geometry/fallback
  checks and all previous chat, memory, workspace, visual preference, and API tests.
- Backend: **225 passed, 4 skipped**, including the existing production outbound
  request/socket traps. Three skips are opt-in live Ollama cases; one needs Windows
  symlink privileges. The existing Starlette/HTTPX warning remains.
- TypeScript and Vite multi-entry build passed. `companion.html` and its original
  placeholder SVG are present in production output.
- **4 production-build browser scenarios passed**: the new transparent-document/
  no-network checkpoint plus the three existing portrait/settings/fallback tests.
  These used synthetic responses and never accessed the user's database.
- Prettier passed. Configuration/asset checks confirmed the singleton labels,
  emitted entry and SVG, exact permission names against the installed Tauri crate,
  self-contained artwork, and 42 local documentation links.
- Native build attempted after prerequisite installation: **blocked by error 4551**.
- Native Rust formatting check: **blocked by error 4551**; not reported as passed.

| Native behavior | Status |
| --- | --- |
| Actual window creation/show/hide | Not verified; build blocked |
| Transparent Windows composition and border/shadow behavior | Not verified |
| Focus, taskbar hiding, main minimization/restore | Not verified |
| Real mouse drag and persistence | Not verified |
| Physical multi-monitor disconnect/DPI behavior | Not verified; geometry covered in unit tests only |
| Repeated native lifecycle/resource cleanup | Not verified; bridge/listener cleanup mocked |
| Native CPU/GPU/memory usage | Not measured; no executable could run |
| Mini chat/shared sessions/tray | Not yet implemented |

The bridge tests exercise mocked Tauri operations, not Windows itself. The browser
checkpoint test checks transparent CSS, asset loading, and zero backend/cloud
requests; it does not establish native transparency or hit testing.

## Development and packaging

From the project directory:

```powershell
# Existing frontend and backend operation
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-desktop-backend.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task dev

# Validation
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task test
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task build
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task info

# Once the build environment permits Rust build scripts
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task native-build
```

Run native development with `-Task tauri` when no other frontend owns port 1420;
its configured before-dev command starts Vite. Do not start a duplicate backend
or another Ollama service. Native packaging remains outstanding: first compile
and verify Stage B, then complete stages C–F, then validate release executable,
backend deployment/ownership, signing, installer, and shutdown behavior.

The next work is **the existing v0.6 native checkpoint**, not a v0.7 release:
verify show/hide/move/restore and transparent Windows rendering in the approved
environment, then implement the requested animation, interactions, mini chat,
shared-session controls, tray, settings, and complete native regression coverage.

## File manifest

Created:

- `config/desktop-companion.json`
- `desktop/companion.html`
- `desktop/src/companion/{geometry,native,main}.ts*`
- `desktop/src/companion/{DesktopCompanionAvatar,CompanionWindow}.tsx`
- `desktop/src/companion/companion.css`
- `desktop/src/components/DesktopCompanionSettings.tsx`
- `desktop/src/assets/avatars/vanessa-companion-placeholder.svg`
- `desktop/src/test/desktop-companion.test.tsx`
- `desktop/e2e/desktop-checkpoint.spec.ts`
- `desktop/src-tauri/capabilities/desktop-companion.json`
- `desktop/src-tauri/Cargo.lock`
- `docs/desktop-companion-audit.md`, `docs/desktop-companion.md`

Modified:

- `desktop/src/components/{Settings,Connection}.tsx`
- `desktop/vite.config.ts`, `desktop/package.json`
- `desktop/src-tauri/{Cargo.toml,tauri.conf.json}`
- `desktop/src-tauri/capabilities/main-window.json`, `desktop/src-tauri/src/lib.rs`
- `scripts/desktop.ps1`
- `README.md`, `docs/{desktop,avatar-foundation,milestones}.md`

Ignored outputs/tools are under `.tools/`, `.tmp/`, `desktop/dist/`, and
`desktop/src-tauri/target/`. Version metadata remains **0.5.0** because the v0.6
milestone has not met its native acceptance gate.

References: [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/),
[Tauri capabilities](https://v2.tauri.app/security/capabilities/). Implementation also
uses the actual installed Tauri 2 API definitions and downloaded crate sources.
