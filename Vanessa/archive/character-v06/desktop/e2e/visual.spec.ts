import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const screenshotPath = (name: string) =>
  fileURLToPath(new URL(`../../docs/screenshots/${name}`, import.meta.url));

test.use({ baseURL: process.env.VANESSA_VISUAL_BASE_URL ?? 'http://127.0.0.1:1420' });

const policy = {
  mode: 'local-only',
  provider: 'ollama',
  model: 'qwen3:4b-instruct',
  cloud_enabled: false,
  automatic_fallback: false,
};
const preferences = {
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
  privacy: { ...policy, sync_notice: 'Synthetic browser fixture.' },
};

async function fixture(page: Page) {
  const external: string[] = [];
  await page.route('**/*', (route) => {
    if (!['127.0.0.1', 'localhost'].includes(new URL(route.request().url()).hostname)) {
      external.push(route.request().url());
      return route.abort();
    }
    return route.continue();
  });
  // Synthetic read-only API fixture: never connect these tests to user data.
  await page.route('http://127.0.0.1:8765/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() !== 'GET') throw new Error('Unexpected write in visual fixture');
    const responses: Record<string, unknown> = {
      '/health': { ...policy, status: 'ok' },
      '/model-status': { ...policy, available: true },
      '/conversations': [],
      '/runs': [],
      '/workspaces': [],
      '/preferences': preferences,
    };
    if (!(path in responses)) throw new Error(`Unexpected API route: ${path}`);
    return route.fulfill({ json: responses[path] });
  });
  return external;
}

async function connect(page: Page) {
  await page.goto('/');
  await page.getByLabel('Application token').fill('synthetic-visual-fixture-token');
  await page.getByRole('button', { name: 'Come on in' }).click();
  await expect(page.getByLabel('Message Vanessa')).toBeVisible();
}

test('portraits load locally, expressions change, and a broken variant falls back', async ({
  page,
}) => {
  const external = await fixture(page);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await connect(page);
  await expect(page.locator('.companion-card .bc-character img')).toBeVisible();
  await expect
    .poll(() =>
      page
        .locator('.companion-card .bc-character img')
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0);
  await page.screenshot({ path: screenshotPath('v06-regression-companion-home.png') });
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const preview = page.getByLabel('Visual profile preview');
  await page.getByLabel('Expression preview').selectOption('playful');
  await expect(preview.locator('.avatar')).toHaveAttribute('data-expression', 'playful');
  await expect(preview.locator('img')).toHaveAttribute('src', /vanessa-playful/);
  await expect
    .poll(() => preview.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
  await page.route('**/vanessa-thoughtful*.svg*', (route) =>
    route.request().resourceType() === 'image' ? route.abort() : route.continue(),
  );
  await page.getByLabel('Expression preview').selectOption('thoughtful');
  await expect(preview.locator('img')).toHaveAttribute('src', /vanessa-portrait/);
  await expect(preview.locator('.avatar')).toHaveAttribute('data-expression', 'thoughtful');
  await page.screenshot({ path: screenshotPath('v06-regression-visual-settings.png') });
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test('visibility, responsive size, themes, and panel preferences survive reload', async ({
  page,
}) => {
  const external = await fixture(page);
  await connect(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('checkbox', { name: /Show Vanessa/ }).uncheck();
  await page.getByRole('checkbox', { name: /Show companion side panel/ }).uncheck();
  await page.getByLabel('Avatar size', { exact: true }).selectOption('large');
  await page.getByRole('button', { name: 'Quiet rose' }).click();
  await expect(page.locator('.profile-row .avatar')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'rose');
  await page.reload();
  await page.getByLabel('Application token').fill('synthetic-visual-fixture-token');
  await page.getByRole('button', { name: 'Come on in' }).click();
  await expect(page.getByLabel('Companion presence')).toHaveCount(0);
  await expect(page.locator('.chat-column .avatar')).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByLabel('Avatar size', { exact: true })).toHaveValue('large');
  await expect(page.getByRole('checkbox', { name: /Show Vanessa/ })).not.toBeChecked();
  await page.getByRole('button', { name: 'Reset visual preferences' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  const preview = page.getByLabel('Visual profile preview').locator('.avatar');
  await page.getByLabel('Avatar size', { exact: true }).selectOption('small');
  const smallHeight = (await preview.boundingBox())!.height;
  await page.getByLabel('Avatar size', { exact: true }).selectOption('large');
  expect((await preview.boundingBox())!.height).toBeGreaterThan(smallHeight);
  await preview.scrollIntoViewIfNeeded();
  await page.screenshot({ path: screenshotPath('v06-regression-mobile-visual-settings.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['vanessa-appearance']);
  expect(external).toEqual([]);
});

test('complete artwork failure preserves an accessible monogram and usable chat', async ({
  page,
}) => {
  const external = await fixture(page);
  await page.route('**/vanessa-*.svg*', (route) =>
    route.request().resourceType() === 'image' ? route.abort() : route.continue(),
  );
  await connect(page);
  const avatar = page
    .locator('.companion-card')
    .getByRole('img', { name: 'Vanessa character unavailable' });
  await expect(avatar).toBeVisible();
  await page.getByLabel('Message Vanessa').fill('A private draft that stays here.');
  await expect(page.getByRole('button', { name: 'Send message' })).toBeEnabled();
  expect(external).toEqual([]);
});
