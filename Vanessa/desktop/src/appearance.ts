import { useEffect, useState } from 'react';
import { applyTheme } from './theme';
import type { ThemeName } from './theme';
export interface Appearance {
  theme: ThemeName;
  textSize: 'comfortable' | 'large';
  quality: 'balanced' | 'low';
  reducedMotion: boolean;
  particles: boolean;
  animationIntensity: 'subtle' | 'normal';
  telemetryInterval: 5 | 10 | 30 | 60;
}
export const defaultAppearance: Appearance = {
  theme: 'lavender',
  textSize: 'comfortable',
  quality: 'balanced',
  reducedMotion: false,
  particles: false,
  animationIntensity: 'subtle',
  telemetryInterval: 10,
};
const storageKey = 'vanessa-appearance',
  changeEvent = 'vanessa-appearance-change';
let volatile: Appearance | null = null;
export function normalizeAppearance(value: unknown): Appearance {
  const s = value && typeof value === 'object' ? (value as Partial<Appearance>) : {};
  return {
    theme: s.theme === 'rose' ? 'rose' : 'lavender',
    textSize: s.textSize === 'large' ? 'large' : 'comfortable',
    quality: s.quality === 'low' ? 'low' : 'balanced',
    reducedMotion: s.reducedMotion === true,
    particles: s.particles === true,
    animationIntensity: s.animationIntensity === 'normal' ? 'normal' : 'subtle',
    telemetryInterval: [5, 10, 30, 60].includes(Number(s.telemetryInterval))
      ? (Number(s.telemetryInterval) as Appearance['telemetryInterval'])
      : 10,
  };
}
export function readAppearance(): Appearance {
  if (volatile) return { ...volatile };
  try {
    return normalizeAppearance(JSON.parse(localStorage.getItem(storageKey) ?? '{}'));
  } catch {
    return { ...defaultAppearance };
  }
}
export function applyAppearance(value: Appearance, target: Document = document) {
  const d = target.documentElement;
  d.dataset.theme = value.theme;
  d.dataset.textSize = value.textSize;
  d.dataset.quality = value.quality;
  d.dataset.reducedMotion = String(value.reducedMotion);
  d.dataset.particles = String(value.particles);
  d.dataset.intensity = value.animationIntensity;
  applyTheme(value.theme, target);
}
export function saveAppearance(value: Appearance) {
  const safe = normalizeAppearance(value);
  applyAppearance(safe);
  window.dispatchEvent(new CustomEvent(changeEvent, { detail: safe }));
  try {
    localStorage.setItem(storageKey, JSON.stringify(safe));
    volatile = null;
  } catch (e) {
    volatile = safe;
    throw e;
  }
}
export function useAppearance() {
  const [value, set] = useState(readAppearance);
  useEffect(() => {
    const changed = (event: Event) => set(normalizeAppearance((event as CustomEvent).detail));
    const stored = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) {
        volatile = null;
        const next = readAppearance();
        applyAppearance(next);
        set(next);
      }
    };
    window.addEventListener(changeEvent, changed);
    window.addEventListener('storage', stored);
    return () => {
      window.removeEventListener(changeEvent, changed);
      window.removeEventListener('storage', stored);
    };
  }, []);
  return value;
}
