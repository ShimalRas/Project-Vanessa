import { expect, test } from '@playwright/test';
const backend = `http://127.0.0.1:${process.env.VANESSA_E2E_BACKEND_PORT || '8765'}`;
const token = process.env.VANESSA_API_TOKEN ?? '';
test('task clarification survives reload, confirms exact details and verifies one saved task', async ({
  page,
  request,
}) => {
  const headers = { Authorization: `Bearer ${token}` };
  const identity = await request.get(`${backend}/__test_identity`, { headers, maxRetries: 2 });
  expect((await identity.json()).nonce).toBe(process.env.VANESSA_E2E_NONCE);
  const project = await (
    await request.post(`${backend}/hub/projects`, {
      headers,
      data: { name: 'Continuity project', status: 'active' },
    })
  ).json();
  async function connect() {
    await page.goto('/');
    await page.getByLabel('Application token').fill(token);
    await page.getByRole('button', { name: 'Come on in' }).click();
  }
  async function send(value: string) {
    await page.getByLabel('Message Vanessa').fill(value);
    await page.getByRole('button', { name: 'Send message' }).click();
  }
  await connect();
  await send('Add a task to my project.');
  await expect(page.locator('.message.assistant').last()).toContainText('Which project');
  await page.reload();
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await page.getByRole('button', { name: 'Communication', exact: true }).click();
  await page.locator('.session').filter({ hasText: 'Add a task' }).first().click();
  await send('Continuity project. Test the approval flow.');
  const approval = page.getByRole('region', { name: 'Action approval' });
  await expect(approval).toContainText('Continuity project');
  await expect(approval).toContainText('Test the approval flow');
  await expect(page.getByRole('status').filter({ hasText: 'Task workflow:' })).toContainText(
    'awaiting approval',
  );
  await approval.getByRole('button', { name: 'Approve once' }).click();
  await expect(page.locator('.tool-receipts')).toContainText('verified in local storage');
  await send('Try again.');
  await expect(page.locator('.message.assistant').last()).toContainText('No duplicate');
  const tasks = await (
    await request.get(`${backend}/hub/tasks`, { headers, maxRetries: 2 })
  ).json();
  expect(tasks.filter((t: { project_id: string }) => t.project_id === project.id)).toHaveLength(1);
  await page.getByText('Conversation context', { exact: false }).first().click();
  await expect(page.locator('.conversation-context')).toContainText('completed');
  await page.screenshot({ path: '../docs/screenshots/v081-continuity.png' });
  const ownTask = tasks.find((t: { project_id: string }) => t.project_id === project.id);
  expect((await request.delete(`${backend}/hub/tasks/${ownTask.id}`, { headers })).ok()).toBe(true);
  expect((await request.delete(`${backend}/hub/projects/${project.id}`, { headers })).ok()).toBe(
    true,
  );
});
