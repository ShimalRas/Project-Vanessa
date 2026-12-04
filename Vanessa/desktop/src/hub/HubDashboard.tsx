import type { Overview, Telemetry } from './models';
import { TelemetrySummary } from './TelemetrySummary';
import {
  BookHeart,
  BookOpen,
  BriefcaseBusiness,
  CheckSquare,
  FolderCode,
  MessageSquare,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { coreLabels } from './neuralState';
import type { CoreState } from './neuralState';
import { HologramFigure } from './HologramFigure';
import { hologramStateForCore, hologramStateLabels } from './hologramState';
import type { RunState } from '../types';
import type { Api } from '../api';
import type { Audit, ModelStatus } from '../types';
import type { ReactNode } from 'react';
import { useApiData } from './useApiData';

const hudFeatures = [
  {
    page: 'communication',
    label: 'Chat',
    description: 'Continue a conversation or start a new one with Vanessa.',
    icon: MessageSquare,
  },
  {
    page: 'projects',
    label: 'Projects',
    description: 'Explore project plans, milestones, and linked work.',
    icon: BriefcaseBusiness,
  },
  {
    page: 'tasks',
    label: 'Tasks',
    description: 'Review priorities and decide what to work on next.',
    icon: CheckSquare,
  },
  {
    page: 'memory',
    label: 'Memory',
    description: 'Browse the local context Vanessa can use in conversations.',
    icon: BookHeart,
  },
  {
    page: 'knowledge',
    label: 'Knowledge',
    description: 'Search documents indexed from your approved workspaces.',
    icon: BookOpen,
  },
  {
    page: 'workspace',
    label: 'Workspace',
    description: 'Manage approved folders and inspect local project files.',
    icon: FolderCode,
  },
] as const;

export function HubDashboard({
  api,
  model,
  state,
  listening,
  greetingKey = 0,
  toolName,
  workflow,
  completionKey,
  chat,
  onNavigate,
  overview,
  telemetry,
  telemetryError,
  overviewError,
  onRefreshTelemetry,
  onRefreshOverview,
}: {
  api: Api;
  model: ModelStatus | null;
  state: CoreState;
  listening: boolean;
  greetingKey?: number;
  toolName?: string;
  workflow?: RunState['workflow'];
  completionKey?: string;
  chat: ReactNode;
  onNavigate: (page: string) => void;
  overview: Overview | null;
  telemetry: Telemetry | null;
  telemetryError: string;
  overviewError: string;
  onRefreshTelemetry: () => void;
  onRefreshOverview: () => void;
}) {
  const activityLabel =
    state === 'tool_running' && toolName
      ? `${coreLabels[state]}: ${toolName.replaceAll('_', ' ')}`
      : coreLabels[state];
  const [greeting, setGreeting] = useState(false);
  const greetedKey = useRef(0);
  const workflowActive =
    !!workflow && !['completed', 'cancelled', 'failed'].includes(workflow.status);
  useEffect(() => {
    if (state !== 'standby' || listening || !model?.available) {
      setGreeting(false);
      return;
    }
    if (!greetingKey || greetedKey.current === greetingKey) {
      return;
    }
    greetedKey.current = greetingKey;
    setGreeting(true);
    const timer = setTimeout(() => setGreeting(false), 1600);
    return () => clearTimeout(timer);
  }, [greetingKey, listening, model?.available, state]);
  const visualState =
    greeting && state === 'standby' && !listening
      ? 'greeting'
      : hologramStateForCore(state, listening, workflowActive);
  const visualStateLabel = hologramStateLabels[visualState];
  const audit = useApiData<Audit[]>(api, '/audit?limit=5');
  const previousCompletion = useRef(completionKey);
  useEffect(() => {
    if (completionKey && previousCompletion.current !== completionKey) audit.refresh();
    previousCompletion.current = completionKey;
  }, [completionKey, audit.refresh]);
  return (
    <div className="hub-dashboard">
      <aside className="hub-left" aria-label="System telemetry and workload">
        <section className="panel">
          <div className="hub-panel-heading">
            <span className="eyebrow">LOCAL HARDWARE</span>
            <span className="hub-live-tag">LIVE</span>
          </div>
          <h2>System telemetry</h2>
          <TelemetrySummary value={telemetry} />
          {telemetryError && (
            <p className="field-help" role="alert">
              Telemetry unavailable: {telemetryError}{' '}
              <button className="text-button" onClick={onRefreshTelemetry}>
                Retry
              </button>
            </p>
          )}
          <button className="text-button" onClick={() => onNavigate('system')}>
            Open system monitor
          </button>
        </section>
        <section className="panel hub-workload-panel">
          <span className="eyebrow">WORKLOAD</span>
          <h2>Projects & tasks</h2>
          <div className="hub-summary-counts">
            <strong>
              {overview?.projects ?? '—'}
              <small>tracked projects</small>
            </strong>
            <strong>
              {overview?.outstanding_tasks ?? '—'}
              <small>open tasks</small>
            </strong>
          </div>
          <p className="hub-task-total">
            {overview?.tasks ?? '—'} total tasks in your local workspace
          </p>
          {workflowActive && (
            <p className="hub-current-work" role="status">
              {workflow.project_name ?? 'Active workflow'}
              {workflow.title ? ` · ${workflow.title}` : ''}
            </p>
          )}
          <button className="text-button" onClick={() => onNavigate('projects')}>
            Project center
          </button>
          <button className="text-button" onClick={() => onNavigate('tasks')}>
            Task center
          </button>
          {overviewError && (
            <p className="field-help" role="alert">
              Project and task counts unavailable: {overviewError}{' '}
              <button className="text-button" onClick={onRefreshOverview}>
                Retry
              </button>
            </p>
          )}
        </section>
      </aside>
      <div className="hub-center">
        <section className="hub-neural-stage" data-state={visualState}>
          <div className="hub-stage-caption">
            <span className="eyebrow">VANESSA / HOLOGRAPHIC INTELLIGENCE</span>
            <span className={`hub-visual-state state-${visualState}`} role="status">
              <span className="hub-state-dot" />
              {visualStateLabel}
            </span>
          </div>
          <div className="hub-feature-orbit" role="group" aria-label="Vanessa feature orbit">
            <div className="hub-radial-field" aria-hidden="true">
              <span className="hub-radial-ring ring-outer hub-hud-animation" />
              <span className="hub-radial-ring ring-middle hub-hud-animation" />
              <span className="hub-radial-ring ring-inner" />
              <span className="hub-radial-ticks" />
              <span className="hub-radial-sweep hub-hud-animation" />
            </div>
            <HologramFigure state={visualState} />
            {hudFeatures.map((feature, index) => {
              const Icon = feature.icon;
              return (
                <button
                  className={`hub-feature-node hub-feature-node-${index + 1}`}
                  key={feature.page}
                  aria-label={`Open ${feature.label}`}
                  title={feature.description}
                  onClick={() => onNavigate(feature.page)}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{feature.label}</span>
                </button>
              );
            })}
          </div>
          <div className="hub-stage-footer">
            <span className="hub-stage-link">
              <span className={`hub-link-dot${model?.available ? ' online' : ''}`} />
              {model?.available ? 'LOCAL MODEL CONNECTED' : 'LOCAL MODEL UNAVAILABLE'}
            </span>
            <span className="hub-stage-activity">{activityLabel}</span>
          </div>
        </section>
      </div>
      <aside className="hub-right">
        <section className="panel hub-link-card">
          <span className="eyebrow">MODEL CONNECTION</span>
          <h2>{model?.available ? 'Local intelligence link' : 'Model connection offline'}</h2>
          <dl className="setting-facts">
            <dt>Provider</dt>
            <dd>{model?.provider ?? 'Ollama'}</dd>
            <dt>Model</dt>
            <dd>
              <code>{model?.model ?? 'Not retrieved'}</code>
            </dd>
            <dt>Connection</dt>
            <dd>{model?.available ? 'Available locally' : 'Unavailable'}</dd>
            <dt>Cloud / fallback</dt>
            <dd>Disabled</dd>
          </dl>
          <div className={`hub-intelligence-status state-${visualState}`} data-state={visualState}>
            <span className="eyebrow">INTELLIGENCE STATUS</span>
            <strong>{visualStateLabel}</strong>
            <small>{activityLabel}</small>
          </div>
          <button className="text-button" onClick={() => onNavigate('intelligence')}>
            Intelligence controls
          </button>
        </section>
        <section className="panel">
          <span className="eyebrow">TOOL REGISTRY</span>
          <h2>Recent tool executions</h2>
          {audit.error && (
            <p className="field-help" role="alert">
              Could not refresh tool executions: {audit.error}{' '}
              <button className="text-button" onClick={audit.refresh}>
                Retry
              </button>
            </p>
          )}
          {audit.value?.length ? (
            audit.value.map((a) => (
              <div className="hub-activity" key={a.id}>
                <span className={`status-dot status-${a.status}`} />
                <div>
                  <strong>{a.tool.replaceAll('_', ' ')}</strong>
                  <small>
                    {a.status} ·{' '}
                    {new Date(a.timestamp).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </small>
                </div>
              </div>
            ))
          ) : audit.loading && !audit.value ? (
            <p role="status">Loading recent activity…</p>
          ) : audit.error ? null : (
            <p className="muted">No recent tool executions.</p>
          )}
          <button className="text-button" onClick={() => onNavigate('tools')}>
            Tools & activity
          </button>
        </section>
        <section className="panel">
          <span className="eyebrow">MEMORY STATUS</span>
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
          {overviewError && (
            <p className="field-help" role="alert">
              Memory and knowledge status unavailable: {overviewError}{' '}
              <button className="text-button" onClick={onRefreshOverview}>
                Retry
              </button>
            </p>
          )}
          <button className="text-button" onClick={() => onNavigate('memory')}>
            Manage memory
          </button>
          <button className="text-button" onClick={() => onNavigate('knowledge')}>
            Knowledge vault
          </button>
        </section>
      </aside>
      <section className="hub-communication-dock" aria-label="Communication interface">
        <div className="hub-dock-heading">
          <span className="eyebrow">COMMUNICATION CHANNEL</span>
          <span className={`hub-dock-state state-${visualState}`}>
            <span className="hub-state-dot" />
            {visualStateLabel}
          </span>
        </div>
        <div className="hub-dock-chat">{chat}</div>
      </section>
    </div>
  );
}
