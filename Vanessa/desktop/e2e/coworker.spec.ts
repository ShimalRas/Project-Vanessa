import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

test('review a README from chat, approve its exact diff and undo from Projects', async ({
  page,
  request,
}) => {
  const base = 'http://127.0.0.1:' + process.env.VANESSA_E2E_BACKEND_PORT;
  const token = process.env.VANESSA_API_TOKEN!;
  const headers = { Authorization: 'Bearer ' + token };
  const identity = await request.get(base + '/__test_identity', { headers });
  expect((await identity.json()).nonce).toBe(process.env.VANESSA_E2E_NONCE);
  const file = join(process.env.VANESSA_E2E_HOME!, 'approved-demo', 'README.md');
  const before = await readFile(file);
  const result = await request.post(base + '/hub/projects', {
    headers,
    data: { name: 'Readme review fixture', workspace_id: 'demo', notes: 'Finished the parser.' },
  });
  expect(result.ok()).toBe(true);
  const project = await result.json();
  const taskInput = { project_id: project.id, title: 'Verify parser release', status: 'todo' };
  const task = await (await request.post(base + '/hub/tasks', { headers, data: taskInput })).json();
  try {
    await page.goto('/');
    await page.getByLabel('Application token').fill(token);
    await page.getByRole('button', { name: 'Come on in' }).click();
    async function send(message: string) {
      await page.getByLabel('Message Vanessa').fill(message);
      await page.getByRole('button', { name: 'Send message' }).click();
    }
    await send('Use project Readme review fixture');
    await expect(page.locator('.message.assistant').last()).toContainText('Using project');
    await send("Vanessa, update my project's README with our latest progress.");
    await page.getByRole('button', { name: 'Review file edit' }).click();
    const panel = page.getByRole('dialog');
    await expect(panel.getByLabel('Proposed diff')).toContainText('+Finished the parser.');
    expect(await readFile(file)).toEqual(before);
    await panel.getByRole('button', { name: 'Approve and save' }).click();
    await expect(panel).toContainText('Saved and verified.');
    expect(await readFile(file, 'utf8')).toContain('Finished the parser.');
    await panel.getByRole('button', { name: 'Close dialog' }).click();
    const firstUpdate = await readFile(file);
    expect(
      (
        await request.put(base + '/hub/tasks/' + task.id, {
          headers,
          data: { ...taskInput, status: 'done' },
        })
      ).ok(),
    ).toBe(true);
    expect(
      (
        await request.put(base + '/hub/projects/' + project.id, {
          headers,
          data: { name: project.name, workspace_id: 'demo', notes: 'Hold for a later update.' },
        })
      ).ok(),
    ).toBe(true);
    await send('What changed since my last update?');
    await page.getByRole('button', { name: 'View progress sources' }).click();
    await panel.getByText('Saved task · ' + task.id.slice(0, 12), { exact: true }).click();
    await panel.getByRole('button', { name: 'Open saved task' }).click();
    await expect(
      panel.getByRole('status').filter({ hasText: 'Verify parser release · done' }),
    ).toBeVisible();
    await panel.getByRole('button', { name: 'Draft progress update' }).click();
    await panel.getByRole('checkbox', { name: 'Hold for a later update.' }).uncheck();
    await expect(panel.getByRole('button', { name: 'Approve and save' })).toBeDisabled();
    await panel.getByRole('button', { name: 'Preview selected changes' }).click();
    await expect(panel.getByLabel('Proposed diff')).toContainText(
      'Verify parser release (todo) → Verify parser release (done)',
    );
    await expect(panel.getByLabel('Proposed diff')).not.toContainText('+Hold for a later update.');
    expect(await readFile(file)).toEqual(firstUpdate);
    await panel.getByRole('button', { name: 'Approve and save' }).click();
    await expect(panel).toContainText('Saved and verified.');
    expect(await readFile(file, 'utf8')).toContain(
      'Verify parser release (todo) → Verify parser release (done)',
    );
    await panel.getByRole('button', { name: 'Undo file edit' }).click();
    await panel.getByRole('button', { name: 'Restore original' }).click();
    await expect(panel).toContainText('Original restored and verified.');
    expect(await readFile(file)).toEqual(firstUpdate);
    await panel.getByRole('button', { name: 'Close dialog' }).click();
    await page.getByRole('button', { name: 'Projects', exact: true }).click();
    await page
      .locator('article')
      .filter({ hasText: 'Readme review fixture' })
      .getByRole('button', { name: 'Project focus' })
      .click();
    await panel.getByText('Recent file reviews').click();
    await panel.getByRole('button', { name: 'README.md · applied' }).click();
    await panel.getByRole('button', { name: 'Undo file edit' }).click();
    await panel.getByRole('button', { name: 'Restore original' }).click();
    await expect(panel).toContainText('Original restored and verified.');
    expect(await readFile(file)).toEqual(before);
  } finally {
    await request.delete(base + '/hub/tasks/' + task.id, { headers });
    await request.delete(base + '/hub/projects/' + project.id, { headers });
  }
});
