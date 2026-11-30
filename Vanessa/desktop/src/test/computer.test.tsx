import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Chat } from '../components/Chat';
import { ToolResultView } from '../components/ToolResultView';

describe('computer operation receipts', () => {
  it('shows actual permission, denial, duration and failure without a success icon', () => {
    const { container } = render(
      <Chat
        messages={[]}
        active={false}
        partial=""
        draftMessage=""
        results={[
          {
            tool: 'open_website',
            status: 'denied',
            message: 'Permission denied; nothing attempted.',
            permission: 'CONFIRM',
            decision: 'denied',
            duration_ms: 12,
            error_code: 'denied',
            data: {},
          },
        ]}
        disabled={false}
        onSend={vi.fn()}
        onCancel={vi.fn()}
        onNew={vi.fn()}
      />,
    );
    expect(screen.getByText('Permission denied; nothing attempted.')).toBeInTheDocument();
    expect(screen.getByText(/CONFIRM \/ denied/)).toBeInTheDocument();
    expect(container.querySelector('.tool-receipt .lucide-check')).toBeNull();
  });
  it('shows launch acceptance without claiming page loading and keeps details inspectable', () => {
    render(
      <ToolResultView
        result={{
          tool: 'open_website',
          status: 'success',
          message: 'Completed',
          duration_ms: 20,
          data: { launch_accepted: true, page_verified: false, url: 'https://www.youtube.com/' },
        }}
      />,
    );
    expect(screen.getByText(/page loading are unverified/)).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });
  it('shows an approved file as a read-only escaped Hub preview', () => {
    render(
      <ToolResultView
        result={{
          tool: 'open_approved_file',
          status: 'success',
          message: 'Completed',
          duration_ms: 10,
          data: { text: '<script>alert(1)</script>', view: 'hub_preview' },
        }}
      />,
    );
    expect(screen.getByText('<script>alert(1)</script>')).toBeInTheDocument();
  });
});
