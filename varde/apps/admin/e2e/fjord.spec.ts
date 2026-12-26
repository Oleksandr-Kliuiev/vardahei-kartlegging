// I dag uses the aggregate response counts, never a fictitious head count. A fixed
// distribution also exercises first/last positions independently of other seeded rounds.
import { expect, test } from '@playwright/test';
import { login, profil, state } from './support.js';

test('coverage of the open rounds, the band and motion preferences', async ({ page }, info) => {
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
  // Beside the list: the clients with answers of all in the round, never a share of the people.
  const card = page.locator('.opne-rundar li').filter({ hasText: 'Tryggleik på jobb' });
  await expect(card).toContainText('3 av 4 kundar med svar · 68 svar');
  await expect(card.locator('.sti-gjort')).toHaveAttribute('stroke-dasharray', '75 100');
  await expect(card.getByRole('link')).toHaveAttribute('href', '/admin/rounds/open');
  const empty = page.locator('.opne-rundar li').filter({ hasText: 'Førebuingar' });
  await expect(empty).toContainText('Ingen kundar i runden');
  await expect(empty.locator('.sti-gjort')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('today.png'), animations: 'disabled' });
  const band = page.locator('.landskap');
  await (await profil(page)).getByLabel('Rørsle', { exact: true }).selectOption('reduced');
  await expect(band.locator('.birds')).toHaveCSS('animation-name', 'none');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await (await profil(page)).getByRole('button', { name: 'Mørk', exact: true }).click();
  await expect(band.locator('.lunar')).toHaveCSS('opacity', '1');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('group', { name: 'Min profil' })).toHaveCount(0);
  // Full menu, rail with words, and the bottom bar of a phone.
  for (const width of [1024, 861, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.locator('.botnlinje')).toBeVisible({ visible: width <= 700 });
    await page.screenshot({ path: info.outputPath(`today-${width}.png`), animations: 'disabled' });
  }
});
