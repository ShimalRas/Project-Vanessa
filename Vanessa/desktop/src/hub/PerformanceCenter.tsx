import { useEffect, useState } from 'react';
import type { Api } from '../api';
import type { Telemetry } from './models';
import { useApiData } from './useApiData';
import { HubAppearanceSettings } from './HubAppearanceSettings';
import { useAppearance } from '../appearance';
interface Measurement {
  id: string;
  model: string;
  context_length: number | null;
  profile: string | null;
  output_tokens: number;
  ttft_ms: number | null;
  wall_ms: number | null;
  duration_ms: number;
  tokens_per_second: number | null;
  load_ms: number | null;
  created_at: string;
  context_budget: Record<string, number | string> | null;
}
interface Status {
  model: string;
  ollama_version: string | null;
  error: string | null;
  profile: string;
  preferred_profile: string;
  configured_context: number;
  keep_alive_seconds: number;
  profiles: Record<string, number>;
  resident: {
    footprint_bytes: number | null;
    vram_bytes: number | null;
    cpu_allocation_percent: number | null;
    gpu_allocation_percent: number | null;
    context_length: number | null;
    expires_at: string | null;
  } | null;
  loaded_model_count: number | null;
  active_request: boolean;
  model_operation: string | null;
  telemetry: Telemetry & {
    backend_process: { working_set_bytes: number; private_bytes: number } | null;
  };
  recent_inference: Measurement[];
  last_request_ms: number | null;
  last_request_status: string | null;
  application_concurrency: number;
  server_settings_source: string;
}
const duration = (n: number | null | undefined) =>
  n == null ? 'Unavailable' : `${n.toFixed(0)} ms`;
const memory = (n: number | null | undefined) =>
  n == null ? 'Unavailable' : `${(n / 1e9).toFixed(2)} GB`;
const percent = (n: number | null | undefined) => (n == null ? 'Unavailable' : `${n.toFixed(1)}%`);
export function PerformanceCenter({
  api,
  active,
  onChanged,
}: {
  api: Api;
  active: boolean;
  onChanged: () => void;
}) {
  const appearance = useAppearance();
  const interval =
    Math.max(appearance.quality === 'low' ? 30 : 5, appearance.telemetryInterval) * 1000;
  const result = useApiData<Status>(api, '/hub/performance', { interval });
  const value = result.value;
  const [profile, setProfile] = useState('balanced'),
    [keepAlive, setKeepAlive] = useState(300),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  useEffect(() => {
    if (value && !dirty) {
      setProfile(value.profile === 'custom' ? value.preferred_profile : value.profile);
      setKeepAlive(value.keep_alive_seconds);
    }
  }, [value?.profile, value?.keep_alive_seconds, dirty]);
  const blocked = active || !!busy || !!value?.active_request || !!value?.model_operation;
  async function save() {
    setBusy('saving');
    setError('');
    setNotice('');
    try {
      await api.send('/hub/performance/preferences', 'PUT', {
        profile,
        keep_alive_seconds: keepAlive,
      });
      setDirty(false);
      result.refresh();
      onChanged();
      setNotice(
        'Saved locally. Next inference or Load model uses this context. Resident context is shown separately.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed.');
    } finally {
      setBusy('');
    }
  }
  async function residency(action: 'load' | 'unload') {
    setBusy(action);
    setError('');
    setNotice('');
    try {
      await api.send(`/hub/performance/${action}`, 'POST', undefined, 180000);
      result.refresh();
      setNotice(
        action === 'load'
          ? 'Local model load completed; refreshing reported placement.'
          : 'Unload requested; refreshing reported residency.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Model operation failed.');
      result.refresh();
    } finally {
      setBusy('');
    }
  }
  const last = value?.recent_inference[0];
  return (
    <section aria-label="Performance Center">
      <div className="page-heading">
        <div className="page-intro">
          <span className="eyebrow">PERFORMANCE / LOCAL GPU INTELLIGENCE</span>
          <h1>Performance Center</h1>
          <p>Keep Vanessa capable, with room for the rest of your machine.</p>
        </div>
        <button className="secondary" onClick={result.refresh}>
          Refresh performance
        </button>
      </div>
      {(error || result.error || value?.error) && (
        <p role="alert" className="error-banner">
          {error || result.error || value?.error}
        </p>
      )}
      {notice && (
        <p role="status" className="success-banner">
          {notice}
        </p>
      )}
      <div className="hub-record-grid">
        <section className="panel">
          <h2>Inference profile</h2>
          <label className="select-row">
            Performance profile
            <select
              aria-label="Performance profile"
              value={profile}
              disabled={blocked}
              onChange={(e) => {
                setProfile(e.target.value);
                setDirty(true);
              }}
            >
              {Object.entries(
                value?.profiles ?? { eco: 4096, balanced: 8192, advanced: 12288, extended: 16384 },
              ).map(([name, context]) => (
                <option key={name} value={name}>
                  {name[0].toUpperCase() + name.slice(1)} · {context.toLocaleString()} tokens
                </option>
              ))}
            </select>
          </label>
          <label className="select-row">
            Model keep-alive (seconds)
            <input
              aria-label="Model keep-alive seconds"
              type="number"
              min={0}
              max={86400}
              step={1}
              value={keepAlive}
              disabled={blocked}
              onChange={(e) => {
                setKeepAlive(Number(e.target.value));
                setDirty(true);
              }}
            />
          </label>
          <p className="field-help">
            0 releases the model after each response. 300 = five minutes; up to 24 hours. This is
            sent to Ollama on each request.
          </p>
          <button
            className="primary"
            disabled={
              blocked ||
              !dirty ||
              !Number.isInteger(keepAlive) ||
              keepAlive < 0 ||
              keepAlive > 86400
            }
            onClick={() => void save()}
          >
            Save performance profile
          </button>
          <dl className="setting-facts">
            <dt>Configured context</dt>
            <dd>{value?.configured_context ?? 'Unavailable'}</dd>
            <dt>Effective profile</dt>
            <dd>{value?.profile ?? 'Unavailable'}</dd>
            <dt>Provider</dt>
            <dd>Local Ollama {value?.ollama_version ?? 'version unavailable'}</dd>
            <dt>Application concurrency</dt>
            <dd>{value?.application_concurrency ?? 'Unavailable'}</dd>
          </dl>
          <p className="field-help">
            Environment overrides take precedence after restart. Profile changes never delete
            conversations or memories.
          </p>
        </section>
        <section className="panel">
          <h2>Model residency & placement</h2>
          <p>
            <code>{value?.model ?? 'Not retrieved'}</code>
          </p>
          <dl className="setting-facts">
            <dt>Residency</dt>
            <dd>
              {!value
                ? 'Not retrieved'
                : value.error
                  ? 'Unavailable'
                  : value.resident
                    ? 'Loaded'
                    : 'Not loaded'}
            </dd>
            <dt>Resident context</dt>
            <dd>{value?.resident?.context_length ?? 'Unavailable'}</dd>
            <dt>Loaded footprint</dt>
            <dd>{memory(value?.resident?.footprint_bytes)}</dd>
            <dt>Model in VRAM</dt>
            <dd>{memory(value?.resident?.vram_bytes)}</dd>
            <dt>CPU / GPU allocation</dt>
            <dd>
              {percent(value?.resident?.cpu_allocation_percent)} /{' '}
              {percent(value?.resident?.gpu_allocation_percent)}
            </dd>
            <dt>Loaded models</dt>
            <dd>{value?.loaded_model_count ?? 'Unavailable'}</dd>
            <dt>Ollama expiry</dt>
            <dd>
              {value?.resident?.expires_at
                ? new Date(value.resident.expires_at).toLocaleTimeString()
                : 'Unavailable'}
            </dd>
          </dl>
          {value?.resident?.context_length !== value?.configured_context && value?.resident && (
            <p className="notice-banner">
              Resident context differs from your selected profile. Load model or send the next
              request to apply it.
            </p>
          )}
          <div className="button-row">
            <button
              className="primary"
              disabled={blocked || dirty}
              onClick={() => void residency('load')}
            >
              Load model
            </button>
            <button
              className="secondary"
              disabled={blocked || !value?.resident}
              onClick={() => void residency('unload')}
            >
              Unload model
            </button>
          </div>
          {(busy || value?.model_operation) && (
            <p role="status">{busy || value?.model_operation} local model operation…</p>
          )}
          <p className="field-help">
            Allocation is calculated from Ollama's reported model size and VRAM size. It is not GPU
            utilization. These controls never download models or restart an existing Ollama service.
          </p>
        </section>
        <section className="panel">
          <h2>Actual resource readings</h2>
          <dl className="setting-facts">
            <dt>GPU</dt>
            <dd>{value?.telemetry.gpu.name ?? value?.telemetry.gpu.reason ?? 'Unavailable'}</dd>
            <dt>Dedicated VRAM, device-wide</dt>
            <dd>
              {value?.telemetry.gpu.vram_used_mib == null
                ? 'Unavailable'
                : `${value.telemetry.gpu.vram_used_mib} / ${value.telemetry.gpu.vram_total_mib ?? '?'} MiB`}
            </dd>
            <dt>System RAM used</dt>
            <dd>
              {memory(value?.telemetry.ram?.used_bytes)} /{' '}
              {memory(value?.telemetry.ram?.total_bytes)}
            </dd>
            <dt>Backend working set</dt>
            <dd>{memory(value?.telemetry.backend_process?.working_set_bytes)}</dd>
            <dt>Backend private bytes</dt>
            <dd>{memory(value?.telemetry.backend_process?.private_bytes)}</dd>
          </dl>
          <p className="field-help">
            Device-wide readings include Windows, other applications, and Ollama. Backend memory
            excludes the browser and model runner.
          </p>
        </section>
        <section className="panel">
          <h2>Measured inference</h2>
          <dl className="setting-facts">
            <dt>
              Latest app request
              {value?.last_request_status ? ` (${value.last_request_status})` : ''}
            </dt>
            <dd>{duration(value?.last_request_ms)}</dd>
            <dt>Model time to first token</dt>
            <dd>{duration(last?.ttft_ms)}</dd>
            <dt>Latest inference wall time</dt>
            <dd>{duration(last?.wall_ms)}</dd>
            <dt>Model loading time</dt>
            <dd>{duration(last?.load_ms)}</dd>
            <dt>Generation speed</dt>
            <dd>
              {last?.tokens_per_second == null
                ? 'Unavailable'
                : `${last.tokens_per_second.toFixed(1)} tokens/s`}
            </dd>
            <dt>Output tokens</dt>
            <dd>{last?.output_tokens || 'Unavailable'}</dd>
          </dl>
          <p className="field-help">
            The latest app request may be cancelled and can differ from the last completed model
            call below. TTFT is measured from provider preflight to first streamed model
            content/tool token, before browser delivery. Older/nonstreamed records may have no TTFT.
          </p>
        </section>
      </div>
      <section className="panel">
        <h2>Recent inference performance</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Model / context</th>
                <th>First token</th>
                <th>Wall time</th>
                <th>Tokens/s</th>
                <th>Output</th>
              </tr>
            </thead>
            <tbody>
              {value?.recent_inference.map((row) => (
                <tr key={row.id}>
                  <td>{new Date(row.created_at).toLocaleTimeString()}</td>
                  <td>
                    {row.model}
                    <br />
                    {row.context_length ?? 'Legacy context unavailable'}
                  </td>
                  <td>{duration(row.ttft_ms)}</td>
                  <td>{duration(row.wall_ms)}</td>
                  <td>{row.tokens_per_second?.toFixed(1) ?? 'Unavailable'}</td>
                  <td>{row.output_tokens || 'Unavailable'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!value?.recent_inference.length && <p>No completed inference measurements yet.</p>}
        <p className="field-help">
          Up to 20 recent calls shown; 100 retained. Multi-tool requests may contain several calls.
          No prompt or response content is stored in performance history.
        </p>
        {last?.context_budget && (
          <details>
            <summary>Last context budget · estimates</summary>
            <dl className="setting-facts">
              {Object.entries(last.context_budget).map(([key, v]) => (
                <div key={key} style={{ display: 'contents' }}>
                  <dt>{key.replaceAll('_', ' ')}</dt>
                  <dd>{String(v)}</dd>
                </div>
              ))}
            </dl>
          </details>
        )}
      </section>
      <div className="hub-record-grid">
        <HubAppearanceSettings />
        <section className="panel">
          <h2>GPU optimization policy</h2>
          <p>{value?.server_settings_source}</p>
          <p>
            Flash Attention, Q8_0, and Q4_0 cache experiments are evaluated separately against the
            installed version. No experimental cache precision is silently enabled.
          </p>
          <p className="field-help">
            Telemetry pauses when hidden; low-resource mode polls at least every 30 seconds. No
            cloud APIs, native desktop builds, or security-policy changes.
          </p>
        </section>
      </div>
    </section>
  );
}
