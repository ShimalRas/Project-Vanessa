import {
  BookHeart,
  BookOpen,
  BriefcaseBusiness,
  CheckSquare,
  Cpu,
  FolderCode,
  MessageSquare,
  Settings2,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import type { ModelStatus, Page, RunState } from '../types';
import type { CoreState } from './neuralState';
import { hudStateForCore, hudStateLabels } from './hudState';
import { PresentationStage } from './PresentationStage';

const hudFeatures: {
  page: Exclude<Page, 'hub' | 'performance'>;
  label: string;
  description: string;
  icon: typeof MessageSquare;
}[] = [
  {
    page: 'communication',
    label: 'Communication',
    description: 'Open your conversations with Vanessa.',
    icon: MessageSquare,
  },
  {
    page: 'projects',
    label: 'Projects',
    description: 'Explore project plans, milestones, and linked work.',
    icon: BriefcaseBusiness,
  },
  {
    page: 'workspace',
    label: 'Workspace',
    description: 'Manage approved folders and inspect local project files.',
    icon: FolderCode,
  },
  {
    page: 'tasks',
    label: 'Task Center',
    description: 'Review priorities and decide what to work on next.',
    icon: CheckSquare,
  },
  {
    page: 'memory',
    label: 'Memory',
    description: 'Browse Vanessa’s local conversational memory.',
    icon: BookHeart,
  },
  {
    page: 'knowledge',
    label: 'Knowledge',
    description: 'Search documents indexed from approved workspaces.',
    icon: BookOpen,
  },
  {
    page: 'system',
    label: 'System Monitor',
    description: 'Inspect local hardware telemetry and system status.',
    icon: Cpu,
  },
  {
    page: 'tools',
    label: 'Tools',
    description: 'Review tool permissions, activity, and execution history.',
    icon: Wrench,
  },
  {
    page: 'intelligence',
    label: 'Intelligence',
    description: 'Configure local intelligence and performance.',
    icon: Sparkles,
  },
  {
    page: 'settings',
    label: 'Settings',
    description: 'Adjust Vanessa’s appearance and application preferences.',
    icon: Settings2,
  },
];

export function HubDashboard({
  model,
  state,
  listening,
  workflow,
  chat,
  onNavigate,
}: {
  model: ModelStatus | null;
  state: CoreState;
  listening: boolean;
  workflow?: RunState['workflow'];
  chat: ReactNode;
  onNavigate: (page: Page) => void;
}) {
  const workflowActive =
    !!workflow && !['completed', 'cancelled', 'failed'].includes(workflow.status);
  const visualState = hudStateForCore(state, listening, workflowActive);
  const visualStateLabel = hudStateLabels[visualState];

  return (
    <div className="orbital-dashboard" data-state={visualState}>
      <section className="orbital-stage" aria-label="Vanessa intelligence environment">
        <div className="orbital-coordinate orbital-coordinate-top" aria-hidden="true">
          <span>VANESSA / PERSONAL INTELLIGENCE</span>
          <span className={`orbital-state state-${visualState}`} role="status">
            <i />
            {visualStateLabel}
          </span>
        </div>

        <div className="orbital-field" aria-hidden="true">
          <span className="orbital-ring orbital-ring-outer" />
          <span className="orbital-ring orbital-ring-segmented" />
          <span className="orbital-ring orbital-ring-middle" />
          <span className="orbital-ring orbital-ring-inner" />
          <span className="orbital-calibration" />
          <span className="orbital-crosshair" />
          <span className="orbital-scan" />
        </div>

        <PresentationStage state={visualState} label={visualStateLabel} />

        <nav className="orbital-controls" aria-label="Orbital subsystems">
          {hudFeatures.map((feature, index) => {
            const Icon = feature.icon;
            return (
              <div
                className="orbital-control-anchor"
                key={feature.page}
                style={
                  {
                    '--orbit-angle': `${index * 36}deg`,
                    '--orbit-counter-angle': `${index * -36}deg`,
                  } as CSSProperties
                }
              >
                <button
                  type="button"
                  className="orbital-control"
                  aria-label={`Open ${feature.label}`}
                  title={feature.description}
                  onClick={() => onNavigate(feature.page)}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>{feature.label}</span>
                </button>
              </div>
            );
          })}
        </nav>

        <div className="orbital-stage-readout">
          <span className={`orbital-link-indicator${model?.available ? ' online' : ''}`} />
          <span>{model?.available ? 'LOCAL MODEL LINK' : 'LOCAL MODEL OFFLINE'}</span>
          <span className="orbital-readout-divider" />
          <span>{model?.model ?? 'Ollama'}</span>
        </div>
      </section>

      <section className="orbital-communication-dock" aria-label="Quick communication">
        {chat}
      </section>
    </div>
  );
}
