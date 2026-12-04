import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HubDashboard } from '../hub/HubDashboard';
import { PresentationStage } from '../hub/PresentationStage';

function dashboard(overrides: Partial<Parameters<typeof HubDashboard>[0]> = {}) {
  return (
    <HubDashboard
      model={{
        available: true,
        mode: 'local-only',
        provider: 'ollama',
        model: 'qwen3:4b-instruct',
        cloud_enabled: false,
        automatic_fallback: false,
      }}
      state="standby"
      listening={false}
      chat={<input aria-label="Message Vanessa" />}
      onNavigate={vi.fn()}
      {...overrides}
    />
  );
}

describe('Orbital Hub home', () => {
  it('uses the full-stage core and provides all ten stationary subsystem controls', () => {
    const { container } = render(dashboard());
    const stage = screen.getByRole('region', { name: 'Vanessa intelligence environment' });
    const controls = screen.getByRole('navigation', { name: 'Orbital subsystems' });

    expect(
      screen.getByRole('img', { name: 'Vanessa local intelligence core: IDLE' }),
    ).toBeInTheDocument();
    expect(within(controls).getAllByRole('button')).toHaveLength(10);
    expect(within(controls).getByRole('button', { name: 'Open Communication' })).toBeVisible();
    expect(within(controls).getByRole('button', { name: 'Open Settings' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Message Vanessa' })).toBeInTheDocument();
    expect(stage.querySelector('.orbital-field')).toBeInTheDocument();
    expect(container.querySelector('.hub-left, .hub-right')).not.toBeInTheDocument();
    expect(container).not.toHaveTextContent('System telemetry');

    const angles = Array.from(container.querySelectorAll('.orbital-control-anchor')).map((node) =>
      (node as HTMLElement).style.getPropertyValue('--orbit-angle'),
    );
    expect(new Set(angles).size).toBe(10);
  });

  it('routes each subsystem control to its existing application page', () => {
    const onNavigate = vi.fn();
    render(dashboard({ onNavigate }));
    const navigation = screen.getByRole('navigation', { name: 'Orbital subsystems' });

    fireEvent.click(within(navigation).getByRole('button', { name: 'Open Projects' }));
    expect(onNavigate).toHaveBeenCalledWith('projects');
    fireEvent.click(within(navigation).getByRole('button', { name: 'Open System Monitor' }));
    expect(onNavigate).toHaveBeenCalledWith('system');
    fireEvent.click(within(navigation).getByRole('button', { name: 'Open Intelligence' }));
    expect(onNavigate).toHaveBeenCalledWith('intelligence');
  });

  it.each([
    ['standby', false, 'idle'],
    ['standby', true, 'listening'],
    ['thinking', false, 'thinking'],
    ['memory_retrieval', false, 'memory_retrieval'],
    ['responding', false, 'responding'],
    ['tool_running', false, 'executing_tool'],
    ['awaiting_approval', false, 'awaiting_approval'],
    ['task_completed', false, 'success'],
    ['warning', false, 'warning'],
    ['error', false, 'error'],
    ['offline', false, 'offline'],
  ] as const)('reflects real core state %s as %s', (state, listening, visualState) => {
    const { container } = render(dashboard({ state, listening }));
    expect(container.querySelector('.orbital-dashboard')).toHaveAttribute(
      'data-state',
      visualState,
    );
  });

  it('offers an explicit Live2D renderer slot without drawing a fake character', () => {
    const { rerender, container } = render(
      <PresentationStage state="idle" label="IDLE" mode="presence" />,
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Live2D presence renderer is not installed',
    );
    expect(container.querySelector('svg, canvas')).not.toBeInTheDocument();

    function PresenceFixture() {
      return <div>Rigged presence fixture</div>;
    }

    rerender(
      <PresentationStage
        state="idle"
        label="IDLE"
        mode="presence"
        PresenceRenderer={PresenceFixture}
      />,
    );
    expect(screen.getByText('Rigged presence fixture')).toBeInTheDocument();
  });
});
