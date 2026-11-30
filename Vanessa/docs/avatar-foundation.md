> Historical reference: v0.7 uses the [Vanessa Hub PWA](hub.md). Native builds are out of the current milestone; character presentation is retired. Preserve these earlier findings and assets for reference.

# Vanessa v0.5 · Visual identity and avatar foundation

v0.5 turns the visual design specification into a working, local avatar system.
Vanessa now has an original portrait with silver-white hair, crimson eyes, mature
feminine features, pearl/plum clothing, a silver hair clasp, and a crimson pendant.
The art is a static vector foundation, not a finished animation model. The
[visual identity specification](visual-identity.md) remains the detailed art brief.

## What works

- Reusable `Avatar` component in the Companion welcome, conversation header,
  assistant messages, streaming presentation, sidebar profile, connection screen,
  companion side panel, and Settings preview.
- Eight expression slots: `idle`, `affectionate`, `playful`, `thoughtful`, `happy`,
  `concerned`, `speaking-ready`, and `listening-ready`. Active requests use
  `thoughtful`; expression selection in Settings changes only the preview.
- Three original bundled SVG portraits: neutral, playful, and thoughtful. The
  remaining slots reuse the neutral portrait until separate art exists. An empty
  expression path deliberately means “use the base portrait.”
- Local fallback from expression/form art to the base portrait, then an accessible
  name/monogram if artwork cannot load. Image failure does not block chat.
- Immediate avatar visibility, three portrait/welcome sizes, companion side panel
  visibility, lavender/rose themes, and conversation text sizing. Settings keeps its
  preview available even when avatars are hidden. Message/header/profile icons
  stay compact; responsive layouts cap large portraits on small screens.
- A silver/lavender/muted-violet/charcoal/deep-rose palette with restrained crimson
  accents, clearer text contrast, soft panel borders, and consistent identity details.
- Shared asset/form structure for future full-body and chibi visuals. Unavailable
  forms fall back to the current portrait. No unsupported mode selector is shown.

No speech, microphone capture, lip sync, Live2D, full character animation, floating
window, scheduling, or new automation permission is introduced. Expression states
are presentation, not genuine emotions or an emotional classification of messages.

## Configuration

[config/visual-profile.json](../config/visual-profile.json), format version `2`, is
the editable character configuration. It is separate from persona/model settings
and never enters the model prompt. It defines the display name, hair/eye art
direction, character palette, outfit descriptions, asset paths, expression slots,
`display_mode`, default `avatar_size`, and `visibility` defaults.

[config/theme.json](../config/theme.json), format version `1`, defines the actual
window theme presets and their CSS color tokens. `default_theme` selects the
first-run preset. Colors must be `#RRGGBB` or `#RRGGBBAA`; invalid color values are
ignored in favor of stylesheet defaults and reported in Settings. The character's
`theme_colors` are art metadata; UI theme colors come from `theme.json`.

Both JSON files are imported at build time. Vite development reloads pick up edits;
rebuild the production frontend to distribute changes:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task build
```

Settings overrides the default theme, size, and visibility using the existing
`vanessa-appearance` webview localStorage key. Old v0.4 theme/text preferences are
preserved, with new fields defaulted. Malformed/unknown values are normalized.
Changes propagate to other mounted avatars immediately and to other windows on
storage events. If persistence fails, preferences still work in window memory and
Settings shows an error. Tokens, conversations, and memories never enter this key.

Hair color, eye color, and outfit descriptions guide artwork; editing those strings
does not recolor or redraw an SVG, change the AI persona, or switch costumes.
Coworker and companion outfits remain the original character art direction;
no unsupported costume switch is exposed.

### Adding assets

1. Add an original, trusted `.svg`, `.png`, or `.webp` file under
   `desktop/src/assets/avatars/`. Use a filename containing letters, digits,
   underscores, or hyphens.
2. Reference it using its logical key, for example
   `"portrait_asset_path": "/avatars/vanessa-portrait.webp"`. This is a registry
   key, not an arbitrary filesystem path or a URL to an external server.
3. Set individual `expression_variants` paths as desired. Keep face/eye alignment
   and canvas dimensions consistent across states.
4. Future full-body/chibi assets use `full_body_asset_path` and `chibi_asset_path`
   globally or inside individual expression variants. `display_mode` accepts
   `portrait`, `full-body`, or `chibi`. These select assets in the existing component;
   they do not create a floating desktop companion window.
5. Rebuild and verify all sizes, image-failure paths, and offline behavior.

Vite bundles assets through an explicit local registry. Only known filenames can
resolve. Remote URLs, alternate loopback URLs, `data:` URLs, path traversal,
encodings, query strings, fragments, and missing files are rejected before `src`
assignment. Avatar files are trusted source assets: SVGs must be self-contained,
without scripts, foreign objects, or external references. Do not import downloaded
SVGs without inspecting them.

Fallback order is requested expression for the selected form, base asset for that
form, expression portrait, base portrait, then monogram. Failed URLs are remembered
for that component's lifetime to prevent retry loops; another healthy expression
can still display. Reload after repairing a failed asset.

The v0.4 `thinking`, `speaking`, and `listening` prop values remain compatible aliases
for `thoughtful`, `speaking-ready`, and `listening-ready` respectively. No current
view automatically selects speaking/listening-ready or implies audio capability.

## Art still needed

The three SVGs are original code-authored foundation artwork, created without a
cloud generation service or copied third-party art. Finished manhwa-quality
portrait illustrations can replace them through configuration. Separate art is
still needed for affectionate, happy, concerned, speaking-ready, and listening-ready
poses, the coworker outfit, full-body Vanessa, and chibi Vanessa. All future forms
must preserve her adult main identity, silver-white hair, crimson eyes, signature
accessories, and warm confidence. Chibi proportions should be a recognizable small
stylization of that identity.

## Validation

Verified on November 10, 2026:

- **32 frontend unit/component tests passed**, including the original chat,
  memory, workspace, and API transport cases plus 18 avatar/preferences checks.
- **3 browser scenarios passed against the production build**: actual local image
  loading, expression/failure fallback, settings after reload, responsive sizing,
  hidden avatars/panels, and composer availability with all artwork blocked.
  No non-loopback page requests were observed. Browser API responses were synthetic.
- **225 backend regression tests passed; 4 skipped**. Three live Ollama tests were
  not opted into; one test requires Windows symlink privileges. Existing production
  outbound-request/socket traps passed. The existing Starlette/HTTPX deprecation
  warning remains.
- TypeScript checking, Vite production build, and frontend Prettier checks passed.
  Configuration references, hex colors, all eight state keys, bundled asset files,
  self-contained SVG structure, and 36 relative documentation links were checked.

Commands run from the project directory:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task test
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\desktop.ps1 -Task build
.\.venv\Scripts\python.exe -m pytest --basetemp=.tmp/pytest-v05-verified -q
```

The new browser checks are in `desktop/e2e/visual.spec.ts`. They use the existing
Playwright configuration with synthetic read-only API responses, never the user
database. They block and record non-loopback page requests, test actual SVG loading,
image failure and monogram fallback, preview switching, settings after reload,
responsive sizing, and continued composer availability. Set
`VANESSA_VISUAL_BASE_URL` to target a separate loopback preview server if desired.
With the frontend running on port 1420, run only these checks from `desktop/`
using `npm run test:e2e -- e2e/visual.spec.ts` (or the installed local Playwright CLI).
The final verification used a temporary production preview on `127.0.0.1:1421`
while leaving the existing frontend/backend servers running.

Backend regression tests cover existing chat, memory, tools, workspace/API behavior,
and the production local-only request/socket traps. Initial fixture setup was
blocked by sandbox temporary-directory permissions; the suite passed when rerun
outside that sandbox. No inference provider code, cloud SDK, schema migration,
conversation/memory storage path, or runtime dependency was changed.

Screenshots use synthetic data:

- [Companion home](screenshots/v05-companion-home.png)
- [Visual settings](screenshots/v05-visual-settings.png)
- [Mobile visual settings](screenshots/v05-mobile-visual-settings.png)

## Source manifest

Created:

- `config/theme.json`
- `desktop/src/visualIdentity.ts`, `desktop/src/env.d.ts`
- `desktop/src/components/VisualSettings.tsx`
- `desktop/src/assets/avatars/vanessa-{portrait,playful,thoughtful}.svg`
- `desktop/src/test/avatar.test.tsx`, `desktop/e2e/visual.spec.ts`
- `docs/avatar-foundation.md`, `docs/screenshots/v05-*.png`

Modified:

- `config/visual-profile.json`: versioned live frontend profile and eight states.
- `desktop/src/appearance.ts`: normalized, persistent visual preferences and updates.
- `desktop/src/components/{Avatar,Chat,Settings}.tsx`, `desktop/src/App.tsx`:
  avatar rendering, identity integration, and wired settings.
- `desktop/src/{styles,theme}.css`: palette, avatar sizing, portrait cards, and layout.
- `desktop/src/test/management.test.tsx`: extended appearance persistence expectation.
- `README.md`, `docs/{desktop,visual-identity,milestones}.md`: current behavior and roadmap.
- `pyproject.toml`, `backend/vanessa/__init__.py`, `desktop/package{,-lock}.json`,
  `desktop/src-tauri/{Cargo.toml,tauri.conf.json}`: version alignment to `0.5.0`.

Generated frontend build output is under ignored `desktop/dist/`; disposable test
data/results remain under ignored `.tmp/`. Existing inference, memory, and tool
implementations are unchanged.

## Limitations and next milestone

Configuration files are developer-editable build inputs, not a runtime profile
editor. Distinct artwork exists for three of eight states. Full-body/chibi forms
and coworker-specific art are unfilled slots. No automatic message sentiment
inference is used. Native Tauri compilation/installer verification is still pending
native build checkpoint described in [desktop-companion.md](desktop-companion.md).
The prerequisites have since been installed; Windows Application Control currently
blocks Rust build-script execution with error 4551.

Recommended next milestone: **v0.6 — Desktop Companion Mode**, after verifying
the native Windows build. Add original chibi/full-body assets and an optional
floating presence with explicit show/hide, placement, focus/click-through, and
reduced-motion behavior. Reuse this profile/expression system and existing local
backend boundaries.
