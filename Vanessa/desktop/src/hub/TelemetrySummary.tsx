import type { Telemetry } from './models';
export const bytes = (v: number | null | undefined) =>
  v == null ? 'Unavailable' : `${(v / 1024 ** 3).toFixed(1)} GB`;
const percent = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? 'Unavailable' : `${n.toFixed(1)}%`;
export function Meter({
  label,
  value,
  detail,
}: {
  label: string;
  value: number | null | undefined;
  detail?: string;
}) {
  const valid = value != null && Number.isFinite(value);
  return (
    <div className="hub-meter">
      <div>
        <span>{label}</span>
        <strong>{percent(value)}</strong>
      </div>
      <div className="hub-meter-track">
        {valid && (
          <span
            style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
            className={value > 90 ? 'critical' : value > 75 ? 'warning' : ''}
          />
        )}
      </div>
      {detail && <small>{detail}</small>}
    </div>
  );
}
export function TelemetrySummary({ value }: { value: Telemetry | null }) {
  return (
    <>
      <Meter label="CPU" value={value?.cpu_percent} />
      <Meter
        label="Memory"
        value={value?.ram?.percent}
        detail={
          value?.ram
            ? `${bytes(value.ram.used_bytes)} / ${bytes(value.ram.total_bytes)}`
            : undefined
        }
      />
      <Meter
        label="GPU"
        value={value?.gpu.percent}
        detail={value?.gpu.available ? value.gpu.name : value?.gpu.reason}
      />
      {value && (
        <p className="field-help">Sampled {new Date(value.sampled_at).toLocaleTimeString()}</p>
      )}
    </>
  );
}
