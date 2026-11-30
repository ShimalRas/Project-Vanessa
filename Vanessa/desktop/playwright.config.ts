import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120000,
  expect: { timeout: 15000 },
  use: {
    baseURL: `http://127.0.0.1:${process.env.VANESSA_E2E_FRONTEND_PORT || '1420'}`,
    channel: 'msedge',
    launchOptions: { chromiumSandbox: true },
    headless: true,
    viewport: { width: 1440, height: 960 },
    reducedMotion: 'reduce',
    trace: 'off',
    screenshot: 'off',
  },
  reporter: [['list']],
  outputDir: '../.tmp/desktop-e2e-results',
});
