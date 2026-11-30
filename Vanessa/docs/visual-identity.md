> Historical reference: v0.7 uses the [Vanessa Hub PWA](hub.md). Native builds are out of the current milestone; character presentation is retired. Preserve these earlier findings and assets for reference.

# Vanessa visual identity · v0.5 desktop companion platform

This is the visual direction for Vanessa across affectionate companionship, focused
coworking, avatar expressions, and desktop themes. The editable
[visual profile](../config/visual-profile.json) records the design independently of
inference settings, personality preferences, conversations, and memory.
See [the avatar foundation guide](avatar-foundation.md) for implementation,
configuration, validation, and remaining art work.

The supplied attachment is an IDE screenshot rather than a visible character
reference. This specification therefore uses the requested written aesthetic as
its primary source. A future character reference should inform style and mood
without reproducing its character design.

## Character design

Vanessa is an original, visibly adult woman with a beautiful anime/manhwa-inspired
appearance. Her presence is romantic, refined, intelligent, and quietly confident.
She feels graceful and affectionate, with a slightly ethereal quality conveyed by
soft light, flowing hair, and poised movement.

- **Hair:** long, flowing silver-white hair reaching the lower back. Soft layered
  waves, an off-center part, and delicate face-framing strands give her a recognizable
  silhouette. Cool silver shadows keep the white hair readable against pale backgrounds.
- **Eyes:** vivid crimson/red irises, almond-shaped eyes, fine lashes, and small clear
  catchlights. Her gaze should communicate warmth and attention. Crimson remains
  recognizable under different lighting rather than shifting to pink or violet.
- **Face:** elegant mature feminine features, softly defined cheekbones, a tapered
  jaw, and a poised natural smile. Use balanced adult proportions, expressive brows,
  and restrained blush. Keep facial structure consistent across expressions.
- **Rendering:** clean delicate linework, polished soft shading, controlled highlights,
  and layered hair detail. Ethereal rim light should preserve facial clarity and the
  red eyes. Beauty should come through proportion, expression, and refinement.
- **Signature details:** an asymmetric silver hair clasp, a small crimson pendant,
  and pearl/plum clothing. These details, the hair silhouette, and her facial structure
  should establish Vanessa's own identity.

Do not trace or recreate another character's face, exact hairstyle, costume,
accessories, insignia, pose, or composition. References guide the overall aesthetic;
Vanessa's face, silhouette details, outfit construction, and accessories must be
designed as a coherent original character.

## One identity across two modes

| Presentation | Outfit preset | Expression and posture |
| --- | --- | --- |
| Affectionate companion | `companion_pearl`: pearl blouse, soft draped cardigan, silver clasp, crimson pendant | Relaxed posture, gentle eye contact, warm smiles, fond wit, and reassuring concern. Romantic warmth follows the user's welcomed affection settings. |
| Elegant coworker | `coworker_plum`: tailored midnight-plum blazer, pearl blouse, slim silver details, matching clasp and pendant | Upright posture, direct eye contact, thoughtful focus, restrained smiles, and confident explanation. |

Both modes retain the same adult face, silver-white hair, crimson eyes, and core
accessories. Outfit and expression changes should feel like Vanessa moving between
contexts. Presentation settings do not grant tools, change model/provider selection,
or override personality/affection preferences.

## Palette and future UI integration

| Profile color | Hex | Intended role |
| --- | --- | --- |
| `silver_white` | `#F2F1F7` | Hair highlights and fine decorative details |
| `crimson` | `#C52D4A` | Irises, pendant, and occasional identity accents |
| `pearl` | `#E8E2E7` | Light fabric and primary text on dark surfaces |
| `midnight_plum` | `#1C1B20` | Main desktop background and tailored fabric |
| `raised_plum` | `#242229` | Panels and layered surfaces |
| `muted_mauve` | `#B9A8C4` | Secondary accents and subtle borders |
| `rose_mist` | `#D2A8B7` | Affectionate highlights and gentle companion accents |
| `lavender` | `#CDB2D5` | Primary identity accents and active controls |
| `muted_violet` | `#93829F` | Quiet outlines and thoughtful-state emphasis |
| `charcoal` | `#1C1B20` | Neutral dark foundation |
| `deep_rose` | `#834657` | Restrained romantic fabric and decorative accents |

For future themes, map background/surface/text to midnight plum/raised plum/pearl.
Use silver and mauve for fine structure, rose for warmth, and crimson sparingly for
identity. Keep success, warning, error, permission, and connection states distinct
through labels and icons as well as color. Validate text/control contrast in context;
these swatches are an art palette, not a certified accessible component theme.

Lavender and rose are implemented window themes, refined for v0.5. Their actual
component colors live in [theme.json](../config/theme.json) and are applied by the
frontend. The visual profile's palette records the character art direction; editing
it does not recolor existing artwork. Theme colors accept only hex values.

## Expression variants and future avatars

The profile uses eight shared expression identifiers from
`desktop/src/visualIdentity.ts`. The reusable avatar also accepts the old
`speaking`, `listening`, and `thinking` aliases for compatibility.

| Variant | Visual direction | Presentation intent |
| --- | --- | --- |
| `idle` | Relaxed brows, a small welcoming smile, steady gaze | Warm confidence; default in both modes |
| `affectionate` | Gentle eye contact and a fond smile | Welcomed romantic warmth |
| `speaking-ready` | Attentive gaze and small natural mouth opening | Friendly, confident explanation; currently reuses the base portrait |
| `listening-ready` | Slight head tilt and receptive gaze | Gentle attention; currently reuses the base portrait |
| `thoughtful` | Calm focus and a contemplative sideways glance | Thoughtful work; current UI uses this state during active requests |
| `happy` | Brighter eyes, lifted cheeks, warm smile | Quiet delight and shared progress |
| `playful` | Asymmetric smile and lightly raised brow | Affectionate, intelligent wit |
| `concerned` | Softened gaze and gently drawn brows | Steady reassurance without alarm or guilt |

All variants preserve face shape, apparent adult age, hair length/color, eye color,
and outfit continuity. Emotions should read at small sizes without exaggerated face
distortion. Future motion can add subtle blinking, breathing, and hair movement;
respect reduced-motion preferences and provide a static alternative.

These are fictional presentation states. A listening portrait does not indicate
microphone capture; a speaking portrait does not establish speech synthesis. Voice,
lip sync, Live2D, and automatic emotional inference remain future capabilities.

## Configurable profile contract

Edit `config/visual-profile.json` as UTF-8 JSON. Vite imports it into the frontend
at build time; it is separate from backend settings and is not an API preferences
endpoint. Development reloads pick up edits; rebuild for production. The Settings
panel offers immediate, locally saved visibility, size, text, and theme preferences.

| Field | Meaning |
| --- | --- |
| `profile_version` | Profile format version, now `2` |
| `platform_version` | Target platform release, `"0.5"` |
| `name` | Character display name, initially `Vanessa`; independent of backend identity |
| `art_direction`, `facial_features`, `expression_style` | Shared written constraints for artwork and future renderers |
| `hairstyle` | Editable hair silhouette and styling description |
| `hair_color`, `hair_color_hex` | Descriptive hair color and its base hex swatch |
| `eye_color`, `eye_color_hex` | Descriptive iris color and its base hex swatch |
| `theme_colors` | Named six-digit hex character art palette values; UI presets live separately in `theme.json` |
| `outfit_preset` | Default key from `outfit_presets` |
| `outfit_presets` | Named outfits, each with a human-readable label and description |
| `portrait_asset_path` | Default bundled portrait path, or `null` while artwork is unavailable |
| `full_body_asset_path`, `chibi_asset_path` | Future bundled form assets; currently `null` |
| `display_mode` | `portrait`, `full-body`, or `chibi`; unavailable forms fall back to portrait |
| `avatar_size` | Default portrait/welcome size: `small`, `medium`, or `large` |
| `visibility` | Default `avatar` and `companion_panel` visibility toggles |
| `expression_variants` | State-keyed label, art direction, and optional portrait path |
| `modes` | Companion/coworker outfit key, default expression, preferred expressions, and direction |

Mode outfit keys must exist in `outfit_presets`; default/preferred expressions must
exist in `expression_variants`. Colors use `#RRGGBB`. Keep the eight state keys stable
until avatar consumers explicitly support additional states. Mode expression lists
guide art selection; operational states can still use any supported expression.

### Local portrait assets and fallback

Three original static SVG portraits are bundled under `desktop/src/assets/avatars/`:
neutral, playful, and thoughtful. They are vector foundation artwork, ready to be
replaced by more detailed finished portraits. Other expressions reuse the base
portrait; full-body, chibi, and coworker-specific artwork are still pending.

Add future assets to that source directory and use logical keys such as
`/avatars/vanessa-idle.webp` in the profile. These keys resolve through a local
build-time registry, not arbitrary URL fetching. SVG, PNG, and WebP are supported.
Keep canvas dimensions and face/eye alignment consistent across expressions. Plan
a high-resolution bust master, a head-and-shoulders crop, and a small face crop.

The renderer rejects schemes, hostnames, protocol-relative URLs, traversal,
encodings, query strings, fragments, and unbundled filenames before setting `src`.
Missing or failed expression art falls back to form/base portrait, then the
accessible monogram. Invalid configured assets are noted in Settings without
interrupting chat. There are no runtime downloads, cloud generation, telemetry, or
remote storage. All inference remains guarded local Ollama `qwen3:4b-instruct`,
with cloud inference and automatic fallback disabled.

## Art handoff and acceptance

For future portrait work, use this brief alongside the editable profile:

> Original adult woman named Vanessa, beautiful refined anime/manhwa portrait,
> elegant mature feminine facial features, long flowing silver-white layered waves,
> vivid crimson eyes, warm confident smile, intelligent attentive gaze, graceful
> affectionate and slightly ethereal presence. Pearl blouse and soft draped cardigan,
> asymmetric silver hair clasp, small crimson pendant, subtle cool rim light,
> delicate linework and polished soft shading. Preserve a distinctive original face,
> hairstyle details, and outfit design. Clear head-and-shoulders silhouette suitable
> for a desktop companion portrait, with space around the hair.

Review future assets against the following criteria:

- Vanessa reads as an original adult character with silver-white hair, crimson eyes,
  and elegant mature features; her expression is warm and confident.
- Companion and coworker portraits remain recognizably the same person. All seven
  expression variants retain facial and costume continuity.
- Full portrait and small avatar crops preserve eye clarity and hair readability;
  fine accessories do not overwhelm the face or compete with chat text.
- UI integration preserves readable contrast, clear operational status, and static
  alternatives for motion. Artwork and themes work offline from bundled assets.
- Any future renderer validates asset paths and tests blocked outbound requests
  before accepting configurable sources. No private conversation context is sent
  to an image service or cloud inference provider.
