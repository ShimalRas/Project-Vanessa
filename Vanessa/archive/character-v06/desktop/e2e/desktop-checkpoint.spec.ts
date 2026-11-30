import { expect, test } from '@playwright/test';

test.use({ baseURL: process.env.VANESSA_VISUAL_BASE_URL ?? 'http://127.0.0.1:1420' });

test('Stage B document stays transparent and static with no backend or cloud requests', async ({
  page,
}) => {
  const unexpected: string[] = [];
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (
      !['localhost', '127.0.0.1'].includes(url.hostname) ||
      url.port === '8765' ||
      url.port === '11434'
    ) {
      unexpected.push(url.origin);
      return route.abort();
    }
    return route.continue();
  });
  await page.setViewportSize({ width: 220, height: 300 });
  await page.goto('/companion.html');
  const avatar = page.getByRole('img', { name: /original companion placeholder/ });
  await expect(avatar).toBeVisible();
  await expect
    .poll(() => avatar.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  expect(
    await page.locator('body').evaluate((element) => getComputedStyle(element).backgroundColor),
  ).toBe('rgba(0, 0, 0, 0)');
  expect(
    await page.locator('#root').evaluate((element) => getComputedStyle(element).backgroundColor),
  ).toBe('rgba(0, 0, 0, 0)');
  await expect(page.getByRole('button', { name: 'Open Vanessa' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Hide companion' })).toBeDisabled();
  await expect(page.getByText(/Launch Tauri/)).toBeVisible();
  expect(unexpected).toEqual([]);
  // This proves document/CSP/asset behavior only, never native Windows composition.
});
