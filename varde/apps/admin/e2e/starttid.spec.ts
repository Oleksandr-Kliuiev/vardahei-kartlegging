// Load the admin in a fresh browser context, only after signing in. Measure from the
// navigation, without including the mock identity provider's redirects or a warm cache.
import { expect, test } from '@playwright/test';
import { scenario } from './support.js';

test('I dag is usable on first load before opening any other section', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await scenario();
  await page.goto('/auth/login');
  await expect(page.getByRole('link', { name: 'Opne adminpanelet' })).toBeVisible();
  await page.addInitScript(() => {
    if (location.pathname !== '/admin') return;
    const start = new MutationObserver(() => {
      if (!document.querySelector('.idag-ventar .idag-tal')) return;
      performance.mark('queueReady');
      start.disconnect();
    });
    start.observe(document, { childList: true, subtree: true });
  });
  const scripts: string[] = [];
  page.on('request', (r) => {
    if (r.resourceType() === 'script') scripts.push(new URL(r.url()).pathname);
  });
  await page.goto('/admin');
  await expect(page.locator('.idag-ventar .idag-tal').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nytt', exact: true })).toBeVisible();
  const metrics = await page.evaluate(() => {
    const scripts = (
      performance.getEntriesByType('resource') as PerformanceResourceTiming[]
    ).filter((r) => r.name.endsWith('.js'));
    return {
      readyMs: Math.round(performance.getEntriesByName('queueReady')[0]!.startTime),
      bytes: scripts.reduce((n, s) => n + s.decodedBodySize, 0),
      scripts: scripts.length,
    };
  });
  expect(
    scripts.some((name) => /\/(verkstad-page|seminar-page|kunde-page|funn-page)-/.test(name)),
  ).toBe(false);
  if (info.project.name === 'chromium') {
    expect(metrics.bytes).toBeGreaterThan(0);
    // Leave room for routine additions without returning to a single 826 kB admin script.
    expect(metrics.bytes).toBeLessThan(420_000);
  }
  console.log('VARDE_START', JSON.stringify(metrics));
  await info.attach('I dag', { body: JSON.stringify(metrics), contentType: 'application/json' });
});
