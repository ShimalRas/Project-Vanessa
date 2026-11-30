import { memo, useId } from 'react';
import type { CoreState } from './neuralState';
import { coreLabels } from './neuralState';
export const NeuralCore = memo(function NeuralCore({
  state = 'standby',
  size = 'large',
  label,
  decorative = false,
}: {
  state?: CoreState;
  size?: 'tiny' | 'small' | 'large';
  label?: string;
  decorative?: boolean;
}) {
  const id = useId().replaceAll(':', '');
  return (
    <div
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : `Vanessa neural core: ${label ?? coreLabels[state]}`}
      className={`neural-core nc-${size}`}
      data-state={state}
    >
      <svg viewBox="0 0 320 320" fill="none" aria-hidden="true">
        <defs>
          <radialGradient id={id}>
            <stop stopColor="currentColor" stopOpacity=".25" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="160" cy="160" r="145" fill={`url(#${id})`} />
        <g className="nc-calibration">
          {Array.from({ length: 60 }, (_, i) => (
            <path
              key={i}
              d={i % 5 === 0 ? 'M160 12v11' : 'M160 15v5'}
              stroke="currentColor"
              strokeOpacity={i % 5 === 0 ? '.8' : '.25'}
              transform={`rotate(${i * 6} 160 160)`}
            />
          ))}
        </g>
        <circle
          className="nc-orbit"
          cx="160"
          cy="160"
          r="129"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="115 14 10 14 70 24"
        />
        <circle
          className="nc-counter"
          cx="160"
          cy="160"
          r="117"
          stroke="currentColor"
          strokeWidth="3"
          strokeDasharray="70 25 2 25"
          opacity=".6"
        />
        <circle cx="160" cy="160" r="102" stroke="currentColor" opacity=".18" />
        <g className="nc-wave">
          {Array.from({ length: 24 }, (_, i) => (
            <path
              key={i}
              d={`M160 ${61 + (i % 3) * 4}v${8 + (i % 4) * 3}`}
              stroke="currentColor"
              strokeWidth="2"
              transform={`rotate(${i * 15} 160 160)`}
            />
          ))}
        </g>
        <circle
          className="nc-pulse"
          cx="160"
          cy="160"
          r="77"
          fill={`url(#${id})`}
          stroke="currentColor"
          strokeOpacity=".4"
        />
        <circle cx="160" cy="160" r="64" stroke="currentColor" opacity=".3" />
        <path
          d="m129 137 31 54 31-54m-47 0 16 28 16-28"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="square"
        />
        <g className="nc-particles">
          {[25, 80, 155, 218, 280].map((a) => (
            <circle
              key={a}
              cx={160 + 137 * Math.cos((a * Math.PI) / 180)}
              cy={160 + 137 * Math.sin((a * Math.PI) / 180)}
              r="2"
              fill="currentColor"
            />
          ))}
        </g>
      </svg>
    </div>
  );
});
