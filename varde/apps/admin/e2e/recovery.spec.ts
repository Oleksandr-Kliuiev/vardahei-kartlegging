import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { word } from '../../api/test/insight/document-files.js';
import { login, menu, scenario } from './support.js';

test('unsent text follows its person through a new login, and never a namesake at the same desk', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  await login(page);
  const client = await page.request.post('/api/admin/clients', {
    data: { name: 'ZZ Utkast ' + randomUUID().slice(0, 8) },
  });
  expect(client.status()).toBe(201);
  const base = '/admin/clients/' + ((await client.json()) as { id: string }).id;
  const docs = '/api' + base + '/documents';
  const file = await page.request.post(docs, {
    headers: { 'content-type': 'application/vnd.varde.document' },
    data: Buffer.concat([Buffer.from('{"name":"plan.docx"}\n'), await word()]),
  });
  expect(file.ok()).toBe(true);
  const doc = docs + '/' + ((await file.json()) as { id: string }).id;
  const view = (await (await page.request.get(doc)).json()) as {
    suggestions: { start: number; end: number }[];
  };
  const mark = await page.request.post(doc + '/highlights', {
    data: { ...view.suggestions[0], level: 'bor', area: 'backup' },
  });
  expect(mark.ok()).toBe(true);
  await page.goto(base + '/rapport');
  const comment = page.getByRole('textbox', { name: /^Kommentar til kunden:/ });
  await expect(comment).toHaveValue('');
  // The page that leaves for the sign-in may be the one that gets it through, so ask the server.
  const saved = (text: string) =>
    expect
      .poll(async () => (await page.request.get('/api' + base + '/report')).text())
      .toContain(text);
  const renew = async (text: string) => {
    // The live event stream stays open. Wait for the write and the fresh login.
    await expect(comment).toBeEditable();
    await context.clearCookies();
    const expired = page.waitForResponse(
      (r) => r.url().includes('/report/items/') && r.status() === 401,
    );
    const renewed = page.waitForResponse((r) => r.url().endsWith('/auth/me') && r.status() === 200);
    await comment.fill(text);
    await Promise.all([expired, renewed]);
  };
  await renew('Kopi avklart');
  await saved('Kopi avklart');
  await page.reload();
  await expect(comment).toHaveValue('Kopi avklart');

  // The same name on the screen, another account: nothing of it is shown or sent for them.
  await scenario(undefined, 'other-operator');
  try {
    await renew('Ulagra personleg merknad');
    await expect(comment).toHaveValue('Kopi avklart');
    await page.reload();
    await expect(comment).toHaveValue('Kopi avklart');
  } finally {
    await scenario();
  }
  // The person is back in the tab: there it is, and now it is saved.
  await context.clearCookies();
  await page.reload();
  await expect(comment).toHaveValue('Ulagra personleg merknad');
  await saved('Ulagra personleg merknad');

  // Without a network it waits in this tab, so closing the tab asks first.
  await context.setOffline(true);
  await comment.fill('Skrive utan nett');
  const asked = page.waitForEvent('dialog');
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.dismiss();
  await context.setOffline(false);
  await saved('Skrive utan nett');
  await page.reload();
  await expect(comment).toHaveValue('Skrive utan nett');
});

test('several tabs: they sign in again at once, and another account stops the work of the first', async ({
  page,
  context,
}) => {
  await login(page);
  await page.goto('/admin/rounds');
  const other = await context.newPage();
  await other.goto('/admin/clients');
  await context.clearCookies();
  // Not `reload()`: a tab may have noticed by itself, and the first one to sign in takes the other along.
  for (const tab of [page, other])
    await tab
      .evaluate(() => void setTimeout(() => window.location.reload()))
      .catch(() => undefined);
  await expect(page.getByRole('heading', { name: 'Rundar', level: 1 })).toBeVisible();
  await expect(other.getByRole('heading', { name: 'Kundar', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Start ein runde' }).click();
  await page.getByLabel('Namn på den nye runden').fill('Halvskriven runde');

  await scenario(undefined, 'other-operator');
  try {
    await other.goto('/auth/login?return_to=/admin/clients');
    await expect(other.getByRole('heading', { name: 'Kundar', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Ein annan konto er logga inn' })).toBeVisible();
    await expect(page.getByText('ligg i denne fana i inntil åtte timar')).toBeVisible();
  } finally {
    await scenario();
  }
  // «Vel konto» signs the first person in again here, and it is the other tab's turn to wait.
  await page.getByRole('button', { name: 'Vel konto' }).click();
  await expect(page.getByRole('heading', { name: 'Rundar', level: 1 })).toBeVisible();
  await expect(other.getByRole('heading', { name: 'Ein annan konto er logga inn' })).toBeVisible();
  await page.getByRole('button', { name: 'Hald fram med runden' }).click();
  await expect(page.getByLabel('Namn på den nye runden')).toHaveValue('Halvskriven runde');
});

test('a page that could not be fetched comes when the network is back', async ({
  page,
  context,
}) => {
  await login(page);
  const alert = page.getByRole('alert');
  await context.setOffline(true);
  await menu(page, 'Seminar');
  await expect(alert).toContainText('Vi fekk ikkje lasta inn sida');
  await page.getByRole('button', { name: 'Prøv igjen' }).click();
  await expect(alert).toContainText('Får framleis ikkje kontakt med Varde');
  // On a later visit, with its styles.
  await menu(page, 'I dag');
  await context.setOffline(false);
  await menu(page, 'Seminar');
  await expect(page.getByRole('heading', { name: 'Alle seminar' })).toBeVisible();
  expect(
    await page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]'),
        (l) => l.sheet !== null,
      ).every(Boolean),
    ),
  ).toBe(true);
  // And by itself while the message is on the screen.
  await menu(page, 'I dag');
  await context.setOffline(true);
  await menu(page, 'Samtalar');
  await expect(alert).toContainText('Vi fekk ikkje lasta inn sida');
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'Ny samtalerunde' })).toBeVisible();
});
