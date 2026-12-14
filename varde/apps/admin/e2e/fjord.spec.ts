// I dag uses the aggregate response counts, never a fictitious head count. A fixed
// distribution also exercises first/last positions independently of other seeded rounds.
import { expect, test } from '@playwright/test';
import { login, state } from './support.js';

test('live client coverage, sorting, preview and motion preferences', async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 940 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  await login(page);
  const { version } = await state(page);
  const clients = ['Døme AS', 'Fjordglimt AS', 'Nordvik Verkstad', 'Skogtun Hotell'].map(
    (name, i) => ({
      id: `c${i}`,
      client_id: `k${i}`,
      client: { name },
      status: 'open',
      deadline: null,
    }),
  );
  const round = {
    id: 'open',
    name: 'Tryggleik på jobb',
    status: 'open',
    template_version_id: version,
    round_clients: clients,
  };
  await page.route('**/api/admin/rounds', (route) =>
    route.fulfill({
      json: [round, { ...round, id: 'other', name: 'Førebuingar', round_clients: [] }],
    }),
  );
  await page.route('**/api/admin/rounds/*/progress', (route) =>
    route.fulfill({
      json: {
        class: 'aggregate',
        clients: route.request().url().includes('/open/')
          ? clients.map((c, i) => ({
              round_client_id: c.id,
              responses_total: [0, 24, 32, 12][i],
            }))
          : [],
      },
    }),
  );
  await page.reload();
  const hero = page.locator('.fjell');
  await expect(hero).toContainText('68 svar · 3 av 4 kundar med svar');
  await expect(hero.locator('.filledroad')).toHaveCSS('stroke-dashoffset', '25px');
  await expect(hero.getByRole('link', { name: /Prøv skjema/ })).toHaveAttribute(
    'href',
    `/r?preview=${version}`,
  );
  await page.getByLabel('Sorter kundane').selectOption('answers');
  await expect(page.locator('.svar-graf li').first()).toContainText('Nordvik Verkstad');
  await expect(page.locator('.svar-graf li').first().getByRole('link')).toHaveAttribute(
    'href',
    '/admin/rounds/open/utsending?kunde=c2',
  );
  await page.screenshot({ path: info.outputPath('today.png'), animations: 'disabled' });
  await page.getByLabel('Vel open runde').selectOption('other');
  await expect(hero.getByRole('heading')).toHaveText('Førebuingar');
  await expect(hero.locator('.fjell-merke')).toHaveCount(0);
  await page.getByLabel('Vel open runde').selectOption('open');
  await page.getByLabel('Rørsle', { exact: true }).selectOption('reduced');
  await expect(hero.locator('.birds')).toHaveCSS('animation-name', 'none');
  await expect(hero.locator('.fjell-omatt')).toBeHidden();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await page.getByRole('button', { name: 'Mørk', exact: true }).click();
  await expect(hero.locator('.lunar')).toHaveCSS('opacity', '1');
  for (const width of [1024, 861, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({ path: info.outputPath(`today-${width}.png`), animations: 'disabled' });
  }
});
