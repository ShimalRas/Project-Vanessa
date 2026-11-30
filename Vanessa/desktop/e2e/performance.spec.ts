const backend = `http://127.0.0.1:${process.env.VANESSA_E2E_BACKEND_PORT || '8765'}`;
import { test, expect } from '@playwright/test';
const token = process.env.VANESSA_API_TOKEN ?? '';
test('Performance Center persists actual profiles and controls Ollama residency', async ({
  page,
  request,
}) => {
  test.skip(process.env.VANESSA_E2E_LIVE !== '1', 'Requires existing local Ollama');
  test.setTimeout(180000);
  const headers = { Authorization: `Bearer ${token}` };
  const identity = await request.get(`${backend}/__test_identity`, { headers, maxRetries: 2 });
  expect((await identity.json()).nonce).toBe(process.env.VANESSA_E2E_NONCE);
  await page.goto('/');
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await page.getByRole('button', { name: 'Performance', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Performance Center', exact: true }),
  ).toBeVisible();
  let data = await (
    await request.get(`${backend}/hub/performance`, { headers, maxRetries: 2 })
  ).json();
  expect(data.configured_context).toBe(8192);
  await page.getByLabel('Performance profile').selectOption('eco');
  await page.getByLabel('Model keep-alive seconds').fill('60');
  await page.getByRole('button', { name: 'Save performance profile' }).click();
  await expect(page.getByText(/Saved locally/)).toBeVisible();
  await page.getByRole('button', { name: 'Load model', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Load model', exact: true })).toBeEnabled({
    timeout: 120000,
  });
  data = await (await request.get(`${backend}/hub/performance`, { headers, maxRetries: 2 })).json();
  expect(data.resident.context_length).toBe(4096);
  expect(data.keep_alive_seconds).toBe(60);
  await page.getByRole('button', { name: 'Unload model', exact: true }).click();
  await expect(page.getByText('Not loaded', { exact: true })).toBeVisible();
  await page.getByLabel('Performance profile').selectOption('balanced');
  await page.getByLabel('Model keep-alive seconds').fill('300');
  await page.getByRole('button', { name: 'Save performance profile' }).click();
  await expect(page.getByText(/Saved locally/)).toBeVisible();
  await page.getByRole('button', { name: 'Load model', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Load model', exact: true })).toBeEnabled({
    timeout: 120000,
  });
  await page.getByLabel('Visual quality').selectOption('low');
  await expect(page.locator('html')).toHaveAttribute('data-quality', 'low');
  await page.getByLabel('Telemetry refresh interval').selectOption('30');
  await expect(page.getByLabel('Telemetry refresh interval')).toHaveValue('30');
  await page.screenshot({ path: '../docs/screenshots/v071-performance.png', fullPage: true });
  await page
    .getByRole('heading', { name: 'Recent inference performance' })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: '../docs/screenshots/v071-performance-metrics.png' });
  await page.reload();
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await page.getByRole('button', { name: 'Performance', exact: true }).click();
  await expect(page.getByLabel('Performance profile')).toHaveValue('balanced');
  await expect(page.getByLabel('Model keep-alive seconds')).toHaveValue('300');
});
