// Mobile WebKit uses the real local API and the same synthetic login as the desktop suite.
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { mixedPdf } from '../../api/test/insight/document-files.js';
import { ark, login, profil } from './support.js';

async function fits(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(1);
}
async function capture(page: Page, name: string) {
  await fits(page);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.screenshot({
    path: test.info().outputPath(name + '.png'),
    animations: 'disabled',
    fullPage: true,
  });
}

test('touch navigation from a mixed PDF to the correct report item and back', async ({
  page,
  browserName,
}) => {
  test.setTimeout(90_000);
  if (browserName === 'chromium') await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await login(page);
  await page.goto('/admin/clients');
  await page.getByRole('button', { name: 'Ny kunde', exact: true }).click();
  const client = 'Testverkstad ' + randomUUID().slice(0, 6);
  await page.getByLabel('Kundenamn', { exact: true }).fill(client);
  await page.getByRole('button', { name: 'Opprett kunde', exact: true }).click();
  const next = page.getByRole('region', { name: 'Neste steg' });
  await expect(next).toContainText('Legg til det du veit om kunden');
  await capture(page, 'kunde');
  await next.getByRole('link', { name: /^Opne rapportbanken/ }).click();
  await page.locator('.dok-last input[type=file]').setInputFiles({
    name: 'Tiltaksplan med ei skanna side.pdf',
    mimeType: 'application/pdf',
    buffer: mixedPdf(),
  });
  await page.getByRole('button', { name: 'Last opp', exact: true }).click();
  await expect(page.locator('.dok-lesing')).toContainText('side 2', { timeout: 30_000 });
  const search = page.locator('.dok-sok input');
  await search.fill('kopi');
  await expect(page.locator('.dok-treff')).toContainText('Treff 1 av 1');
  await search.blur();
  await capture(page, 'skann');
  await page.locator('.dok-forslag button').first().click();
  const dialog = page.getByRole('dialog', { name: 'Lag funn' });
  await dialog.getByLabel('Område').selectOption('backup');
  await dialog.getByLabel('Nivå').selectOption('bor');
  await dialog.getByRole('button', { name: 'Lag funn' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.dok-merkt')).toHaveCount(1);
  const tabs = page.getByRole('navigation', { name: 'Kundesider' });
  await tabs.getByRole('link', { name: 'Status' }).click();
  await next.getByRole('link', { name: /^Skriv ein kommentar til kunden/ }).click();
  await expect(page).toHaveURL(/rapport\?punkt=/);
  // The finding on the sheet, with the cursor in it.
  const sheet = ark(page);
  await expect(sheet).toBeFocused();
  // The marked words are for us: on the sheet there is room for what the client is to know.
  await expect(sheet).not.toContainText(/Kontroll av kopi/i);
  await capture(page, 'rapport');
  await page.getByRole('button', { name: /^Innhald og sending/ }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole('button', { name: /^Val for: / }).click();
  await expect(page.locator('#rapport-innhald')).toContainText(/Kontroll av kopi/i);
  const level = page.locator('#rapport-innhald').getByLabel('Nivå', { exact: true });
  await expect(level).toHaveCSS('background-repeat', 'no-repeat');
  await expect(level).toHaveCSS('background-size', '16px 16px');
  await expect(level).toHaveCSS('padding-right', '36px');
  await expect(level).toHaveCSS('font-size', '16px');
  await capture(page, 'rapport-innhald');
  await page.getByRole('button', { name: 'Rapporten', exact: true }).click();
  await expect(sheet).toBeVisible();
  // The marked words are a finding like the others; their source leads back to the document.
  await tabs.getByRole('link', { name: /^Funn/ }).click();
  await expect(page.locator('.funn-rad')).toContainText(/Kontroll av kopi/i);
  await page
    .locator('.funn-rad')
    .getByRole('link', { name: /Tiltaksplan med ei skanna/ })
    .click();
  await expect(page.locator('.dok-merkt')).toHaveCount(1);
});

test('signing out asks about the other tab, hides it and deletes what was half-written there', async ({
  page,
}) => {
  await login(page);
  const other = await page.context().newPage();
  await other.goto('/admin/clients');
  await expect(other.getByRole('button', { name: 'Ny kunde', exact: true })).toBeVisible();
  await other.getByRole('button', { name: 'Ny kunde', exact: true }).click();
  await other.getByLabel('Kundenamn', { exact: true }).fill('Ulagra prøve');
  const drafts = () =>
    other.evaluate(
      () => Object.keys(sessionStorage).filter((k) => k.includes(':varde:skjema:')).length,
    );
  await expect.poll(drafts).toBeGreaterThan(0);
  const logout = page.getByRole('button', { name: 'Logg ut' });
  const open = async () => {
    const drawer = page.getByRole('button', { name: 'Opne menyen' });
    if (await drawer.isVisible()) await drawer.click();
    await profil(page);
  };
  await open();
  const asked: string[] = [];
  page.once('dialog', (dialog) => {
    asked.push(dialog.message());
    void dialog.dismiss();
  });
  await logout.click();
  await expect.poll(() => asked.length).toBe(1);
  expect(asked[0]).toContain('Ei anna Varde-fane har endringar');
  await expect(other.getByLabel('Kundenamn', { exact: true })).toHaveValue('Ulagra prøve');
  page.once('dialog', (dialog) => void dialog.accept());
  await profil(page);
  await logout.click();
  await expect(other.getByRole('heading', { name: 'Du er logga ut' })).toBeVisible();
  await expect.poll(drafts).toBe(0);
  await other.close();
});
