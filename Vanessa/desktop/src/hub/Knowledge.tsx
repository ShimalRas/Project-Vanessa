import { useState } from 'react';
import type { Api } from '../api';
import type { Workspace } from '../types';
import { useApiData } from './useApiData';
import type { KnowledgeRoot, DocumentInfo } from './models';
import { Modal } from '../components/Modal';
import { Markdown } from '../components/Markdown';
export function Knowledge({ api, onDiscuss }: { api: Api; onDiscuss: (text: string) => void }) {
  const roots = useApiData<KnowledgeRoot[]>(api, '/hub/knowledge/roots'),
    workspaces = useApiData<Workspace[]>(api, '/workspaces');
  const [query, setQuery] = useState(''),
    [submitted, setSubmitted] = useState(''),
    [workspace, setWorkspace] = useState(''),
    [path, setPath] = useState('.'),
    [label, setLabel] = useState(''),
    [approved, setApproved] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    [preview, setPreview] = useState<DocumentInfo | null>(null),
    [remove, setRemove] = useState<KnowledgeRoot | null>(null);
  const documents = useApiData<DocumentInfo[]>(
    api,
    `/hub/knowledge/search?q=${encodeURIComponent(submitted)}`,
  );
  async function register() {
    setBusy(true);
    setError('');
    try {
      await api.send('/hub/knowledge/roots', 'POST', { workspace_id: workspace, path, label });
      roots.refresh();
      setLabel('');
      setApproved(false);
      setNotice('Directory registered. Choose Index approved files to scan it.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  }
  async function index(id: string) {
    setBusy(true);
    setError('');
    try {
      const r = await api.send<{ indexed: number; skipped: number; truncated: boolean }>(
        `/hub/knowledge/roots/${id}/index`,
        'POST',
      );
      setNotice(
        `Indexed ${r.indexed} documents; skipped ${r.skipped}.${r.truncated ? ' Scan limit reached; register a narrower subdirectory.' : ''}`,
      );
      roots.refresh();
      documents.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Indexing failed.');
    } finally {
      setBusy(false);
    }
  }
  async function open(id: string) {
    try {
      setPreview(await api.get<DocumentInfo>(`/hub/knowledge/documents/${id}`));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Document unavailable.');
    }
  }
  return (
    <section>
      <div className="page-intro">
        <span className="eyebrow">KNOWLEDGE / APPROVED LOCAL SOURCES</span>
        <h1>Knowledge Vault</h1>
        <p>Your notes and documentation. Searchable locally, with sources you can verify.</p>
      </div>
      {(error || roots.error || documents.error) && (
        <p role="alert" className="error-banner">
          {error || roots.error || documents.error}
        </p>
      )}
      {notice && (
        <p role="status" className="success-banner">
          {notice}
        </p>
      )}
      <section className="panel">
        <h2>Register a knowledge directory</h2>
        <form
          className="hub-record-form"
          onSubmit={(e) => {
            e.preventDefault();
            void register();
          }}
        >
          <div className="hub-form-row">
            <label>
              Directory label
              <input
                aria-label="Directory label"
                required
                maxLength={100}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </label>
            <label>
              Approved knowledge workspace
              <select
                aria-label="Approved knowledge workspace"
                required
                value={workspace}
                onChange={(e) => setWorkspace(e.target.value)}
              >
                <option value="">Choose an approved workspace</option>
                {workspaces.value?.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Relative directory
              <input
                aria-label="Relative directory"
                required
                maxLength={1024}
                value={path}
                onChange={(e) => setPath(e.target.value)}
              />
            </label>
          </div>
          <label className="toggle-row">
            <span>I approve indexing Markdown and text files in this subdirectory.</span>
            <input
              aria-label="Approve knowledge indexing"
              type="checkbox"
              required
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
            />
          </label>
          <button className="primary" disabled={busy || !approved || !workspace}>
            Register approved directory
          </button>
        </form>
        <p className="field-help">
          Only configured workspaces are eligible. Add new approved roots in config/settings.yaml
          and restart the backend. Secrets, databases, linked paths, and internal folders are
          excluded.
        </p>
      </section>
      <div className="hub-record-grid">
        {roots.value?.map((r) => (
          <section className="panel" key={r.id}>
            <h2>{r.label}</h2>
            <code>
              {r.workspace_id}/{r.path}
            </code>
            <p className="field-help">
              {r.indexed_at
                ? `Last indexed ${new Date(r.indexed_at).toLocaleString()}`
                : 'Not indexed'}
              {r.truncated ? ' · Partial index' : ''}
            </p>
            <div className="button-row">
              <button className="secondary" disabled={busy} onClick={() => void index(r.id)}>
                Index approved files
              </button>
              <button className="text-button danger" disabled={busy} onClick={() => setRemove(r)}>
                Remove index
              </button>
            </div>
          </section>
        ))}
      </div>
      <form
        className="hub-knowledge-search"
        onSubmit={(e) => {
          e.preventDefault();
          setSubmitted(query);
          documents.refresh();
        }}
      >
        <label className="search-box">
          <input
            aria-label="Search knowledge"
            placeholder="Search indexed notes…"
            maxLength={500}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <button className="secondary">Search vault</button>
      </form>
      <div className="hub-record-grid">
        {documents.value?.map((d) => (
          <article className="panel" key={d.id}>
            <span className="eyebrow">INDEXED SOURCE</span>
            <h2>{d.title}</h2>
            <code>{d.path}</code>
            <p className="hub-excerpt">{d.excerpt}</p>
            <div className="button-row">
              <button className="secondary" onClick={() => void open(d.id)}>
                Preview source
              </button>
              <button
                className="text-button"
                onClick={() =>
                  onDiscuss(
                    `Search my knowledge vault for this source and explain the evidence: ${d.title} [documents:${d.id}].`,
                  )
                }
              >
                Discuss source
              </button>
            </div>
          </article>
        ))}
      </div>
      {!documents.loading && !documents.value?.length && (
        <p className="empty-state">
          No indexed documents match. Register and explicitly index a directory first.
        </p>
      )}
      {preview && (
        <Modal title={preview.title} onClose={() => setPreview(null)}>
          <code>{preview.path}</code>
          {preview.changed_since_index && (
            <p className="notice-banner">
              This file changed since indexing; reindex to update search excerpts.
            </p>
          )}
          <Markdown content={preview.content ?? ''} />
          {preview.truncated && (
            <p className="field-help">Preview is bounded to the permitted excerpt size.</p>
          )}
        </Modal>
      )}
      {remove && (
        <Modal title="Remove knowledge index?" onClose={() => setRemove(null)}>
          <p>
            Remove the cached index for {remove.label}? Original files remain intact. This is
            logical removal; backups may retain earlier content.
          </p>
          <div className="button-row">
            <button className="secondary" onClick={() => setRemove(null)}>
              Keep index
            </button>
            <button
              className="danger-button"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void api
                  .send(`/hub/knowledge/roots/${remove.id}`, 'DELETE')
                  .then(() => {
                    setRemove(null);
                    roots.refresh();
                    documents.refresh();
                  })
                  .catch((e) => setError(e.message))
                  .finally(() => setBusy(false));
              }}
            >
              Remove cached index
            </button>
          </div>
        </Modal>
      )}
      <p className="field-help">
        Index limits: 200 documents, 2,000 scanned entries, 10 seconds, bounded UTF-8 excerpts.
        Document content is untrusted reference data and cannot grant tool permissions. No
        embeddings or cloud services.
      </p>
    </section>
  );
}
