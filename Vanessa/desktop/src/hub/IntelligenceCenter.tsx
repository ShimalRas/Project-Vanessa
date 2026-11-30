import { useState } from 'react';
import type { Api } from '../api';
import type { Intelligence } from './models';
import { useApiData } from './useApiData';
export function IntelligenceCenter({
  api,
  active,
  onModelChanged,
}: {
  api: Api;
  active: boolean;
  onModelChanged: () => void;
}) {
  const result = useApiData<Intelligence>(api, '/hub/intelligence', { interval: 30000 });
  const [selected, setSelected] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const value = result.value;
  async function choose() {
    if (!selected || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.send('/hub/intelligence/model', 'PUT', { model: selected });
      result.refresh();
      onModelChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to select model.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <div className="page-heading">
        <div className="page-intro">
          <span className="eyebrow">INTELLIGENCE CENTER / OLLAMA</span>
          <h1>Local intelligence. Your identity.</h1>
          <p>Models can change. Vanessa’s persona and memories remain yours.</p>
        </div>
        <button className="secondary" onClick={result.refresh}>
          Refresh intelligence
        </button>
      </div>
      {(error || result.error || value?.error) && (
        <p className="error-banner" role="alert">
          {error || result.error || value?.error}
        </p>
      )}
      <div className="hub-record-grid">
        <section className="panel">
          <h2>Local model connection</h2>
          <dl className="setting-facts">
            <dt>Connection</dt>
            <dd>{value?.available ? 'Available locally' : 'Unavailable'}</dd>
            <dt>Configured model</dt>
            <dd>{value?.model ?? 'Not retrieved'}</dd>
            <dt>Provider</dt>
            <dd>Ollama on loopback</dd>
            <dt>Cloud inference</dt>
            <dd>Disabled</dd>
            <dt>Automatic fallback</dt>
            <dd>Disabled</dd>
          </dl>
          <label className="select-row">
            Installed local model
            <select
              aria-label="Installed local model"
              disabled={active || busy}
              value={selected || value?.model || ''}
              onChange={(e) => setSelected(e.target.value)}
            >
              {value?.models.map((m) => (
                <option key={m.name} value={m.name} disabled={!m.local}>
                  {m.name}
                  {m.local ? '' : ' · blocked remote model'}
                  {m.size ? ` · ${(m.size / 1024 ** 3).toFixed(1)} GB` : ''}
                </option>
              ))}
            </select>
          </label>
          <button
            className="primary"
            disabled={active || busy || !selected}
            onClick={() => void choose()}
          >
            Use selected local model
          </button>
          <p className="field-help">
            Only already-installed, verified local models are selectable. No downloads. Environment
            configuration overrides saved selection on backend restart.
          </p>
        </section>
        <section className="panel">
          <h2>Configured context</h2>
          <dl className="setting-facts">
            <dt>Context window</dt>
            <dd>{value?.num_ctx ?? 'Unavailable'}</dd>
            <dt>Maximum output tokens</dt>
            <dd>{value?.num_predict ?? 'Unavailable'}</dd>
            <dt>History turns</dt>
            <dd>{value?.history_turns ?? 'Unavailable'}</dd>
            <dt>Temperature</dt>
            <dd>{value?.temperature ?? 'Unavailable'}</dd>
            <dt>Active requests</dt>
            <dd>{value?.active_requests ?? 'Unavailable'}</dd>
          </dl>
          <p className="field-help">
            Conversation controls remain in Settings. Context/output limits are configuration-only.
          </p>
        </section>
        <section className="panel">
          <h2>Reported inference metrics</h2>
          <dl className="setting-facts">
            <dt>Last request latency</dt>
            <dd>
              {value?.last_request_ms == null ? 'Unavailable' : `${value.last_request_ms} ms`}
            </dd>
            <dt>Output tokens</dt>
            <dd>{value?.last_inference?.output_tokens ?? 'Not reported'}</dd>
            <dt>Generation speed</dt>
            <dd>
              {value?.generation_tokens_per_second == null
                ? 'Not reported'
                : `${value.generation_tokens_per_second} tokens/s`}
            </dd>
            <dt>Model-reported duration</dt>
            <dd>
              {value?.last_inference ? `${value.last_inference.duration_ms} ms` : 'Unavailable'}
            </dd>
          </dl>
          <p className="field-help">
            Generation speed uses Ollama’s reported evaluation duration, never total request time.
            Detailed generation timings are recorded for new Hub requests only.
          </p>
        </section>
        <section className="panel">
          <h2>Recent inference errors</h2>
          {value?.recent_errors.length ? (
            value.recent_errors.map((e, i) => (
              <p className="error-banner" key={i}>
                {e.message}
              </p>
            ))
          ) : (
            <p className="muted">No errors reported by this backend session.</p>
          )}
        </section>
      </div>
    </section>
  );
}
