import raw from '../assets/vanessa/character/avatar-manifest.json';
import { resolveAvatarAsset } from '../visualIdentity';
export const characterStates = [
  'idle',
  'blink',
  'look_left',
  'look_right',
  'happy',
  'affectionate',
  'playful',
  'pout',
  'thoughtful',
  'concerned',
  'wave',
  'thinking',
  'chat_open',
  'notification',
] as const;
export type CharacterState = (typeof characterStates)[number];
export type Motion = 'still' | 'breathe' | 'tilt_left' | 'tilt_right' | 'bounce';
export const avatarManifest = raw;
export function validateAvatarManifest(value: unknown): string[] {
  const v = value as typeof raw | null;
  if (!v || v.character_id !== 'vanessa' || v.avatar_mode !== 'static-master')
    return ['Unsupported character manifest.'];
  const errors: string[] = [];
  if (!resolveAvatarAsset(v.default_image))
    errors.push('Canonical character image is missing or not bundled.');
  if (!Array.isArray(v.asset_paths) || v.asset_paths.some((p) => !resolveAvatarAsset(p)))
    errors.push('Character assets must exist in the local registry.');
  if (!v.frame_size || v.frame_size.width !== 200 || v.frame_size.height !== 270)
    errors.push('Character registration must remain 200 by 270.');
  for (const state of characterStates) {
    const motion = v.fallback_states?.[state];
    const animation = v.available_animations?.[motion as keyof typeof v.available_animations];
    if (
      !animation ||
      !Number.isFinite(animation.duration_ms) ||
      animation.duration_ms < 0 ||
      typeof animation.loop !== 'boolean'
    )
      errors.push(`Missing animation fallback: ${state}.`);
  }
  return errors;
}
export const characterWarnings = validateAvatarManifest(raw);
export function motionFor(state: CharacterState): Motion {
  return characterWarnings.length ? 'still' : (raw.fallback_states[state] as Motion);
}
