import { FileText, Folder, GitBranch, GitCommitHorizontal } from 'lucide-react';
import type { ToolResult } from '../types';

export const toolLabels: Record<string, string> = {
  git_status: 'Repository status',
  git_recent_commits: 'Recent commits',
  list_workspace_files: 'Workspace files',
  read_workspace_file: 'File excerpt',
  get_current_datetime: 'Current date & time',
  open_application: 'Application launch',
};

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [];
}

export function ToolResultView({ result }: { result: ToolResult }) {
  const data = result.data;
  if (!Object.keys(data).length) return null;
  return (
    <>
      {result.tool === 'git_status' && (
        <>
          <div className="git-summary">
            <span>
              <GitBranch size={15} /> {String(data.branch ?? 'Unknown branch')}
            </span>
            <span className={`badge ${data.count === 0 ? 'success' : 'warning'}`}>
              {data.count === 0 ? 'Working tree clean' : `${String(data.count)} changed files`}
            </span>
          </div>
          {records(data.changed_files).length > 0 && (
            <ul className="file-results">
              {records(data.changed_files).map((file, index) => (
                <li key={index}>
                  <code>{String(file.status)}</code>
                  <span>{String(file.path)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {result.tool === 'git_recent_commits' && (
        <div className="commit-list">
          {records(data.commits).map((commit, index) => (
            <article key={index}>
              <GitCommitHorizontal size={19} />
              <div>
                <strong>{String(commit.subject)}</strong>
                <p>
                  {String(commit.author)} ·{' '}
                  {new Date(String(commit.date)).toLocaleDateString([], {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </p>
              </div>
              <code>{String(commit.sha).slice(0, 8)}</code>
            </article>
          ))}
          {!records(data.commits).length && <p>No commit metadata returned.</p>}
        </div>
      )}
      {result.tool === 'list_workspace_files' && (
        <>
          <p className="result-summary">{String(data.count)} entries in the approved workspace</p>
          <ul className="file-results">
            {records(data.entries).map((file, index) => (
              <li key={index}>
                {file.kind === 'directory' ? <Folder size={15} /> : <FileText size={15} />}
                <span>{String(file.path)}</span>
                <small>{String(file.kind)}</small>
              </li>
            ))}
          </ul>
        </>
      )}
      {['read_workspace_file', 'open_approved_file'].includes(result.tool) &&
        typeof data.text === 'string' && <pre tabIndex={0}>{data.text}</pre>}
      {result.tool === 'get_current_datetime' && (
        <p>
          {String(data.iso)} · {String(data.timezone)}
        </p>
      )}
      {result.tool === 'open_application' && (
        <p>
          {String(data.application)} ·{' '}
          {data.launch_accepted
            ? 'Process creation accepted; window readiness is not verified.'
            : 'Inspect the recorded outcome.'}
        </p>
      )}
      {['open_website', 'open_browser', 'web_search', 'open_approved_folder'].includes(
        result.tool,
      ) && (
        <p>
          {data.launch_accepted
            ? 'Launch request accepted; window readiness and page loading are unverified.'
            : 'No verified launch.'}{' '}
          {String(data.url ?? data.path ?? '')}
        </p>
      )}
      {typeof data.note === 'string' && <p>{data.note}</p>}
      {data.truncated === true && (
        <p className="field-help">
          This result reached its configured limit; only a bounded excerpt is shown.
        </p>
      )}
      <details className="raw-result">
        <summary>
          Structured details · <code>{result.tool}</code>
        </summary>
        <pre tabIndex={0}>{JSON.stringify(data, null, 2)}</pre>
      </details>
    </>
  );
}
