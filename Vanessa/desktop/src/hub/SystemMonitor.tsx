import type { Telemetry } from './models';
import { bytes, Meter } from './TelemetrySummary';
export function SystemMonitor({
  value,
  error,
  history,
  refresh,
}: {
  value: Telemetry | null;
  error: string;
  history: Telemetry[];
  refresh: () => void;
}) {
  return (
    <section>
      <div className="page-heading">
        <div className="page-intro">
          <span className="eyebrow">SYSTEM MONITOR / LIVE LOCAL METRICS</span>
          <h1>A clear view of your machine.</h1>
          <p>
            Collected on demand. No screen capture, keystroke monitoring, or administrator access.
          </p>
        </div>
        <button className="secondary" onClick={refresh}>
          Refresh telemetry
        </button>
      </div>
      {error && (
        <p role="alert" className="error-banner">
          {error}
        </p>
      )}
      <div className="hub-record-grid">
        <section className="panel">
          <h2>Processor</h2>
          <p>{value?.cpu_model ?? 'Unavailable'}</p>
          <p className="field-help">{value?.logical_cores ?? 'Unknown'} logical cores</p>
          <Meter label="CPU utilization" value={value?.cpu_percent} />
          {value?.cpu_percent == null && (
            <p className="field-help">{value?.cpu_status ?? 'No sample retrieved.'}</p>
          )}
          <Sparkline history={history} />
        </section>
        <section className="panel">
          <h2>Physical memory</h2>
          <Meter label="RAM utilization" value={value?.ram?.percent} />
          <dl className="setting-facts">
            <dt>Used</dt>
            <dd>{bytes(value?.ram?.used_bytes)}</dd>
            <dt>Total</dt>
            <dd>{bytes(value?.ram?.total_bytes)}</dd>
          </dl>
        </section>
        <section className="panel">
          <h2>System storage</h2>
          <Meter label="Storage utilization" value={value?.storage?.percent} />
          <p>
            {bytes(value?.storage?.used_bytes)} / {bytes(value?.storage?.total_bytes)}
          </p>
          <p className="field-help">
            The drive hosting the backend project; no filesystem content is scanned.
          </p>
        </section>
        <section className="panel">
          <h2>Graphics processor</h2>
          <p>{value?.gpu.name ?? value?.gpu.reason ?? 'Unavailable'}</p>
          <Meter label="GPU utilization" value={value?.gpu.percent} />
          <dl className="setting-facts">
            <dt>VRAM used</dt>
            <dd>
              {value?.gpu.vram_used_mib == null
                ? 'Unavailable'
                : `${value.gpu.vram_used_mib.toFixed(0)} MiB`}
            </dd>
            <dt>VRAM total</dt>
            <dd>
              {value?.gpu.vram_total_mib == null
                ? 'Unavailable'
                : `${value.gpu.vram_total_mib.toFixed(0)} MiB`}
            </dd>
            <dt>GPU temperature</dt>
            <dd>
              {value?.gpu.temperature_c == null ? 'Unavailable' : `${value.gpu.temperature_c} °C`}
            </dd>
          </dl>
        </section>
        <section className="panel">
          <h2>Power & uptime</h2>
          <dl className="setting-facts">
            <dt>Uptime</dt>
            <dd>
              {value?.uptime_seconds == null
                ? 'Unavailable'
                : `${Math.floor(value.uptime_seconds / 3600)} h ${Math.floor(value.uptime_seconds / 60) % 60} min`}
            </dd>
            <dt>Battery</dt>
            <dd>{value?.battery ? `${value.battery.percent}%` : 'Unavailable / no battery'}</dd>
            <dt>Power</dt>
            <dd>
              {value?.battery?.plugged_in == null
                ? 'Unavailable'
                : value.battery.plugged_in
                  ? 'AC connected'
                  : 'Battery'}
            </dd>
            <dt>CPU temperature</dt>
            <dd>Unavailable</dd>
          </dl>
          <p className="field-help">{value?.temperature_status}</p>
        </section>
      </div>
      {value && (
        <p className="field-help">
          {value.source}. Collection: {value.collection_ms.toFixed(1)} ms. Last sample:{' '}
          {new Date(value.sampled_at).toLocaleString()}. History is bounded to 30 samples and pauses
          when hidden.
        </p>
      )}
    </section>
  );
}
function Sparkline({ history }: { history: Telemetry[] }) {
  const values = history.map((v) => v.cpu_percent).filter((n): n is number => n != null);
  return values.length > 1 ? (
    <svg
      role="img"
      aria-label="Recent measured CPU utilization"
      className="hub-sparkline"
      viewBox="0 0 300 70"
      preserveAspectRatio="none"
    >
      <polyline
        points={values
          .map((n, i) => `${(i / (values.length - 1)) * 300},${70 - n * 0.7}`)
          .join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
    </svg>
  ) : (
    <p className="field-help">Rolling history appears after two measured samples.</p>
  );
}
