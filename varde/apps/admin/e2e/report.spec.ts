// Client report (5.1; a page below the round since 2.36): from the table of the round to the A4 preview; the human check gates the PDF;
// print media shows only the sheet (no menu, buttons or preview notice); page.pdf() works.
// The fixture round (e2e/server.cjs «report») has synthetic initials, leader answers with a free
// text and a role group below k: none of it may reach the page.
import { expect, test, type Page } from '@playwright/test';
import { clientPanel, clientRow, login, menu, openRound, startRound, state } from './support.js';

const SECRETS = ['ZZRAP', 'ZZTEST', 'ZZLEIARTEKST', 'respondent_key', 'leaders_all'];

async function noSecrets(page: Page) {
  const text = await page.locator('main').innerText();
  for (const secret of SECRETS) expect(text).not.toContain(secret);
}

test.describe('client report (5.1)', () => {
  test('a closed round with no responses keeps the client selection and prints an insufficient-data notice', async ({
    page,
  }, info) => {
    await login(page);
    const fixture = await state(page);
    await startRound(page);
    await page.getByLabel('Namn på den nye runden').fill('Prøverunde utan svar');
    await page
      .getByRole('combobox', { name: 'Versjon for den nye runden' })
      .selectOption(fixture.version);
    await page.getByLabel(/^Frist for alle kundane/).fill('2099-12-16');
    for (const client of ['Syntetisk admin kunde', 'Syntetisk andre kunde']) {
      await page.getByRole('checkbox', { name: client }).check();
      await expect(page.getByLabel(`Frist for ${client}`)).toHaveValue('2099-12-16');
    }
    await page.getByLabel('Frist for Syntetisk andre kunde').fill('2099-12-21');
    await page.getByLabel(/^Frist for alle kundane/).fill('2099-12-17');
    await expect(page.getByLabel('Frist for Syntetisk admin kunde')).toHaveValue('2099-12-17');
    await expect(page.getByLabel('Frist for Syntetisk andre kunde')).toHaveValue('2099-12-21');
    await page.getByRole('checkbox', { name: 'Opne med ein gong' }).check();
    await page.getByRole('button', { name: 'Start runden' }).click();
    await page.getByRole('button', { name: 'Avslutt runden', exact: true }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Avslutt runden' })
      .click({ delay: 1400 });
    await expect(page.locator('.rom-topp')).toContainText('Avslutta');
    const tabs = page.getByRole('navigation', { name: 'Runden' });
    await tabs.getByRole('link', { name: 'Resultat' }).click();
    const chooser = page.getByRole('combobox', { name: 'Kunde' });
    await chooser.selectOption({ label: 'Syntetisk andre kunde' });
    await page.reload();
    await expect(chooser.locator('option:checked')).toHaveText('Syntetisk andre kunde');
    await tabs.getByRole('link', { name: 'Kundar' }).click();
    const row = clientRow(page, 'Syntetisk andre kunde');
    await expect(row).toHaveAttribute('data-vald', 'true');
    await expect(row).toContainText('For få svar');
    await row.getByRole('link', { name: /^Sjå arket/ }).click();
    await expect(chooser.locator('option:checked')).toContainText('Syntetisk andre kunde');
    const sheet = page.getByRole('region', { name: 'Førehandsvising av rapporten' });
    await expect(
      sheet.getByRole('heading', { name: 'For få svar til å vurdere IT-tryggleiken.' }),
    ).toBeVisible();
    await expect(sheet).not.toContainText('Vi fann ingen tydelege problem');
    await expect(sheet).toContainText('Vi kan avtale ei ny innsamling med dykk.');
    await expect(sheet.locator('article')).toHaveCount(1);
    await page.getByRole('checkbox', { name: 'Eg har lese gjennom rapporten' }).check();
    await page.getByRole('button', { name: 'Lagre som PDF' }).click();
    await page.pdf({
      format: 'A4',
      printBackground: true,
      path: info.outputPath('for-fa-svar.pdf'),
    });
    const roundPath = new URL(page.url()).pathname.split('/rapportar')[0];
    await menu(page, 'I dag');
    const task = page
      .getByRole('region', { name: /^Når det passar/ })
      .locator('.ting')
      .filter({ has: page.locator(`a.ting-tekst[href="${roundPath}/kundar"]`) });
    await expect(task).toHaveCount(1);
    await expect(task).toContainText('Vurder om det trengst ei ny innsamling');
    await expect(task).not.toContainText('Les gjennom og send');
  });

  test('round table → A4 preview; check before PDF; print shows only the sheet; PDF bytes', async ({
    page,
  }, info) => {
    await login(page);
    const f = (await state(page)).rounds.report!;
    await openRound(page, f.name);
    const panel = await clientPanel(page, 'Syntetisk admin kunde');
    await panel.getByRole('link', { name: 'Rapport frå runden' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/rounds/${f.id}/rapportar/${f.rc}$`));
    const title = page.getByRole('heading', {
      name: 'Rapport til Syntetisk admin kunde',
      level: 1,
    });
    await expect(title).toBeVisible();
    // The way back is to the line of the client in its round.
    await expect(page.locator('.rom-tilbake')).toHaveAttribute(
      'href',
      `/admin/rounds/${f.id}/kundar?vald=${f.rc}`,
    );
    const sheet = page.locator('.rapport-ark');
    await expect(sheet.getByRole('heading', { name: 'Syntetisk admin kunde' })).toBeVisible();
    await expect(sheet).toContainText('IT-tryggleik hos');
    await expect(sheet).toContainText(
      /Laga \d{1,2}\. (januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember) 20\d\d/,
    );
    await expect(sheet).toContainText('Dette bør de ta tak i');
    await expect(sheet).toContainText('Samanlikna med');
    await expect(sheet).toContainText('Kva vi føreslår');
    // Contact as on the finish screen of the survey (decision of Oleksandr 16.10).
    await expect(sheet).toContainText('Vardahei IT · +47 930 94 567 · post@vardahei.no');
    await expect(page.locator('.sjekk')).toContainText(
      'Samla vurdering for bedrifta, poeng og svar med høg risiko',
    );
    await noSecrets(page);

    const save = page.getByRole('button', { name: 'Lagre som PDF' });
    await expect(save).toBeDisabled();
    const previousSend = page.getByRole('button', {
      name: 'Registrer tidlegare sending til Syntetisk admin kunde',
    });
    await previousSend.click();
    const confirm = page.getByRole('dialog', {
      name: 'Har du alt sendt rapporten til Syntetisk admin kunde?',
    });
    await confirm.getByRole('button', { name: 'Avbryt' }).click();
    await expect(previousSend).toBeVisible();
    await previousSend.click();
    await confirm.getByRole('button', { name: 'Ja, eg har sendt rapporten' }).click();
    await page
      .getByRole('button', { name: 'Angre at rapporten til Syntetisk admin kunde er sendt' })
      .click();
    await page.getByText('Eg har lese gjennom rapporten').click();
    await expect(save).toBeEnabled();
    await expect(
      page.getByRole('button', { name: 'Merk rapporten til Syntetisk admin kunde som sendt' }),
    ).toBeVisible();

    for (const theme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: theme });
      await page.waitForTimeout(600); // the theme fades in (--t-base)
      await page.screenshot({ path: info.outputPath(`rapport-${theme}.png`), fullPage: true });
    }
    // Printing in dark theme still gives a light sheet and nothing but the sheet.
    await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
    await expect(page.getByRole('button')).toHaveCount(0);
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(page.getByText('Førehandsvising', { exact: true })).toBeHidden();
    await expect(title).toBeHidden();
    await expect(sheet).toBeVisible();
    const background = await page
      .locator('.rapport-side')
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(background).toBe('rgb(255, 255, 255)');
    const pdf = await page.pdf({ format: 'A4', path: info.outputPath('rapport.pdf') });
    expect(pdf.byteLength).toBeGreaterThan(1000);
    await page.emulateMedia({ media: 'screen', colorScheme: 'light' });

    const audit = (await (await page.request.get('/api/admin/audit?limit=40')).json()) as {
      what: string;
      target: string;
    }[];
    expect(audit).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ what: 'report.client', target: `round_client:${f.rc}` }),
      ]),
    );
  });

  test('the address of the report opens it; English resets the check', async ({ page }, info) => {
    await login(page);
    const f = (await state(page)).rounds.report!;
    await page.goto(`/admin/rounds/${f.id}/rapportar/${f.rc}`);
    await expect(page.getByLabel('Kunde', { exact: true })).toHaveValue(f.rc);
    const sheet = page.locator('.rapport-ark');
    await expect(sheet).toContainText('IT-tryggleik hos');
    await page.getByText('Eg har lese gjennom rapporten').click();
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await expect(sheet).toContainText('IT security at');
    await expect(sheet).toContainText('What you should address');
    await expect(page.getByRole('button', { name: 'Lagre som PDF' })).toBeDisabled();
    await noSecrets(page);
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({ format: 'A4', path: info.outputPath('rapport-en.pdf') });
    expect(pdf.byteLength).toBeGreaterThan(1000);
  });
});
