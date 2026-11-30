import { useEffect, useState } from 'react';
import {
  BookHeart,
  CalendarDays,
  Heart,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { FormEvent } from 'react';
import { Api } from '../api';
import type { Memory, MemoryCategory, MemoryDraft } from '../types';
import { Modal } from './Modal';

const categories: MemoryCategory[] = [
  'personal',
  'relationship',
  'project',
  'episodic',
  'knowledge',
];
const categoryNames = {
  personal: 'About you',
  relationship: 'Our connection',
  project: 'Projects',
  episodic: 'Moments',
  knowledge: 'Knowledge',
};
const blank: MemoryDraft = { content: '', category: 'personal', kind: 'factual', importance: 50 };

export function MemoryCenter({
  api,
  onConversation,
}: {
  api: Api;
  onConversation: (id: string) => void;
}) {
  const [items, setItems] = useState<Memory[]>([]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<Memory | 'new' | null>(null);
  const [draft, setDraft] = useState<MemoryDraft>(blank);
  const [deleting, setDeleting] = useState<Memory | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timeout = setTimeout(() => {
      const filters = new URLSearchParams({ q: query, limit: '25', offset: String(offset) });
      if (category) filters.set('category', category);
      void api
        .get<Memory[]>(`/memories?${filters}`, controller.signal)
        .then((rows) => {
          setItems(rows.slice(0, 24));
          setMore(rows.length > 24);
        })
        .catch((cause) => {
          if (!controller.signal.aborted)
            setError(cause instanceof Error ? cause.message : 'Unable to read memories.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 200);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [api, query, category, offset, revision]);
  function edit(value: Memory | 'new') {
    setEditing(value);
    setFormError('');
    setDraft(
      value === 'new'
        ? { ...blank }
        : {
            content: value.content,
            category: value.category,
            kind: value.kind,
            importance: value.importance,
          },
    );
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      await api.send(
        editing === 'new' ? '/memories' : `/memories/${(editing as Memory).id}`,
        editing === 'new' ? 'POST' : 'PUT',
        draft,
      );
      setEditing(null);
      setOffset(0);
      setRevision((value) => value + 1);
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Unable to save memory.');
    } finally {
      setBusy(false);
    }
  }
  async function forget() {
    if (!deleting) return;
    setBusy(true);
    setFormError('');
    try {
      await api.send(`/memories/${deleting.id}`, 'DELETE');
      setDeleting(null);
      setRevision((value) => value + 1);
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'Unable to forget memory.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="memory-center">
      <div className="page-heading">
        <div className="page-intro">
          <span className="eyebrow">THE THINGS THAT MATTER</span>
          <h1>A little more remembered.</h1>
          <p>Your preferences, projects, and moments. Yours to keep, change, or let go.</p>
        </div>
        <button className="primary" onClick={() => edit('new')}>
          <Plus size={15} /> Add memory
        </button>
      </div>
      <div className="memory-note">
        <BookHeart size={22} />
        <div>
          <strong>Continuity, with you in control.</strong>
          <p>
            Confirmed memories help Vanessa pick up the thread across conversations. Fiction stays
            labeled; unverified candidates remain unconfirmed.
          </p>
        </div>
        <span className="badge success">LOCAL SQLITE</span>
      </div>
      <div className="section-toolbar">
        <div className="category-tabs" role="group" aria-label="Filter memories by category">
          <button
            className={!category ? 'active' : ''}
            onClick={() => {
              setCategory('');
              setOffset(0);
            }}
          >
            All memories
          </button>
          {categories.map((value) => (
            <button
              key={value}
              className={category === value ? 'active' : ''}
              onClick={() => {
                setCategory(value);
                setOffset(0);
              }}
            >
              {categoryNames[value]}
            </button>
          ))}
        </div>
        <button
          className="icon-button"
          aria-label="Refresh memories"
          onClick={() => setRevision((value) => value + 1)}
        >
          <RefreshCw size={15} />
        </button>
      </div>
      <label className="search-box memory-search">
        <Search size={16} />
        <input
          aria-label="Search memories"
          value={query}
          placeholder="Find a detail, a project, a moment…"
          maxLength={500}
          onChange={(event) => {
            setQuery(event.target.value);
            setOffset(0);
          }}
        />
      </label>
      {error && (
        <p role="alert" className="error-banner">
          {error}
        </p>
      )}
      {loading ? (
        <p className="empty-state" role="status">
          Opening your memories…
        </p>
      ) : items.length ? (
        <div className="memory-grid">
          {items.map((memory) => (
            <article className={`memory-card category-${memory.category}`} key={memory.id}>
              <div className="memory-card-top">
                <span className="category-label">
                  <Heart size={13} /> {categoryNames[memory.category]}
                </span>
                <div>
                  <button
                    className="icon-button"
                    aria-label={`Edit memory: ${memory.content.slice(0, 35)}`}
                    onClick={() => edit(memory)}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    className="icon-button"
                    aria-label={`Delete memory: ${memory.content.slice(0, 35)}`}
                    onClick={() => {
                      setDeleting(memory);
                      setFormError('');
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <p className="memory-content">{memory.content}</p>
              <div className="memory-metadata">
                <span
                  className={`badge ${memory.verification === 'user_confirmed' ? 'success' : 'warning'}`}
                >
                  {memory.verification === 'user_confirmed' ? 'Confirmed' : 'Unverified'}
                </span>
                {memory.kind === 'fiction' && <span className="badge warning">Fiction</span>}
                <span>Importance {memory.importance}</span>
              </div>
              <footer>
                <span>
                  <CalendarDays size={12} />{' '}
                  {new Date(memory.updated_at).toLocaleDateString([], {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </span>
                <span>Source: {memory.source}</span>
              </footer>
              {memory.source_session_id && (
                <button
                  className="text-button source-link"
                  onClick={() => onConversation(memory.source_session_id!)}
                >
                  View source conversation
                </button>
              )}
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <BookHeart size={28} />
          <h2>
            {query || category ? 'No matching memories.' : 'A fresh page for the little details.'}
          </h2>
          <p>
            {query || category
              ? 'Try another phrase or category.'
              : 'Save something you’d like Vanessa to remember.'}
          </p>
        </div>
      )}
      <div className="pagination">
        <button
          className="secondary"
          disabled={offset === 0 || loading}
          onClick={() => setOffset((value) => Math.max(0, value - 24))}
        >
          Previous
        </button>
        <span>Page {offset / 24 + 1}</span>
        <button
          className="secondary"
          disabled={!more || loading}
          onClick={() => setOffset((value) => value + 24)}
        >
          Next
        </button>
      </div>
      {editing && (
        <Modal
          title={editing === 'new' ? 'Something worth remembering.' : 'Make this memory yours.'}
          onClose={() => {
            if (!busy) setEditing(null);
          }}
        >
          <form onSubmit={(event) => void save(event)}>
            <label htmlFor="memory-content">Memory</label>
            <textarea
              id="memory-content"
              value={draft.content}
              onChange={(event) => setDraft({ ...draft, content: event.target.value })}
              required
              maxLength={4000}
              rows={5}
            />
            <div className="form-grid">
              <label>
                Category
                <select
                  aria-label="Memory category"
                  value={draft.category}
                  onChange={(event) =>
                    setDraft({ ...draft, category: event.target.value as MemoryCategory })
                  }
                >
                  {categories.map((value) => (
                    <option value={value} key={value}>
                      {categoryNames[value]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Context
                <select
                  aria-label="Memory context"
                  value={draft.kind}
                  onChange={(event) =>
                    setDraft({ ...draft, kind: event.target.value as 'factual' | 'fiction' })
                  }
                >
                  <option value="factual">Real-life fact or preference</option>
                  <option value="fiction">Fiction / roleplay</option>
                </select>
              </label>
            </div>
            <label htmlFor="memory-importance">Importance · {draft.importance}</label>
            <input
              id="memory-importance"
              type="range"
              min={0}
              max={100}
              value={draft.importance}
              onChange={(event) => setDraft({ ...draft, importance: Number(event.target.value) })}
            />
            <p className="field-help">
              Saving confirms this as your statement. This edits local memory, not the source
              conversation.
            </p>
            {formError && (
              <p role="alert" className="error-banner">
                {formError}
              </p>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => setEditing(null)}
              >
                Cancel
              </button>
              <button className="primary" disabled={busy || !draft.content.trim()}>
                {busy ? 'Saving…' : 'Save memory'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {deleting && (
        <Modal
          title="Let this memory go?"
          onClose={() => {
            if (!busy) setDeleting(null);
          }}
        >
          <p>
            This clears the saved memory’s text and removes it from future retrieval. Original chat
            messages and existing database backups are separate.
          </p>
          <blockquote className="delete-preview">{deleting.content.slice(0, 240)}</blockquote>
          {formError && (
            <p role="alert" className="error-banner">
              {formError}
            </p>
          )}
          <div className="modal-actions">
            <button className="secondary" disabled={busy} onClick={() => setDeleting(null)}>
              Keep memory
            </button>
            <button className="danger" disabled={busy} onClick={() => void forget()}>
              {busy ? 'Forgetting…' : 'Forget memory'}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
