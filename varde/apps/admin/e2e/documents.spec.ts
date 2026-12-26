import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';
import { ark, lagra, login, menu, skriv } from './support.js';

/** The documents of a client lie under «Funn», among what the findings come from. */
async function dokument(page: Page) {
  await page
    .getByRole('navigation', { name: 'Kundesider' })
    .getByRole('link', { name: /^Funn/ })
    .click();
  await page
    .getByRole('region', { name: 'Kjelder' })
    .getByRole('link', { name: /^Dokument/ })
    .click();
}

async function approveExcerpt(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Lag funn' });
  await dialog.getByLabel('Område').selectOption('backup');
  await dialog.getByLabel('Nivå').selectOption('bor');
  await dialog.getByRole('button', { name: 'Lag funn' }).click();
  await expect(dialog).toBeHidden();
}

test('from a new client to an approved PDF, without private source material', async ({ page }) => {
  test.setTimeout(90000);
  const source = await page.context().newPage();
  await source.setContent(
    '<h2>Samandrag</h2><p>Intern provenote</p><p>Prioriterte tiltak</p><p>Vurder kopien</p>',
  );
  const buffer = await source.pdf({ format: 'A4' });
  await source.close();
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.printed = 'yes';
    };
  });
  await login(page);
  const name = 'Prøve ' + randomUUID().slice(0, 8);
  await menu(page, 'Kundar');
  await page.getByRole('button', { name: 'Ny kunde', exact: true }).click();
  await page.getByLabel('Kundenamn', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Opprett kunde', exact: true }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  await page.setViewportSize({ width: 320, height: 650 });
  await dokument(page);
  await expect(page.getByText('Ingen dokument enno')).toBeVisible();
  const pick = page.locator('.dok-last input[type=file]');
  const file = { name: 'Internfil.pdf', mimeType: 'application/pdf', buffer };
  const upload = page.getByRole('button', { name: 'Last opp', exact: true });
  await pick.setInputFiles({ ...file, buffer: Buffer.from('bok') });
  await upload.click();
  await expect(page.locator('.dok-last [role=alert]')).toContainText('PDF');
  await pick.setInputFiles(file);
  await page.locator('.dok-last').getByRole('button', { name: 'Avbryt' }).click();
  await expect(upload).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Vel dokument' })).toBeFocused();
  await pick.setInputFiles(file);
  await upload.click();
  const reader = page.getByLabel('Merk eit eige utdrag');
  await expect(reader).toHaveValue(/Intern provenote/);
  await expect(page.locator('.dok-last [role=alert]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Internfil.pdf' })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: test.info().outputPath('dok-smal.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.dok-forslag button').filter({ hasText: 'Samandrag' }).click();
  await approveExcerpt(page);
  await expect(page.locator('.dok-liste')).toContainText('1 funn');
  await expect(page.locator('.dok-forslag')).not.toContainText('Samandrag');
  await expect(page.locator('.dok-merkte')).toContainText('Samandrag');
  await reader.focus();
  await reader.press('Control+Home');
  // Select the first word using keys supported on macOS and Linux (End can scroll on macOS).
  for (let i = 0; i < 'Samandrag'.length; i++) await reader.press('Shift+ArrowRight');
  await expect(page.locator('#dok-omfang')).toContainText('9 av');
  await page.getByRole('button', { name: 'Lag funn' }).click();
  await approveExcerpt(page);
  await expect(page.locator('.dok-liste')).toContainText('2 funn');
  await expect(page.locator('#dok-omfang')).toContainText('merkt frå før');
  await expect(page.locator('.dok-merkt')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.setViewportSize({ width: 1360, height: 890 });
  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
  await page.reload();
  await expect(reader).toHaveValue(/Intern provenote/);
  await expect(page.locator('.dok-liste')).toContainText('2 funn');
  await expect(page.locator('.dok-liste')).toContainText(/\d{1,2}\. \S+ \d{4}/);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({
    path: test.info().outputPath('dok-brei.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('link', { name: 'Opne kunderapporten' }).click();
  const cards = ark(page).locator('.a-funn');
  await expect(cards).toHaveCount(2);
  const ready = page.getByRole('region', { name: 'Klar til sending' });
  const pdf = ready.getByRole('button', { name: 'Lagre som PDF' });
  // What the document says stands beside the sheet, for us; Varde has no words of its own for it.
  const side = page.locator('#rapport-innhald');
  for (const open of await side.getByRole('button', { name: /^Val for: / }).all()) {
    await open.click();
    await expect(side.getByText('Utdrag · kjem ikkje med i rapporten')).toBeVisible();
    await expect(side.getByRole('button', { name: /forslag til tekst$/ })).toHaveCount(0);
  }
  for (const [i, comment] of ['Kontroller kopien.', 'Avtal ein ny test.'].entries()) {
    const title = i === 0 ? 'Prøv å hente tilbake filer' : 'Planlegg neste kontroll';
    await skriv(cards.nth(i).locator('[data-key="t"]'), title);
    await cards.nth(i).locator('[data-del="kom"] p').click();
    await page.keyboard.type(comment);
  }
  await lagra(page);
  await expect(pdf).toBeDisabled();
  await ready.getByRole('checkbox', { name: 'Eg har lese gjennom rapporten' }).check();
  await pdf.click();
  await expect(page.locator('html')).toHaveAttribute('data-printed', 'yes');
  await page.emulateMedia({ media: 'print' });
  const output = await page.pdf({ format: 'A4', path: test.info().outputPath('kontroll.pdf') });
  const text = execFileSync('pdftotext', ['-', '-'], { input: output, encoding: 'utf8' });
  const flat = text.replace(/\s+/g, ' ');
  expect(flat).toContain('Rapporten byggjer på eitt dokument frå den tekniske kartlegginga.');
  expect(flat).toContain('Grunnlaget for rapporten Eitt dokument frå den tekniske kartlegginga.');
  expect(flat).not.toContain('Ingen funn');
  expect(text).toContain('Prøv å hente tilbake filer');
  expect(text).toContain('Planlegg neste kontroll');
  expect(text).toContain('Kontroller kopien.');
  expect(text).toContain('Avtal ein ny test.');
  expect(text).not.toMatch(/Internfil|provenote|Vurder kopien|Utkast|kjem ikkje med i rapporten/);
  await page.emulateMedia({ media: 'screen' });
  const history = page.locator('.rapport-historikk');
  await expect(history).toHaveCount(0);
  await expect(ready.getByRole('button', { name: 'Merk som sendt' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Eg har lagra PDF-en' }).click();
  await history.locator('summary').click();
  await expect(history).toContainText('Versjon 1');
  await expect(history).toContainText('Ingen endringar');
  await page
    .getByRole('navigation', { name: 'Kundesider' })
    .getByRole('link', { name: 'Status' })
    .click();
  await page.getByRole('link', { name: /^Følg opp kunderapporten/ }).click();
  await expect(ready).toBeFocused();
  await ready.getByRole('button', { name: 'Merk som sendt' }).click();
  await expect(ready.locator('.klar-sendt')).toContainText('Versjon 1 · sendt');
  await dokument(page);
  await page.getByRole('button', { name: 'Slett dokument' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('2 funn');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Slett dokument' }).click();
  await dialog.getByRole('button', { name: 'Slett dokument' }).click();
  await expect(page.getByText('Ingen dokument enno')).toBeVisible();
});

test('search, keep an exact source link and return to the right report item after a failed save', async ({
  page,
}) => {
  test.setTimeout(90000);
  const source = await page.context().newPage();
  const quote = 'Sjekk [B]';
  await source.setContent(
    '<p>' +
      quote +
      '</p>' +
      Array.from({ length: 38 }, (_, i) => '<p>Kontroll ' + i + '</p>').join('') +
      '<p>' +
      quote +
      '</p>',
  );
  const buffer = await source.pdf({ format: 'A4' });
  await source.setContent('<p>Ei anna kjelde</p>');
  const other = await source.pdf({ format: 'A4' });
  await source.close();
  await login(page);
  const name = 'Prøve ' + randomUUID().slice(0, 8);
  await menu(page, 'Kundar');
  await page.getByRole('button', { name: 'Ny kunde', exact: true }).click();
  await page.getByLabel('Kundenamn', { exact: true }).fill(name);
  await page.getByRole('button', { name: 'Opprett kunde', exact: true }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await dokument(page);
  await page.setViewportSize({ width: 320, height: 690 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  const input = page.locator('.dok-last input[type=file]');
  async function upload(file: string, bytes: Buffer) {
    await input.setInputFiles({ name: file, mimeType: 'application/pdf', buffer: bytes });
    await page.getByRole('button', { name: 'Last opp', exact: true }).click();
    await expect(page.getByRole('heading', { name: file })).toBeVisible();
  }
  await upload('Kontroll.pdf', buffer);
  const search = page.getByRole('searchbox', { name: 'Søk i dokumentet' });
  const reader = page.getByLabel('Merk eit eige utdrag');
  const position = () => reader.evaluate((el: HTMLTextAreaElement) => el.selectionStart);
  const last = (await reader.inputValue()).lastIndexOf(quote);
  expect(last).toBeGreaterThan(200);
  await search.fill('Manglande tekst');
  await expect(page.getByText(/Ingen treff\. Prøv/)).toBeVisible();
  await search.fill('sjekk [b]');
  await expect(page.getByText('Treff 1 av 2')).toBeVisible();
  await page.getByRole('button', { name: 'Førre treff' }).click();
  await expect(page.getByText('Treff 2 av 2')).toBeVisible();
  await page.getByRole('button', { name: 'Neste treff' }).click();
  await search.press('ArrowDown');
  await expect(page.getByText('Treff 2 av 2')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: test.info().outputPath('sok-smal.png'), fullPage: true });
  await search.press('Enter');
  await expect(reader).toBeFocused();
  expect(await position()).toBe(last);
  await expect.poll(() => reader.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  // The keys keep the end of the selection in view, down, up and while it grows (14.12).
  const place = () =>
    reader.evaluate((el) => [el.scrollTop, el.scrollHeight - el.clientHeight - el.scrollTop]);
  await reader.press('Control+Home');
  await expect.poll(async () => (await place())[0]).toBeLessThan(24);
  await reader.press('Control+Shift+End');
  await expect.poll(async () => (await place())[1]).toBeLessThan(24);
  await reader.press('Control+Home');
  await expect.poll(async () => (await place())[0]).toBeLessThan(24);
  for (let i = 0; i < 25; i++) await reader.press('ArrowDown');
  await expect.poll(async () => (await place())[0]).toBeGreaterThan(100);
  await reader.evaluate(
    (el: HTMLTextAreaElement, [at, end]) => el.setSelectionRange(at!, end!),
    [last, last + quote.length],
  );
  await page.getByRole('button', { name: 'Lag funn' }).click();
  await approveExcerpt(page);
  await expect(page.locator('#dok-omfang')).toContainText('merkt frå før');
  const link = page.url();
  expect(link).not.toMatch(/sjekk|kontroll/i);
  expect(link).toContain('?punkt=');
  await upload('Vedlegg.pdf', other);
  await expect(reader).toHaveValue(/anna kjelde/);
  await expect(search).toHaveValue('');
  await page.locator('.dok-liste button').filter({ hasText: 'Kontroll.pdf' }).click();
  await page.reload();
  await expect(reader).toHaveValue(/Sjekk/);
  await page.locator('.dok-merkt button').click();
  expect(await position()).toBe(last);
  await page.locator('.dok-merkt').getByRole('link', { name: 'Opne i rapporten' }).click();
  // The finding is shown on the sheet, with the cursor in it; the way back to the document is among its choices.
  const sheet = ark(page);
  await expect(sheet).toBeFocused();
  await expect(sheet.locator('.a-funn')).toHaveCount(1);
  const phone = page.getByRole('group', { name: 'Vising av kunderapporten' });
  const comment = sheet.locator('.a-funn [data-del="kom"] p');
  await page.route('**/report/document', (route) =>
    route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }),
  );
  await comment.click();
  await page.keyboard.type('Sjekk kopien kvar månad.');
  await expect(page.locator('.ark-feil')).toContainText('Utan nett.');
  await expect(comment).toHaveText('Sjekk kopien kvar månad.');
  // It is sent again by itself.
  await page.unroute('**/report/document');
  await lagra(page);
  await phone.getByRole('button', { name: /^Innhald og sending/ }).click();
  await page.getByRole('button', { name: /^Val for: / }).click();
  await page.getByRole('link', { name: 'Vis i dokumentet' }).click();
  await expect(page).toHaveURL(link);
  await expect(reader).toBeFocused();
  expect(await position()).toBe(last);
  await expect.poll(() => reader.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await expect(page.locator('.dok-merkt')).toContainText('Med kommentar');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.screenshot({ path: test.info().outputPath('kjelde-smal.png'), fullPage: true });
  await page.locator('.dok-merkt a').click();
  await expect(sheet).toBeFocused();
  await expect(comment).toHaveText('Sjekk kopien kvar månad.');
  await phone.getByRole('button', { name: /^Innhald og sending/ }).click();
  await page.getByRole('button', { name: /^Val for: / }).click();
  await page.getByRole('link', { name: 'Vis i dokumentet' }).click();
  await expect(reader).toBeFocused();
  await page.getByRole('button', { name: 'Slett dokument' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Slett dokument' }).click();
  await expect(reader).toHaveValue(/anna kjelde/);
  await page.goto(link);
  await expect(page.getByText('Fann ikkje utdraget hos denne kunden.')).toBeVisible();
  await expect(reader).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Slett dokument' })).toHaveCount(0);
});
