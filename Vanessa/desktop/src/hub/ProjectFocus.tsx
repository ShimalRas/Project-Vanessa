import { useEffect, useState } from 'react';
import type { Api } from '../api';
import { Modal } from '../components/Modal';
import { ProgressSources, type ProgressEvidence } from './ProgressSources';
import type { Project, Task } from './models';

interface EditSummary {
  id: string;
  path: string;
  status: string;
}
interface Review extends EditSummary {
  digest: string;
  workspace: string;
  diff: string;
  progress?: ProgressEvidence | null;
}
interface Inspection<T> {
  status: string;
  message: string;
  data: T;
}
interface Focus {
  project: Project;
  tasks: Task[];
  files: Inspection<{ entries?: { path: string; kind: string }[]; truncated?: boolean }> | null;
  git: Inspection<{ branch?: string; count?: number }> | null;
  edits: EditSummary[];
}

export function ProjectFocus({
  api,
  projectId,
  editId,
  showProgress = false,
  onClose,
}: {
  api: Api;
  projectId: string;
  editId?: string;
  showProgress?: boolean;
  onClose: () => void;
}) {
  const base = '/hub/projects/' + projectId;
  const [focus, setFocus] = useState<Focus | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [path, setPath] = useState('README.md');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [report, setReport] = useState<ProgressEvidence | null>(null);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [confirmUndo, setConfirmUndo] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(true);
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]);
    void Promise.all([
      api.get<Focus>(base + '/focus', signal),
      showProgress ? api.get<ProgressEvidence>(base + '/progress', signal) : null,
      editId ? api.get<Review>(base + '/edits/' + editId, signal) : null,
    ])
      .then(([value, evidence, selected]) => {
        setReport(evidence);
        setChosen(null);
        setFocus(value);
        setReview(selected);
      })
      .catch((e: Error) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [api, base, editId, showProgress]);
  async function load(operation: () => Promise<Review>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setConfirmUndo(false);
    try {
      const value = await operation();
      setReview(value);
      setReport(null);
      setChosen(null);
      setFocus(
        (old) =>
          old && {
            ...old,
            edits: [value, ...old.edits.filter((e) => e.id !== value.id)].slice(0, 50),
          },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Local review failed.');
    } finally {
      setBusy(false);
    }
  }
  function decide(action: 'apply' | 'discard' | 'undo') {
    if (review)
      void load(() =>
        api.send(base + '/edits/' + review.id + '/decision', 'POST', {
          action,
          digest: review.digest,
        }),
      );
  }
  async function downloadOriginal() {
    if (!review || busy) return;
    setBusy(true);
    try {
      const blob = await api.download(base + '/edits/' + review.id + '/original');
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = (review.path.split('/').pop() || 'document') + '.original';
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Backup unavailable.');
    } finally {
      setBusy(false);
    }
  }
  const files = focus?.files;
  const git = focus?.git;
  return (
    <Modal
      title={focus ? focus.project.name + ' · Project focus' : 'Project focus'}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="project-focus">
        {error && (
          <p className="error-banner" role="alert">
            {error}
          </p>
        )}
        {busy && <p role="status">Working…</p>}
        {focus && (
          <details className="project-focus-context" open={!review}>
            <summary>Project context · notes, tasks, files & history</summary>
            <div className="project-focus-context-body">
              {focus.project.notes && (
                <section>
                  <h3>Project notes</h3>
                  <p>{focus.project.notes}</p>
                </section>
              )}
              <section>
                <h3>Recent project tasks</h3>
                {focus.tasks.length ? (
                  <ul>
                    {focus.tasks.map((t) => (
                      <li key={t.id}>
                        {t.title} · {t.status.replaceAll('_', ' ')}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No tasks linked.</p>
                )}
              </section>
              {focus.project.workspace_id ? (
                <>
                  <details>
                    <summary>Project files and Git status</summary>
                    <p>
                      {focus.project.workspace_id} / {focus.project.repository_path || '.'}
                    </p>
                    {git?.status === 'success' ? (
                      <p>
                        Branch {git.data.branch} · {git.data.count} changed entries
                      </p>
                    ) : (
                      <p>{git?.message}</p>
                    )}
                    {files?.status === 'success' ? (
                      <ul>
                        {files.data.entries?.map((f) => (
                          <li key={f.path}>{f.path}</li>
                        ))}
                      </ul>
                    ) : (
                      <p>{files?.message}</p>
                    )}
                    {files?.data.truncated && <p>File listing truncated.</p>}
                  </details>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void load(() => api.send(base + '/edits', 'POST', { path }));
                    }}
                  >
                    <label>
                      Document relative to project folder
                      <input
                        required
                        maxLength={1024}
                        disabled={busy}
                        value={path}
                        onChange={(e) => setPath(e.target.value)}
                      />
                    </label>
                    <button className="secondary" disabled={busy}>
                      Draft progress update
                    </button>
                  </form>
                </>
              ) : (
                <p>Edit the project and select an approved workspace to prepare a file update.</p>
              )}
              {!!focus.edits.length && (
                <details>
                  <summary>Recent file reviews</summary>
                  <ul>
                    {focus.edits.map((e) => (
                      <li key={e.id}>
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() => void load(() => api.get(base + '/edits/' + e.id))}
                        >
                          {e.path} · {e.status}
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          </details>
        )}
        {report && <ProgressSources api={api} projectId={projectId} data={report} busy={busy} />}
        {review && (
          <section aria-label="File edit review">
            <h3>Review project update</h3>
            <ol className="project-review-steps" aria-label="Project file review progress">
              <li className="complete">
                1. {review.progress ? 'Check sources' : 'Prepare proposal'}
              </li>
              <li
                className={review.status === 'pending' ? '' : 'complete'}
                aria-current={review.status === 'pending' ? 'step' : undefined}
              >
                2. Review exact diff
              </li>
              <li
                className={
                  ['applied', 'undone', 'discarded'].includes(review.status) ? 'complete' : ''
                }
                aria-current={['applying', 'undoing'].includes(review.status) ? 'step' : undefined}
              >
                3. Approve or discard
              </li>
            </ol>
            <p>
              Check included evidence and inspect the proposed file changes before choosing an
              action.
            </p>
            <h3>
              {review.workspace} / {focus?.project.repository_path || '.'} / {review.path}
            </h3>
            <p role="status">
              {
                (
                  {
                    applied: 'Saved and verified. The original is backed up.',
                    undone: 'Original restored and verified.',
                    discarded: 'Proposal discarded.',
                    pending: 'Review the proposed changes.',
                    applying: 'Interrupted save. Recheck the file to finish.',
                    undoing: 'Interrupted undo. Recheck the file to finish.',
                  } as Record<string, string>
                )[review.status]
              }
            </p>
            {review.progress && (
              <ProgressSources
                key={review.id}
                api={api}
                projectId={projectId}
                data={review.progress}
                chosen={chosen ?? review.progress.selected}
                onSelect={review.status === 'pending' ? setChosen : undefined}
                busy={busy}
              />
            )}
            {chosen && (
              <button
                className="secondary"
                disabled={busy || !chosen.length}
                onClick={() =>
                  void load(() =>
                    api.send(base + '/edits/' + review.id + '/selection', 'PUT', {
                      keys: chosen,
                      digest: review.digest,
                    }),
                  )
                }
              >
                Preview selected changes
              </button>
            )}
            {chosen && <p>Preview your selection before approving the diff.</p>}
            <pre className="project-diff" aria-label="Proposed diff">
              {review.diff || 'The approved selection would leave the document bytes unchanged.'}
            </pre>
            <div className="button-row project-review-actions">
              {['pending', 'applying'].includes(review.status) && (
                <button
                  className="primary"
                  disabled={busy || chosen !== null}
                  onClick={() => decide('apply')}
                >
                  {review.status === 'pending' ? 'Approve and save' : 'Verify and finish save'}
                </button>
              )}
              {review.status === 'pending' && (
                <button className="secondary" disabled={busy} onClick={() => decide('discard')}>
                  Discard proposal
                </button>
              )}
              {['applied', 'undoing'].includes(review.status) &&
                (confirmUndo ? (
                  <>
                    <button className="primary" disabled={busy} onClick={() => decide('undo')}>
                      Restore original
                    </button>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => setConfirmUndo(false)}
                    >
                      Cancel undo
                    </button>
                  </>
                ) : (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => setConfirmUndo(true)}
                  >
                    Undo file edit
                  </button>
                ))}
              {['applied', 'applying', 'undoing', 'undone'].includes(review.status) && (
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => void downloadOriginal()}
                >
                  Download original
                </button>
              )}
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}
