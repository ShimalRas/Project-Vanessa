import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Api } from '../api';
import { Organization } from '../hub/Organization';

describe('Project and task lists', () => {
  it('sends search, filters, and sort to the server for global results', async () => {
    const api = new Api('fixture');
    const get = vi.spyOn(api, 'get').mockResolvedValue([]);
    render(<Organization api={api} kind="projects" onDiscuss={vi.fn()} />);

    await screen.findByRole('button', { name: 'Create project' });
    fireEvent.change(screen.getByRole('textbox', { name: 'Search all projects' }), {
      target: { value: 'compiler' },
    });
    fireEvent.change(screen.getByLabelText('Filter projects by status'), {
      target: { value: 'active' },
    });
    fireEvent.change(screen.getByLabelText('Filter projects by priority'), {
      target: { value: 'high' },
    });
    fireEvent.change(screen.getByLabelText('Sort projects'), { target: { value: 'name' } });

    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith(
        '/hub/projects?limit=26&offset=0&q=compiler&status=active&priority=high&sort=name',
        expect.any(AbortSignal),
      ),
    );
    expect(
      await screen.findByText('No projects match this search and these filters.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith(
        '/hub/projects?limit=26&offset=0',
        expect.any(AbortSignal),
      ),
    );
  });
});
