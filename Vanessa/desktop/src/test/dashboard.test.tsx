import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Api } from '../api';
import { HubDashboard } from '../hub/HubDashboard';
import type { Overview, Telemetry } from '../hub/models';

type DashboardProps = Parameters<typeof HubDashboard>[0];
type DashboardOverrides = Partial<Omit<DashboardProps, 'api' | 'onNavigate'>>;

function dashboard(api: Api, onNavigate = vi.fn(), overrides: DashboardOverrides = {}) {
  return (
    <HubDashboard
      api={api}
      model={null}
      state="standby"
      listening={false}
      chat={<div>Chat UI</div>}
      onNavigate={onNavigate}
      overview={null}
      telemetry={null}
      telemetryError=""
      overviewError=""
      onRefreshTelemetry={vi.fn()}
      onRefreshOverview={vi.fn()}
      {...overrides}
    />
  );
}

describe('Vanessa HUD dashboard', () => {
  it('renders the hologram, orbit shortcuts, and communication dock', () => {
    const api = new Api('fixture');
    vi.spyOn(api, 'get').mockResolvedValue([]);
    const { container } = render(dashboard(api));
    const stage = screen.getByRole('group', { name: 'Vanessa feature orbit' });
    const communication = screen.getByRole('region', { name: 'Communication interface' });

    expect(screen.getByRole('img', { name: /holographic feminine AI projection/i })).toBeVisible();
    expect(within(stage).getByRole('button', { name: 'Open Chat' })).toBeInTheDocument();
    expect(within(stage).getByRole('button', { name: 'Open Projects' })).toBeInTheDocument();
    expect(communication).toHaveTextContent('Chat UI');
    expect(container.querySelector('.hub-chat-projection')).not.toBeInTheDocument();
  });

  it('opens existing application sections from their orbit controls', () => {
    const api = new Api('fixture');
    const onNavigate = vi.fn();
    vi.spyOn(api, 'get').mockResolvedValue([]);
    render(dashboard(api, onNavigate));

    fireEvent.click(screen.getByRole('button', { name: 'Open Projects' }));
    expect(onNavigate).toHaveBeenCalledWith('projects');
    fireEvent.click(screen.getByRole('button', { name: 'Open Chat' }));
    expect(onNavigate).toHaveBeenCalledWith('communication');
  });

  it('shows live telemetry and workload values from the supplied overview', () => {
    const api = new Api('fixture');
    vi.spyOn(api, 'get').mockResolvedValue([]);
    const telemetry: Telemetry = {
      sampled_at: '2026-11-30T00:00:00Z',
      cpu_percent: 42.5,
      cpu_model: 'Fixture CPU',
      logical_cores: 8,
      cpu_status: 'available',
      ram: { total_bytes: 16 * 1024 ** 3, used_bytes: 8 * 1024 ** 3, percent: 50 },
      storage: { total_bytes: 512 * 1024 ** 3, used_bytes: 128 * 1024 ** 3, percent: 25 },
      uptime_seconds: 3600,
      battery: null,
      gpu: {
        available: true,
        name: 'Fixture GPU',
        percent: 38.2,
        vram_used_mib: 1024,
        vram_total_mib: 8192,
        temperature_c: 55,
      },
      cpu_temperature_c: 50,
      temperature_status: 'available',
      collection_ms: 5,
      source: 'fixture',
    };
    const overview: Overview = {
      projects: 3,
      tasks: 8,
      outstanding_tasks: 2,
      documents: 4,
      conversations: 1,
      memory: { active: 5, confirmed: 4, candidates: 1, deleted: 0, by_category: {} },
      activity: [],
    };
    render(dashboard(api, vi.fn(), { telemetry, overview }));

    const systems = screen.getByRole('complementary', {
      name: 'System telemetry and workload',
    });
    expect(within(systems).getByText('CPU')).toBeInTheDocument();
    expect(within(systems).getByText('42.5%')).toBeInTheDocument();
    expect(within(systems).getByText('50.0%')).toBeInTheDocument();
    expect(within(systems).getByText('38.2%')).toBeInTheDocument();
    expect(within(systems).getByText('Fixture GPU')).toBeInTheDocument();
    expect(within(systems).getByText('3')).toBeInTheDocument();
    expect(within(systems).getByText('8 total tasks in your local workspace')).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
  });

  it('maps actual core activity and composer focus to hologram states', () => {
    const api = new Api('fixture');
    vi.spyOn(api, 'get').mockResolvedValue([]);
    const { rerender } = render(
      dashboard(api, vi.fn(), { state: 'tool_running', toolName: 'search_files' }),
    );
    expect(document.querySelector('.hub-neural-stage')).toHaveAttribute(
      'data-state',
      'executing_tool',
    );

    rerender(dashboard(api, vi.fn(), { state: 'standby', listening: true }));
    expect(document.querySelector('.hub-neural-stage')).toHaveAttribute('data-state', 'listening');

    rerender(
      dashboard(api, vi.fn(), {
        state: 'thinking',
        workflow: { id: 'workflow-1', status: 'running', title: 'Review project' },
      }),
    );
    expect(document.querySelector('.hub-neural-stage')).toHaveAttribute('data-state', 'working');

    rerender(dashboard(api, vi.fn(), { state: 'error' }));
    expect(document.querySelector('.hub-neural-stage')).toHaveAttribute('data-state', 'error');
  });

  it('greets only after a connected local model event', () => {
    const api = new Api('fixture');
    vi.spyOn(api, 'get').mockResolvedValue([]);
    const { rerender } = render(
      dashboard(api, vi.fn(), {
        greetingKey: 1,
        model: {
          available: true,
          mode: 'local-only',
          provider: 'ollama',
          model: 'qwen3:4b-instruct',
          cloud_enabled: false,
          automatic_fallback: false,
        },
      }),
    );
    expect(document.querySelector('.hub-neural-stage')).toHaveAttribute('data-state', 'greeting');

    rerender(
      dashboard(api, vi.fn(), {
        greetingKey: 1,
        model: {
          available: false,
          mode: 'local-only',
          provider: 'ollama',
          model: 'qwen3:4b-instruct',
          cloud_enabled: false,
          automatic_fallback: false,
        },
      }),
    );
    expect(document.querySelector('.hub-neural-stage')).toHaveAttribute('data-state', 'idle');
  });

  it('surfaces telemetry and recent-execution errors with retry controls', async () => {
    const api = new Api('fixture');
    const get = vi.spyOn(api, 'get').mockRejectedValue(new Error('Audit unavailable'));
    const refreshTelemetry = vi.fn();
    render(
      dashboard(api, vi.fn(), {
        telemetryError: 'Telemetry unavailable',
        onRefreshTelemetry: refreshTelemetry,
      }),
    );

    await screen.findByText(/Could not refresh tool executions/);
    const alerts = screen.getAllByRole('alert');
    const auditAlert = alerts.find((alert) => alert.textContent?.includes('Audit unavailable'));
    const telemetryAlert = alerts.find((alert) =>
      alert.textContent?.includes('Telemetry unavailable'),
    );
    expect(auditAlert).toBeDefined();
    expect(telemetryAlert).toBeDefined();
    fireEvent.click(within(auditAlert!).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    fireEvent.click(within(telemetryAlert!).getByRole('button', { name: 'Retry' }));
    expect(refreshTelemetry).toHaveBeenCalled();
  });
});
