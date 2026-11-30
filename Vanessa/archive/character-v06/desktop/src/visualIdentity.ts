import profile from '../../config/visual-profile.json';
import theme from '../../config/theme.json';

export const expressionStates = [
  'idle',
  'affectionate',
  'playful',
  'thoughtful',
  'happy',
  'concerned',
  'speaking-ready',
  'listening-ready',
] as const;
export type AvatarExpression = (typeof expressionStates)[number];
export type AvatarDisplayMode = 'portrait' | 'full-body' | 'chibi';
export type AvatarSizePreference = 'small' | 'medium' | 'large';
export type ThemeName = keyof typeof theme.presets;

export interface ExpressionVariant {
  label: string;
  direction: string;
  portrait_asset_path: string | null;
  // Future forms share the same expression vocabulary and character identity.
  full_body_asset_path?: string | null;
  chibi_asset_path?: string | null;
}

export interface VisualProfile {
  name: string;
  hairstyle: string;
  hair_color: string;
  eye_color: string;
  art_direction: string;
  outfit_preset: string;
  portrait_asset_path: string | null;
  full_body_asset_path: string | null;
  chibi_asset_path: string | null;
  display_mode: string;
  avatar_size: string;
  visibility: { avatar: boolean; companion_panel: boolean };
  theme_colors: Record<string, string>;
  expression_variants: Record<AvatarExpression, ExpressionVariant>;
}

// Build-time local configuration only. It is never merged into a model prompt.
export const visualProfile: VisualProfile = profile;
export const themePresets = theme.presets;
export const defaultTheme: ThemeName = theme.default_theme === 'rose' ? 'rose' : 'lavender';

const bundledAssets = import.meta.glob<string>('./assets/avatars/*.{svg,png,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
});
const assetRegistry = new Map(
  Object.entries(bundledAssets).map(([path, url]) => [
    `/avatars/${path.slice(path.lastIndexOf('/') + 1)}`,
    url,
  ]),
);

export function resolveAvatarAsset(path: unknown): string | null {
  // Never assign arbitrary config values to src. Only exact bundled filenames
  // can resolve; URLs, traversal, query strings, encodings, and unknown files fail.
  if (typeof path !== 'string' || !/^\/avatars\/[a-zA-Z0-9_-]+\.(svg|png|webp)$/.test(path))
    return null;
  return assetRegistry.get(path) ?? null;
}

export function avatarCandidates(
  identity: VisualProfile,
  expression: AvatarExpression,
  mode: AvatarDisplayMode,
): string[] {
  const variant = identity.expression_variants[expression];
  const field =
    mode === 'chibi'
      ? 'chibi_asset_path'
      : mode === 'full-body'
        ? 'full_body_asset_path'
        : 'portrait_asset_path';
  const paths = [
    variant?.[field],
    identity[field],
    variant?.portrait_asset_path,
    identity.portrait_asset_path,
  ];
  return [
    ...new Set(paths.map(resolveAvatarAsset).filter((path): path is string => path !== null)),
  ];
}

export function configuredDisplayMode(): AvatarDisplayMode {
  return visualProfile.display_mode === 'chibi' || visualProfile.display_mode === 'full-body'
    ? visualProfile.display_mode
    : 'portrait';
}

export function applyTheme(name: ThemeName, target: Document = document) {
  for (const [key, value] of Object.entries(themePresets[name].colors)) {
    // CSS values are colors only; a bad edit cannot inject a remote url().
    if (/^#[\da-f]{6}([\da-f]{2})?$/i.test(value))
      target.documentElement.style.setProperty(`--${key}`, value);
    else target.documentElement.style.removeProperty(`--${key}`);
  }
}

export const visualConfigWarnings = [
  ...[
    visualProfile.portrait_asset_path,
    visualProfile.full_body_asset_path,
    visualProfile.chibi_asset_path,
    ...Object.values(visualProfile.expression_variants).flatMap((variant) => [
      variant.portrait_asset_path,
      variant.full_body_asset_path,
      variant.chibi_asset_path,
    ]),
  ]
    .filter((path) => path != null && resolveAvatarAsset(path) === null)
    .map(() => 'An avatar asset is invalid or is not bundled. A local fallback will be used.'),
  ...Object.values(themePresets)
    .flatMap((preset) => Object.values(preset.colors))
    .filter((color) => !/^#[\da-f]{6}([\da-f]{2})?$/i.test(color))
    .map(() => 'A theme color is invalid. The built-in color will be used.'),
];
