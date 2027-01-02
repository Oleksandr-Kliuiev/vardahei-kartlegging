// Charts, templates and presentations end to end (2.45–2.47): a report gets a layout from the library and a chart of its
// own numbers, and is printed with them; a presentation is made from the same findings, written in, moved about, shown
// on the whole screen and printed one slide to a page; and it becomes a template with nothing of the client in it.
import { expect, test, type Page } from '@playwright/test';
import { ark, lagra, login, state } from './support.js';

const MARK = Date.now().toString(36);

/** The client of the fixture with its findings in the report. */
async function client(page: Page) {
  const { kunde } = await state(page);
  const base = `/api/admin/clients/${kunde.client}`;
  const { rows } = (await (await page.request.get(`${base}/findings`)).json()) as {
    rows: { kind: string; ref: object; highlight: string | null; in_report?: boolean }[];
  };
  for (const r of rows.filter((x) => !x.highlight))
    await page.request.put(`${base}/findings/report`, {
      data: { on: true, mark: { kind: r.kind, ref: r.ref } },
    });
  return kunde.client;
}
const noPrinter = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { printed: number };
    w.printed = 0;
    window.print = () => void (w.printed += 1);
  });
const printed = (page: Page) =>
  page.waitForFunction(() => (window as unknown as { printed: number }).printed > 0);
/** The pages of what the browser prints, and the width and height of the first, in points. */
async function paper(page: Page) {
  const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString(
    'latin1',
  );
  const [, w, h] = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(pdf)!;
  return {
    pages: pdf.match(/\/Type\s*\/Page\b/g)!.length,
    size: [Number(w), Number(h)].map(Math.round),
  };
}

test('a report gets a layout from the library and a chart of its own numbers', async ({ page }) => {
  test.setTimeout(90_000);
  await noPrinter(page);
  await login(page);
  const id = await client(page);
  await page.goto(`/admin/clients/${id}/rapport`);
  await expect(ark(page)).toBeVisible();
  const before = await ark(page).innerText();

  await page.getByRole('button', { name: 'Mal', exact: true }).click();
  await page.getByRole('button', { name: 'Vel mal …' }).click();
  const choose = page.getByRole('dialog', { name: 'Vel mal for rapporten' });
  await choose.getByText('Årsrapport med framside').click();
  // The preview is this client's own report.
  await expect(choose.locator('.d-framside')).toContainText('IT-året for Syntetisk kunde med funn');
  await choose.getByRole('button', { name: 'Bruk malen' }).click();
  await expect(ark(page).locator('.d-framside')).toBeVisible();
  await expect(ark(page).locator('.graf svg:visible').first()).toBeVisible();
  await lagra(page);
  // One step back is the report as it was, and one forward again.
  await page.getByRole('button', { name: 'Angre', exact: true }).last().click();
  await expect(ark(page).locator('.d-framside')).toHaveCount(0);
  expect(await ark(page).innerText()).toBe(before);
  await page.getByRole('button', { name: 'Gjer om' }).click();
  await expect(ark(page).locator('.d-framside')).toBeVisible();

  await ark(page).locator('.a-fot').scrollIntoViewIfNeeded();
  await ark(page).getByText('Vegen vidare').click();
  await page.getByRole('button', { name: 'Set inn', exact: true }).first().click();
  await page.getByRole('button', { name: 'Graf', exact: true }).click();
  const made = page.getByRole('dialog', { name: 'Ny graf' });
  await made.getByRole('button', { name: 'Eigne tal' }).click();
  await made.getByLabel('Namn på rad 1').fill('MFA');
  await made.getByLabel('MFA: tal').fill('tolv');
  await expect(made.getByRole('alert')).toHaveText('Nokre felt har anna enn tal.');
  await expect(made.getByRole('button', { name: 'Set inn grafen' })).toBeDisabled();
  await made.getByLabel('MFA: tal').fill('95,5');
  await made.getByRole('textbox', { name: 'Tittel', exact: true }).fill('Kontoar med tofaktor');
  await made.getByRole('textbox', { name: 'Eining' }).fill('%');
  await made.getByRole('button', { name: 'Set inn grafen' }).click();
  const own = ark(page).locator('.graf', { hasText: 'Kontoar med tofaktor' });
  await expect(own.locator('svg:visible')).toContainText('95,5');
  await lagra(page);
  await page.reload();
  await expect(own.locator('svg:visible')).toContainText('95,5');
  // Chosen, it has its tools over the sheet; they go when the cursor is in the text.
  const tools = page.getByRole('group', { name: 'Graf', exact: true });
  await own.click();
  await tools.getByRole('button', { name: 'Halv' }).click();
  await expect(own).toHaveAttribute('data-breidd', '50');
  await ark(page).getByText('Vegen vidare').click();
  await expect(tools).toBeHidden();
  // Changed in the same window.
  await own.dblclick();
  const change = page.getByRole('dialog', { name: 'Endre grafen' });
  await expect(change.getByLabel('MFA: tal')).toHaveValue('95,5');
  await page.keyboard.press('Escape');
  await expect(change).toBeHidden();

  await lagra(page);
  await page.getByLabel('Eg har lese gjennom rapporten').check();
  await page.getByRole('button', { name: 'Lagre som PDF' }).click();
  await printed(page);
  await page.emulateMedia({ media: 'print' });
  const sheet = page.locator('.rapport-utskrift');
  await expect(sheet.locator('.graf svg.graf-brei').first()).toBeVisible();
  await expect(page.locator('.rapport-bygg')).toBeHidden();
  const cover = (await sheet.locator('.d-framside').boundingBox())!;
  expect(Math.round(cover.width)).toBe(794);
  // The browser says it has printed: then the sheet goes.
  const { size, pages } = await paper(page);
  expect(size).toEqual([595, 842]);
  expect(pages).toBeGreaterThan(1);
  await expect(sheet.locator('.graf')).toHaveCount(0);
});

test('a presentation is made, written in, shown and printed, and becomes a template', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await noPrinter(page);
  await login(page);
  const id = await client(page);
  await page.goto(`/admin/clients/${id}/til-kunden`);
  await page.getByRole('button', { name: 'Ny presentasjon' }).click();
  const choose = page.getByRole('dialog', { name: 'Ny presentasjon' });
  await expect(choose.locator('.mv-flate .ls').first()).toBeVisible();
  await choose.getByRole('button', { name: 'Lag presentasjonen' }).click();
  await expect(page).toHaveURL(/\/presentasjon\/[0-9a-f-]{36}$/);
  const strip = page.getByRole('list', { name: 'Lysbilete' });
  const slides = strip.getByRole('button', { name: /^Lysbilete \d+:/ });
  await expect(slides.first()).toHaveAccessibleName(/IT-status for Syntetisk kunde med funn/);
  const many = await slides.count();
  const now = page.locator('.ls-arbeid .ls.er-no');

  // A new slide after the second, with a title, and a part of the report on it.
  await slides.nth(1).click();
  await page.getByRole('button', { name: 'Nytt lysbilete' }).click();
  await page.getByRole('button', { name: 'Overskrift og tekst' }).click();
  await page.keyboard.type('Vårt eige lysbilete');
  await expect(slides).toHaveCount(many + 1);
  await now.locator('p').first().click();
  await page.getByRole('button', { name: 'Frå rapporten' }).click();
  await page.getByRole('button', { name: 'Tiltaka', exact: true }).click();
  await expect(now.locator('.a-rad').first()).toBeVisible();
  await page.getByLabel(/^Notat til den som viser/).fill('Spør kven som har ansvaret.');
  // Moved with the keys, one place up.
  await slides.nth(2).focus();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(slides.nth(1)).toHaveAccessibleName(/Vårt eige lysbilete/);
  await page.getByLabel('Namn på presentasjonen').fill(`Møte ${MARK}`);
  await lagra(page);
  await page.reload();
  await expect(page.getByLabel('Namn på presentasjonen')).toHaveValue(`Møte ${MARK}`);
  await expect(slides.nth(1)).toHaveAccessibleName(/Vårt eige lysbilete/);

  await slides.nth(1).click();
  await page.getByRole('button', { name: 'Vis', exact: true }).click();
  const show = page.getByRole('dialog', { name: 'Presentasjon' });
  await expect(show.locator('.ls.framme')).toContainText('Vårt eige lysbilete');
  await page.keyboard.press('n');
  await expect(show).toContainText('Spør kven som har ansvaret.');
  await page.keyboard.press('ArrowRight');
  await expect(show).toContainText(`3 av ${many + 1}`);
  await page.keyboard.press('Escape');
  await expect(show).toBeHidden();
  await expect(slides.nth(2)).toHaveAttribute('aria-current', 'true');

  await page.getByRole('button', { name: 'Lagre som PDF' }).click();
  await printed(page);
  expect(await paper(page)).toEqual({ pages: many + 1, size: [960, 540] });
  await expect(page.locator('.ls-utskrift')).toHaveCount(0);

  await page.getByRole('button', { name: 'Meir om presentasjonen' }).click();
  await page.getByRole('button', { name: 'Lagre som mal …' }).click();
  const keep = page.getByRole('dialog', { name: 'Lagre som mal' });
  await expect(keep).toContainText('IT-status for {{kunde}}');
  await keep.getByLabel('Namn').fill(`Mal ${MARK}`);
  await keep.getByRole('button', { name: 'Lagre malen' }).click();
  await page.getByRole('button', { name: 'Sjå malane' }).click();
  await expect(page).toHaveURL(/\/admin\/surveys\/malar$/);
  const card = page.locator('.mal-kort', { hasText: `Mal ${MARK}` });
  await expect(card.locator('.ls')).toContainText('IT-status for Fjordbruk AS');
  const { templates } = (await (await page.request.get('/api/admin/report-templates')).json()) as {
    templates: { name: string }[];
  };
  const saved = JSON.stringify(templates.find((t) => t.name === `Mal ${MARK}`));
  expect(saved).not.toContain('Syntetisk');
  expect(saved).toContain('Vårt eige lysbilete');

  // The template is changed with its charts and places in view, and goes when it is asked twice.
  await card.getByRole('link', { name: /^Endre/ }).click();
  await expect(page.locator('.ls-arbeid .d-flett').first()).toBeAttached();
  await page.getByLabel('Når passar han?').fill('For korte møte');
  await page.getByLabel('Når passar han?').blur();
  await lagra(page);
  await page.getByRole('link', { name: 'Rapportmalar' }).click();
  await expect(card).toContainText('For korte møte');
  await card.getByRole('button', { name: /^Slett/ }).click();
  await card.getByRole('button', { name: 'Slett', exact: true }).click();
  await expect(card).toHaveCount(0);
});

test('two screens write on one presentation, and nothing is lost', async ({ page, context }) => {
  await login(page);
  const id = await client(page);
  const slide = (title: string) => ({
    type: 'lysbilete',
    content: [
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: title }] },
      { type: 'paragraph' },
    ],
  });
  const made = await page.request.post(`/api/admin/clients/${id}/decks`, {
    data: {
      title: `To skjermar ${MARK}`,
      doc: { type: 'doc', content: [slide('Ein'), slide('To')] },
    },
  });
  const { id: deck } = (await made.json()) as { id: string };
  const url = `/admin/clients/${id}/presentasjon/${deck}`;
  const other = await context.newPage();
  await page.goto(url);
  await other.goto(url);
  const write = async (on: Page, at: number, text: string) => {
    await on.locator('.stripe-lys').nth(at).click();
    await on.locator('.ls-arbeid .er-no h3').click();
    await on.keyboard.press('End');
    await on.keyboard.type(text);
  };
  await write(page, 0, ' frå oss');
  await write(other, 1, ' frå dei');
  await lagra(page);
  await lagra(other);
  for (const on of [page, other]) {
    await expect(on.locator('.stripe-lys').nth(0)).toContainText('Ein frå oss');
    await expect(on.locator('.stripe-lys').nth(1)).toContainText('To frå dei');
  }
  // Deleted, and back with one press.
  await page.getByRole('button', { name: 'Meir om presentasjonen' }).click();
  await page.getByRole('button', { name: 'Slett presentasjonen' }).click();
  await expect(page).toHaveURL(/til-kunden$/);
  await page.getByRole('button', { name: 'Angre', exact: true }).click();
  await expect(page.locator('.stripe-lys').nth(1)).toContainText('To frå dei');
});
