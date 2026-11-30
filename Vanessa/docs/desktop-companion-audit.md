> Historical reference: v0.7 uses the [Vanessa Hub PWA](hub.md). Native builds are out of the current milestone; character presentation is retired. Preserve these earlier findings and assets for reference.

# v0.6 audit and native checkpoint

Audit started November 10, 2026. v0.6 is an implementation in progress, not a
completed release. Follow the requested sequence: verify the minimum native
floating window before adding animations and mini chat.

## Existing implementation

- Python backend, Ollama `qwen3:4b-instruct`, guarded local model preflight,
  authenticated loopback API, SQLite schema 003, persona, long-term memory,
  scoped tools, one-call approvals, and persisted conversations are implemented.
- `RunManager` serializes desktop requests and checks request/conversation IDs;
  the existing optimistic conversation revision guards remain authoritative.
- React/Vite includes Companion, Workspace, Memory Center, Settings, SSE replay,
  cancellation, original v0.5 portraits, safe bundled asset resolution, and visual
  preferences. Reuse these services rather than introducing another identity,
  model process, or memory store.
- The previous Rust shell only called `tauri::Builder::default().run(...)`.
  It had one main window, no tray, no native companion, and no verified installer.
- Installed npm Tauri API and CLI are **2.12.4**. Existing Rust dependency ranges
  are `tauri = "2"` / `tauri-build = "2"`; no Cargo lockfile existed at audit time.

## Native prerequisites

Actual `scripts/desktop.ps1 -Task info` output detected Windows x64 and WebView2
**157.0.4341.42**, but no Rust/Cargo/rustup, MSVC, or Windows SDK. The actual
`-Task native-build` attempt stopped at `cargo metadata`: program not found.

The user explicitly approved installing Rust and Microsoft C++ Build Tools/SDK.
Rust was installed under ignored `.tools/cargo` and `.tools/rustup` without
changing the user's permanent PATH. Microsoft tooling was installed system-wide.
These are development dependencies, not runtime downloads.

The subsequent real native build is blocked by Windows Application Control error
4551 while launching compiler-generated Cargo build scripts. No native executable
was produced. [The checkpoint report](desktop-companion.md) records the exact
failure and deliberately unimplemented downstream stages.

Reference requirements: [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/).
Window/capability behavior follows the installed Tauri 2 API definitions and
[Tauri capability documentation](https://v2.tauri.app/security/capabilities/).

## Stage B source prepared

- Exactly one statically configured, initially hidden `vanessa-companion` window.
  Logical size 220 × 300; transparent zero-alpha background, no decorations or
  shadow, non-resizable, no automatic focus, not always-on-top, hidden taskbar entry.
- Separate `companion.html`/React/CSS entry keeps main-window background styles
  out of the transparent webview. A real original transparent chibi-style SVG
  placeholder is bundled and clearly identified as foundation artwork.
- Native-only Show/Hide/Reset controls in Settings, drag surface, main-window
  restore, and hide buttons. Browser controls are explicitly unavailable; no
  browser popup is substituted for a desktop window.
- Position uses physical monitor work areas, negative origins, and scale-aware
  margins; restored locations are clamped and disconnected monitors recover to
  the primary display. Positions persist in local webview storage without tokens.
- No arbitrary window creation, remote content capability, filesystem/shell/HTTP
  plugin, model inference, memory access, or audio API is granted to the companion.
- Companion Close hides the singleton. Until tray lifecycle is implemented and
  verified, main Close exits the native shell. The separately started Python and
  Ollama services remain owned by their existing launchers.

Native transparency, taskbar behavior, dragging, focus, multi-monitor/DPI recovery,
and resource usage must be tested in the actual Windows runtime before treating
this checkpoint as verified. Browser/mocked tests cannot establish those properties.
