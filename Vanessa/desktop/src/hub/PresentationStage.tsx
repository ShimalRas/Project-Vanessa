import type { ComponentType } from 'react';
import type { HudState } from './hudState';

export interface PresentationRendererProps {
  state: HudState;
  label: string;
}

export type PresentationMode = 'core' | 'presence';

export function PresentationStage({
  state,
  label,
  mode = 'core',
  PresenceRenderer,
}: PresentationRendererProps & {
  mode?: PresentationMode;
  PresenceRenderer?: ComponentType<PresentationRendererProps>;
}) {
  return (
    <div
      className="orbit-presentation-slot"
      data-presentation={mode}
      aria-label={`Vanessa ${mode === 'core' ? 'intelligence core' : 'presence'}: ${label}`}
    >
      {mode === 'core' ? (
        <div
          className="orbit-core"
          role="img"
          aria-label={`Vanessa local intelligence core: ${label}`}
          data-state={state}
        >
          <span className="orbit-core-halo" aria-hidden="true" />
          <span className="orbit-core-ring ring-a" aria-hidden="true" />
          <span className="orbit-core-ring ring-b" aria-hidden="true" />
          <span className="orbit-core-ring ring-c" aria-hidden="true" />
          <span className="orbit-core-reactor" aria-hidden="true" />
          <span className="orbit-core-glyph" aria-hidden="true">
            V
          </span>
          <span className="orbit-core-name">VANESSA</span>
          <span className="orbit-core-status">{label}</span>
          <span className="orbit-core-caption">LOCAL INTELLIGENCE</span>
        </div>
      ) : PresenceRenderer ? (
        <PresenceRenderer state={state} label={label} />
      ) : (
        <div className="orbit-presence-unavailable" role="status">
          Live2D presence renderer is not installed.
        </div>
      )}
    </div>
  );
}
