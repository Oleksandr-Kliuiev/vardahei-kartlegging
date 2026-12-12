import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';
import { login, menu } from './support.js';

async function approveExcerpt(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'Lag høgdepunkt' });
  await dialog.getByLabel('Område').selectOption('backup');
  await dialog.getByLabel('Nivå').selectOption('bor');
  await dialog.getByRole('button', { name: 'Lag høgdepunkt' }).click();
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
  const tab = page
    .getByRole('navigation', { name: 'Kundesider' })
    .getByRole('link', { name: 'Dokument', exact: true });
  await tab.click();
  await expect(page.getByText('Ingen dokument enno')).toBeVisible();
  const pick = page.locator('.dok-last input[type=file]');
  const file = { name: 'Internfil.pdf', mimeType: 'application/pdf', buffer };
  const upload = page.getByRole('button', { name: 'Last opp', exact: true });
  await pick.setInputFiles({ ...file, buffer: Buffer.from('bok') });
  await upload.click();
  await expect(page.locator('.dok-last [role=alert]')).toContainText('PDF');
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
  await expect(page.locator('.dok-liste')).toContainText('1 høgdepunkt');
  await reader.focus();
  await reader.press('Control+Home');
  // Select the first word using keys supported on macOS and Linux (End can scroll on macOS).
  for (let i = 0; i < 'Samandrag'.length; i++) await reader.press('Shift+ArrowRight');
  await expect(page.locator('#dok-omfang')).toContainText('9 av');
  await page.getByRole('button', { name: 'Lag høgdepunkt' }).click();
  await approveExcerpt(page);
  await expect(page.locator('.dok-liste')).toContainText('2 høgdepunkt');
  await page.setViewportSize({ width: 1360, height: 890 });
  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
  await page.reload();
  await expect(reader).toHaveValue(/Intern provenote/);
  await expect(page.locator('.dok-liste')).toContainText('2 høgdepunkt');
  await expect(page.locator('.dok-liste')).toContainText(/\d{2}\.\d{2}\.\d{4}/);
  await page.screenshot({
    path: test.info().outputPath('dok-brei.png'),
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('link', { name: 'Opne kunderapporten' }).click();
  const cards = page.locator('article.bk');
  await expect(cards).toHaveCount(2);
  await expect(cards.locator('.dok-utdrag').filter({ hasText: 'Intern provenote' })).toHaveCount(1);
  await expect(cards.getByRole('button', { name: 'Skriv forslag' })).toHaveCount(0);
  const ready = page.getByRole('region', { name: 'Klar til sending' });
  const pdf = ready.getByRole('button', { name: 'Lagre som PDF' });
  await expect(pdf).toBeDisabled();
  for (const [i, comment] of ['Kontroller kopien.', 'Avtal ein ny test.'].entries()) {
    const card = cards.nth(i);
    await card
      .getByRole('textbox', { name: /^Tittel i rapporten:/ })
      .fill(i === 0 ? 'Prøv å hente tilbake filer' : 'Planlegg neste kontroll');
    await card.getByRole('textbox', { name: /^Kommentar til kunden:/ }).fill(comment);
    await card.getByRole('button', { name: 'Godkjenn' }).click();
    await expect(card.getByRole('button', { name: 'Godkjenn' })).toHaveCount(0);
  }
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
  expect(flat).not.toContain('Ingen høgdepunkt');
  expect(text).toContain('Prøv å hente tilbake filer');
  expect(text).toContain('Planlegg neste kontroll');
  expect(text).toContain('Kontroller kopien.');
  expect(text).toContain('Avtal ein ny test.');
  expect(text).not.toMatch(/Internfil|provenote|Vurder kopien|Utkast|berre for oss/);
  await page.emulateMedia({ media: 'screen' });
  await tab.click();
  await page.getByRole('button', { name: 'Slett dokument' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('2 høgdepunkt');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Slett dokument' }).click();
  await dialog.getByRole('button', { name: 'Slett dokument' }).click();
  await expect(page.getByText('Ingen dokument enno')).toBeVisible();
});
