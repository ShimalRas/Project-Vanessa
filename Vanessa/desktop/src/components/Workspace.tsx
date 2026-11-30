import { useEffect, useState } from 'react';
import {
  Activity,
  CheckCheck,
  FileText,
  FolderCode,
  GitBranch,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { Api } from '../api';
import { ToolResultView, toolLabels } from './ToolResultView';
import type { Audit, ToolCatalog, ToolResult, Workspace as WorkspaceInfo } from '../types';

export function Workspace({
  api,
  active,
  recentResults,
}: {
  api: Api;
  active: boolean;
  recentResults: ToolResult[];
}) {
  const [roots, setRoots] = useState<WorkspaceInfo[]>([]);
  const [catalog, setCatalog] = useState<ToolCatalog | null>(null);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [selected, setSelected] = useState('');
  const [results, setResults] = useState<ToolResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  async function history() {
    setAudit(await api.get<Audit[]>('/audit?limit=30'));
  }
  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      api.get<WorkspaceInfo[]>('/workspaces', controller.signal),
      api.get<ToolCatalog>('/tools', controller.signal),
      api.get<Audit[]>('/audit?limit=30', controller.signal),
    ])
      .then(([workspaces, tools, events]) => {
        setRoots(workspaces);
        setSelected(workspaces[0]?.id ?? '');
        setCatalog(tools);
        setAudit(events);
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : 'Workspace unavailable.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [api]);
  async function inspect(git: boolean) {
    setBusy(true);
    setError('');
    try {
      const tools = git ? ['git_status', 'git_recent_commits'] : ['list_workspace_files'];
      const values = await Promise.all(
        tools.map((tool) =>
          api.send<ToolResult>(`/workspaces/${encodeURIComponent(selected)}/inspect`, 'POST', {
            tool,
          }),
        ),
      );
      setResults(values);
      await history();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Inspection failed.');
    } finally {
      setBusy(false);
    }
  }
  const shown = [...results, ...recentResults].slice(0, 10);
  return (
    <section className="workspace-page">
      <div className="page-heading">
        <div className="page-intro">
          <span className="eyebrow">GOOD WORK, IN GOOD COMPANY</span>
          <h1>A thoughtful place to build.</h1>
          <p>Your approved projects. Clear permissions. Every action accounted for.</p>
        </div>
        <span className="badge success">
          <ShieldCheck size={12} /> SCOPED ACCESS
        </span>
      </div>
      {error && (
        <p className="error-banner" role="alert">
          {error}
        </p>
      )}
      <div className="workspace-grid">
        <section className="panel">
          <div className="panel-heading">
            <FolderCode size={17} />
            <h2>Approved spaces</h2>
            <span className="badge">{roots.length} ROOTS</span>
          </div>
          {loading ? (
            <p role="status">Loading approved workspaces…</p>
          ) : roots.length ? (
            <div className="workspace-roots">
              {roots.map((root) => (
                <button
                  key={root.id}
                  aria-pressed={selected === root.id}
                  className={`workspace-root ${selected === root.id ? 'selected' : ''}`}
                  onClick={() => {
                    setSelected(root.id);
                    setResults([]);
                  }}
                >
                  <FolderCode size={21} />
                  <div>
                    <strong>{root.id}</strong>
                    <span>{root.path}</span>
                  </div>
                  <span className="status-dot" />
                </button>
              ))}
            </div>
          ) : (
            <p>
              No workspace is approved. Configure a named root in config/settings.yaml and restart
              the backend.
            </p>
          )}
          <p className="field-help">
            Only these configured roots are accessible. Secrets, databases, private directories, and
            linked paths are restricted.
          </p>
        </section>
        <section className="panel workspace-actions">
          <div className="panel-heading">
            <GitBranch size={17} />
            <h2>Look around, safely.</h2>
          </div>
          <p>
            Inspect files or Git metadata in <strong>{selected || 'an approved workspace'}</strong>.
            These actions do not write, fetch, install, or run a shell.
          </p>
          <div className="button-row">
            <button
              className="secondary"
              disabled={!selected || busy || active || !catalog?.enabled}
              onClick={() => void inspect(false)}
            >
              <FileText size={15} /> {busy ? 'Inspecting…' : 'List files'}
            </button>
            <button
              className="primary"
              disabled={!selected || busy || active || !catalog?.enabled}
              onClick={() => void inspect(true)}
            >
              <GitBranch size={15} /> Inspect Git
            </button>
          </div>
          {active && (
            <p className="field-help">
              Finish the current chat request before starting another inspection. Pending sensitive
              actions appear above.
            </p>
          )}
          <p className="field-help">
            Git inspection needs a repository with a local .git directory. External worktrees are
            unsupported.
          </p>
        </section>
      </div>
      <section className="panel results-panel">
        <div className="panel-heading">
          <CheckCheck size={17} />
          <h2>Verified results</h2>
          <span className="badge">ACTUAL EXECUTION</span>
        </div>
        {shown.length ? (
          shown.map((result, index) => (
            <div className="result-block" key={index}>
              <div>
                <strong>{toolLabels[result.tool] ?? result.tool}</strong>
                <span className={`badge ${result.status === 'success' ? 'success' : 'warning'}`}>
                  {result.status}
                </span>
                <small>{result.duration_ms} ms</small>
              </div>
              <p>{result.message}</p>
              <ToolResultView result={result} />
              {result.error_code && <code>{result.error_code}</code>}
            </div>
          ))
        ) : (
          <p className="empty-result">
            Select an approved project and inspect it, or ask Vanessa in chat. Results appear after
            execution.
          </p>
        )}
      </section>
      <section className="panel">
        <div className="panel-heading">
          <LockKeyhole size={17} />
          <h2>Available tools</h2>
          <span className={`badge ${catalog?.enabled ? 'success' : 'warning'}`}>
            {catalog?.enabled ? 'ENABLED' : 'DISABLED'}
          </span>
        </div>
        <div className="tool-grid">
          {catalog?.tools.map((tool) => (
            <div className="tool-info" key={tool.name}>
              <div>
                <code>{tool.name}</code>
                <span className={`badge ${tool.permission === 'READ' ? 'success' : 'warning'}`}>
                  {tool.permission}
                </span>
              </div>
              <p>{tool.description}</p>
              <details>
                <summary>Validated schema · {tool.timeout_seconds}s limit</summary>
                <pre>{JSON.stringify(tool.input_schema, null, 2)}</pre>
              </details>
            </div>
          ))}
        </div>
        <p className="field-help">
          READ stays inside configured scope. CONFIRM requires your approval in this window.
          Unsupported deletion, shell commands, or installation stay BLOCKED.
        </p>
      </section>
      <section className="panel audit-panel">
        <div className="panel-heading">
          <Activity size={17} />
          <h2>Action history</h2>
          <span className="badge">READ ONLY</span>
          <button
            className="icon-button"
            aria-label="Refresh audit history"
            onClick={() => {
              void history().catch((cause) =>
                setError(cause instanceof Error ? cause.message : 'Audit unavailable.'),
              );
            }}
          >
            <RefreshCw size={15} />
          </button>
        </div>
        {audit.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Tool</th>
                  <th>Permission decision</th>
                  <th>Outcome</th>
                  <th>Duration</th>
                </tr>
              </thead>
              <tbody>
                {audit.map((event) => (
                  <tr key={event.id}>
                    <td>
                      {new Date(event.timestamp).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td>
                      <code>{event.tool}</code>
                      {event.error_code && <small>{event.error_code}</small>}
                    </td>
                    <td>{event.decision.replaceAll('_', ' ')}</td>
                    <td>
                      <span
                        className={`badge ${event.status === 'success' ? 'success' : 'warning'}`}
                      >
                        {event.status}
                      </span>
                    </td>
                    <td>{event.duration_ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p>No audited actions yet.</p>
        )}
        <p className="field-help">
          Sanitized metadata only. Private document contents and secrets are excluded from audit
          summaries.
        </p>
      </section>
    </section>
  );
}
