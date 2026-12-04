import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Chat } from '../components/Chat';
import { Markdown } from '../components/Markdown';
import { ApprovalCard } from '../components/ApprovalCard';
import { Connection } from '../components/Connection';
import { NeuralCore } from '../hub/NeuralCore';
import { coreStates, coreLabels } from '../hub/neuralState';

function chat(overrides: Partial<Parameters<typeof Chat>[0]> = {}) {
  const props = {
    messages: [],
    active: false,
    partial: '',
    draftMessage: '',
    results: [],
    disabled: false,
    onSend: vi.fn().mockResolvedValue(undefined),
    onCancel: vi.fn(),
    onNew: vi.fn(),
    ...overrides,
  };
  render(<Chat {...props} />);
  return props;
}

describe('Companion chat', () => {
  it('supports keyboard send, Shift+Enter, and preserves drafts on failure', async () => {
    const user = userEvent.setup();
    const props = chat();
    const input = screen.getByLabelText('Message Vanessa');
    await user.type(input, 'Hello{Shift>}{Enter}{/Shift}darling');
    expect(props.onSend).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(props.onSend).toHaveBeenCalledWith('Hello\ndarling');
    await waitFor(() => expect(input).toHaveValue(''));
    vi.mocked(props.onSend).mockRejectedValueOnce(new Error('Offline'));
    await user.type(input, 'Keep this draft{Enter}');
    await waitFor(() => expect(input).toHaveValue('Keep this draft'));
  });
  it('reports composer focus so the HUD can show its listening state', () => {
    const onPresenceChange = vi.fn();
    chat({ onPresenceChange });
    const input = screen.getByLabelText('Message Vanessa');

    fireEvent.focus(input);
    fireEvent.blur(input);

    expect(onPresenceChange.mock.calls).toEqual([[true], [false]]);
  });
  it('shows cancellation and provisional status during streaming', async () => {
    const props = chat({ active: true, partial: 'A local response', draftMessage: 'Hi' });
    expect(screen.getByText(/Live draft/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(props.onCancel).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Send message' })).not.toBeInTheDocument();
  });
  it('places a starter in the composer without automatically sending', async () => {
    const props = chat();
    await userEvent.click(screen.getByRole('button', { name: /little catch-up/ }));
    expect(screen.getByLabelText('Message Vanessa')).toHaveValue(
      'Hey Vanessa. Let’s have a little catch-up.',
    );
    expect(props.onSend).not.toHaveBeenCalled();
  });
  it('renders Markdown and code while blocking remote images, links and raw HTML', () => {
    const { container } = render(
      <Markdown
        content={
          '**Local**\n\n```python\nprint("hello")\n```\n\n![private](https://evil.example/tracking)\n[go](https://evil.example)\n<script>alert(1)</script>'
        }
      />,
    );
    expect(container.querySelector('strong')).toHaveTextContent('Local');
    expect(container.querySelector('pre code')).toHaveTextContent('print("hello")');
    expect(container.querySelector('img, a, script')).toBeNull();
  });
  it('provides accurate accessible labels for neural presentation states', () => {
    for (const state of coreStates) {
      const { unmount } = render(<NeuralCore state={state} />);
      expect(screen.getByRole('img')).toHaveAccessibleName(
        `Vanessa neural core: ${coreLabels[state]}`,
      );
      unmount();
    }
  });
});

it('displays exact validated approval details and separate approve/deny controls', async () => {
  const decide = vi.fn();
  render(
    <ApprovalCard
      busy={false}
      onDecide={decide}
      approval={{
        id: 'fixture',
        tool: 'open_application',
        arguments: { application: 'vscode' },
        target: 'C:\\Approved\\Code.exe',
        description: 'Launch VS Code',
        permission: 'CONFIRM',
        expires_in_seconds: 60,
      }}
    />,
  );
  expect(screen.getByText('C:\\Approved\\Code.exe')).toBeInTheDocument();
  expect(screen.getByText('{"application":"vscode"}')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Deny action' }));
  await userEvent.click(screen.getByRole('button', { name: 'Approve once' }));
  expect(decide.mock.calls).toEqual([[false], [true]]);
});

it('keeps an application token out of browser storage and reports connection errors', async () => {
  const connect = vi.fn().mockRejectedValue(new Error('Backend unavailable'));
  const storage = vi.spyOn(Storage.prototype, 'setItem');
  render(<Connection onConnect={connect} />);
  fireEvent.change(screen.getByLabelText('Application token'), {
    target: { value: 'a-local-test-token-not-a-real-secret' },
  });
  await userEvent.click(screen.getByRole('button', { name: 'Come on in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Backend unavailable');
  expect(storage).not.toHaveBeenCalled();
  storage.mockRestore();
});
