import { WorkspaceReader } from './hub/WorkspaceReader';
import { useApiData } from './hub/useApiData';
import type { Overview, Telemetry, HubSource, DocumentInfo } from './hub/models';
import { Modal } from './components/Modal';
import { Markdown } from './components/Markdown';
import { InstallApp } from './hub/InstallApp';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Gauge,
  BookHeart,
  BookOpen,
  BriefcaseBusiness,
  CheckSquare,
  FolderCode,
  House,
  Monitor,
  LogOut,
  Maximize2,
  Menu,
  MessageSquare,
  Minimize2,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Api } from './api';
import { applyAppearance, readAppearance, useAppearance } from './appearance';
import { Chat } from './components/Chat';
import { Connection } from './components/Connection';
import { ConversationContext } from './components/ConversationContext';
import { ApprovalCard } from './components/ApprovalCard';
import { useRun } from './useRun';
import { useCore } from './hub/useCore';
import { HubDashboard } from './hub/HubDashboard';
import type {
  Conversation,
  ConversationDetail,
  Message,
  ModelStatus,
  Page,
  RunState,
} from './types';
const navigation = [
  {
    group: 'Start',
    items: [
      { id: 'hub' as Page, label: 'Hub', icon: House },
      { id: 'communication' as Page, label: 'Communication', icon: MessageSquare },
    ],
  },
  {
    group: 'Work',
    items: [
      { id: 'projects' as Page, label: 'Projects', icon: BriefcaseBusiness },
      { id: 'tasks' as Page, label: 'Task Center', icon: CheckSquare },
      { id: 'workspace' as Page, label: 'Workspace', icon: FolderCode },
    ],
  },
  {
    group: 'Knowledge',
    items: [
      { id: 'memory' as Page, label: 'Memory center', icon: BookHeart },
      { id: 'knowledge' as Page, label: 'Knowledge', icon: BookOpen },
    ],
  },
  {
    group: 'System',
    items: [
      { id: 'tools' as Page, label: 'Tools', icon: Activity },
      { id: 'performance' as Page, label: 'Performance', icon: Gauge },
      { id: 'system' as Page, label: 'System Monitor', icon: Monitor },
      { id: 'settings' as Page, label: 'Settings', icon: Settings2 },
    ],
  },
];
const MemoryCenter = lazy(() =>
  import('./components/MemoryCenter').then((m) => ({ default: m.MemoryCenter })),
);
const Workspace = lazy(() =>
  import('./components/Workspace').then((m) => ({ default: m.Workspace })),
);
const Organization = lazy(() =>
  import('./hub/Organization').then((m) => ({ default: m.Organization })),
);
const Knowledge = lazy(() => import('./hub/Knowledge').then((m) => ({ default: m.Knowledge })));
const PerformanceCenter = lazy(() =>
  import('./hub/PerformanceCenter').then((m) => ({ default: m.PerformanceCenter })),
);
const SystemMonitor = lazy(() =>
  import('./hub/SystemMonitor').then((m) => ({ default: m.SystemMonitor })),
);
const IntelligenceCenter = lazy(() =>
  import('./hub/IntelligenceCenter').then((m) => ({ default: m.IntelligenceCenter })),
);
const ActivityCenter = lazy(() =>
  import('./hub/ActivityCenter').then((m) => ({ default: m.ActivityCenter })),
);
const Settings = lazy(() => import('./components/Settings').then((m) => ({ default: m.Settings })));
export default function App() {
  useEffect(() => applyAppearance(readAppearance()), []);
  const appearance = useAppearance();
  const [api, setApi] = useState<Api | null>(null);
  const [page, setPage] = useState<Page>('hub');
  const [sessions, setSessions] = useState<Conversation[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [model, setModel] = useState<ModelStatus | null>(null);
  const [search, setSearch] = useState('');
  const searchConnection = useRef<Api | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [draftMessage, setDraftMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [lastFinish, setLastFinish] = useState<RunState | null>(null);
  const sendLock = useRef(false);
  const [sidebar, setSidebar] = useState(false);
  const [moduleCollapsed, setModuleCollapsed] = useState(false);
  const [moduleMaximized, setModuleMaximized] = useState(false);
  const [composerFocused, setComposerFocused] = useState(false);
  const [prepared, setPrepared] = useState<{ text: string; revision: number }>({
    text: '',
    revision: 0,
  });
  const [sourceMap, setSourceMap] = useState<Record<string, HubSource[]>>({});
  const [sourcePreview, setSourcePreview] = useState<{ title: string; content: string } | null>(
    null,
  );
  const [renameTitle, setRenameTitle] = useState('');
  const [telemetryHistory, setTelemetryHistory] = useState<Telemetry[]>([]);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const generation = useRef(0);
  const job = useRun(api, (run) => {
    setLastFinish(run);
    if (run.status === 'completed') {
      setDraftMessage('');
      if (api && selectedRef.current === run.conversation_id)
        void api
          .get<ConversationDetail>(`/conversations/${run.conversation_id}`)
          .then((value) => {
            setMessages(value.messages);
            job.clear(true);
          })
          .catch(showError);
    } else {
      setError(
        run.status === 'cancelled'
          ? 'Cancelled. Unsaved messages were discarded. Completed tool actions remain in audit history.'
          : (run.error?.message ?? 'Request failed; reload history before retrying actions.'),
      );
    }
    if (api) void loadSessions(api).catch(showError);
  });

  function showError(cause: unknown) {
    setError(cause instanceof Error ? cause.message : 'Local request failed.');
  }
  async function loadSessions(client: Api, query = '') {
    setSessions(await client.get<Conversation[]>(`/conversations?q=${encodeURIComponent(query)}`));
  }
  async function modelStatus(client: Api) {
    try {
      setModel(await client.get<ModelStatus>('/model-status'));
    } catch (cause) {
      setModel({
        available: false,
        mode: 'local-only',
        provider: 'ollama',
        model: 'qwen3:4b-instruct',
        cloud_enabled: false,
        automatic_fallback: false,
        detail: cause instanceof Error ? cause.message : 'Ollama offline',
      });
    }
  }
  async function connect(client: Api) {
    await client.get('/health');
    await Promise.all([loadSessions(client), modelStatus(client)]);
    const active = await client.get<RunState[]>('/runs');
    setApi(client);
    if (active[0]) {
      setSelected(active[0].conversation_id);
      job.attach(active[0]);
    }
  }
  async function select(id: string) {
    if (sendLock.current || !api || (job.active && id !== job.run?.conversation_id)) return;
    const current = ++generation.current;
    setLoading(true);
    setError('');
    setSidebar(false);
    try {
      const detail = await api.get<ConversationDetail>(`/conversations/${id}`);
      if (current === generation.current) {
        setSelected(id);
        setMessages(detail.messages);
        if (!job.active) {
          job.clear();
          setDraftMessage('');
        }
        setPage('communication');
      }
    } catch (cause) {
      showError(cause);
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }
  async function newConversation() {
    if (job.active || sendLock.current) return;
    generation.current++;
    setSelected(null);
    setMessages([]);
    job.clear();
    setDraftMessage('');
    setError('');
    setPage('communication');
    setSidebar(false);
  }
  async function send(text: string) {
    if (!api || job.active || sendLock.current || loading)
      throw new Error('Another local request is already active or the conversation is loading.');
    setDraftMessage(text);
    setPage('communication');
    sendLock.current = true;
    setSending(true);
    setError('');
    let id = selected;
    try {
      if (!id) {
        const session = await api.send<Conversation>('/conversations', 'POST', {
          title: text.slice(0, 60),
        });
        id = session.id;
        setSelected(id);
      }
      const run = await api.send<RunState>(`/conversations/${id}/runs`, 'POST', {
        content: text,
        request_id: crypto.randomUUID(),
      });
      job.attach(run);
      void loadSessions(api).catch(showError);
    } catch (cause) {
      showError(cause);
      throw cause;
    } finally {
      sendLock.current = false;
      setSending(false);
    }
  }
  useEffect(() => {
    if (!api) return;
    if (searchConnection.current !== api) {
      searchConnection.current = api;
      if (!search) return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      void api
        .get<Conversation[]>(`/conversations?q=${encodeURIComponent(search)}`, controller.signal)
        .then(setSessions)
        .catch((cause) => {
          if (!controller.signal.aborted) showError(cause);
        });
    }, 250);
    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [api, search]);
  useEffect(() => {
    if (api && selected && job.run?.conversation_id === selected && !messages.length)
      void api
        .get<ConversationDetail>(`/conversations/${selected}`)
        .then((value) => setMessages(value.messages))
        .catch(showError);
  }, [api, selected]);

  const health = useApiData<{ status: string }>(api, '/health', {
    interval: appearance.quality === 'low' ? 30000 : 15000,
  });
  const modelInfo = useApiData<ModelStatus>(api, '/model-status', { interval: 30000 });
  useEffect(() => {
    if (modelInfo.value) setModel(modelInfo.value);
    if (modelInfo.error)
      setModel((current) =>
        current ? { ...current, available: false, detail: modelInfo.error } : null,
      );
  }, [modelInfo.value, modelInfo.error]);
  const interval =
    Math.max(appearance.quality === 'low' ? 30 : 5, appearance.telemetryInterval) * 1000;
  const telemetry = useApiData<Telemetry>(api, '/hub/telemetry', {
    interval,
    enabled: page === 'system',
  });
  const overview = useApiData<Overview>(api, '/hub/overview', {
    interval: 15000,
    enabled: page === 'memory',
  });
  useEffect(() => {
    if (telemetry.value) setTelemetryHistory((items) => [...items, telemetry.value!].slice(-30));
  }, [telemetry.value]);
  useEffect(() => {
    if (!api || !selected) {
      setSourceMap({});
      return;
    }
    const abort = new AbortController();
    void api
      .get<{ message_id: number; sources: HubSource[] }[]>(
        `/hub/conversations/${selected}/sources`,
        abort.signal,
      )
      .then((rows) =>
        setSourceMap(Object.fromEntries(rows.map((r) => [String(r.message_id), r.sources]))),
      )
      .catch(() => {
        if (!abort.signal.aborted) setSourceMap({});
      });
    return () => abort.abort();
  }, [api, selected, lastFinish?.id]);
  const prepare = (text: string) => {
    setPrepared((value) => ({ text, revision: value.revision + 1 }));
    setPage('communication');
  };
  async function openSource(source: HubSource) {
    if (!api) return;
    try {
      if (source.kind === 'memories') {
        const value = await api.get<{ content: string }>(`/hub/memory/${source.id}`);
        setSourcePreview({ title: 'Retrieved memory', content: value.content });
      } else if (source.kind === 'documents') {
        const value = await api.get<DocumentInfo>(`/hub/knowledge/documents/${source.id}`);
        setSourcePreview({ title: value.title, content: value.content ?? '' });
      } else {
        const value = await api.get(`/hub/${source.kind}/${source.id}`);
        setSourcePreview({ title: source.title, content: JSON.stringify(value, null, 2) });
      }
    } catch (cause) {
      showError(cause);
    }
  }
  const coreState = useCore({
    connected: !!api && !health.error,
    modelAvailable: !!model?.available,
    active: job.active,
    partial: job.partial,
    stage: job.run?.stage,
    approval: !!job.approval,
    error,
    completionKey: lastFinish?.status === 'completed' ? lastFinish.id : undefined,
  });
  const [clock, setClock] = useState(new Date());
  useEffect(() => {
    setModuleCollapsed(false);
    setModuleMaximized(false);
  }, [page]);
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState !== 'hidden') setClock(new Date());
    }, 10000);
    const visible = () => {
      document.documentElement.dataset.pageHidden = String(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', visible);
    visible();
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
  const chat = (
    <Chat
      contextPanel={
        <ConversationContext
          key={selected || 'new'}
          api={api}
          conversationId={selected}
          refreshKey={lastFinish?.id}
          active={job.active}
        />
      }
      prepared={prepared}
      sources={sourceMap}
      onSource={(source) => void openSource(source)}
      messages={messages}
      active={job.active}
      partial={job.partial}
      draftMessage={draftMessage}
      status={job.run?.status}
      stage={job.run?.stage}
      results={job.results}
      workflow={job.run?.workflow}
      operation={job.run?.tool_operation}
      disabled={loading || sending}
      onSend={send}
      onCancel={() => void job.cancel()}
      onNew={() => void newConversation()}
      onPresenceChange={setComposerFocused}
      minimal={page !== 'communication'}
    />
  );
  if (!api) return <Connection onConnect={connect} />;
  const moduleTitle =
    page === 'performance' || page === 'intelligence'
      ? 'Intelligence & Performance'
      : (navigation.flatMap((group) => group.items).find((item) => item.id === page)?.label ??
        'Application module');
  return (
    <div className="hub-shell orbital-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      {sidebar && (
        <button
          type="button"
          className="orbital-nav-backdrop"
          aria-label="Close navigation menu"
          onClick={() => setSidebar(false)}
        />
      )}
      <aside
        className="hub-rail orbital-nav-panel"
        aria-label="Optional navigation menu"
        hidden={!sidebar}
      >
        <div className="hub-logo">VH</div>
        <nav className="hub-nav" id="main-navigation" aria-label="Main navigation">
          {navigation.map(({ group, items }) => (
            <div className="hub-nav-group" key={group} role="group" aria-label={group}>
              <span>{group}</span>
              {items.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  title={label}
                  aria-label={label}
                  aria-current={page === id ? 'page' : undefined}
                  className={page === id ? 'selected' : ''}
                  onClick={() => {
                    setPage(id);
                    setSidebar(false);
                  }}
                >
                  <Icon size={18} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
        <button
          className="icon-button hub-disconnect"
          aria-label="Disconnect from backend"
          onClick={() => {
            setApi(null);
            setMessages([]);
            setSessions([]);
            job.clear();
          }}
        >
          <LogOut size={17} />
        </button>
        <button
          className="icon-button orbital-nav-close"
          aria-label="Close navigation"
          onClick={() => setSidebar(false)}
        >
          <X size={18} />
        </button>
      </aside>
      <div className="hub-workspace">
        <header className="hub-topbar orbital-topbar">
          <button
            className="icon-button orbital-menu-toggle"
            aria-label={sidebar ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={sidebar}
            aria-controls="main-navigation"
            onClick={() => setSidebar((value) => !value)}
          >
            <Menu size={19} />
          </button>
          <div className="hub-brand">
            <strong>VANESSA HUB</strong>
            <span>LOCAL INTELLIGENCE ENVIRONMENT</span>
          </div>
          <div className="hub-top-status">
            <InstallApp />
            <div className="hub-clock">
              <time>{clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
              {clock.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}
            </div>
            <div className="model-pill" title={model?.detail}>
              <span className={`status-dot ${model?.available ? '' : 'offline'}`} />
              <span>{model?.available ? 'Local model connected' : 'Local model offline'}</span>
              <button
                className="text-button hub-model-link"
                onClick={() => setPage('intelligence')}
              >
                {model?.model ?? 'Intelligence'}
              </button>
              <button
                className="icon-button"
                aria-label="Refresh model connection"
                onClick={() => void modelStatus(api)}
              >
                <RefreshCw size={12} />
              </button>
            </div>
          </div>
        </header>
        {health.error && (
          <div className="notice-banner" role="status">
            Local backend connection interrupted. Start the local services, then refresh model
            connection.{' '}
            <button className="text-button" onClick={health.refresh}>
              Retry backend connection
            </button>
          </div>
        )}
        {error && (
          <div className="error-banner app-error" role="alert">
            <span>{error}</span>
            <button className="icon-button" aria-label="Dismiss error" onClick={() => setError('')}>
              <X size={15} />
            </button>
          </div>
        )}
        {job.streamError && (
          <div className="notice-banner" role="status">
            {job.streamError}
            <button className="text-button" onClick={job.reconnect}>
              Reconnect response
            </button>
          </div>
        )}
        {job.approval && (
          <div className="global-approval">
            <ApprovalCard
              approval={job.approval}
              busy={job.decisionBusy}
              onDecide={(value) => void job.decide(value)}
            />
          </div>
        )}
        <main id="main-content" className="hub-content orbital-content">
          {page === 'hub' ? (
            <HubDashboard
              model={model}
              state={coreState}
              listening={composerFocused}
              workflow={job.run?.workflow}
              chat={chat}
              onNavigate={setPage}
            />
          ) : (
            <section
              className={`orbital-module-window${moduleCollapsed ? ' is-collapsed' : ''}${moduleMaximized ? ' is-maximized' : ''}`}
              aria-labelledby="orbital-module-title"
            >
              <header className="orbital-module-header">
                <button
                  type="button"
                  className="orbital-module-return"
                  onClick={() => setPage('hub')}
                  aria-label="Return to Hub"
                  title="Return to Hub"
                >
                  <ArrowLeft size={17} />
                  <span>HUB</span>
                </button>
                <div className="orbital-module-heading">
                  <span className="orbital-module-kicker">CONNECTED SUBSYSTEM</span>
                  <h1 id="orbital-module-title">{moduleTitle}</h1>
                </div>
                {(page === 'intelligence' || page === 'performance') && (
                  <div className="orbital-module-subnav" aria-label="Intelligence and performance">
                    <button
                      type="button"
                      className={page === 'intelligence' ? 'selected' : ''}
                      aria-current={page === 'intelligence' ? 'page' : undefined}
                      onClick={() => setPage('intelligence')}
                    >
                      Intelligence
                    </button>
                    <button
                      type="button"
                      className={page === 'performance' ? 'selected' : ''}
                      aria-current={page === 'performance' ? 'page' : undefined}
                      onClick={() => setPage('performance')}
                    >
                      Performance
                    </button>
                  </div>
                )}
                <div
                  className={`orbital-module-core state-${coreState}`}
                  aria-label={`Vanessa core ${coreState.replaceAll('_', ' ')}`}
                >
                  <span className="orbital-module-core-glyph">V</span>
                  <span>
                    <strong>VANESSA CORE</strong>
                    <small>{coreState.replaceAll('_', ' ')}</small>
                  </span>
                </div>
                <div className="orbital-module-actions">
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setModuleCollapsed((value) => !value)}
                    aria-label={moduleCollapsed ? 'Expand module' : 'Collapse module'}
                    title={moduleCollapsed ? 'Expand module' : 'Collapse module'}
                    aria-expanded={!moduleCollapsed}
                  >
                    {moduleCollapsed ? <Maximize2 size={16} /> : <Minimize2 size={16} />}
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setModuleMaximized((value) => !value)}
                    aria-label={
                      moduleMaximized ? 'Restore module size' : 'Expand module to full screen'
                    }
                    title={moduleMaximized ? 'Restore module size' : 'Expand module to full screen'}
                    aria-pressed={moduleMaximized}
                  >
                    {moduleMaximized ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => setPage('hub')}
                    aria-label="Close module"
                    title="Close module"
                  >
                    <X size={17} />
                  </button>
                </div>
              </header>
              {!moduleCollapsed && (
                <div className="orbital-module-content">
                  {page === 'communication' ? (
                    <div className="hub-communication">
                      <aside className="hub-sessions" aria-label="Conversation history">
                        <h2>
                          Our conversations
                          <button
                            className="icon-button"
                            aria-label="Start new conversation"
                            disabled={job.active || sending}
                            onClick={() => void newConversation()}
                          >
                            <Plus size={15} />
                          </button>
                        </h2>
                        <label className="search-box">
                          <Search size={13} />
                          <input
                            aria-label="Search conversations"
                            placeholder="Search our conversations…"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                          />
                        </label>
                        {selected && (
                          <details className="hub-conversation-actions">
                            <summary>Conversation actions</summary>
                            <form
                              onSubmit={(e) => {
                                e.preventDefault();
                                void api
                                  .send<Conversation>(`/conversations/${selected}`, 'PUT', {
                                    title: renameTitle,
                                  })
                                  .then(() => {
                                    setRenameTitle('');
                                    void loadSessions(api);
                                  })
                                  .catch(showError);
                              }}
                            >
                              <label>
                                Conversation title
                                <input
                                  aria-label="Conversation title"
                                  required
                                  maxLength={200}
                                  value={renameTitle}
                                  onChange={(e) => setRenameTitle(e.target.value)}
                                />
                              </label>
                              <button className="secondary" disabled={job.active || sending}>
                                Rename conversation
                              </button>
                            </form>
                            <button
                              className="text-button"
                              onClick={() =>
                                void api
                                  .get(`/conversations/${selected}`)
                                  .then((value) => {
                                    const blob = new Blob([JSON.stringify(value, null, 2)], {
                                      type: 'application/json',
                                    });
                                    const url = URL.createObjectURL(blob);
                                    const link = document.createElement('a');
                                    link.href = url;
                                    link.download = `vanessa-conversation-${selected}.json`;
                                    link.click();
                                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                                  })
                                  .catch(showError)
                              }
                            >
                              Export conversation JSON
                            </button>
                          </details>
                        )}
                        <div className="session-list">
                          {sessions.map((session) => (
                            <button
                              key={session.id}
                              className={`session ${session.id === selected ? 'current' : ''}`}
                              disabled={job.active && session.id !== job.run?.conversation_id}
                              onClick={() => void select(session.id)}
                            >
                              <span>{session.title}</span>
                              <small>
                                {new Date(session.updated_at).toLocaleDateString([], {
                                  month: 'short',
                                  day: 'numeric',
                                })}
                              </small>
                            </button>
                          ))}
                        </div>
                      </aside>
                      {chat}
                    </div>
                  ) : (
                    <div className="hub-page">
                      <Suspense fallback={<p role="status">Opening your space…</p>}>
                        {page === 'memory' ? (
                          <>
                            <div className="hub-stat-strip" aria-label="Memory statistics">
                              <span>
                                Active records{' '}
                                <strong>{overview.value?.memory.active ?? 'Unavailable'}</strong>
                              </span>
                              <span>
                                Confirmed{' '}
                                <strong>{overview.value?.memory.confirmed ?? 'Unavailable'}</strong>
                              </span>
                              <span>
                                Review candidates{' '}
                                <strong>
                                  {overview.value?.memory.candidates ?? 'Unavailable'}
                                </strong>
                              </span>
                              <button className="text-button" onClick={overview.refresh}>
                                Refresh memory statistics
                              </button>
                            </div>
                            <MemoryCenter api={api} onConversation={(id) => void select(id)} />
                          </>
                        ) : page === 'workspace' ? (
                          <>
                            <Workspace api={api} active={job.active} recentResults={job.results} />
                            <WorkspaceReader api={api} active={job.active} onPrepare={prepare} />
                          </>
                        ) : page === 'projects' || page === 'tasks' ? (
                          <Organization key={page} api={api} kind={page} onDiscuss={prepare} />
                        ) : page === 'knowledge' ? (
                          <Knowledge api={api} onDiscuss={prepare} />
                        ) : page === 'system' ? (
                          <SystemMonitor
                            value={telemetry.value}
                            error={telemetry.error}
                            history={telemetryHistory}
                            refresh={telemetry.refresh}
                          />
                        ) : page === 'performance' ? (
                          <PerformanceCenter
                            api={api}
                            active={job.active}
                            onChanged={() => void modelStatus(api)}
                          />
                        ) : page === 'intelligence' ? (
                          <IntelligenceCenter
                            api={api}
                            active={job.active}
                            onModelChanged={() => void modelStatus(api)}
                          />
                        ) : page === 'tools' ? (
                          <ActivityCenter api={api} onPrepare={prepare} />
                        ) : (
                          <Settings
                            api={api}
                            model={model}
                            active={job.active}
                            onIntelligence={() => setPage('intelligence')}
                          />
                        )}
                      </Suspense>
                    </div>
                  )}
                </div>
              )}
              {page !== 'communication' && (
                <section className="orbital-communication-dock" aria-label="Quick communication">
                  {chat}
                </section>
              )}
            </section>
          )}
        </main>
        {sourcePreview && (
          <Modal title={sourcePreview.title} onClose={() => setSourcePreview(null)}>
            <Markdown content={sourcePreview.content} />
          </Modal>
        )}
        <div className="hub-bottom-status">
          <ShieldCheck size={11} />
          LOCAL ONLY <span>Ollama · {model?.model ?? 'Model not retrieved'}</span>
          <span>Cloud disabled · Paid fallback disabled</span>
          <span>{coreState.replaceAll('_', ' ')}</span>
        </div>
      </div>
    </div>
  );
}
