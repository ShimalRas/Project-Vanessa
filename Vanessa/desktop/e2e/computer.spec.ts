const backend = `http://127.0.0.1:${process.env.VANESSA_E2E_BACKEND_PORT || '8765'}`;
import { expect, test } from '@playwright/test';
const token = process.env.VANESSA_API_TOKEN ?? '';
test('fast deterministic receipts survive completion and denied browser action never runs', async ({
  page,
  request,
}) => {
  if (!process.env.VANESSA_E2E_NONCE) throw new Error('Use disposable verification fixture');
  const identity = await request.get(`${backend}/__test_identity`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect((await identity.json()).nonce).toBe(process.env.VANESSA_E2E_NONCE);
  await page.goto('/');
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await page.getByLabel('Message Vanessa').fill('What time is it?');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.locator('.tool-receipts')).toContainText('get current datetime');
  await expect(page.locator('.tool-receipts')).toContainText('read allowed');
  await expect(page.getByLabel('Message Vanessa')).toBeEnabled();
  await page.getByLabel('Message Vanessa').fill('Open YouTube.');
  await page.getByRole('button', { name: 'Send message' }).click();
  const dialog = page.getByRole('region', { name: 'Action approval' });
  await expect(dialog).toContainText('https://www.youtube.com/');
  await expect(dialog).toContainText('launch only');
  await expect(page.getByRole('status').filter({ hasText: 'Selected:' })).toContainText(
    'open website',
  );
  await expect(page.getByRole('status').filter({ hasText: 'Selected:' })).toContainText('CONFIRM');
  await dialog.getByRole('button', { name: /Deny|Decline/ }).click();
  await expect(page.locator('.tool-receipts')).toContainText('denied');
  await expect(page.locator('.tool-receipts')).toContainText('nothing was attempted');
  await expect(dialog).not.toBeVisible();
  await page.locator('.tool-receipts').scrollIntoViewIfNeeded();
  await page.screenshot({ path: '../docs/screenshots/v08-denied-browser-receipt.png' });
});
