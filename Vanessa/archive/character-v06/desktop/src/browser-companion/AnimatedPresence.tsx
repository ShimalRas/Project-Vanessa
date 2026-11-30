import { useEffect, useRef } from 'react';
import { useAppearance } from '../appearance';
import { CharacterAvatar } from './CharacterAvatar';
import { useAnimation } from './useAnimation';
import './character.css';
export function AnimatedPresence({ active = false }: { active?: boolean }) {
  const { companion: preferences } = useAppearance();
  const { controller, animation } = useAnimation(preferences);
  const last = useRef(-Infinity);
  useEffect(() => controller?.setContext(active ? 'thinking' : 'idle'), [controller, active]);
  return (
    <div style={{ height: 270 }}>
      <CharacterAvatar
        animation={animation}
        size={preferences.size}
        intensity={preferences.intensity}
        onReact={() => {
          if (!preferences.clickReactions || Date.now() - last.current < 2500) return;
          last.current = Date.now();
          controller?.request('happy', 'interaction');
        }}
      />
    </div>
  );
}
