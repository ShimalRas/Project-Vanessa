import { defaultAppearance } from '../appearance';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Api } from '../api';
import { MemoryCenter } from '../components/MemoryCenter';
import { Workspace } from '../components/Workspace';
import { Settings } from '../components/Settings';
import type { Memory, Preferences } from '../types';

const memory: Memory = {
  id: 'fixture',
  content: 'I like a calm local interface.',
  category: 'personal',
  kind: 'factual',
  importance: 50,
  verification: 'user_confirmed',
  source: 'manual',
  source_session_id: null,
  source_message_id: null,
  created_at: '2026-11-09T08:00:00Z',
  updated_at: '2026-11-09T08:00:00Z',
};
const prefs: Preferences = {
  personality: {
    affection: true,
    affection_level: 3,
    nurturing_intensity: 3,
    playfulness: 2,
    assertiveness: 2,
    romantic_expressiveness: 3,
    technical_formality: 1,
  },
  conversation: { history_turns: 12, temperature: 0.7, tools_enabled: true },
  privacy: { cloud_enabled: false, automatic_fallback: false, sync_notice: 'SQLite is local.' },
};

describe('Memory center', () => {
  it('adds and edits memories through the API and requires confirmation before deletion', async () => {
    const api = new Api('fixture');
    const get = vi.spyOn(api, 'get').mockResolvedValue([memory]);
    const send = vi.spyOn(api, 'send').mockResolvedValue(memory);
    render(<MemoryCenter api={api} onConversation={vi.fn()} />);
    expect(await screen.findByText(memory.content)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add memory' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(
      within(dialog).getByLabelText('Memory', { exact: true }),
      'My next project is local.',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save memory' }));
    expect(send).toHaveBeenCalledWith(
      '/memories',
      'POST',
      expect.objectContaining({ content: 'My next project is local.' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await userEvent.click(await screen.findByRole('button', { name: /Edit memory:/ }));
    fireEvent.change(screen.getByLabelText('Memory', { exact: true }), {
      target: { value: 'Updated preference.' },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Save memory' }));
    expect(send).toHaveBeenCalledWith(
      '/memories/fixture',
      'PUT',
      expect.objectContaining({ content: 'Updated preference.' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    send.mockClear();
    await userEvent.click(await screen.findByRole('button', { name: /Delete memory:/ }));
    expect(send).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Keep memory' }));
    expect(send).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /Delete memory:/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Forget memory' }));
    expect(send).toHaveBeenCalledWith('/memories/fixture', 'DELETE');
    expect(get).toHaveBeenCalled();
  });
  it('searches and filters using the backend and displays failures', async () => {
    const api = new Api('fixture');
    const get = vi.spyOn(api, 'get').mockResolvedValue([]);
    render(<MemoryCenter api={api} onConversation={vi.fn()} />);
    await screen.findByText('A fresh page for the little details.');
    await userEvent.click(screen.getByRole('button', { name: 'Projects' }));
    fireEvent.change(screen.getByLabelText('Search memories'), { target: { value: 'Vanessa' } });
    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith(
        expect.stringContaining('category=project'),
        expect.any(AbortSignal),
      ),
    );
    expect(get.mock.calls.at(-1)?.[0]).toContain('q=Vanessa');
    get.mockRejectedValueOnce(new Error('Local memory unavailable'));
    await userEvent.click(screen.getByRole('button', { name: 'Refresh memories' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Local memory unavailable');
  });
});

it('inspects only approved workspace IDs with fixed READ operations', async () => {
  const api = new Api('fixture');
  vi.spyOn(api, 'get').mockImplementation(
    async (path) =>
      (path === '/workspaces'
        ? [{ id: 'demo', path: 'C:/Approved' }]
        : path === '/tools'
          ? { enabled: true, tools: [], applications: [], desktop_confirmation: true }
          : []) as never,
  );
  const send = vi.spyOn(api, 'send').mockResolvedValue({
    tool: 'list_workspace_files',
    status: 'success',
    message: 'Listed approved files.',
    data: { count: 1 },
    duration_ms: 5,
  });
  render(<Workspace api={api} active={false} recentResults={[]} />);
  await screen.findByText('C:/Approved');
  await userEvent.click(screen.getByRole('button', { name: 'List files' }));
  expect(send).toHaveBeenCalledWith('/workspaces/demo/inspect', 'POST', {
    tool: 'list_workspace_files',
  });
  expect(await screen.findByText('Listed approved files.')).toBeInTheDocument();
});

it('persists supported personality settings and labels configuration-only controls', async () => {
  const api = new Api('fixture');
  vi.spyOn(api, 'get').mockImplementation(
    async (path) => (path === '/preferences' ? prefs : []) as never,
  );
  const send = vi.spyOn(api, 'send').mockResolvedValue(prefs);
  render(<Settings api={api} model={null} active={false} />);
  await screen.findByLabelText('Playfulness');
  fireEvent.change(screen.getByLabelText('Playfulness'), { target: { value: '1' } });
  await userEvent.click(screen.getByRole('button', { name: 'Save personality' }));
  expect(send).toHaveBeenCalledWith(
    '/preferences/personality',
    'PUT',
    expect.objectContaining({ playfulness: 1 }),
  );
  expect(await screen.findByRole('status')).toHaveTextContent('Saved locally.');
  expect(screen.getByText('READ ONLY HERE')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /enable cloud/i })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Quiet rose' }));
  expect(document.documentElement.dataset.theme).toBe('rose');
  expect(JSON.parse(localStorage.getItem('vanessa-appearance')!)).toEqual({
    ...defaultAppearance,
    theme: 'rose',
  });
  localStorage.clear();
});
