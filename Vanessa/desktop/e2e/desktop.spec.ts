const backend = `http://127.0.0.1:${process.env.VANESSA_E2E_BACKEND_PORT || '8765'}`;
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const token = process.env.VANESSA_API_TOKEN ?? '';
test.beforeAll(async ({ request }) => {
  if (!process.env.VANESSA_E2E_NONCE)
    throw new Error('Use scripts/verify_desktop.py; a disposable fixture is required.');
  const identity = await request.get(`${backend}/__test_identity`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(identity.ok()).toBe(true);
  expect((await identity.json()).nonce).toBe(process.env.VANESSA_E2E_NONCE);
  mkdirSync('../docs/screenshots', { recursive: true });
});

async function connect(page: Page) {
  await page.goto('/');
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await expect(page.getByLabel('Message Vanessa')).toBeVisible();
}

test('memory CRUD, search, settings persistence, workspace and audit use the real API', async ({
  page,
  request,
}) => {
  const auditBefore = await (
    await request.get(`${backend}/audit?limit=100`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  ).json();
  const external: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(
    (url) => !['127.0.0.1', 'localhost'].includes(url.hostname),
    (route) => {
      external.push(new URL(route.request().url()).origin);
      return route.abort();
    },
  );
  await connect(page);
  await page.screenshot({ path: '../docs/screenshots/v07-companion-home.png' });
  await page.getByRole('button', { name: 'Memory center', exact: true }).click();
  await expect(page.getByText('I like a calm, lavender interface.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add memory', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Memory', { exact: true })
    .fill('E2E: I prefer thoughtful local tools.');
  await page.getByRole('button', { name: 'Save memory' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(
    page.getByText('E2E: I prefer thoughtful local tools.', { exact: true }),
  ).toBeVisible();
  await page.getByLabel('Search memories').fill('thoughtful');
  await expect(page.locator('.memory-card')).toHaveCount(1);
  await page.getByRole('button', { name: /Edit memory: E2E/ }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Memory', { exact: true })
    .fill('E2E: I prefer calm, thoughtful tools.');
  await page.getByRole('button', { name: 'Save memory' }).click();
  await expect(
    page.getByText('E2E: I prefer calm, thoughtful tools.', { exact: true }),
  ).toBeVisible();
  await page.getByLabel('Search memories').fill('');
  await expect(page.locator('.memory-card')).toHaveCount(3);
  await page.screenshot({ path: '../docs/screenshots/v07-memory-center.png' });
  await page.getByRole('button', { name: /Delete memory: E2E/ }).click();
  await page.getByRole('button', { name: 'Keep memory' }).click();
  await expect(
    page.getByText('E2E: I prefer calm, thoughtful tools.', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: /Delete memory: E2E/ }).click();
  await page.getByRole('button', { name: 'Forget memory' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.locator('.memory-card')).toHaveCount(2);
  await page.getByRole('button', { name: 'Workspace', exact: true }).click();
  await expect(page.getByRole('button', { name: 'List files' })).toBeEnabled();
  await page.getByRole('button', { name: 'List files' }).click();
  await expect(page.locator('.result-block .file-results')).toContainText('README.md');
  await page.getByRole('button', { name: 'Inspect Git' }).click();
  await expect(
    page.locator('.result-block').filter({ hasText: 'git_recent_commits' }),
  ).toContainText('Add companion workspace fixture');
  await expect(page.locator('.audit-panel tbody tr')).toHaveCount(auditBefore.length + 3);
  await page.screenshot({ path: '../docs/screenshots/v07-workspace.png' });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Playfulness', { exact: true }).focus();
  await page.getByLabel('Playfulness', { exact: true }).press('Home');
  await page.getByLabel('Playfulness', { exact: true }).press('ArrowRight');
  await page.getByRole('button', { name: 'Save personality' }).click();
  await expect(page.getByRole('status')).toContainText('Saved locally');
  await page.getByRole('button', { name: 'Quiet rose' }).click();
  await page.getByLabel('Conversation text size').selectOption('large');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'rose');
  await page.locator('#main-content').evaluate((element) => {
    element.scrollTop = 0;
  });
  await page.screenshot({ path: '../docs/screenshots/v07-settings.png' });
  await page.reload();
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByLabel('Playfulness', { exact: true })).toHaveValue('1');
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['vanessa-appearance']);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test('mobile layout, connection errors, and keyboard focus remain usable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('Application token').fill('wrong-token-that-is-long-enough-for-validation');
  await page.getByRole('button', { name: 'Come on in' }).click();
  await expect(page.getByRole('alert')).toContainText('Valid bearer token');
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await expect(page.getByLabel('Message Vanessa')).toBeVisible();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: 'Memory center', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'A little more remembered.' })).toBeVisible();
  await expect(page.locator('.memory-card')).toHaveCount(2);
  await page.screenshot({ path: '../docs/screenshots/v07-mobile-memory.png' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const approve of [false, true]) {
  test(`approval presentation ${approve ? 'approves' : 'denies'} only an exact backend proposal`, async ({
    page,
  }) => {
    await connect(page);
    const runId = 'b740ec14-1337-4ff0-af3e-2b007a162776';
    const approvalId = 'a740ec14-1337-4ff0-af3e-2b007a162776';
    let status = 'awaiting_approval';
    let decisions = 0;
    let conversationId = '';
    const snapshot = () => ({
      id: runId,
      conversation_id: conversationId,
      status,
      last_event_id: 1,
      partial: '',
      error: null,
      result:
        status === 'completed'
          ? {
              content: 'Fixture decision recorded. No real application was launched.',
              model: 'test-fixture',
              input_tokens: 0,
              output_tokens: 0,
            }
          : null,
      pending_approval:
        status === 'awaiting_approval'
          ? {
              id: approvalId,
              tool: 'open_application',
              description: 'Launch the allowlisted test application',
              arguments: { application: 'vscode' },
              target: 'C:/Fixture/Code.exe',
              permission: 'CONFIRM',
              expires_in_seconds: 60,
            }
          : null,
    });
    await page.route(`${backend}/conversations/*/runs`, async (route) => {
      conversationId = new URL(route.request().url()).pathname.split('/')[2];
      await route.fulfill({ status: 202, json: snapshot() });
    });
    await page.route(`${backend}/runs/${runId}**`, async (route) => {
      if (route.request().url().includes('/approvals/')) {
        expect(route.request().postDataJSON()).toEqual({ approve });
        decisions++;
        status = 'completed';
        return route.fulfill({ json: snapshot() });
      }
      if (route.request().url().includes('/events'))
        return route.fulfill({ contentType: 'text/event-stream', body: ': fixture\n\n' });
      return route.fulfill({ json: snapshot() });
    });
    await page.getByLabel('Message Vanessa').fill('Open VS Code.');
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.getByRole('region', { name: 'Action approval' })).toContainText(
      'C:/Fixture/Code.exe',
    );
    await expect(page.getByRole('region', { name: 'Action approval' })).toContainText(
      '{"application":"vscode"}',
    );
    if (!approve) await page.screenshot({ path: '../docs/screenshots/v07-approval-fixture.png' });
    expect(decisions).toBe(0);
    await page.getByRole('button', { name: approve ? 'Approve once' : 'Deny action' }).click();
    await expect(page.getByRole('region', { name: 'Action approval' })).not.toBeVisible();
    expect(decisions).toBe(1);
  });
}

test('live local Qwen chat survives interface restart and cancellation', async ({ page }) => {
  test.setTimeout(180000);
  test.skip(process.env.VANESSA_E2E_LIVE !== '1', 'Opt in with verify_desktop.py --live');
  await connect(page);
  await expect(page.getByText('Local model connected', { exact: true })).toBeVisible();
  await page.getByLabel('Message Vanessa').fill('Hi Vanessa. Please greet me briefly.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.locator('.message.assistant .message-body')).toBeVisible({ timeout: 110000 });
  await expect(page.locator('.provisional')).toHaveCount(0, { timeout: 110000 });
  await expect(page.getByRole('button', { name: 'Send message' })).toBeVisible({ timeout: 110000 });
  await page.screenshot({ path: '../docs/screenshots/v07-companion-chat.png' });
  await page.reload();
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await page.getByRole('button', { name: 'Communication', exact: true }).click();
  await page.locator('.session').filter({ hasText: 'Hi Vanessa.' }).first().click();
  await expect(page.locator('.message.assistant .message-body')).toBeVisible();
  await page.getByLabel('Message Vanessa').fill('Vanessa, what time is it?');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.locator('.message.assistant .message-body').last()).toContainText(
    'System time',
    { timeout: 110000 },
  );
  await expect(page.getByRole('button', { name: 'Send message' })).toBeVisible({ timeout: 110000 });
  await page.screenshot({ path: '../docs/screenshots/v07-local-tool.png' });
  await page
    .getByLabel('Message Vanessa')
    .fill('Please write a detailed 1000-word discussion of how compilers work.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Cancelled', { timeout: 110000 });
  await expect(page.getByRole('button', { name: 'Send message' })).toBeVisible();
  await page.reload();
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await page.getByRole('button', { name: 'Communication', exact: true }).click();
  await page.locator('.session').filter({ hasText: 'Hi Vanessa.' }).first().click();
  await expect(page.locator('.message.user')).toHaveCount(2);
});
