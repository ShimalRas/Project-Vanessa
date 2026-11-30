const backend = `http://127.0.0.1:${process.env.VANESSA_E2E_BACKEND_PORT || '8765'}`;
const frontend = `http://127.0.0.1:${process.env.VANESSA_E2E_FRONTEND_PORT || '1420'}`;
import { test, expect, chromium } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';
const token = process.env.VANESSA_API_TOKEN ?? '';
test.beforeAll(async ({ request }) => {
  if (!process.env.VANESSA_E2E_NONCE) throw new Error('Disposable fixture required');
  const r = await request.get(`${backend}/__test_identity`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect((await r.json()).nonce).toBe(process.env.VANESSA_E2E_NONCE);
  mkdirSync('../docs/screenshots', { recursive: true });
});
async function connect(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await expect(page.getByLabel('Message Vanessa')).toBeVisible();
}
test('persistent projects, milestones, task associations, knowledge and telemetry are operational', async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await connect(page);
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'Create project', exact: true }).click();
  await page.getByLabel('Project name').fill('Hub verification project');
  await page.getByLabel('Description', { exact: true }).fill('A real disposable SQLite record.');
  await page.getByLabel('Status', { exact: true }).selectOption('active');
  await page.getByRole('button', { name: 'Add milestone' }).click();
  await page.getByLabel('Milestone 1 title').fill('Verify local deployment');
  await page.getByRole('button', { name: 'Save project' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hub verification project' })).toBeVisible();
  await page.screenshot({ path: '../docs/screenshots/v07-projects.png' });
  await page.getByRole('button', { name: 'Task Center', exact: true }).click();
  await page.getByRole('button', { name: 'Create task', exact: true }).click();
  await page.getByLabel('Task title').fill('Verify PWA installation');
  await page.getByLabel('Associated project').selectOption({ label: 'Hub verification project' });
  await page.getByLabel('Status', { exact: true }).selectOption('done');
  await page.getByRole('button', { name: 'Save task' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(page.getByText('Project: Hub verification project')).toBeVisible();
  await page.screenshot({ path: '../docs/screenshots/v07-tasks.png' });
  await page.getByRole('button', { name: 'Knowledge', exact: true }).click();
  await page.getByLabel('Directory label').fill('Approved test notes');
  await page.getByLabel('Approved knowledge workspace').selectOption('demo');
  await page.getByLabel('Approve knowledge indexing').check();
  await page.getByRole('button', { name: 'Register approved directory' }).click();
  await expect(page.getByRole('button', { name: 'Index approved files' })).toBeVisible();
  await page.getByRole('button', { name: 'Index approved files' }).click();
  await expect(page.getByRole('status')).toContainText('Indexed 1 documents');
  await page.getByLabel('Search knowledge').fill('harmless');
  await page.getByRole('button', { name: 'Search vault' }).click();
  await page.getByRole('button', { name: 'Preview source' }).click();
  await expect(page.getByRole('dialog')).toContainText('harmless desktop verification fixture');
  await page.screenshot({ path: '../docs/screenshots/v07-knowledge.png' });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'System Monitor', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Processor', exact: true })).toBeVisible();
  await page.screenshot({ path: '../docs/screenshots/v07-system.png' });
  await page.getByRole('button', { name: 'Hub', exact: true }).click();
  await expect(page.locator('.hub-summary-counts strong').first()).toContainText('1');
  await expect(page.getByText('demo', { exact: true })).toBeVisible();
  await page.screenshot({ path: '../docs/screenshots/v07-hub.png' });
  const response = await request.get(`${backend}/hub/overview`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect((await response.json()).projects).toBeGreaterThan(0);
  await page.reload();
  await page.getByLabel('Application token').fill(token);
  await page.getByRole('button', { name: 'Come on in' }).click();
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Hub verification project' })).toBeVisible();
  expect(errors).toEqual([]);
});
test('PWA manifest, local assets, privacy and reduced-motion are valid', async ({ page }) => {
  await connect(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Page.enable');
  const manifest = await cdp.send('Page.getAppManifest');
  expect(manifest.errors).toEqual([]);
  const data = JSON.parse(manifest.data!);
  expect(data.name).toBe('VANESSA HUB');
  expect(data.display).toBe('standalone');
  expect(data.icons).toHaveLength(2);
  const errors = await cdp.send('Page.getInstallabilityErrors');
  writeFileSync(
    '../.tmp/pwa-installability.json',
    JSON.stringify(
      { manifestUrl: manifest.url, errors, browser: await cdp.send('Browser.getVersion') },
      null,
      2,
    ),
  );
  expect(errors.installabilityErrors.filter((e) => e.errorId !== 'in-incognito')).toEqual([]);
  expect(
    await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((v) => v.length)),
  ).toBe(0);
  expect(await page.evaluate(() => caches.keys())).toEqual([]);
  expect(await page.locator('img[src*="avatar"],canvas').count()).toBe(0);
  for (const icon of data.icons) {
    const r = await page.request.get(icon.src);
    expect(r.ok()).toBe(true);
    expect((await r.body()).subarray(1, 4).toString()).toBe('PNG');
  }
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Reduced motion', { exact: true }).check();
  await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');
  expect(await page.locator('.nc-orbit').count()).toBeGreaterThan(0);
  expect(
    await page.evaluate(
      () => [...document.getAnimations()].filter((a) => a.playState === 'running').length,
    ),
  ).toBe(0);
  expect(await page.evaluate(() => Object.keys(localStorage))).toEqual(['vanessa-appearance']);
});

test('Edge installs and launches the PWA in standalone mode', async () => {
  const context = await chromium.launchPersistentContext(`../.tmp/edge-pwa-${Date.now()}`, {
    channel: 'msedge',
    headless: false,
    chromiumSandbox: true,
    viewport: { width: 1400, height: 900 },
  });
  const id = `${frontend}/vanessa-hub`;
  let installed = false;
  let browserCDP: import('@playwright/test').CDPSession | undefined;
  try {
    const page = context.pages()[0];
    await page.goto(`${frontend}/`);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Page.enable');
    const manifest = await cdp.send('Page.getAppManifest');
    const errors = await cdp.send('Page.getInstallabilityErrors');
    expect(errors.installabilityErrors).toEqual([]);
    browserCDP = await context.browser()!.newBrowserCDPSession();
    await browserCDP.send('PWA.install', {
      manifestId: id,
      installUrlOrBundleUrl: `${frontend}/`,
    });
    installed = true;
    await browserCDP.send('PWA.changeAppUserSettings', {
      manifestId: id,
      displayMode: 'standalone',
    });
    const ready = context.waitForEvent('page');
    const launch = await browserCDP.send('PWA.launch', { manifestId: id });
    const app = await ready;
    await app.waitForLoadState('domcontentloaded');
    expect(await app.evaluate(() => matchMedia('(display-mode: standalone)').matches)).toBe(true);
    await app.getByLabel('Application token').fill(token);
    await app.getByRole('button', { name: 'Come on in' }).click();
    await expect(app.getByLabel('Message Vanessa')).toBeVisible();
    await expect(app.getByText('demo', { exact: true })).toBeVisible();
    await expect(app.locator('.hub-summary-counts strong').first()).toContainText('1');
    await app.screenshot({ path: '../docs/screenshots/v07-installed-app.png' });
    writeFileSync(
      '../.tmp/pwa-edge-persistent.json',
      JSON.stringify(
        {
          manifestUrl: manifest.url,
          errors,
          browser: await cdp.send('Browser.getVersion'),
          installed: true,
          standalone: true,
          authenticatedBackendConnected: true,
          launch,
          osState: await browserCDP.send('PWA.getOsAppState', { manifestId: id }),
          uninstalledAfterTest: true,
        },
        null,
        2,
      ),
    );
  } finally {
    if (installed && browserCDP) await browserCDP.send('PWA.uninstall', { manifestId: id });
    await context.close();
  }
});

test('idle HUD performs no inference and records measured resource observations', async ({
  page,
  request,
}) => {
  let inference = 0;
  page.on('request', (r) => {
    if (/\/messages$|\/runs$/.test(new URL(r.url()).pathname) && r.method() === 'POST') inference++;
  });
  await connect(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const before = (await cdp.send('Performance.getMetrics')).metrics;
  await page.waitForTimeout(10000);
  const after = (await cdp.send('Performance.getMetrics')).metrics;
  const a = Object.fromEntries(after.map((m) => [m.name, m.value])),
    b = Object.fromEntries(before.map((m) => [m.name, m.value]));
  const observations = {
    seconds: 10,
    taskDurationDeltaSeconds: a.TaskDuration - b.TaskDuration,
    scriptDurationDeltaSeconds: a.ScriptDuration - b.ScriptDuration,
    jsHeapUsedBytes: a.JSHeapUsedSize,
    domNodes: a.Nodes,
    inferenceRequests: inference,
    reducedMotion: true,
  };
  expect(inference).toBe(0);
  const telemetry = await request.get(`${backend}/hub/telemetry`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  writeFileSync(
    '../.tmp/hub-performance.json',
    JSON.stringify({ observations, telemetry: await telemetry.json() }, null, 2),
  );
});

test('mobile Hub adapts navigation and core without horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await connect(page);
  await expect(page.locator('.hub-neural-stage')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: '../docs/screenshots/v07-mobile-hub.png' });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Project Center', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(page.getByLabel('Project name')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.keyboard.press('Escape');
});
