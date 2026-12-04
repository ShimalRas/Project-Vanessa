import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import vanessaHologram from '../assets/avatars/vanessa-hologram.svg';
import { useAppearance } from '../appearance';
import { hologramStateLabels } from './hologramState';
import type { HologramState } from './hologramState';

type HologramProps = { state: HologramState; modelUrl?: string };

export function HologramFigure(props: HologramProps) {
  const appearance = useAppearance();
  const [Renderer, setRenderer] = useState<ComponentType<HologramProps> | null>(null);
  const [issue, setIssue] = useState('');
  const stateDescription =
    props.state === 'listening'
      ? 'Text input is focused; microphone access is not active.'
      : hologramStateLabels[props.state];

  useEffect(() => {
    let cancelled = false;
    void import('./HologramWebGL')
      .then(({ HologramWebGL }) => {
        if (!cancelled) setRenderer(() => HologramWebGL);
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setIssue(
            cause instanceof Error
              ? `The 3D renderer could not be loaded: ${cause.message}`
              : 'The 3D renderer could not be loaded; showing the local hologram artwork.',
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (Renderer) return <Renderer {...props} />;

  return (
    <figure
      className="hub-hologram"
      data-state={props.state}
      data-renderer={issue ? 'error' : 'starting'}
      data-avatar-visible={appearance.avatarVisible}
      data-hud-effects={appearance.hudEffects}
      role={appearance.avatarVisible ? 'img' : undefined}
      aria-hidden={!appearance.avatarVisible || undefined}
      aria-label={
        appearance.avatarVisible
          ? `Vanessa, a three-dimensional holographic feminine AI projection. ${stateDescription}.`
          : undefined
      }
    >
      <img className="hub-hologram-art hub-hud-animation" src={vanessaHologram} alt="" />
      {appearance.hudEffects && (
        <div className="hub-hologram-effects" aria-hidden="true">
          <span className="hub-hologram-scanlines" />
          <span className="hub-hologram-scanbeam hub-hud-animation" />
          <span className="hub-hologram-particle particle-one hub-hud-animation" />
          <span className="hub-hologram-particle particle-two hub-hud-animation" />
          <span className="hub-hologram-particle particle-three hub-hud-animation" />
        </div>
      )}
      {issue && (
        <figcaption className="hub-hologram-note" role="status">
          {issue}
        </figcaption>
      )}
    </figure>
  );
}
