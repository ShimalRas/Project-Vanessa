import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserCompanionProvider, CompanionLauncher } from '../browser-companion/BrowserCompanion';
import type { CompanionChat } from '../browser-companion/BrowserCompanion';
import { BrowserCompanionSettings } from '../browser-companion/BrowserCompanionSettings';
import { defaultAppearance, saveAppearance } from '../appearance';
import { documentPip } from '../browser-companion/pictureInPicture';
const baseChat = (): CompanionChat => ({
  connected: true,
  conversationId: 'same-session',
  active: false,
  sending: false,
  disabled: false,
  messages: [],
  partial: '',
  draftMessage: '',
  error: '',
  streamError: '',
  approval: null,
  decisionBusy: false,
  onSend: vi.fn(async () => {}),
  onCancel: vi.fn(),
  onDecide: vi.fn(),
  onReconnect: vi.fn(),
  onReturn: vi.fn(),
  onSettings: vi.fn(),
});
function fixture(chat = baseChat()) {
  return (
    <BrowserCompanionProvider chat={chat}>
      <CompanionLauncher />
      <BrowserCompanionSettings />
    </BrowserCompanionProvider>
  );
}
function mockPip() {
  const target = new EventTarget();
  const doc = document.implementation.createHTMLDocument('PiP');
  const pipWindow = Object.assign(target, {
    document: doc,
    closed: false,
    focus: vi.fn(),
    close: vi.fn(() => {
      pipWindow.closed = true;
      target.dispatchEvent(new Event('pagehide'));
    }),
  });
  const request = vi.fn(async () => pipWindow as unknown as Window);
  vi.stubGlobal('documentPictureInPicture', { requestWindow: request });
  return { pipWindow, doc, request };
}
beforeEach(() => {
  localStorage.clear();
  saveAppearance(defaultAppearance);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe('Browser companion lifecycle', () => {
  it('detects unsupported PiP and opens the accessible in-page fallback only on click', async () => {
    vi.stubGlobal('documentPictureInPicture', undefined);
    expect(documentPip()).toBeNull();
    render(fixture());
    expect(screen.queryByLabelText('Floating Vanessa')).not.toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Open floating Vanessa' })[0]);
    expect(screen.getByLabelText('Floating Vanessa')).toHaveAttribute(
      'data-window-mode',
      'in-page',
    );
    expect(screen.getAllByText(/unavailable in this browser/).length).toBeGreaterThan(0);
    await userEvent.click(screen.getByRole('button', { name: 'Close companion' }));
    expect(screen.queryByLabelText('Floating Vanessa')).toBeNull();
  });
  it('requests PiP synchronously from a click, shares the canonical renderer, closes and reopens', async () => {
    const { doc, pipWindow, request } = mockPip();
    render(fixture());
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Open floating Vanessa' })[0]);
    expect(request).toHaveBeenCalledExactlyOnceWith({ width: 320, height: 440 });
    await waitFor(() =>
      expect(doc.querySelector('[aria-label="Floating Vanessa"]')).not.toBeNull(),
    );
    const first = doc.querySelector('img')!.getAttribute('src');
    act(() =>
      doc
        .querySelector('button.bc-character')!
        .dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })),
    );
    expect(doc.querySelector('img')!.getAttribute('src')).toBe(first);
    await userEvent.click(screen.getAllByRole('button', { name: 'Focus floating Vanessa' })[0]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(pipWindow.focus).toHaveBeenCalledTimes(1);
    act(() => pipWindow.close());
    expect(doc.querySelector('[aria-label="Floating Vanessa"]')).toBeNull();
    const second = mockPip();
    await userEvent.click(screen.getAllByRole('button', { name: 'Open floating Vanessa' })[0]);
    await waitFor(() =>
      expect(second.doc.querySelector('[aria-label="Floating Vanessa"]')).not.toBeNull(),
    );
  });
  it('bounds a pending request and closes a late window after disabling or unmounting', async () => {
    const { pipWindow } = mockPip();
    let resolve!: (win: Window) => void;
    const request = vi.fn(
      () =>
        new Promise<Window>((done) => {
          resolve = done;
        }),
    );
    vi.stubGlobal('documentPictureInPicture', { requestWindow: request });
    const { unmount } = render(fixture());
    fireEvent.click(screen.getAllByRole('button', { name: 'Open floating Vanessa' })[0]);
    expect(screen.getAllByRole('button', { name: 'Opening Vanessa…' })[0]).toBeDisabled();
    unmount();
    await act(async () => resolve(pipWindow as unknown as Window));
    expect(pipWindow.close).toHaveBeenCalledTimes(1);
  });
  it('reports activation/permission denial and offers the explicit in-page choice', async () => {
    const request = vi.fn(() =>
      Promise.reject(new DOMException('User activation required', 'NotAllowedError')),
    );
    vi.stubGlobal('documentPictureInPicture', { requestWindow: request });
    render(fixture());
    await userEvent.click(screen.getAllByRole('button', { name: 'Open floating Vanessa' })[0]);
    await waitFor(() =>
      expect(screen.getAllByRole('alert')[0]).toHaveTextContent('User activation required'),
    );
    await userEvent.selectOptions(screen.getByLabelText('Companion window'), 'in-page');
    await userEvent.click(screen.getAllByRole('button', { name: 'Open floating Vanessa' })[0]);
    expect(screen.getByLabelText('Floating Vanessa')).toBeVisible();
  });
  it('persists functional settings and immediately closes a disabled companion', async () => {
    vi.stubGlobal('documentPictureInPicture', undefined);
    render(fixture());
    await userEvent.selectOptions(screen.getByLabelText('Companion window'), 'in-page');
    await userEvent.selectOptions(screen.getByLabelText('Companion avatar size'), 'large');
    await userEvent.click(screen.getByLabelText('Reduce companion motion'));
    await userEvent.click(screen.getAllByRole('button', { name: 'Open floating Vanessa' })[0]);
    expect(
      screen.getByLabelText('Floating Vanessa').querySelector('.bc-character'),
    ).toHaveAttribute('data-motion', 'still');
    const saved = JSON.parse(localStorage.getItem('vanessa-appearance')!);
    expect(saved.companion).toMatchObject({
      size: 'large',
      windowMode: 'in-page',
      reducedMotion: true,
    });
    await userEvent.click(screen.getByLabelText('Enable floating companion'));
    expect(screen.queryByLabelText('Floating Vanessa')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Restore companion defaults' }));
    expect(screen.getByLabelText('Enable floating companion')).toBeChecked();
  });
});
describe('Shared mini chat and local interactions', () => {
  async function open(chat = baseChat()) {
    saveAppearance({
      ...defaultAppearance,
      companion: { ...defaultAppearance.companion, windowMode: 'in-page' },
    });
    const view = render(fixture(chat));
    await userEvent.click(screen.getAllByRole('button', { name: 'Open floating Vanessa' })[0]);
    await userEvent.click(screen.getByRole('button', { name: 'Open mini chat' }));
    return view;
  }
  it('uses the supplied session/send handler, preserves failed drafts and prevents duplicate sends', async () => {
    const chat = baseChat();
    chat.onSend = vi.fn().mockRejectedValue(new Error('Backend disconnected'));
    await open(chat);
    const input = screen.getByLabelText('Mini chat message');
    expect(input).toHaveFocus();
    await userEvent.type(input, 'Hello');
    await userEvent.click(screen.getByRole('button', { name: 'Send to Vanessa' }));
    expect(chat.onSend).toHaveBeenCalledExactlyOnceWith('Hello');
    expect(input).toHaveValue('Hello');
    expect(screen.getByRole('alert')).toHaveTextContent('Backend disconnected');
  });
  it('renders shared history, streaming, progress, cancellation and approvals', async () => {
    const chat = baseChat();
    chat.messages = [{ id: 1, role: 'user', content: 'Shared history' }];
    chat.active = true;
    chat.partial = 'Local response';
    chat.status = 'running';
    const { rerender } = await open(chat);
    expect(screen.getByLabelText('Mini chat messages')).toHaveTextContent('Shared history');
    expect(screen.getByLabelText('Mini chat messages')).toHaveTextContent('Local response');
    await userEvent.click(screen.getByRole('button', { name: 'Stop response' }));
    expect(chat.onCancel).toHaveBeenCalledTimes(1);
    const done = {
      ...chat,
      active: false,
      messages: [
        ...chat.messages,
        { id: 2, role: 'assistant' as const, content: 'Persisted response' },
      ],
      completionKey: 'run-1',
      completionStatus: 'completed',
      completionText: 'Persisted response',
    };
    rerender(fixture(done));
    expect(screen.getByLabelText('Mini chat messages')).toHaveTextContent('Persisted response');
    await userEvent.click(screen.getByRole('button', { name: 'Continue in full Vanessa' }));
    expect(chat.onReturn).toHaveBeenCalledTimes(1);
  });
  it('disables chat while disconnected without blocking local character interactions', async () => {
    const chat = baseChat();
    chat.connected = false;
    await open(chat);
    expect(screen.getByLabelText('Mini chat message')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Send to Vanessa' })).toBeDisabled();
    const target = screen.getByLabelText('Floating Vanessa');
    fireEvent.click(within(target).getByRole('button', { name: /Interact with Vanessa/ }), {
      detail: 0,
    });
    expect(target.querySelector('.bc-character')).toHaveAttribute('data-state', 'happy');
    expect(chat.onSend).not.toHaveBeenCalled();
  });
  it('turns bubbles off and bounds repeated reactions with a cooldown', async () => {
    const chat = baseChat();
    await open(chat);
    const target = screen.getByLabelText('Floating Vanessa');
    const character = within(target).getByRole('button', { name: /Interact with Vanessa/ });
    fireEvent.click(character, { detail: 0 });
    const sequence = target.querySelector('.bc-character-motion');
    fireEvent.click(character, { detail: 0 });
    expect(target.querySelector('.bc-character-motion')).toBe(sequence);
    await userEvent.selectOptions(screen.getByLabelText('Text bubble frequency'), 'off');
    expect(target.querySelector('.bc-bubble')).toBeNull();
    expect(chat.onSend).not.toHaveBeenCalled();
  });
});

it('locks repeated mini-chat submissions until the shared send settles', async () => {
  saveAppearance({
    ...defaultAppearance,
    companion: { ...defaultAppearance.companion, windowMode: 'in-page' },
  });
  const chat = baseChat();
  let finish!: () => void;
  chat.onSend = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  render(fixture(chat));
  await userEvent.click(screen.getAllByRole('button', { name: 'Open floating Vanessa' })[0]);
  await userEvent.click(screen.getByRole('button', { name: 'Open mini chat' }));
  await userEvent.type(screen.getByLabelText('Mini chat message'), 'Just once');
  const form = screen.getByLabelText('Mini chat message').closest('form')!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  expect(chat.onSend).toHaveBeenCalledTimes(1);
  await act(async () => finish());
  expect(screen.getByLabelText('Mini chat message')).toHaveValue('');
});
it('keeps tool proposals behind explicit approval in mini chat', async () => {
  saveAppearance({
    ...defaultAppearance,
    companion: { ...defaultAppearance.companion, windowMode: 'in-page' },
  });
  const chat = baseChat();
  chat.active = true;
  chat.status = 'awaiting_approval';
  chat.approval = {
    id: 'proposal',
    tool: 'open_application',
    description: 'Open the allowlisted editor',
    arguments: { application: 'vscode' },
    target: 'C:/Allowed/Code.exe',
    permission: 'CONFIRM',
    expires_in_seconds: 60,
  };
  render(fixture(chat));
  await userEvent.click(screen.getAllByRole('button', { name: 'Open floating Vanessa' })[0]);
  await userEvent.click(screen.getByRole('button', { name: 'Open mini chat' }));
  expect(chat.onDecide).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Floating Vanessa')).toHaveTextContent('C:/Allowed/Code.exe');
  await userEvent.click(screen.getByRole('button', { name: 'Deny action' }));
  expect(chat.onDecide).toHaveBeenCalledExactlyOnceWith(false);
});

it('offers in-page recovery when PiP is denied before backend connection', async () => {
  vi.stubGlobal('documentPictureInPicture', {
    requestWindow: vi.fn(() => Promise.reject(new DOMException('Denied', 'NotAllowedError'))),
  });
  const chat = { ...baseChat(), connected: false };
  render(
    <BrowserCompanionProvider chat={chat}>
      <CompanionLauncher />
    </BrowserCompanionProvider>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Open floating Vanessa' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Open in this page instead' }));
  expect(screen.getByLabelText('Floating Vanessa')).toHaveAttribute('data-window-mode', 'in-page');
  expect(screen.queryByRole('alert')).toBeNull();
});
