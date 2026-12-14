// Optional local/CI smoke suite for additional engines. Uses the normal isolated
// API, mock login and fixtures. Run with --project=webkit or --project=firefox.
import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config.js';

export default defineConfig({
  ...base,
  // The issuer and the app are local fixtures. Only this suite uses a temporary TLS certificate.
  use: { ...base.use, baseURL: 'https://127.0.0.1:3443', ignoreHTTPSErrors: true },
  testMatch: /(?:utkast|starttid|management)\.spec\.ts$/,
  projects: [
    { name: 'iphone', testMatch: /mobile-delivery\.spec\.ts$/, use: { ...devices['iPhone 13'] } },
    { name: 'ipad', testMatch: /mobile-delivery\.spec\.ts$/, use: { ...devices['iPad Pro 11'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
});
