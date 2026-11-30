import { test, expect } from '@playwright/test';
import type { Page, BrowserContext } from '@playwright/test';
import { mkdirSync } from 'node:fs';
// Headed installed Edge, real Document PiP, no viewport emulation overriding its size.
test.use({ headless: false, viewport: null, reducedMotion: 'no-preference' });
const token = process.env.VANESSA_API_TOKEN ?? '';
test.beforeAll(async ({ request }) => {
  if (!process.env.VANESSA_E2E_NONCE)
    throw new Error('Use scripts/verify_desktop.py with a disposable database.');
  const identity = await request.get('http://127.0.0.1:8765/__test_identity', {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(identity.ok()).toBe(true);
  expect((await identity.json()).nonce).toBe(process.env.VANESSA_E2E_NONCE);
  mkdirSync('../docs/screenshots', { recursive: true });
});
async function pip(page: Page, context: BrowserContext) {
  const created = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Open floating Vanessa', exact: true }).first().click();
  const child = await created;
  await expect(child.getByLabel('Floating Vanessa')).toBeVisible();
  return child;
}
async function connect(page: Page) {
  await page.goto('/');
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await expect(page.getByLabel('Message Vanessa')).toBeVisible();
}
test('real PiP renders one canonical avatar, animates, reacts, resizes, closes and reopens', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  const requests: string[] = [];
  const external: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  context.on('request', (request) => {
    const url = new URL(request.url());
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) external.push(url.origin);
    requests.push(url.origin + url.pathname);
  });
  await page.goto('/');
  expect(await page.evaluate(() => 'documentPictureInPicture' in window)).toBe(true);
  const child = await pip(page, context);
  child.on('pageerror', (e) => errors.push(e.message));
  const character = child.locator('.bc-character');
  const image = character.locator('img');
  await expect
    .poll(() =>
      image.evaluate(async (e: HTMLImageElement) => {
        try {
          await e.decode();
          return (
            e.complete &&
            e.getBoundingClientRect().width > 0 &&
            e.getBoundingClientRect().height > 0
          );
        } catch {
          return false;
        }
      }),
    )
    .toBe(true);
  const imageBounds = await image.boundingBox();
  const controlsBounds = await child.getByLabel('Companion controls').boundingBox();
  expect(imageBounds!.y + imageBounds!.height).toBeLessThanOrEqual(controlsBounds!.y);
  const original = await image.getAttribute('src');
  expect(await child.evaluate(() => innerWidth)).toBeLessThan(600);
  await expect(character).toHaveAttribute('data-motion', 'breathe');
  expect(
    await character
      .locator('.bc-character-motion')
      .evaluate((e) => getComputedStyle(e).animationName),
  ).toBe('bc-breathe');
  const a = await character
    .locator('.bc-character-motion')
    .evaluate((e) => getComputedStyle(e).transform);
  await page.waitForTimeout(800);
  const b = await character
    .locator('.bc-character-motion')
    .evaluate((e) => getComputedStyle(e).transform);
  expect(a).not.toBe(b);
  await character.click();
  await expect(character).toHaveAttribute('data-state', 'happy');
  expect(await image.getAttribute('src')).toBe(original);
  await expect(child.locator('.bc-bubble')).toBeVisible();
  await child.getByRole('button', { name: 'Dismiss companion bubble' }).click();
  await expect(child.locator('.bc-bubble')).toHaveCount(0);
  const initialWidth = await child.evaluate(() => innerWidth);
  await child.getByRole('button', { name: 'Resize companion', exact: true }).click();
  await expect.poll(() => child.evaluate(() => innerWidth)).toBeGreaterThan(initialWidth + 20);
  await child.screenshot({ path: '../docs/screenshots/v06-pip-companion.png' });
  await child.getByRole('button', { name: 'Open mini chat' }).click();
  await expect(child.getByLabel('Mini chat message', { exact: true })).toBeDisabled();
  await child.getByRole('button', { name: 'Close mini chat' }).click();
  await child.emulateMedia({ reducedMotion: 'reduce' });
  await expect(character).toHaveAttribute('data-motion', 'still');
  expect(
    await character
      .locator('.bc-character-motion')
      .evaluate((e) => getComputedStyle(e).animationName),
  ).toBe('none');
  await child.getByRole('button', { name: 'Close companion', exact: true }).click();
  await expect.poll(() => context.pages().length).toBe(1);
  const reopened = await pip(page, context);
  await expect(reopened.locator('.bc-character img')).toHaveAttribute('src', original);
  await reopened.close();
  await expect(
    page.getByRole('button', { name: 'Open floating Vanessa', exact: true }),
  ).toBeEnabled();
  expect(requests.filter((url) => url.includes(':8765') || url.includes(':11434'))).toEqual([]);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});
test('in-page mode, persistent appearance and disconnected chat stay usable', async ({ page }) => {
  await connect(page);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByLabel('Desktop companion settings');
  await settings.getByLabel('Companion window').selectOption('in-page');
  await settings.getByLabel('Companion avatar size').selectOption('large');
  await settings.getByLabel('Text bubble frequency').selectOption('off');
  await settings.getByLabel('Reduce companion motion').check();
  await settings.getByRole('button', { name: 'Open floating Vanessa', exact: true }).click();
  const panel = page.getByLabel('Floating Vanessa');
  await expect(panel).toHaveAttribute('data-window-mode', 'in-page');
  await expect(panel.locator('.bc-character')).toHaveAttribute('data-motion', 'still');
  await panel.getByRole('button', { name: /Interact with Vanessa/ }).click();
  await expect(panel.locator('.bc-bubble')).toHaveCount(0);
  await page.screenshot({ path: '../docs/screenshots/v06-in-page-settings.png' });
  await settings.getByLabel('Enable floating companion').uncheck();
  await expect(panel).toHaveCount(0);
  await settings.getByLabel('Enable floating companion').check();
  await page.reload();
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByLabel('Companion window')).toHaveValue('in-page');
  await expect(page.getByLabel('Companion avatar size')).toHaveValue('large');
  await expect(page.getByLabel('Reduce companion motion')).toBeChecked();
  await page
    .getByLabel('Desktop companion settings')
    .getByRole('button', { name: 'Open floating Vanessa', exact: true })
    .click();
  await page.getByLabel('Floating Vanessa').getByRole('button', { name: 'Open mini chat' }).click();
  await page.route('http://127.0.0.1:8765/conversations', (route) =>
    route.request().method() === 'POST' ? route.abort() : route.continue(),
  );
  await page.getByLabel('Mini chat message', { exact: true }).fill('Preserve this draft');
  await page.getByRole('button', { name: 'Send to Vanessa' }).click();
  await expect(page.getByLabel('Mini chat message', { exact: true })).toHaveValue(
    'Preserve this draft',
  );
  await expect(page.getByLabel('Floating Vanessa').getByRole('alert')).toContainText(
    'Local backend is unavailable',
  );
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['vanessa-appearance']);
  expect(await page.evaluate(() => localStorage.getItem('vanessa-appearance'))).not.toContain(
    token,
  );
});
test('live local mini chat shares the full session and cancels without saving provisional text', async ({
  page,
  context,
}) => {
  test.setTimeout(200000);
  test.skip(process.env.VANESSA_E2E_LIVE !== '1', 'Opt in using verify_desktop.py --live');
  await connect(page);
  await expect(page.getByText('Local model connected', { exact: true })).toBeVisible();
  const external: string[] = [];
  let sends = 0;
  context.on('request', (request) => {
    const u = new URL(request.url());
    if (!['127.0.0.1', 'localhost'].includes(u.hostname)) external.push(u.origin);
    if (/conversations\/[^/]+\/runs$/.test(u.pathname) && request.method() === 'POST') sends++;
  });
  const child = await pip(page, context);
  await child.getByRole('button', { name: 'Open mini chat' }).click();
  const text = 'Hi Vanessa. Please greet me in one short sentence.';
  await child.getByLabel('Mini chat message', { exact: true }).fill(text);
  await child.getByRole('button', { name: 'Send to Vanessa' }).click();
  await expect(child.getByRole('button', { name: 'Stop response' })).toBeVisible();
  await expect(child.locator('.bc-character')).toHaveAttribute('data-state', 'thinking');
  await expect(child.getByRole('button', { name: 'Send to Vanessa' })).toBeVisible({
    timeout: 125000,
  });
  await expect(child.locator('.bc-message.bc-assistant')).toHaveCount(1);
  await expect(page.locator('.message.assistant .message-body')).toBeVisible();
  expect(sends).toBe(1);
  const answer = await page.locator('.message.assistant .message-body').innerText();
  expect(answer.length).toBeGreaterThan(3);
  await expect(child.getByLabel('Mini chat messages')).toContainText(answer.trim());
  await child.screenshot({ path: '../docs/screenshots/v06-pip-mini-chat.png' });
  await child.getByRole('button', { name: 'Continue in full Vanessa' }).click();
  await expect(page.getByLabel('Message Vanessa')).toBeVisible();
  await child
    .getByLabel('Mini chat message', { exact: true })
    .fill('Write a very long detailed discussion of compiler design.');
  await child.getByRole('button', { name: 'Send to Vanessa' }).click();
  await child.getByRole('button', { name: 'Stop response' }).click();
  await expect(child.getByRole('button', { name: 'Send to Vanessa' })).toBeVisible({
    timeout: 110000,
  });
  await expect(child.getByRole('alert').first()).toContainText('Cancelled');
  await child.close();
  await page.reload();
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await page
    .locator('.session')
    .filter({ hasText: text.slice(0, 50) })
    .first()
    .click();
  await expect(page.locator('.message.user')).toHaveCount(1);
  await expect(page.locator('.message.assistant .message-body')).toContainText(answer.trim());
  expect(external).toEqual([]);
});
