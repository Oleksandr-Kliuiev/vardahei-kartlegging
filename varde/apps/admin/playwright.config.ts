// Playwright e2e of the admin login (0.7b): api + mock Entra from e2e/global-setup.ts.
import { defineConfig, devices } from '@playwright/test';
import { ORIGIN } from './e2e/global-setup.js';

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: { baseURL: ORIGIN, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
