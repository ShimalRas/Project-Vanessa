import { useEffect, useRef, useState } from 'react';
import { resolveAvatarAsset } from '../visualIdentity';
import { avatarManifest } from './manifest';
import type { AnimationSnapshot } from './VanessaAnimationController';
export function CharacterAvatar({
  animation,
  size = 'medium',
  intensity = 'gentle',
  onReact,
  onReturn,
  image = avatarManifest.default_image,
}: {
  animation: AnimationSnapshot;
  size?: 'small' | 'medium' | 'large';
  intensity?: 'gentle' | 'normal';
  onReact?: () => void;
  onReturn?: () => void;
  image?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const single = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(single.current), []);
  const src = resolveAvatarAsset(image);
  return (
    <button
      className={`bc-character bc-size-${size}`}
      aria-label="Interact with Vanessa; double-click to return to the full app"
      data-character={avatarManifest.character_id}
      data-state={animation.state}
      data-motion={animation.motion}
      data-intensity={intensity}
      onClick={(event) => {
        clearTimeout(single.current);
        if (event.detail === 0) onReact?.();
        else if (event.detail === 1) single.current = setTimeout(() => onReact?.(), 240);
      }}
      onDoubleClick={() => {
        clearTimeout(single.current);
        onReturn?.();
      }}
    >
      <span
        className="bc-character-motion"
        key={animation.sequence}
        style={{
          animationDuration: `${avatarManifest.available_animations[animation.motion].duration_ms}ms`,
        }}
      >
        {src && failed !== src ? (
          <img
            width={avatarManifest.frame_size.width}
            height={avatarManifest.frame_size.height}
            src={src}
            alt="Vanessa: long silver-white hair, crimson eyes, black and lavender outfit"
            draggable={false}
            onError={() => setFailed(src)}
          />
        ) : (
          <span
            role="img"
            aria-label="Vanessa character unavailable"
            className="bc-character-fallback"
          >
            V
          </span>
        )}
      </span>
    </button>
  );
}
