import { useState } from 'react';
import type { Api } from '../api';
import type { Project, Task } from './models';

export interface ProgressEvidence {
  baseline_id: string | null;
  baseline_at: string | null;
  notices: string[];
  selected: string[];
  items: {
    key: string;
    kind: 'project' | 'task' | 'milestone' | 'commit';
    source_id: string;
    line: string;
    before: string;
    after: string;
  }[];
}

function SavedRecord({
  api,
  kind,
  id,
  projectId,
}: {
  api: Api;
  kind: string;
  id: string;
  projectId: string;
}) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  async function open() {
    setBusy(true);
    try {
      if (kind === 'task') {
        const task = await api.get<Task>('/hub/tasks/' + id);
        setValue(
          task.project_id === projectId
            ? [task.title, task.status.replaceAll('_', ' '), task.description]
                .filter(Boolean)
                .join(' · ')
            : 'This task is no longer linked to the project.',
        );
      } else {
        const project = await api.get<Project>('/hub/projects/' + id);
        setValue(
          kind === 'milestone'
            ? project.milestones
                .map((m) => m.title + ' · ' + (m.completed ? 'complete' : 'open'))
                .join('\n') || 'No current milestones.'
            : [project.name, project.status, project.notes].filter(Boolean).join('\n'),
        );
      }
    } catch (e) {
      setValue(e instanceof Error ? e.message : 'Local record unavailable.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="text-button" disabled={busy} onClick={() => void open()}>
        {kind === 'task' ? 'Open saved task' : 'Open saved project'}
      </button>
      {value && <p role="status">{value}</p>}
    </>
  );
}
export function ProgressSources({
  api,
  projectId,
  data,
  chosen,
  onSelect,
  busy,
}: {
  api: Api;
  projectId: string;
  data: ProgressEvidence;
  chosen?: string[];
  onSelect?: (items: string[]) => void;
  busy: boolean;
}) {
  return (
    <section aria-label="Progress sources">
      <h3>{data.baseline_id ? 'Changes since approval' : 'Initial project snapshot'}</h3>
      {data.baseline_at && <p>Baseline approved {new Date(data.baseline_at).toLocaleString()}</p>}
      {data.notices.map((n) => (
        <p key={n}>{n}</p>
      ))}
      {!data.items.length && <p>No changes found in the available records.</p>}
      {onSelect && (
        <p>
          Choose what to publish. Approval sets the next baseline for all records in this review.
        </p>
      )}
      <ul>
        {data.items.map((item) => (
          <li key={item.key}>
            {onSelect && chosen ? (
              <label>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={chosen.includes(item.key)}
                  onChange={(e) =>
                    onSelect(
                      e.target.checked
                        ? [...chosen, item.key]
                        : chosen.filter((k) => k !== item.key),
                    )
                  }
                />
                {item.line}
              </label>
            ) : (
              <span>
                {item.line}
                {!data.selected.includes(item.key) && ' (omitted)'}
              </span>
            )}
            <details>
              <summary>
                {item.kind === 'commit' ? 'Commit' : 'Saved ' + item.kind} ·{' '}
                {item.source_id.slice(0, 12)}
              </summary>
              <code>{item.source_id}</code>
              {item.before && <p>Previously · {item.before}</p>}
              {item.after && <p>At review · {item.after}</p>}
              {item.kind !== 'commit' && (
                <SavedRecord api={api} kind={item.kind} id={item.source_id} projectId={projectId} />
              )}
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
