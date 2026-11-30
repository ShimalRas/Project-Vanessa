import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Api } from '../api';
import { ConversationContext } from '../components/ConversationContext';
describe('conversation context', () => {
  it('shows source-linked unverified excerpts separately from saved memories', async () => {
    const api = new Api('fixture');
    vi.spyOn(api, 'get').mockResolvedValue({
      working: null,
      workflow: null,
      summary: {
        verified_facts: false,
        sources: [{ message_id: 7, excerpt: 'Earlier discussion', truncated: false }],
      },
    });
    render(<ConversationContext api={api} conversationId="session" active={false} />);
    await userEvent.click(await screen.findByText('Conversation context'));
    expect(screen.getByText(/unverified history, separate from saved memories/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Message 7' })).toHaveAttribute('href', '#message-7');
  });
  it('cancels only the pending workflow through the scoped API', async () => {
    const api = new Api('fixture');
    vi.spyOn(api, 'get').mockResolvedValue({
      working: { project_name: 'Vanessa Hub' },
      workflow: { status: 'collecting', data: { project_name: 'Vanessa Hub' } },
      summary: null,
    });
    const send = vi.spyOn(api, 'send').mockResolvedValue({ cancelled: true, task_created: false });
    render(<ConversationContext api={api} conversationId="session" active={false} />);
    await userEvent.click(await screen.findByText(/Conversation context/));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel pending task' }));
    expect(send).toHaveBeenCalledWith('/conversations/session/workflow', 'DELETE');
    await waitFor(() => expect(screen.getByText(/Task workflow: cancelled/)).toBeVisible());
  });
});
