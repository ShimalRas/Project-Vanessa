import theme from '../../config/theme.json';
export type ThemeName = 'lavender' | 'rose';
export const themePresets = theme.presets;
export function applyTheme(name: ThemeName, target: Document = document) {
  for (const [key, color] of Object.entries(themePresets[name].colors)) {
    if (/^#[\da-f]{6}([\da-f]{2})?$/i.test(color))
      target.documentElement.style.setProperty(`--${key}`, color);
  }
}
