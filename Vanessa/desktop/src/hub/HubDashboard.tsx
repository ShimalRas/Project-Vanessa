import type { Overview, Telemetry } from './models';
import { TelemetrySummary } from './TelemetrySummary';
import { useEffect, useState } from 'react';
import { NeuralCore } from './NeuralCore';
import { coreLabels } from './neuralState';
import type { CoreState } from './neuralState';
import type { Api } from '../api';
import type { Audit, ModelStatus, Workspace } from '../types';
import type { ReactNode } from 'react';
export function HubDashboard({
  api,
  model,
  state,
  toolName,
  completionKey,
  chat,
  onNavigate,
  overview,
  telemetry,
  telemetryError,
  overviewError,
}: {
  api: Api;
  model: ModelStatus | null;
  state: CoreState;
  toolName?: string;
  completionKey?: string;
  chat: ReactNode;
  onNavigate: (page: string) => void;
  overview: Overview | null;
  telemetry: Telemetry | null;
  telemetryError: string;
  overviewError: string;
}) {
  const activityLabel =
    state === 'tool_running' && toolName
      ? `${coreLabels[state]}: ${toolName.replaceAll('_', ' ')}`
      : coreLabels[state];
  const [roots, setRoots] = useState<Workspace[]>([]),
    [audit, setAudit] = useState<Audit[]>([]);
  useEffect(() => {
    const abort = new AbortController();
    void api
      .get<Workspace[]>('/workspaces', abort.signal)
      .then(setRoots)
      .catch(() => {});
    return () => abort.abort();
  }, [api]);
  useEffect(() => {
    const abort = new AbortController();
    void api
      .get<Audit[]>('/audit?limit=5', abort.signal)
      .then(setAudit)
      .catch(() => {});
    return () => abort.abort();
  }, [api, completionKey]);
  return (
    <div className="hub-dashboard">
      <aside className="hub-left">
        <section className="panel">
          <span className="eyebrow">DEVELOPER ENVIRONMENT</span>
          <h2>Your workspace</h2>
          {roots.length ? (
            roots.map((r) => (
              <div className="hub-root" key={r.id}>
                <strong>{r.id}</strong>
                <small>{r.path}</small>
              </div>
            ))
          ) : (
            <p className="muted">No approved workspace retrieved.</p>
          )}
          <button className="text-button" onClick={() => onNavigate('workspace')}>
            Explore workspace →
          </button>
        </section>
        <section className="panel">
          <span className="eyebrow">LOCAL SYSTEM</span>
          <h2>System monitor</h2>
          <TelemetrySummary value={telemetry} />
          {telemetryError && <p className="field-help">Telemetry unavailable: {telemetryError}</p>}
          <button className="text-button" onClick={() => onNavigate('system')}>
            Open system monitor →
          </button>
        </section>
        <section className="panel">
          <span className="eyebrow">YOUR ACTIVE WORK</span>
          <h2>Projects & tasks</h2>
          <div className="hub-summary-counts">
            <strong>
              {overview?.projects ?? '—'}
              <small>projects</small>
            </strong>
            <strong>
              {overview?.outstanding_tasks ?? '—'}
              <small>open tasks</small>
            </strong>
          </div>
          <button className="text-button" onClick={() => onNavigate('projects')}>
            Open Project Center →
          </button>
          <button className="text-button" onClick={() => onNavigate('tasks')}>
            Plan the next step →
          </button>
          {overviewError && <p className="field-help">Records unavailable.</p>}
        </section>
        <section className="hub-quiet">
          <span>✦</span>
          <p>
            Still your Vanessa.
            <br />A little more possibility.
          </p>
        </section>
      </aside>
      <div className="hub-center">
        <section className="hub-neural-stage">
          <div className="hub-stage-caption">
            <span className="eyebrow">PERSONAL INTELLIGENCE / LOCAL FIRST</span>
            <span className="hub-stage-version">V.09.1</span>
          </div>
          <NeuralCore state={state} label={activityLabel} />
          <div className="hub-core-caption">
            <span className={`hub-state-dot state-${state}`} />
            <strong>{activityLabel}</strong>
            <p>Right here with you, darling.</p>
          </div>
        </section>
        <div className="hub-command">{chat}</div>
      </div>
      <aside className="hub-right">
        <section className="panel">
          <span className="eyebrow">INTELLIGENCE LINK</span>
          <h2>
            One Vanessa.
            <br />
            Entirely local.
          </h2>
          <dl className="setting-facts">
            <dt>Provider</dt>
            <dd>Ollama</dd>
            <dt>Model</dt>
            <dd>
              <code>{model?.model ?? 'Not retrieved'}</code>
            </dd>
            <dt>Connection</dt>
            <dd>{model?.available ? 'Available locally' : 'Unavailable'}</dd>
            <dt>Cloud / fallback</dt>
            <dd>Disabled</dd>
          </dl>
          <button className="text-button" onClick={() => onNavigate('intelligence')}>
            Intelligence controls →
          </button>
        </section>
        <section className="panel">
          <span className="eyebrow">VERIFIED EXECUTIONS</span>
          <h2>Recent activity</h2>
          {overview?.activity.length ? (
            overview.activity.slice(0, 5).map((a) => (
              <div className="hub-activity" key={a.id}>
                <span className="status-dot" />
                <div>
                  <strong>{a.kind.replaceAll('_', ' ')}</strong>
                  <small>
                    {new Date(a.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </small>
                </div>
              </div>
            ))
          ) : audit.length ? (
            audit.map((a) => (
              <div className="hub-activity" key={a.id}>
                <span className="status-dot" />
                <div>
                  <strong>{a.tool.replaceAll('_', ' ')}</strong>
                  <small>{a.status}</small>
                </div>
              </div>
            ))
          ) : (
            <p className="muted">No activity retrieved.</p>
          )}
          <button className="text-button" onClick={() => onNavigate('tools')}>
            Tools & activity →
          </button>
        </section>
        <section className="panel">
          <span className="eyebrow">PERSISTENT CONTEXT</span>
          <h2>Memory & knowledge</h2>
          <div className="hub-summary-counts">
            <strong>
              {overview?.memory.active ?? '—'}
              <small>memories</small>
            </strong>
            <strong>
              {overview?.documents ?? '—'}
              <small>indexed documents</small>
            </strong>
          </div>
          <button className="text-button" onClick={() => onNavigate('memory')}>
            Manage memory →
          </button>
          <button className="text-button" onClick={() => onNavigate('knowledge')}>
            Explore Knowledge Vault →
          </button>
        </section>
        <div className="hub-local-seal">
          LOCAL INFERENCE
          <br />
          <span>No cloud routing. No paid API.</span>
        </div>
      </aside>
    </div>
  );
}
