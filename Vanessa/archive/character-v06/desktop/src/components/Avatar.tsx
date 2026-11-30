import { useState } from 'react';
import { useAppearance } from '../appearance';
import { avatarCandidates, configuredDisplayMode, visualProfile } from '../visualIdentity';
import type { AvatarDisplayMode, AvatarExpression, VisualProfile } from '../visualIdentity';

// Keep v0.4 call sites compatible while adopting the shared v0.5 vocabulary.
export type AvatarState = AvatarExpression | 'speaking' | 'listening' | 'thinking';
const aliases = {
  speaking: 'speaking-ready',
  listening: 'listening-ready',
  thinking: 'thoughtful',
} as const;

export function Avatar({
  state = 'idle',
  size = 'small',
  mode = configuredDisplayMode(),
  preview = false,
  profile = visualProfile,
}: {
  state?: AvatarState;
  size?: 'small' | 'large' | 'portrait';
  // Full-body/chibi are asset forms, not floating windows. No animation/voice API.
  mode?: AvatarDisplayMode;
  preview?: boolean;
  profile?: VisualProfile;
}) {
  const appearance = useAppearance();
  const [failed, setFailed] = useState<Set<string>>(() => new Set());
  const expression =
    state in aliases ? aliases[state as keyof typeof aliases] : (state as AvatarExpression);
  const candidates = avatarCandidates(profile, expression, mode);
  const source = candidates.find((path) => !failed.has(path));
  if (!preview && !appearance.avatarVisible) return null;
  return (
    <div
      className={`avatar avatar-${size} avatar-${expression} avatar-size-${appearance.avatarSize}`}
      role="img"
      aria-label={`${profile.name} avatar, ${state} presentation`}
      data-expression={expression}
      data-display-mode={mode}
      data-fallback={source ? 'false' : 'monogram'}
    >
      {source ? (
        <img
          className="avatar-art"
          key={source}
          src={source}
          alt=""
          aria-hidden="true"
          draggable={false}
          onError={() => setFailed((previous) => new Set(previous).add(source))}
        />
      ) : (
        <span className="avatar-letter" aria-hidden="true">
          {profile.name.trim().charAt(0) || 'V'}
          <span>✧</span>
        </span>
      )}
    </div>
  );
}
