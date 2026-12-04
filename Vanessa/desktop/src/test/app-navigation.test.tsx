import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';

afterEach(() => vi.unstubAllGlobals());

describe('Main navigation', () => {
  it('groups destinations and marks the active page for assistive technology', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const { pathname } = new URL(String(input));
        let body: unknown = {};
        if (pathname === '/conversations' || pathname === '/runs') body = [];
        if (pathname === '/health') body = { status: 'ok' };
        if (pathname === '/model-status')
          body = {
            available: false,
            mode: 'local-only',
            provider: 'ollama',
            model: 'fixture',
            cloud_enabled: false,
            automatic_fallback: false,
            detail: 'Offline',
          };
        if (pathname === '/hub/overview')
          body = {
            projects: 0,
            tasks: 0,
            outstanding_tasks: 0,
            documents: 0,
            conversations: 0,
            memory: { active: 0, confirmed: 0, candidates: 0, deleted: 0, by_category: {} },
            activity: [],
          };
        if (pathname === '/hub/telemetry') body = null;
        if (pathname.startsWith('/hub/projects') || pathname.startsWith('/hub/tasks')) body = [];
        return {
          ok: true,
          status: 200,
          json: async () => body,
        } as Response;
      }),
    );
    render(<App />);

    expect(
      screen.getByRole('img', { name: 'Vanessa as a translucent holographic AI projection' }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Application token'), {
      target: { value: 'test-token-that-is-long-enough-123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Come on in' }));

    const navigation = await screen.findByRole('navigation', { name: 'Main navigation' });
    expect(within(navigation).getByText('Start')).toBeInTheDocument();
    expect(within(navigation).getByRole('group', { name: 'Work' })).toBeInTheDocument();
    expect(within(navigation).getByRole('group', { name: 'Knowledge' })).toBeInTheDocument();
    expect(within(navigation).getByText('System')).toBeInTheDocument();
    expect(within(navigation).getByRole('button', { name: 'Hub' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    fireEvent.click(within(navigation).getByRole('button', { name: 'Projects' }));
    expect(within(navigation).getByRole('button', { name: 'Projects' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(navigation).getByRole('button', { name: 'Hub' })).not.toHaveAttribute(
      'aria-current',
    );
  });
});
