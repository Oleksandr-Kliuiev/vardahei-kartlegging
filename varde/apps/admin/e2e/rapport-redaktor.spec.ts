// 2.43 «Skriv som i Word»: everything on the client's report can be written, added, moved and taken away; what nobody
// has touched follows the findings; two people write at once without losing a word; and the PDF is what was written.
// All content is synthetic, and the clients are this test's own.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { ark, funn, lagra, login, skriv } from './support.js';

const FLAT = 'Eitt flatt nett';
const OLD = 'Gamal skrivar';

/** A client with a finished review: two findings in the report, one that is not. */
async function kunde(page: Page) {
  const data = { name: `Redaktør ${randomUUID().slice(0, 8)}` };
  const post = async (url: string, body: object) => {
    const r = await page.request.post(url, { data: body });
    expect(r.ok(), `${url}: ${await r.text()}`).toBe(true);
    return (await r.json()) as { id: string };
  };
  const { id } = await post('/api/admin/clients', data);
  const base = `/api/admin/clients/${id}`;
  const review = await post(`${base}/tech`, { name: 'Synfaring', held_on: '2026-03-02' });
  for (const [title, advice] of [
    [FLAT, 'Del nettet i VLAN.'],
    [OLD, 'Byt skrivaren.'],
    ['Uleigd rom', 'Lås rommet.'],
  ])
    await post(`${base}/tech/${review.id}/findings`, {
      priority: 'hog',
      area: 'nett',
      title,
      detail: `Dette såg vi om «${title}».`,
      advice,
    });
  const { version } = (await (await page.request.get(`${base}/tech/${review.id}`)).json()) as {
    version: string;
  };
  await post(`${base}/tech/${review.id}/done`, { version });
  const { rows } = (await (await page.request.get(`${base}/findings`)).json()) as {
    rows: { kind: string; ref: object; title: string }[];
  };
  for (const r of rows.filter((x) => x.title !== 'Uleigd rom')) {
    const mark = { kind: r.kind, ref: r.ref };
    const put = await page.request.put(`${base}/findings/report`, { data: { on: true, mark } });
    expect(put.ok(), await put.text()).toBe(true);
  }
  return { ...data, id, base };
}
const vel = async (page: Page, tool: string, choice: string) => {
  await page
    .getByRole('toolbar', { name: 'Verktøy for rapporten' })
    .getByRole('button', { name: tool, exact: true })
    .click();
  await page.getByRole('button', { name: choice, exact: true }).click();
};

test('the report is written, built and taken apart as a document, and the PDF is what was written', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    window.print = () => undefined;
  });
  await login(page);
  const { id } = await kunde(page);
  await page.goto(`/admin/clients/${id}/rapport`);
  const sheet = ark(page);
  await expect(sheet.locator('.a-funn')).toHaveCount(2);

  // The title, bold words, a colour.
  await skriv(sheet.locator('h2[data-key="ramme/tittel"]'), 'Trygg drift i 2027');
  const lead = sheet.locator('[data-key="samandrag/1"]');
  await skriv(lead, 'Vi er på rett veg.');
  await lead.click({ clickCount: 3 });
  await page.keyboard.press('ControlOrMeta+b');
  await vel(page, 'Farge på teksten', 'Raud');
  await expect(lead.locator('strong')).toHaveText('Vi er på rett veg.');

  // A heading, a table and a box of our own.
  await sheet.locator('[data-key="vidare/1"]').click();
  await vel(page, 'Set inn', 'Overskrift');
  await page.keyboard.type('Prisar');
  await vel(page, 'Set inn', 'Tabell');
  await page.keyboard.type('Brannmur');
  await page.keyboard.press('Tab');
  await page.keyboard.type('12 000 kr');
  await page.getByRole('button', { name: 'Rad', exact: true }).click();
  await sheet.locator('[data-key="vidare/1"]').click();
  await vel(page, 'Set inn', 'Tekstboks');
  await page.keyboard.type('Ring oss når som helst.');

  // A picture, given a text for those who cannot see it.
  await sheet.locator('[data-key="vidare/1"]').click();
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = 400;
    c.getContext('2d')!.fillRect(0, 0, 1200, 400);
    return c.toDataURL('image/png').split(',')[1]!;
  });
  await page.getByRole('button', { name: 'Set inn', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Bilete', exact: true }).click();
  await (
    await chooser
  ).setFiles({ name: 'nett.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(sheet.locator('figure img')).toBeVisible();
  await page.getByLabel('Kva biletet viser').fill('Teikning av nettet');
  await lagra(page);

  // The time of a measure moves it in the table: the cursor, and the choices over the sheet, are still of that one.
  const second = sheet.locator('.a-rad[data-key^="tiltak/"]').nth(1);
  const what = (await second.locator('p').first().innerText()).trim();
  await second.locator('p').first().click();
  await page.locator('#vt-naar').selectOption('seks');
  await lagra(page);
  await expect(
    sheet.locator('.d-gruppe', { hasText: 'Innan seks månader' }).locator('+ .a-rad'),
  ).toContainText(what);
  await expect
    .poll(() =>
      page.evaluate(
        () => getSelection()?.anchorNode?.parentElement?.closest('.a-rad')?.textContent ?? '',
      ),
    )
    .toContain(what);

  // A finding is deleted on the sheet: it is with those that are not in the report, and comes back from there.
  await funn(page, OLD).locator('[data-key="t"]').click();
  const bin = page.getByRole('button', { name: 'Ta funnet ut av rapporten' });
  await bin.click();
  // Nothing is chosen after it: a second press takes no neighbour along.
  await expect(bin).toHaveCount(0);
  await expect(page.getByText('Klikk i teksten for å endre han.')).toBeVisible();
  await expect(funn(page, OLD)).toHaveCount(0);
  await lagra(page);
  await expect(page.getByRole('heading', { name: 'Ikkje med (2)' })).toBeVisible();
  await expect(sheet).not.toContainText('Byt skrivaren.');
  await expect(page.getByText(`«${OLD}» er teke ut av rapporten, med tiltaket.`)).toBeVisible();
  await page.getByRole('button', { name: `Legg til: ${OLD}` }).click();
  await expect(funn(page, OLD)).toContainText(`Dette såg vi om «${OLD}».`);

  // A part somebody has changed is had again as Varde writes it, with nothing else touched.
  const lead2 = page.getByRole('button', { name: 'Hent opphavleg tekst: Samandrag' });
  await expect(lead2).toBeVisible();

  // Taken back with «Angre», whatever it was: here the text had again, with the words that were written over.
  await lead2.click();
  await expect(lead).not.toContainText('Vi er på rett veg.');
  await expect(page.getByText('Den opphavlege teksten er henta.')).toBeVisible();
  await page.getByRole('toolbar').getByRole('button', { name: 'Angre' }).click();
  await expect(lead).toHaveText('Vi er på rett veg.');
  await lagra(page);

  // One of our own, from nothing.
  await page.getByRole('button', { name: 'Eige punkt' }).click();
  await expect(sheet).toBeFocused();
  await page.keyboard.type('Ingen kjenner beredskapsplanen');
  await expect(
    page.getByRole('button', { name: 'Ingen kjenner beredskapsplanen', exact: false }).first(),
  ).toBeVisible();
  await lagra(page);

  // Read again it is the same, to the letter.
  const before = await sheet.innerText();
  await page.reload();
  await expect(sheet.locator('.a-funn')).toHaveCount(3);
  await expect.poll(() => sheet.innerText()).toBe(before);
  await page.screenshot({ path: info.outputPath('redaktor.png'), fullPage: true });

  const klar = page.getByRole('region', { name: 'Klar til sending' });
  await klar.getByRole('checkbox', { name: 'Eg har lese gjennom rapporten' }).check();
  await klar.getByRole('button', { name: 'Lagre som PDF' }).click();
  await expect(page.locator('.rapport-utskrift figure img')).toHaveAttribute(
    'alt',
    'Teikning av nettet',
  );
  await page.emulateMedia({ media: 'print' });
  const output = await page.pdf({ format: 'A4', path: info.outputPath('redaktor.pdf') });
  const text = execFileSync('pdftotext', ['-layout', '-', '-'], { input: output }).toString();
  for (const word of [
    'Trygg drift i 2027',
    'Vi er på rett veg.',
    'Prisar',
    'Brannmur',
    '12 000 kr',
    'Ring oss når som helst.',
    'Ingen kjenner beredskapsplanen',
  ])
    expect(text).toContain(word);
  expect(text).not.toMatch(/Skriv kva kunden bør vite|Set inn|Ikkje med/);
});

test('two people write in the same report: both texts stay, and the one that was written over is shown', async ({
  page,
  context,
}) => {
  await login(page);
  const { id } = await kunde(page);
  const url = `/admin/clients/${id}/rapport`;
  await page.goto(url);
  const other = await context.newPage();
  await other.goto(url);
  await expect(ark(other).locator('.a-funn')).toHaveCount(2);
  await skriv(funn(other, FLAT).locator('[data-del="kom"] p'), 'Skrive på den andre skjermen.');
  await lagra(other);
  await skriv(funn(page, OLD).locator('[data-del="kom"] p'), 'Skrive her.');
  await lagra(page);
  for (const p of [page, other]) {
    await expect(ark(p)).toContainText('Skrive på den andre skjermen.');
    if (p === other) await p.reload();
    await expect(ark(p)).toContainText('Skrive her.');
  }
  // The same words, at once: the second keeps theirs, and sees what stood there.
  const lead = (p: Page) => ark(p).locator('[data-key="samandrag/1"]');
  await other.route('**/report/document', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await skriv(lead(other), 'Den andre skreiv dette.');
  await skriv(lead(page), 'Den fyrste skreiv dette.');
  await lagra(page);
  await expect(other.getByRole('alert')).toContainText('Den fyrste skreiv dette.');
  await expect(lead(other)).toHaveText('Den andre skreiv dette.');
});
