import { useEffect, useState, useSyncExternalStore } from 'react';
import { VanessaAnimationController } from './VanessaAnimationController';
import type { AnimationSnapshot } from './VanessaAnimationController';
import type { CompanionPreferences } from './preferences';
const still: AnimationSnapshot = { state: 'idle', motion: 'still', sequence: 0 };
const subscribeNothing = () => () => {};
const readStill = () => still;
export function useAnimation(preferences: CompanionPreferences, owner: Document = document) {
  const [controller, setController] = useState<VanessaAnimationController | null>(null);
  const [systemReduced, setSystemReduced] = useState(false);
  useEffect(() => {
    const media = owner.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
    const changed = () => setSystemReduced(media?.matches ?? false);
    changed();
    media?.addEventListener('change', changed);
    return () => media?.removeEventListener('change', changed);
  }, [owner]);
  useEffect(() => {
    const next = new VanessaAnimationController();
    setController(next);
    const visibility = () => next.pause(owner.visibilityState === 'hidden');
    owner.addEventListener('visibilitychange', visibility);
    visibility();
    return () => {
      owner.removeEventListener('visibilitychange', visibility);
      next.dispose();
    };
  }, [owner]);
  useEffect(
    () =>
      controller?.configure({
        idleAnimation: preferences.idleAnimation,
        reducedMotion: preferences.reducedMotion || systemReduced,
      }),
    [controller, preferences.idleAnimation, preferences.reducedMotion, systemReduced],
  );
  const animation = useSyncExternalStore(
    controller?.subscribe ?? subscribeNothing,
    controller?.getSnapshot ?? readStill,
  );
  return { controller, animation, reducedMotion: preferences.reducedMotion || systemReduced };
}
