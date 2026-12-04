import { useEffect, useState } from 'react';
import { applyTheme } from './theme';
import type { ThemeName } from './theme';
export interface Appearance {
  theme: ThemeName;
  textSize: 'comfortable' | 'large';
  quality: 'high' | 'balanced' | 'low';
  reducedMotion: boolean;
  particles: boolean;
  particleDensity: 'low' | 'balanced' | 'high';
  animationIntensity: 'subtle' | 'normal' | 'high';
  avatarVisible: boolean;
  holographicIntensity: number;
  hudEffects: boolean;
  performanceDiagnostics: boolean;
  telemetryInterval: 5 | 10 | 30 | 60;
}
export const defaultAppearance: Appearance = {
  theme: 'lavender',
  textSize: 'comfortable',
  quality: 'balanced',
  reducedMotion: false,
  particles: true,
  particleDensity: 'balanced',
  animationIntensity: 'subtle',
  avatarVisible: true,
  holographicIntensity: 0.72,
  hudEffects: true,
  performanceDiagnostics: false,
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
    quality: s.quality === 'high' || s.quality === 'low' ? s.quality : 'balanced',
    reducedMotion: s.reducedMotion === true,
    particles: typeof s.particles === 'boolean' ? s.particles : defaultAppearance.particles,
    particleDensity:
      s.particleDensity === 'high' || s.particleDensity === 'low' ? s.particleDensity : 'balanced',
    animationIntensity:
      s.animationIntensity === 'high' || s.animationIntensity === 'normal'
        ? s.animationIntensity
        : 'subtle',
    avatarVisible:
      typeof s.avatarVisible === 'boolean' ? s.avatarVisible : defaultAppearance.avatarVisible,
    holographicIntensity:
      typeof s.holographicIntensity === 'number' && Number.isFinite(s.holographicIntensity)
        ? Math.min(1.2, Math.max(0.3, s.holographicIntensity))
        : defaultAppearance.holographicIntensity,
    hudEffects: typeof s.hudEffects === 'boolean' ? s.hudEffects : defaultAppearance.hudEffects,
    performanceDiagnostics: s.performanceDiagnostics === true,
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
  d.dataset.particleDensity = value.particleDensity;
  d.dataset.avatarVisible = String(value.avatarVisible);
  d.dataset.hudEffects = String(value.hudEffects);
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
