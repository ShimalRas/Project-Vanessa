export interface CompanionPreferences {
  enabled: boolean;
  windowMode: 'pip' | 'in-page';
  avatarMode: 'chibi';
  size: 'small' | 'medium' | 'large';
  idleAnimation: boolean;
  intensity: 'gentle' | 'normal';
  clickReactions: boolean;
  bubbles: 'off' | 'quiet' | 'normal';
  reducedMotion: boolean;
}
export const defaultCompanionPreferences: CompanionPreferences = {
  enabled: true,
  windowMode: 'pip',
  avatarMode: 'chibi',
  size: 'medium',
  idleAnimation: true,
  intensity: 'gentle',
  clickReactions: true,
  bubbles: 'quiet',
  reducedMotion: false,
};
export function normalizeCompanionPreferences(value: unknown): CompanionPreferences {
  const v = value && typeof value === 'object' ? (value as Partial<CompanionPreferences>) : {};
  const bool = (key: 'enabled' | 'idleAnimation' | 'clickReactions' | 'reducedMotion') =>
    typeof v[key] === 'boolean' ? v[key]! : defaultCompanionPreferences[key];
  return {
    enabled: bool('enabled'),
    windowMode: v.windowMode === 'in-page' ? 'in-page' : 'pip',
    avatarMode: 'chibi',
    size: v.size === 'small' || v.size === 'large' ? v.size : 'medium',
    idleAnimation: bool('idleAnimation'),
    intensity: v.intensity === 'normal' ? 'normal' : 'gentle',
    clickReactions: bool('clickReactions'),
    bubbles: v.bubbles === 'off' || v.bubbles === 'normal' ? v.bubbles : 'quiet',
    reducedMotion: bool('reducedMotion'),
  };
}
