// 2.24 «Rapport» end to end, written in as a document since 2.43: the fixture client (e2e/server.cjs «kunde», one
// closed round with findings) gets a finished conversation; on «Funn» a theme, a finding and a rated answer are marked;
// they stand on the sheet with a suggestion each; one is written on, the report is read through and «Lagre som PDF»
// prints only the sheet the export returned (print media: no menu, no editor, nothing of the conversation but «ein
// samtale med leiinga»). Last, a highlight with a comment asks before it is taken away on «Funn».
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { ark, funn, lagra, login, state } from './support.js';

const EVIDENCE = fileURLToPath(
  new URL('../../../../docs/varde/evidence/stage-2/2e/', import.meta.url),
);
// A role only this conversation has: it must never reach the report.
const ROLE = 'Rapportprøve-økonomisjef';

async function publishedGuide(page: Page, title: string) {
  const created = await page.request.post('/api/admin/surveys', {
    data: { title, audience: 'interview', identification: 'none', required_languages: ['nn'] },
  });
  expect(created.status()).toBe(201);
  const guide = ((await created.json()) as { id: string }).id;
  const hash = async () =>
    (
      (await (await page.request.get(`/api/admin/surveys/versions/${guide}`)).json()) as {
        content_hash: string;
      }
    ).content_hash;
  await page.request.post(`/api/admin/surveys/versions/${guide}/accept`, {
    data: { content_hash: await hash(), lang: 'nn' },
  });
  const published = await page.request.post(`/api/admin/surveys/versions/${guide}/publish`, {
    data: { content_hash: await hash(), confirmed: true },
  });
  expect(published.status()).toBe(201);
  return guide;
}

test('writes the report of three findings, reads it through and prints only the sheet', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    (window as unknown as { printed: number }).printed = 0;
    window.print = () => {
      (window as unknown as { printed: number }).printed += 1;
    };
  });
  await login(page);
  const s = await state(page);
  const { kunde } = s;
  const api = async (url: string, data?: object) => {
    const r = await page.request.post(url, data === undefined ? {} : { data });
    expect(r.ok(), `${url}: ${await r.text()}`).toBe(true);
    return r.json() as Promise<{ id: string }>;
  };
  const guide = await publishedGuide(page, `Samtaleguide rapport ${s.mark}`);
  const round = await api('/api/admin/interview-rounds', {
    name: `Rapport samtalar ${s.mark}`,
    template_version_id: guide,
    clients: [kunde.client],
  });
  const view = (await (
    await page.request.get(`/api/admin/interview-rounds/${round.id}`)
  ).json()) as { interviews: { id: string }[] };
  const talk = view.interviews[0]!.id;
  await api(`/api/admin/interviews/${talk}/start`, {
    held_on: '2026-11-20',
    interviewees: [{ role: ROLE }],
  });
  const put = async (q: string, field: string, value: string) =>
    expect(
      (
        await page.request.put(`/api/admin/interviews/${talk}/answers/${q}`, {
          data: { field, value, expect: field === 'rating' ? null : '' },
        })
      ).ok(),
    ).toBe(true);
  await put('N2', 'rating', 'manglar');
  // A note on the answer: private to the conversation, never in the report.
  await put('N2', 'note', 'Hemmeleg notat frå samtalen');
  await put('N2', 'answer', 'Hemmeleg svar frå leiaren');
  await api(`/api/admin/interviews/${talk}/done`);

  // «Funn»: a theme, a finding and the rated answer go into the report.
  await page.goto(`/admin/clients/${kunde.client}/funn`);
  const rows = page.getByRole('region', { name: 'Funn', exact: true }).locator('.funn-rad');
  const calm = page.locator('details.funn-meir').filter({ hasText: 'Tema og det som er i orden' });
  await calm.locator('summary').click();
  const report = { name: /^Rapport: / };
  const toggles = [
    calm.getByRole('button', report).first(),
    rows.filter({ hasText: 'MFA' }).getByRole('button', report),
    rows
      .filter({ hasText: `Rapport samtalar ${s.mark}` })
      .getByRole('button', report)
      .first(),
  ];
  for (const b of toggles) {
    if ((await b.getAttribute('aria-pressed')) === 'false') await b.click();
    await expect(b).toHaveAttribute('aria-pressed', 'true');
  }
  const tabs = page.getByRole('navigation', { name: 'Kundesider' });

  // «Til kunden» leads to the report.
  await tabs.getByRole('link', { name: /^Til kunden/ }).click();
  await expect(page.locator('.til-kunden-liste li').first()).toContainText('3 funn er valde');
  await page.getByRole('link', { name: /^Skriv og les: samla kunderapport/ }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/clients/${kunde.client}/rapport$`));
  const sheet = ark(page);
  const klar = page.getByRole('region', { name: 'Klar til sending' });
  const pdf = klar.getByRole('button', { name: 'Lagre som PDF' });
  const read = klar.getByRole('checkbox', { name: 'Eg har lese gjennom rapporten' });
  await expect(page.getByRole('heading', { name: 'Med i rapporten (3)' })).toBeVisible();
  await expect(sheet.getByRole('heading', { name: /^IT-status for/ })).toBeVisible();
  await expect(pdf).toBeDisabled();

  // On a phone the sheet and what is beside it take turns.
  await page.setViewportSize({ width: 390, height: 844 });
  const views = page.getByRole('group', { name: 'Vising av kunderapporten' });
  await expect(page.getByRole('button', { name: 'Slett kunden' })).toBeHidden();
  await expect(views.getByRole('button', { name: 'Rapporten' })).toBeInViewport();
  await expect(sheet).toBeVisible();
  await expect(klar).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('kunderapport-mobil.png') });
  await views.getByRole('button', { name: /^Innhald og sending/ }).click();
  await expect(sheet).toBeHidden();
  await expect(klar).toBeVisible();
  // A part that is taken away is gone from the sheet, and comes back with what it had.
  const findings = page.getByRole('checkbox', { name: /^Funn og kommentarar/ });
  await findings.uncheck();
  await lagra(page).catch(() => undefined);
  await expect(sheet.locator('.a-funn[data-key^="funn/"]')).toHaveCount(0);
  await findings.check();
  await expect(sheet.locator('.a-funn[data-key^="funn/"]')).not.toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 960 });

  // Every finding came with a suggestion; what somebody writes on it is the report's text from then on.
  await expect(sheet.locator('.a-funn')).toHaveCount(3);
  await expect(sheet).toContainText('ein samtale med leiinga');
  const comment = funn(page, 'brukar ikkje MFA').locator('[data-del="kom"] p').last();
  await comment.click();
  await page.keyboard.press('ControlOrMeta+ArrowRight');
  await page.keyboard.press('End');
  await page.keyboard.type(' Vi tek dette opp på neste møte.');
  await expect(sheet).toContainText('Vi tek dette opp på neste møte.');
  await lagra(page);
  await expect(pdf).toBeDisabled();
  // From the top of a long report, where the card stands at the foot of the window: a press on the tick itself
  // must not move the card away under the pointer, and the question after the print is on the screen.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(klar).toBeInViewport();
  await read.check();
  await expect(pdf).toBeEnabled();

  // Nothing of the conversation but «ein samtale med leiinga» and its date.
  for (const secret of [ROLE, 'Hemmeleg notat frå samtalen', 'Hemmeleg svar frå leiaren'])
    await expect(sheet).not.toContainText(secret);

  await pdf.click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { printed: number }).printed))
    .toBe(1);
  const printed = page.locator('.rapport-utskrift');
  await expect(printed).toContainText(`IT-status for`);
  await expect(printed.locator('[contenteditable]')).toHaveCount(0);
  await expect(printed).toContainText('Vi tek dette opp på neste møte.');

  await page.emulateMedia({ media: 'print' });
  await expect(printed).toBeVisible();
  await expect(page.locator('.rapport-bygg')).toBeHidden();
  await expect(tabs).toBeHidden();
  await expect(page.locator('.rom-tilbake:visible')).toHaveCount(0);
  await expect(page.getByRole('navigation').first()).toBeHidden();
  await page.pdf({
    path:
      process.env.VARDE_TEST_PDF === 'temporary'
        ? test.info().outputPath('rapport-utskrift.pdf')
        : `${EVIDENCE}rapport-utskrift.pdf`,
    format: 'A4',
    printBackground: true,
  });
  await page.emulateMedia({ media: 'screen' });
  await expect(printed).toBeHidden();

  // The print dialog alone makes no promise that the PDF was saved.
  await expect(klar.getByRole('button', { name: 'Merk som sendt' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Eg har lagra PDF-en' })).toBeInViewport();
  await page.getByRole('button', { name: 'Eg har lagra PDF-en' }).click();
  await klar.getByRole('button', { name: 'Merk som sendt' }).click();
  await expect(klar.getByRole('button', { name: 'Angre at rapporten er sendt' })).toBeVisible();

  // A change after the export takes the read-through away again.
  await comment.click();
  await page.keyboard.type('Endra etter lagring. ');
  await lagra(page);
  await expect(read).not.toBeChecked();
  await expect(pdf).toBeDisabled();

  await expect(page.getByText(/^Kunden har versjonen du sende /)).toBeVisible();
  await expect(klar.locator('.klar-sendt')).toHaveCount(0);

  // Taken out of the report, what somebody wrote stays until it is deleted; «Behald» keeps it. A suggestion nobody
  // has touched is nothing to delete.
  await tabs.getByRole('link', { name: /^Funn/ }).click();
  await calm.locator('summary').click();
  for (const [n, b] of toggles.entries()) {
    await b.click();
    await expect(b).toHaveAttribute('aria-pressed', 'false');
    const remove = b.locator('xpath=ancestor::li').getByRole('button', { name: /^Slett: / });
    if (n !== 1) {
      await expect(remove).toHaveCount(0);
      continue;
    }
    const dialog = page.getByRole('dialog', { name: 'Slette punktet?' });
    await remove.click();
    await expect(dialog).toContainText('kommentar');
    await dialog.getByRole('button', { name: 'Behald' }).click();
    await expect(remove).toBeVisible();
    await remove.click();
    await dialog.getByRole('button', { name: 'Slett' }).click();
    await expect(remove).toHaveCount(0);
  }
  await tabs.getByRole('link', { name: /^Til kunden/ }).click();
  await expect(page.locator('.til-kunden-liste li').first()).toContainText(
    'Ingen funn er valde enno',
  );
});
