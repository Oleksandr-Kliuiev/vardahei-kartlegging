// A discarded navigation must leave both the editing surface and its URL intact.
import { test, expect, type Page } from '@playwright/test';
import { login, menu, state } from './support.js';

async function openRules(page: Page) {
  await login(page);
  await menu(page, 'Skjema og lister');
  await page.getByRole('link', { name: 'Funn og tiltak', exact: true }).click();
  const input = page.getByRole('textbox', { name: 'Funnet, nynorsk', exact: true });
  await expect(input).toBeVisible();
  return input;
}

test('an edit survives dismissing sidebar, tab, command palette and back navigation', async ({
  page,
}) => {
  const input = await openRules(page);
  const url = page.url();
  const historyLength = await page.evaluate(() => window.history.length);
  const draft = 'Endringa skal bli ståande';
  await input.fill(draft);
  const questions: string[] = [];
  let discard = false;
  page.on('dialog', async (dialog) => {
    questions.push(dialog.type());
    if (discard) await dialog.accept();
    else await dialog.dismiss();
  });
  const keep = async (count: number) => {
    await expect.poll(() => questions.length).toBe(count);
    await expect(page).toHaveURL(url);
    await expect(input).toHaveValue(draft);
    expect(await page.evaluate(() => window.history.length)).toBe(historyLength);
  };
  await menu(page, 'Kundar');
  await keep(1);
  await page
    .getByRole('navigation', { name: 'Skjema og lister' })
    .getByRole('link', { name: 'Skjema', exact: true })
    .click();
  await keep(2);
  await page.keyboard.press('Control+k');
  await page.getByRole('dialog').getByRole('textbox', { name: 'Søk' }).fill('Innstillingar');
  await page.keyboard.press('Enter');
  await keep(3);
  // The browser's own button: a page no longer has one of its own beside it (23.12).
  await page.evaluate(() => window.history.back());
  await keep(4);
  discard = true;
  await page.evaluate(() => window.history.back());
  await expect(page).toHaveURL(/\/admin\/surveys$/);
  await expect(page.locator('.bib-kort').first()).toBeVisible();
  expect(questions).toEqual(Array(5).fill('confirm'));
});

test('phone: the selected rule opens again with its heading focused and its text intact', async ({
  page,
}, info) => {
  const input = await openRules(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('#sidemeny')).toBeHidden();
  const current = page.locator('.regel-rad[aria-current="true"]');
  const heading = page.locator('#funn-tittel');
  await input.fill('Ikkje lagra enno');
  await current.click();
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport({ ratio: 1 });
  expect(await heading.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0);
  await expect(input).toHaveValue('Ikkje lagra enno');
  await page.screenshot({ path: info.outputPath('regel-telefon.png'), animations: 'disabled' });
});

test('on a phone, documents and the client report are reachable with the client actions closed', async ({
  page,
}, info) => {
  await login(page);
  const { kunde } = await state(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/admin/clients/${kunde.client}`);
  const tabs = page.getByRole('navigation', { name: 'Kundesider' });
  await expect(page.getByRole('button', { name: 'Meir om kunden' })).toBeVisible();
  await page.screenshot({
    path: info.outputPath('kunde-meny-telefon.png'),
    animations: 'disabled',
  });
  const docs = tabs.getByRole('link', { name: 'Til kunden' });
  await docs.click();
  await expect(docs).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.til-kunden-liste li').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Slett kunden' })).toBeHidden();
  await page.screenshot({ path: info.outputPath('dokument-telefon.png'), animations: 'disabled' });
  // Nothing is chosen for the client report yet: its line leads to the findings.
  await page
    .getByRole('link', { name: /^(Vel funn|Skriv og les|Opne): samla kunderapport, / })
    .click();
  await expect(page.locator('.rapport-bygg, .funn-side').first()).toBeVisible();
  await expect(page.getByRole('group', { name: 'Meir om kunden' })).toHaveCount(0);
});

test('a missing page module leaves the menu usable and offers a clean retry', async ({ page }) => {
  await login(page);
  // Simulate a missing build asset and verify the browser requests it again after reload.
  const asset = '**/assets/seminar-page-*.js';
  await page.route(asset, (route) =>
    route.fulfill({ status: 404, headers: { 'cache-control': 'no-store' }, body: 'Not found' }),
  );
  await menu(page, 'Seminar');
  const retry = page.getByRole('button', { name: 'Prøv igjen' });
  await expect(retry).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Hovudmeny' })).toBeVisible();
  await page.unroute(asset);
  const [module] = await Promise.all([page.waitForResponse(asset), retry.click()]);
  expect(module.ok()).toBe(true);
  await expect(page.locator('main .sem-sjekk')).toBeVisible();
});
