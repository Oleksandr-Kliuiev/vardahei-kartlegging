// 2.24 «Rapport» end to end: the fixture client (e2e/server.cjs «kunde», one closed round with findings)
// gets a finished conversation; on «Innsikt» a theme, a finding and a rated answer are marked; the tab
// «Rapport» shows them as cards; «Skriv forslag til alle» drafts every comment, one is edited, all are
// approved, the read-through is ticked and «Lagre som PDF» prints only the sheet the export returned
// (print media: no menu, no builder, no draft marks, nothing of the conversation but «ein samtale med
// leiinga»). Last, a highlight with a comment asks before it is taken away on «Innsikt».
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { login, state } from './support.js';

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

test('builds the report from three highlights, approves it and prints only the sheet', async ({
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

  // «Til kunden» leads to the builder.
  await tabs.getByRole('link', { name: /^Til kunden/ }).click();
  await expect(page.locator('.til-kunden-liste li').first()).toContainText('3 funn er valde');
  await page.getByRole('link', { name: /^Skriv og les: samla kunderapport/ }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/clients/${kunde.client}/rapport$`));
  const cards = page.locator('article.bk');
  await expect(cards).toHaveCount(3);
  const klar = page.getByRole('region', { name: 'Klar til sending' });
  const pdf = klar.getByRole('button', { name: 'Lagre som PDF' });
  await expect(klar).toContainText('3 manglar kommentar');
  await expect(pdf).toBeDisabled();

  await page.setViewportSize({ width: 390, height: 844 });
  const viewSwitch = page.getByRole('group', { name: 'Vising av kunderapporten' });
  const preview = page.getByRole('region', { name: 'Førehandsvising av rapporten' });
  await expect(page.getByRole('button', { name: 'Slett kunden' })).toBeHidden();
  await expect(viewSwitch.getByRole('button', { name: 'Førehandsvis' })).toBeInViewport();
  await viewSwitch.getByRole('button', { name: 'Førehandsvis' }).click();
  await expect(preview.getByRole('heading', { name: /IT-status for/ })).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath('kunderapport-mobil.png') });
  await klar.getByRole('button', { name: 'Gå til den første kommentaren som manglar' }).click();
  await expect(
    page.getByRole('textbox', { name: /^Kommentar til kunden:/ }).and(page.locator(':focus')),
  ).toHaveCount(1);
  const findings = page.getByRole('checkbox', { name: 'Funn og kommentarar', exact: true });
  const positives = page.getByRole('checkbox', { name: 'Dette fungerer bra', exact: true });
  await findings.uncheck();
  await positives.uncheck();
  await expect(klar).not.toContainText('Alle har kommentar');
  await klar.getByRole('button', { name: 'Vel minst eitt funn' }).click();
  await expect(page.locator('input[id^="seksjon-"]:focus')).toHaveCount(1);
  await findings.check();
  await positives.check();
  await page.setViewportSize({ width: 1440, height: 960 });

  await page.getByRole('button', { name: 'Skriv forslag til alle (3)' }).click();
  await expect(page.getByRole('button', { name: 'Skriv forslag til alle (0)' })).toBeDisabled();
  await expect(klar).toContainText('3 utkast er ikkje godkjende');
  const sheet = page.getByRole('region', { name: 'Førehandsvising av rapporten' });
  await expect(sheet).toContainText('ein samtale med leiinga');

  // Edit one comment as a person would; then approve every card.
  const comment = cards.first().getByRole('textbox', { name: /^Kommentar til kunden: / });
  await comment.fill(`${await comment.inputValue()} Vi tek dette opp på neste møte.`);
  await expect(sheet).toContainText('Vi tek dette opp på neste møte.');
  for (let i = 0; i < 3; i += 1) {
    await page.getByRole('button', { name: 'Godkjenn' }).first().click();
    await expect(page.getByRole('button', { name: 'Godkjenn' })).toHaveCount(2 - i);
  }
  await expect(klar).toContainText('Ingen utkast ventar');
  await expect(pdf).toBeDisabled();
  // From the top of a long report, where the card stands at the foot of the window: a press on the tick itself
  // must not move the card away under the pointer, and the question after the print is on the screen.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(klar).toBeInViewport();
  await klar.getByRole('checkbox', { name: 'Eg har lese gjennom rapporten' }).check();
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
  await expect(printed).not.toContainText('Utkast');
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
  await comment.fill(`${await comment.inputValue()} Endra etter lagring.`);
  await expect(klar).toContainText('1 utkast er ikkje godkjent');
  await expect(pdf).toBeDisabled();

  await expect(page.getByText(/Førre versjon send/)).toBeVisible();
  await expect(klar.locator('.klar-sendt')).toHaveCount(0);

  // Taken out of the report, what is written stays, until somebody deletes it; «Behald» keeps it.
  await tabs.getByRole('link', { name: /^Funn/ }).click();
  await calm.locator('summary').click();
  for (const [n, b] of toggles.entries()) {
    await b.click();
    await expect(b).toHaveAttribute('aria-pressed', 'false');
    const remove = b.locator('xpath=ancestor::li').getByRole('button', { name: /^Slett: / });
    const dialog = page.getByRole('dialog', { name: 'Slette punktet?' });
    await remove.click();
    await expect(dialog).toContainText('kommentar');
    if (n === 0) {
      await dialog.getByRole('button', { name: 'Behald' }).click();
      await expect(remove).toBeVisible();
      await remove.click();
    }
    await dialog.getByRole('button', { name: 'Slett' }).click();
    await expect(remove).toHaveCount(0);
  }
  await tabs.getByRole('link', { name: /^Til kunden/ }).click();
  await expect(page.locator('.til-kunden-liste li').first()).toContainText(
    'Ingen funn er valde enno',
  );
});
