import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';

afterEach(() => vi.unstubAllGlobals());

describe('Orbital application shell', () => {
  it('keeps the home stage primary and opens real modules in an expandable workspace', async () => {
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
      screen.getByRole('img', { name: /Vanessa local intelligence core/ }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Application token'), {
      target: { value: 'test-token-that-is-long-enough-123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Come on in' }));

    const orbit = await screen.findByRole('navigation', { name: 'Orbital subsystems' });
    expect(within(orbit).getAllByRole('button')).toHaveLength(10);
    expect(screen.getByRole('textbox', { name: 'Message Vanessa' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Main navigation' })).not.toBeInTheDocument();
    expect(screen.queryByText('System telemetry')).not.toBeInTheDocument();

    fireEvent.click(within(orbit).getByRole('button', { name: 'Open Projects' }));
    expect(await screen.findByRole('heading', { name: 'Projects' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Return to Hub' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Collapse module' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Collapse module' }));
    expect(screen.getByRole('button', { name: 'Expand module' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Expand module to full screen' }));
    expect(screen.getByRole('button', { name: 'Restore module size' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Return to Hub' }));

    fireEvent.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const navigation = await screen.findByRole('navigation', { name: 'Main navigation' });
    expect(within(navigation).getByRole('group', { name: 'Work' })).toBeInTheDocument();
    expect(within(navigation).getByRole('group', { name: 'Knowledge' })).toBeInTheDocument();
    fireEvent.click(within(navigation).getByRole('button', { name: 'Performance' }));
    expect(
      await screen.findByRole('heading', { name: 'Intelligence & Performance' }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Open navigation menu' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Close module' }));
    expect(screen.getByRole('navigation', { name: 'Orbital subsystems' })).toBeInTheDocument();
  });
});
