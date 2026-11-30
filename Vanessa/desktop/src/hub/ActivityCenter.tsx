import type { Api } from '../api';
import type { Audit, ToolCatalog, Workspace } from '../types';
import type { ActivityItem } from './models';
import { useApiData } from './useApiData';
export function ActivityCenter({
  api,
  onPrepare,
}: {
  api: Api;
  onPrepare: (text: string) => void;
}) {
  const tools = useApiData<ToolCatalog>(api, '/tools'),
    roots = useApiData<Workspace[]>(api, '/workspaces'),
    events = useApiData<ActivityItem[]>(api, '/hub/activity?limit=50', { interval: 10000 }),
    audit = useApiData<Audit[]>(api, '/audit?limit=50', { interval: 10000 });
  return (
    <section>
      <div className="page-intro">
        <span className="eyebrow">TOOLS / PERMISSIONS / ACTIVITY</span>
        <h1>Capability, with boundaries.</h1>
        <p>Every sensitive action still requires a backend-validated, single-use approval.</p>
      </div>
      {[tools.error, events.error, audit.error].filter(Boolean).map((e, i) => (
        <p role="alert" className="error-banner" key={i}>
          {e}
        </p>
      ))}
      <section className="panel">
        <h2>Approved application requests</h2>
        {tools.value?.applications.length ? (
          tools.value.applications.map((name) => (
            <button className="secondary" key={name} onClick={() => onPrepare(`Open ${name}.`)}>
              Prepare request for {name}
            </button>
          ))
        ) : (
          <p>
            No applications are allowlisted. Configure exact paths in config/settings.yaml; requests
            cannot expand access.
          </p>
        )}
        <p className="field-help">
          Preparing a request does not launch an application. Review and send it in Communication;
          confirm the exact proposed action separately.
        </p>
        <p>
          Approved workspace IDs: {roots.value?.map((r) => r.id).join(', ') || 'None retrieved'}
        </p>
      </section>
      <section className="panel">
        <h2>Browser and capability availability</h2>
        <p>
          Approved browsers: {tools.value?.capabilities?.browsers.join(', ') || 'None'}. Default
          browser association:{' '}
          {tools.value?.capabilities?.default_browser_approved ? 'approved' : 'unapproved'}.
        </p>
        <p>
          Website aliases:{' '}
          {Object.keys(tools.value?.capabilities?.website_aliases ?? {}).join(', ') || 'None'}.
        </p>
        <p>
          Not implemented:{' '}
          {tools.value?.capabilities?.unimplemented.join('; ') || 'Catalog unavailable'}.
        </p>
        <p>
          Browser launches do not verify page loading or read page content. Open file tools show a
          read-only Hub preview.
        </p>
      </section>
      <div className="hub-record-grid">
        {tools.value?.tools.map((t) => (
          <section className="panel" key={t.name}>
            <div className="panel-heading">
              <code>{t.name}</code>
              <span className={`badge ${t.permission === 'READ' ? 'success' : 'warning'}`}>
                {t.permission}
              </span>
            </div>
            <p>{t.description}</p>
            <p>
              {tools.value?.capabilities?.tools
                .find((item) => item.name === t.name)
                ?.status.replaceAll('_', ' ') ?? 'Status unavailable'}
            </p>
            <details>
              <summary>Input schema · {t.timeout_seconds}s limit</summary>
              <pre>{JSON.stringify(t.input_schema, null, 2)}</pre>
            </details>
          </section>
        ))}
      </div>
      <section className="panel">
        <h2>Local activity feed</h2>
        <div className="hub-feed">
          {events.value?.map((e) => (
            <div className="hub-feed-item" key={e.id}>
              <strong>{e.kind.replaceAll('_', ' ')}</strong>
              <time>{new Date(e.created_at).toLocaleString()}</time>
            </div>
          ))}
        </div>
        {!events.value?.length && <p>No Hub activity recorded yet.</p>}
        <p className="field-help">
          Content-free event types and timestamps only. Latest 2,000 persisted Hub events retained;
          showing up to 50.
        </p>
      </section>
      <section className="panel audit-panel">
        <h2>Verified tool audit</h2>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Tool</th>
                <th>Decision</th>
                <th>Outcome</th>
                <th>Duration</th>
              </tr>
            </thead>
            <tbody>
              {audit.value?.map((a) => (
                <tr key={a.id}>
                  <td>{new Date(a.timestamp).toLocaleString()}</td>
                  <td>{a.tool}</td>
                  <td>{a.decision.replaceAll('_', ' ')}</td>
                  <td>
                    {a.status}
                    {a.error_code && <small>{a.error_code}</small>}
                  </td>
                  <td>{a.duration_ms} ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </section>
  );
}
