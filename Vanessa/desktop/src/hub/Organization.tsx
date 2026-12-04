import { useEffect, useState } from 'react';
import type { Api } from '../api';
import type { Conversation, Memory, Workspace } from '../types';
import { ProjectFocus } from './ProjectFocus';
import { Modal } from '../components/Modal';
import { useApiData } from './useApiData';
import type { Milestone, Project, Task } from './models';
interface Draft {
  name: string;
  title: string;
  description: string;
  category: string;
  workspace_id: string;
  repository_path: string;
  notes: string;
  milestones: Milestone[];
  status: string;
  priority: string;
  deadline: string;
  due_date: string;
  conversation_ids: string[];
  memory_ids: string[];
  project_id: string;
}
const blank = (kind: string): Draft => ({
  name: '',
  title: '',
  description: '',
  category: 'personal',
  workspace_id: '',
  repository_path: '',
  notes: '',
  milestones: [],
  status: kind === 'projects' ? 'planned' : 'todo',
  priority: 'normal',
  deadline: '',
  due_date: '',
  conversation_ids: [],
  memory_ids: [],
  project_id: '',
});
export function Organization({
  api,
  kind,
  onDiscuss,
}: {
  api: Api;
  kind: 'projects' | 'tasks';
  onDiscuss: (text: string) => void;
}) {
  const [focused, setFocused] = useState<string | null>(null);
  const [offset, setOffset] = useState(0),
    [query, setQuery] = useState(''),
    [searchTerm, setSearchTerm] = useState(''),
    [statusFilter, setStatusFilter] = useState('all'),
    [priorityFilter, setPriorityFilter] = useState('all'),
    [sort, setSort] = useState('updated'),
    [editing, setEditing] = useState<string | null>(null),
    [draft, setDraft] = useState<Draft>(() => blank(kind)),
    [busy, setBusy] = useState(false),
    [formError, setFormError] = useState(''),
    [deleting, setDeleting] = useState<Project | Task | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setSearchTerm(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);
  const params = new URLSearchParams({ limit: '26', offset: String(offset) });
  if (searchTerm) params.set('q', searchTerm);
  if (statusFilter !== 'all') params.set('status', statusFilter);
  if (priorityFilter !== 'all') params.set('priority', priorityFilter);
  if (sort !== 'updated') params.set('sort', sort);
  const records = useApiData<(Project | Task)[]>(api, `/hub/${kind}?${params}`),
    projects = useApiData<Project[]>(api, '/hub/projects', { enabled: kind === 'tasks' }),
    roots = useApiData<Workspace[]>(api, '/workspaces', {
      enabled: kind === 'projects' && editing !== null,
    }),
    conversations = useApiData<Conversation[]>(api, '/conversations', {
      enabled: kind === 'projects' && editing !== null,
    }),
    memories = useApiData<Memory[]>(api, '/memories?limit=100', {
      enabled: kind === 'projects' && editing !== null,
    });
  useEffect(() => {
    setOffset(0);
    setFocused(null);
    setEditing(null);
    setQuery('');
    setSearchTerm('');
    setStatusFilter('all');
    setPriorityFilter('all');
    setSort('updated');
    setDraft(blank(kind));
  }, [kind]);
  function edit(row: Project | Task | null) {
    setFormError('');
    setEditing(row?.id ?? 'new');
    setDraft(
      row
        ? {
            ...blank(kind),
            ...row,
            workspace_id: ('workspace_id' in row ? row.workspace_id : null) ?? '',
            repository_path: ('repository_path' in row ? row.repository_path : null) ?? '',
            project_id: ('project_id' in row ? row.project_id : null) ?? '',
            deadline: ('deadline' in row ? row.deadline : null) ?? '',
            due_date: ('due_date' in row ? row.due_date : null) ?? '',
          }
        : blank(kind),
    );
  }
  function payload(d: Draft) {
    return kind === 'projects'
      ? {
          name: d.name,
          description: d.description,
          category: d.category,
          workspace_id: d.workspace_id || null,
          repository_path: d.repository_path || null,
          notes: d.notes,
          milestones: d.milestones,
          status: d.status,
          priority: d.priority,
          deadline: d.deadline || null,
          conversation_ids: d.conversation_ids,
          memory_ids: d.memory_ids,
        }
      : {
          title: d.title,
          description: d.description,
          project_id: d.project_id || null,
          priority: d.priority,
          status: d.status,
          due_date: d.due_date || null,
        };
  }
  async function save() {
    if (busy) return;
    setBusy(true);
    setFormError('');
    try {
      await api.send(
        `/hub/${kind}${editing === 'new' ? '' : '/' + editing}`,
        editing === 'new' ? 'POST' : 'PUT',
        payload(draft),
      );
      setEditing(null);
      records.refresh();
      projects.refresh();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Save failed.');
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!deleting || busy) return;
    setBusy(true);
    try {
      await api.send(`/hub/${kind}/${deleting.id}`, 'DELETE');
      setDeleting(null);
      records.refresh();
      projects.refresh();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  }
  const name = (r: Project | Task) => ('name' in r ? r.name : r.title);
  const field = (key: keyof Draft, label: string, type = 'text', required = false) => (
    <label>
      {label}
      {type === 'textarea' ? (
        <textarea
          aria-label={label}
          maxLength={key === 'notes' ? 12000 : 6000}
          rows={3}
          value={String(draft[key])}
          onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
        />
      ) : (
        <input
          aria-label={label}
          type={type}
          required={required}
          maxLength={key === 'repository_path' ? 1024 : 200}
          disabled={key === 'repository_path' && !draft.workspace_id}
          value={String(draft[key])}
          onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
        />
      )}
    </label>
  );
  const select = (key: keyof Draft, label: string, options: { value: string; label: string }[]) => (
    <label>
      {label}
      <select
        aria-label={label}
        value={String(draft[key])}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
      >
        {options.map((o) => (
          <option value={o.value} key={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
  const options = (values: string[]) =>
    values.map((value) => ({ value, label: value.replaceAll('_', ' ') }));
  const shown = (records.value ?? []).slice(0, 25);
  const hasFilters =
    !!query.trim() || statusFilter !== 'all' || priorityFilter !== 'all' || sort !== 'updated';
  const statusOptions =
    kind === 'projects'
      ? ['planned', 'active', 'paused', 'completed', 'archived']
      : ['todo', 'in_progress', 'blocked', 'done'];
  function clearFilters() {
    setOffset(0);
    setQuery('');
    setSearchTerm('');
    setStatusFilter('all');
    setPriorityFilter('all');
    setSort('updated');
  }
  return (
    <section aria-label={kind === 'projects' ? 'Project Center' : 'Task Center'}>
      <div className="page-heading">
        <div className="page-intro">
          <span className="eyebrow">PERSONAL ORGANIZATION / LOCAL SQLITE</span>
          <h1>{kind === 'projects' ? 'Project Center' : 'Task Center'}</h1>
          <p>
            {kind === 'projects'
              ? 'A clear place for the work that matters.'
              : 'One thoughtful step at a time, darling.'}
          </p>
        </div>
        <button className="primary" onClick={() => edit(null)}>
          Create {kind === 'projects' ? 'project' : 'task'}
        </button>
      </div>
      {records.error && (
        <p role="alert" className="error-banner">
          {records.error}
        </p>
      )}
      <div className="hub-record-controls">
        <label className="search-box">
          <input
            aria-label={`Search all ${kind}`}
            placeholder={`Search all ${kind}…`}
            maxLength={200}
            value={query}
            onChange={(e) => {
              setOffset(0);
              setQuery(e.target.value);
            }}
          />
        </label>
        <label>
          Status
          <select
            aria-label={`Filter ${kind} by status`}
            value={statusFilter}
            onChange={(e) => {
              setOffset(0);
              setStatusFilter(e.target.value);
            }}
          >
            <option value="all">All statuses</option>
            {statusOptions.map((value) => (
              <option value={value} key={value}>
                {value.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select
            aria-label={`Filter ${kind} by priority`}
            value={priorityFilter}
            onChange={(e) => {
              setOffset(0);
              setPriorityFilter(e.target.value);
            }}
          >
            <option value="all">All priorities</option>
            {['low', 'normal', 'high', 'urgent'].map((value) => (
              <option value={value} key={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sort by
          <select
            aria-label={`Sort ${kind}`}
            value={sort}
            onChange={(e) => {
              setOffset(0);
              setSort(e.target.value);
            }}
          >
            <option value="updated">Recently updated</option>
            <option value="name">Name A–Z</option>
            <option value="deadline">Due date</option>
          </select>
        </label>
      </div>
      {records.error && (
        <p role="alert" className="error-banner">
          Could not load {kind}: {records.error}{' '}
          <button className="text-button" onClick={records.refresh}>
            Retry
          </button>
        </p>
      )}
      {records.loading && !records.value && <p role="status">Loading {kind}…</p>}
      <div className="hub-record-grid">
        {shown.map((row) => (
          <article className="panel hub-record" key={row.id}>
            <div className="panel-heading">
              <h2>{name(row)}</h2>
              <span
                className={`badge ${row.status === 'done' || row.status === 'completed' ? 'success' : ''}`}
              >
                {row.status.replaceAll('_', ' ')}
              </span>
            </div>
            <p>{row.description || 'No description added.'}</p>
            <div className="hub-record-meta">
              <span>{row.priority} priority</span>
              <span>{('deadline' in row ? row.deadline : row.due_date) ?? 'No deadline'}</span>
            </div>
            {'milestones' in row && (
              <p className="field-help">
                {row.milestones.filter((m) => m.completed).length} / {row.milestones.length}{' '}
                milestones completed
              </p>
            )}
            {'project_id' in row && row.project_id && (
              <p className="field-help">
                Project:{' '}
                {projects.value?.find((p) => p.id === row.project_id)?.name ?? row.project_id}
              </p>
            )}
            <div className="button-row">
              {'milestones' in row && (
                <button className="secondary" onClick={() => setFocused(row.id)}>
                  Project focus
                </button>
              )}
              <button className="secondary" onClick={() => edit(row)}>
                Edit {kind === 'projects' ? 'project' : 'task'}
              </button>
              <button
                className="text-button"
                onClick={() =>
                  onDiscuss(
                    `Help me plan this ${kind === 'projects' ? 'project' : 'task'} using saved Hub records: ${name(row)} [${kind}:${row.id}].`,
                  )
                }
              >
                Discuss with Vanessa
              </button>
              <button
                className="text-button danger"
                onClick={() => {
                  setFormError('');
                  setDeleting(row);
                }}
              >
                Delete
              </button>
            </div>
          </article>
        ))}
      </div>
      {!records.loading && !records.error && !shown.length && (
        <div className="hub-empty">
          <p>
            {hasFilters
              ? `No ${kind} match this search and these filters.`
              : `No ${kind} yet. Create a record when you’re ready.`}
          </p>
          {hasFilters && (
            <button className="secondary" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      )}
      <div className="button-row">
        <button
          className="secondary"
          disabled={offset === 0}
          onClick={() => setOffset((n) => Math.max(0, n - 25))}
        >
          Previous {kind}
        </button>
        <span className="muted">Page {Math.floor(offset / 25) + 1}</span>
        <button
          className="secondary"
          disabled={(records.value?.length ?? 0) <= 25}
          onClick={() => setOffset((n) => n + 25)}
        >
          Next {kind}
        </button>
      </div>
      {focused && (
        <ProjectFocus
          key={focused}
          api={api}
          projectId={focused}
          onClose={() => setFocused(null)}
        />
      )}
      {editing && (
        <Modal
          title={`${editing === 'new' ? 'Create' : 'Edit'} ${kind === 'projects' ? 'project' : 'task'}`}
          onClose={() => {
            if (!busy) setEditing(null);
          }}
        >
          <form
            className="hub-record-form"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {field(
              kind === 'projects' ? 'name' : 'title',
              kind === 'projects' ? 'Project name' : 'Task title',
              'text',
              true,
            )}
            {field('description', 'Description', 'textarea')}
            <div className="hub-form-row">
              {select(
                'status',
                'Status',
                options(
                  kind === 'projects'
                    ? ['planned', 'active', 'paused', 'completed', 'archived']
                    : ['todo', 'in_progress', 'blocked', 'done'],
                ),
              )}
              {select('priority', 'Priority', options(['low', 'normal', 'high', 'urgent']))}
              {field(
                kind === 'projects' ? 'deadline' : 'due_date',
                kind === 'projects' ? 'Deadline' : 'Due date',
                'date',
              )}
            </div>
            {kind === 'tasks' ? (
              select('project_id', 'Associated project', [
                { value: '', label: 'No project' },
                ...(projects.value ?? []).map((p) => ({ value: p.id, label: p.name })),
              ])
            ) : (
              <>
                {select(
                  'category',
                  'Category',
                  options([
                    'university',
                    'software',
                    'ai-research',
                    'business',
                    'game-development',
                    'creative-writing',
                    'personal',
                  ]),
                )}
                {select('workspace_id', 'Approved workspace', [
                  { value: '', label: 'No workspace association' },
                  ...(roots.value ?? []).map((r) => ({ value: r.id, label: r.id })),
                ])}
                {field('repository_path', 'Repository folder')}
                {field('notes', 'Project notes', 'textarea')}
                <fieldset>
                  <legend>Milestones</legend>
                  {draft.milestones.map((m, i) => (
                    <div className="hub-milestone" key={i}>
                      <input
                        aria-label={`Milestone ${i + 1} completed`}
                        type="checkbox"
                        checked={m.completed}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            milestones: draft.milestones.map((v, n) =>
                              n === i ? { ...v, completed: e.target.checked } : v,
                            ),
                          })
                        }
                      />
                      <input
                        aria-label={`Milestone ${i + 1} title`}
                        required
                        maxLength={200}
                        value={m.title}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            milestones: draft.milestones.map((v, n) =>
                              n === i ? { ...v, title: e.target.value } : v,
                            ),
                          })
                        }
                      />
                      <input
                        aria-label={`Milestone ${i + 1} deadline`}
                        type="date"
                        value={m.due_date ?? ''}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            milestones: draft.milestones.map((v, n) =>
                              n === i ? { ...v, due_date: e.target.value || null } : v,
                            ),
                          })
                        }
                      />
                      <button
                        type="button"
                        className="text-button"
                        aria-label={`Remove milestone ${i + 1}`}
                        onClick={() =>
                          setDraft({
                            ...draft,
                            milestones: draft.milestones.filter((_, n) => n !== i),
                          })
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="secondary"
                    disabled={draft.milestones.length >= 40}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        milestones: [
                          ...draft.milestones,
                          { title: '', completed: false, due_date: null },
                        ],
                      })
                    }
                  >
                    Add milestone
                  </button>
                </fieldset>
                <label>
                  Related conversations
                  <select
                    aria-label="Related conversations"
                    multiple
                    value={draft.conversation_ids}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        conversation_ids: [...e.target.selectedOptions].map((o) => o.value),
                      })
                    }
                  >
                    {conversations.value?.map((c) => (
                      <option value={c.id} key={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Related memories
                  <select
                    aria-label="Related memories"
                    multiple
                    value={draft.memory_ids}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        memory_ids: [...e.target.selectedOptions].map((o) => o.value),
                      })
                    }
                  >
                    {memories.value?.map((m) => (
                      <option value={m.id} key={m.id}>
                        {m.content.slice(0, 100)}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {formError && (
              <p className="error-banner" role="alert">
                {formError}
              </p>
            )}
            <div className="button-row">
              <button className="primary" disabled={busy}>
                {busy ? 'Saving…' : `Save ${kind === 'projects' ? 'project' : 'task'}`}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setEditing(null)}
              >
                Cancel
              </button>
            </div>
          </form>
        </Modal>
      )}
      {deleting && (
        <Modal
          title={`Delete ${kind === 'projects' ? 'project' : 'task'}?`}
          onClose={() => {
            if (!busy) setDeleting(null);
          }}
        >
          <p>
            Delete “{name(deleting)}”?{' '}
            {kind === 'projects'
              ? 'Associated tasks remain and are unlinked. Conversations and memories are preserved.'
              : 'This removes the task record.'}
          </p>
          {formError && <p role="alert">{formError}</p>}
          <div className="button-row">
            <button className="secondary" disabled={busy} onClick={() => setDeleting(null)}>
              Keep record
            </button>
            <button className="danger-button" disabled={busy} onClick={() => void remove()}>
              Delete record
            </button>
          </div>
        </Modal>
      )}
      <p className="field-help">
        No reminders or background scheduling are enabled. Hub records are retrieved locally when
        you ask Vanessa about projects, tasks, deadlines, or planning.
      </p>
    </section>
  );
}
