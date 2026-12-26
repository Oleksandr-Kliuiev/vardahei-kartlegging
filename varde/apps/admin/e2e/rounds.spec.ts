import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { clientPanel, clientRow, login, openRound, startRound, state, unfold } from './support.js';

const NAME = 'Syntetisk admin kunde';

/** One client more in the round on the screen, not opened yet. */
async function add(page: Page, client: string) {
  await page.getByRole('button', { name: 'Legg til kunde', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Legg til kunde i runden' });
  await panel.getByRole('combobox', { name: 'Kunde' }).selectOption(client);
  await panel.getByLabel('Frist for svar').fill('2099-06-01');
  await panel.getByRole('button', { name: 'Legg til kunden' }).click();
  await expect(panel).toBeHidden();
}
/** A round without clients from the wizard (2.17), then one client added on its own page. */
async function newRound(page: Page) {
  await login(page);
  const fixture = await state(page),
    name = `${fixture.mark}-${randomUUID()}`;
  await startRound(page);
  await page.getByLabel('Namn på den nye runden').fill(name);
  await page.getByLabel('Versjon for den nye runden').selectOption(fixture.version);
  await page.getByRole('button', { name: 'Opprett runden utan kundar' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await add(page, fixture.client);
  const row = clientRow(page, NAME);
  await expect(row).toContainText('Ikkje opna');
  return { fixture, row, name };
}
async function open(page: Page) {
  await clientRow(page, NAME)
    .getByRole('button', { name: `Opne for svar: ${NAME}` })
    .click();
  await expect(page.getByText(`${NAME} er open for svar.`)).toBeVisible();
}
test('create from published version, add client, open → journal entry, and the invitation is next', async ({
  page,
}) => {
  const { row } = await newRound(page);
  await open(page);
  await unfold(page, 'Hendingar i runden');
  await expect(page.locator('.logg')).toContainText('Kunde opna for svar');
  // What to do next stands on the line: nobody has got the invitation yet.
  await row.getByRole('button', { name: `Invitasjon: ${NAME}` }).click();
  const text = page.getByRole('dialog', { name: `Invitasjon til ${NAME}` });
  await expect(text.getByRole('textbox', { name: 'Tekst', exact: true })).toHaveValue(/Hei alle!/);
  await text.getByRole('button', { name: /^Lenkja åleine/ }).click();
  const panel = page.getByRole('dialog', { name: NAME, exact: true });
  await expect(panel.getByRole('link', { name: 'Plakat med QR-kode på nynorsk' })).toHaveAttribute(
    'target',
    '_blank',
  );
});
test('Steng from UI → audit and runner avslutta', async ({ page, context }) => {
  const { row } = await newRound(page);
  await open(page);
  const panel = await clientPanel(page, NAME);
  // The link comes a moment after the panel.
  await expect(panel.getByLabel('Lenkje til kartlegginga')).toHaveValue(/^http/);
  const link = await panel.getByLabel('Lenkje til kartlegginga').inputValue();
  await panel.getByRole('button', { name: 'Steng for svar', exact: true }).click();
  const choice = page.getByRole('dialog', { name: `Frist for ${NAME}` });
  await expect(choice.getByRole('radio', { name: /^Steng for svar/ })).toBeChecked();
  await choice.getByRole('button', { name: 'Steng for svar', exact: true }).click();
  await expect(row).toContainText('Stengd');
  await unfold(page, 'Hendingar i runden');
  await expect(page.locator('.logg')).toContainText('Kunde stengd');
  const runner = await context.newPage();
  await runner.goto(link);
  await expect(runner.locator('body')).toContainText('avslutta');
  await runner.close();
});
test('Ny lenkje requires confirmation → audit, old link replaced, new link works', async ({
  page,
  context,
}) => {
  await newRound(page);
  await open(page);
  const panel = await clientPanel(page, NAME);
  const field = panel.getByLabel('Lenkje til kartlegginga');
  await expect(field).toHaveValue(/\/r\?c=/);
  const old = await field.inputValue();
  const calls: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/reissue')) calls.push(r.url());
  });
  await panel.getByRole('button', { name: 'Lag ny lenkje', exact: true }).click();
  const question = panel.getByRole('group', { name: 'Lag ny lenkje' });
  await expect(question).toContainText('Den gamle lenkja sluttar å verke');
  expect(calls).toHaveLength(0);
  await question.getByRole('button', { name: 'Lag ny lenkje' }).click();
  await expect(field).not.toHaveValue(old);
  expect(calls).toHaveLength(1);
  const link = await field.inputValue();
  await page.keyboard.press('Escape');
  await unfold(page, 'Hendingar i runden');
  await expect(page.locator('.logg')).toContainText('Ny lenkje laga');
  const runner = await context.newPage();
  await runner.goto(old);
  await expect(runner.locator('body')).toContainText('Lenkja er bytt ut');
  await runner.goto(link);
  await expect(runner.locator('body')).not.toContainText('Lenkja er bytt ut');
  await expect(runner.getByRole('button', { name: /Start/ }).first()).toBeVisible();
  await runner.close();
});
test('the client page edits no head count, a new round client shows none, deadline and invitation languages work', async ({
  page,
  context,
}) => {
  const { fixture, name } = await newRound(page);
  // No head count anywhere (01.12): not on the client, not on a round client.
  await expect(page.locator('main')).not.toContainText('tilsette i denne runden');
  await page.goto(`/admin/clients/${fixture.client}`);
  await page.getByRole('button', { name: 'Meir om kunden' }).click();
  await page.getByRole('button', { name: 'Endre kunden' }).click();
  const nameField = page.getByLabel('Kundenamn', { exact: true });
  const original = await nameField.inputValue();
  await nameField.fill('Syntetisk endring');
  page.once('dialog', (dialog) => void dialog.dismiss());
  await page.getByRole('button', { name: 'Avbryt', exact: true }).click();
  await expect(nameField).toHaveValue('Syntetisk endring');
  await nameField.fill(original);
  const edited = page.waitForResponse(
    (r) =>
      r.url().endsWith(`/api/admin/clients/${fixture.client}`) &&
      r.request().method() === 'PUT' &&
      r.status() === 200,
  );
  await expect(page.getByLabel('Tal tilsette')).toHaveCount(0);
  await page.getByRole('button', { name: 'Lagre kunde', exact: true }).click();
  await edited;
  await expect(page.locator('.rom-topp')).not.toContainText('tilsette');
  // The same client in another round has a line of its own there.
  await startRound(page);
  const other = `${fixture.mark}-${randomUUID()}`;
  await page.getByLabel('Namn på den nye runden').fill(other);
  await page.getByLabel('Versjon for den nye runden').selectOption(fixture.version);
  await page.getByRole('button', { name: 'Opprett runden utan kundar' }).click();
  await expect(page.getByRole('heading', { name: other, level: 1 })).toBeVisible();
  await add(page, fixture.client);
  await expect(clientRow(page, NAME)).toBeVisible();

  await openRound(page, name);
  await open(page);
  let panel = await clientPanel(page, NAME);
  await panel.getByRole('button', { name: 'Endre fristen' }).click();
  const deadline = page.getByRole('dialog', { name: `Frist for ${NAME}` });
  await deadline.getByRole('radio', { name: /^Vel ein annan dag/ }).check();
  await deadline.getByLabel('Ny frist').fill('2099-07-01');
  await deadline.getByRole('button', { name: 'Flytt fristen' }).click();
  await expect(page.getByText(`Ny frist for ${NAME}: onsdag 1. juli 2099.`)).toBeVisible();
  await expect(clientRow(page, NAME)).toContainText('1. juli 2099');
  await unfold(page, 'Hendingar i runden');
  await expect(page.locator('.logg')).toContainText('Frist endra');

  await clientRow(page, NAME)
    .getByRole('button', { name: `Invitasjon: ${NAME}` })
    .click();
  const text = page.getByRole('dialog', { name: `Invitasjon til ${NAME}` });
  await text.getByRole('button', { name: 'English', exact: true }).click();
  await expect(text.getByRole('textbox', { name: 'Tekst', exact: true })).toHaveValue(
    /Hi everyone,/,
  );
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await text.getByRole('button', { name: 'Kopier teksten' }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toMatch(/Hi everyone,/);
  await page.keyboard.press('Escape');
  panel = await clientPanel(page, NAME);
  await panel.getByRole('button', { name: 'Kopier lenkja' }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(await panel.getByLabel('Lenkje til kartlegginga').inputValue());
  const popup = context.waitForEvent('page');
  await panel.getByRole('link', { name: 'Plakat med QR-kode på engelsk' }).click();
  const poster = await popup;
  await expect(poster.locator('body')).toContainText(NAME);
  await poster.close();
  await expect(panel).toBeVisible();
});
test('closing a whole round needs a 1.2 s hold; a short press only explains', async ({ page }) => {
  await newRound(page);
  await open(page);
  await page.getByRole('button', { name: 'Avslutt runden', exact: true }).click();
  const box = page.getByRole('dialog', { name: /^Avslutt «/ });
  await expect(box).toContainText('Du kan ikkje opne runden att.');
  const close = box.getByRole('button', { name: 'Avslutt runden' });
  await close.click();
  await expect(box.getByRole('status')).toContainText('Hald inne knappen');
  await page.waitForTimeout(1500);
  await expect(box).toBeVisible();
  await close.click({ delay: 1400 });
  await expect(box).toBeHidden();
  await expect(page.locator('.rom-topp')).toContainText('Avslutta');
  await expect(page.getByRole('columnheader', { name: 'Rapport' })).toBeVisible();
});
