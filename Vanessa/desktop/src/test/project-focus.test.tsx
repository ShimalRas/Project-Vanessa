import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Api } from '../api';
import { ProjectFocus } from '../hub/ProjectFocus';

const focus = {
  project: {
    id: 'project-1',
    name: 'Vanessa',
    description: '',
    category: '',
    workspace_id: 'workspace-1',
    repository_path: '.',
    notes: 'Project notes',
    milestones: [],
    status: 'active',
    priority: 'medium',
    deadline: null,
    conversation_ids: [],
    memory_ids: [],
    created_at: '',
    updated_at: '',
  },
  tasks: [],
  files: null,
  git: null,
  edits: [],
};

const review = {
  id: 'edit-1',
  path: 'README.md',
  status: 'pending',
  digest: 'digest',
  workspace: 'workspace-1',
  diff: '- old\n+ new',
  progress: {
    baseline_id: null,
    baseline_at: null,
    notices: [],
    selected: [],
    items: [
      {
        key: 'task:task-1',
        kind: 'task' as const,
        source_id: 'task-1',
        line: 'Completed task: ship',
        before: '',
        after: 'Task completed',
      },
    ],
  },
};

describe('Project file review', () => {
  it('guides source selection through diff preview before approval', async () => {
    const api = new Api('fixture');
    vi.spyOn(api, 'get').mockImplementation(async (path) => {
      if (path.endsWith('/focus')) return focus as never;
      if (path.endsWith('/edits/edit-1')) return review as never;
      throw new Error('Unexpected request: ' + path);
    });
    const updatedReview = {
      ...review,
      progress: { ...review.progress, selected: ['task:task-1'] },
    };
    const send = vi.spyOn(api, 'send').mockImplementation(async () => updatedReview as never);
    render(<ProjectFocus api={api} projectId="project-1" editId="edit-1" onClose={vi.fn()} />);

    const reviewRegion = await screen.findByRole('region', { name: 'File edit review' });
    const steps = within(reviewRegion).getByRole('list', {
      name: 'Project file review progress',
    });
    expect(within(steps).getByText('2. Review exact diff')).toHaveAttribute(
      'aria-current',
      'step',
    );
    expect(
      screen.getByText('Project context · notes, tasks, files & history').closest('details'),
    ).not.toHaveAttribute('open');

    fireEvent.click(screen.getByLabelText('Completed task: ship'));
    const preview = within(reviewRegion).getByRole('button', { name: 'Preview selected changes' });
    expect(within(reviewRegion).getByRole('button', { name: 'Approve and save' })).toBeDisabled();
    fireEvent.click(preview);

    await waitFor(() =>
      expect(send).toHaveBeenCalledWith(
        '/hub/projects/project-1/edits/edit-1/selection',
        'PUT',
        { keys: ['task:task-1'], digest: 'digest' },
      ),
    );
    expect(
      await within(reviewRegion).findByRole('button', { name: 'Approve and save' }),
    ).toBeEnabled();
    expect(screen.getByLabelText('Completed task: ship')).toBeChecked();
  });
});
