// 2.41 «one report after the other», as Vardahei works with a client over a year: a report of a technical review is
// saved and sent; one thing is put right, a new review finds something else; the finding asks whether this is the
// next report; the new one holds only what was chosen now and says what became of the first; the first is opened
// and printed as the client was given it. All content is synthetic, and the client is this test's own.
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { login } from './support.js';

const FLAT = 'Eitt flatt nett';
const OLD = 'Gamal skrivar';
const NEW = 'Ingen testa kopi av bookingdata';

test('a second report starts empty, compares with the first, and the first stays as it was given', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => {
    window.print = () => undefined;
  });
  await login(page);
  const name = `Fjordrapport ${randomUUID().slice(0, 8)}`;
  const api = async <T>(method: 'get' | 'post' | 'put', url: string, data?: object) => {
    const r = await page.request[method](url, data ? { data } : {});
    expect(r.ok(), `${url}: ${await r.text()}`).toBe(true);
    return (await r.json()) as T;
  };
  const { id } = await api<{ id: string }>('post', '/api/admin/clients', { name });
  const base = `/api/admin/clients/${id}`;
  const review = async (title: string, held_on: string, findings: [string, string, string][]) => {
    const made = await api<{ id: string }>('post', `${base}/tech`, { name: title, held_on });
    for (const [priority, finding, advice] of findings)
      await api('post', `${base}/tech/${made.id}/findings`, {
        priority,
        area: 'nett',
        title: finding,
        place: '',
        detail: `Dette såg vi om «${finding}».`,
        advice,
      });
    const { version } = await api<{ version: string }>('get', `${base}/tech/${made.id}`);
    await api('post', `${base}/tech/${made.id}/done`, { version });
  };
  await review('Synfaring mars', '2026-03-02', [
    ['hog', FLAT, 'Del nettet i VLAN.'],
    ['hog', OLD, 'Byt skrivaren.'],
  ]);

  // The first report: both findings, read once, saved and sent.
  await page.goto(`/admin/clients/${id}/funn`);
  await page.getByRole('button', { name: 'Vel dei 2 som må følgjast opp' }).click();
  await page.getByRole('button', { name: 'Til rapport og plan' }).click();
  const panel = page.getByRole('dialog', { name: `2 tiltak til ${name}` });
  await expect(panel).toContainText(`Kunden les òg: Dette såg vi om «${FLAT}».`);
  await expect(panel).not.toContainText('Start ny rapport');
  await panel.getByRole('button', { name: 'Legg til 2 i rapport og plan' }).click();
  await expect(panel).toBeHidden();
  await page.goto(`/admin/clients/${id}/rapport`);
  await page.getByRole('textbox', { name: 'Innleiing' }).fill('Takk for ein fin dag hos dykk.');
  const klar = page.getByRole('region', { name: 'Klar til sending' });
  const save = async (p: Page) => {
    await klar.getByRole('checkbox', { name: 'Eg har lese gjennom rapporten' }).check();
    await klar.getByRole('button', { name: 'Lagre som PDF' }).click();
    await p.getByRole('button', { name: 'Eg har lagra PDF-en' }).click();
    await klar.getByRole('button', { name: 'Kopier e-posttekst' }).click();
    await expect(p.getByText('E-postteksten er kopiert. Les han før du sender.')).toBeVisible();
    expect(await p.evaluate(() => navigator.clipboard.readText())).toContain(
      `Her er rapporten «IT-status for ${name}».`,
    );
    await klar.getByRole('button', { name: 'Merk som sendt' }).click();
    await expect(klar.getByRole('button', { name: 'Angre at rapporten er sendt' })).toBeVisible();
  };
  const sheet = page.getByRole('region', { name: 'Førehandsvising av rapporten' });
  await expect(sheet).toContainText('Takk for ein fin dag hos dykk.');
  await expect(sheet).not.toContainText('Sidan førre rapport');
  // Two measures as urgent and as serious: which of them comes first is ours to say (2.42).
  const first = sheet.locator('.a-gjer tbody tr').nth(1);
  await expect(first).toContainText('Del nettet i VLAN.');
  await page.getByRole('button', { name: `Flytt opp: ${OLD}` }).click();
  await expect(first).toContainText('Byt skrivaren.');
  await expect(page.getByRole('button', { name: `Flytt ned: ${OLD}` })).toBeFocused();
  await expect(sheet).toContainText(`Det viktigaste først: ${OLD}`);
  await expect(sheet).toContainText('Vardahei IT · +47 930 94 567 · post@vardahei.no');
  await save(page);
  await expect(page.getByText(/^Rapporten vart send /)).toBeVisible();

  // Half a year later: one measure is done, and a new review finds something else.
  const { actions } = await api<{ actions: { id: string; title: string }[] }>(
    'get',
    `${base}/plan`,
  );
  const done = actions.find((a) => a.title.startsWith('Del nettet'))! as Record<string, unknown>;
  const put = { ...done, status: 'done', done_on: '2026-11-20', outcome: 'Fire soner.' };
  for (const key of ['id', 'overdue', 'origin', 'updated_by'])
    delete (put as Record<string, unknown>)[key];
  await api('put', `${base}/plan/actions/${String(done.id)}`, put);
  await review('Synfaring desember', '2026-12-01', [['hog', NEW, 'Test ei gjenoppretting.']]);

  // The new finding asks once; the answer that is there is the usual one.
  await page.goto(`/admin/clients/${id}/funn`);
  const row = page.locator('.funn-rad').filter({ hasText: NEW });
  await row.getByRole('button', { name: `Rapport: ${NEW}` }).click();
  const ask = page.getByRole('dialog', { name: 'Ny rapport?' });
  await expect(ask.getByRole('radio', { name: /^Start ny rapport/ })).toBeChecked();
  await page.screenshot({ path: info.outputPath('ny-rapport.png') });
  await ask.getByRole('button', { name: 'Hald fram' }).click();
  await expect(row.getByRole('button', { name: `Rapport: ${NEW}` })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Only the new finding is in it, and it says what became of the two others.
  await page.goto(`/admin/clients/${id}/rapport`);
  await expect(page.locator('article.bk')).toHaveCount(1);
  await expect(page.getByRole('textbox', { name: 'Innleiing' })).toHaveValue('');
  const since = sheet.locator('.a-sidan');
  await expect(since.getByRole('row').filter({ hasText: FLAT })).toContainText(
    'Retta · 20. november 2026',
  );
  await expect(since).toContainText(`Står att (1)${OLD}`);
  await expect(since).toContainText('1 punkt i denne rapporten er nytt.');

  // The first one is with the documents for the client, as it was given.
  await page
    .getByRole('navigation', { name: 'Kundesider' })
    .getByRole('link', { name: /^Til kunden/ })
    .click();
  const former = page.getByRole('listitem').filter({ hasText: 'Samla kunderapport frå' });
  await expect(former).toContainText('Sendt');
  await former.getByRole('link', { name: /^Opne/ }).click();
  await expect(page).toHaveURL(/\/rapport\?versjon=1$/);
  const kept = page.getByRole('region', { name: /^Rapporten frå / });
  await expect(kept).toContainText('Takk for ein fin dag hos dykk.');
  await expect(kept).toContainText(FLAT);
  await expect(kept).not.toContainText(NEW);
  await page.emulateMedia({ media: 'print' });
  await expect(kept).toBeHidden();
  await expect(page.locator('.rapport-utskrift')).toContainText(FLAT);
  await expect(page.locator('.rom-tilbake:visible')).toHaveCount(0);
  await page.emulateMedia({ media: 'screen' });
  await kept.getByRole('button', { name: 'Angre at rapporten er sendt' }).click();
  await expect(kept).toContainText('Ikkje merkt som sendt');
  await kept.getByRole('button', { name: 'Merk som sendt' }).click();
  await expect(kept.getByRole('button', { name: 'Angre at rapporten er sendt' })).toBeVisible();
});

test('a new report that was started by mistake is taken back', async ({ page }) => {
  await page.addInitScript(() => {
    window.print = () => undefined;
  });
  await login(page);
  const data = { name: `Angrerapport ${randomUUID().slice(0, 8)}` };
  const { id } = (await (await page.request.post('/api/admin/clients', { data })).json()) as {
    id: string;
  };
  const base = `/api/admin/clients/${id}`;
  const post = async (url: string, body: object) =>
    (await (await page.request.post(url, { data: body })).json()) as { id: string };
  const review = await post(`${base}/tech`, { name: 'Synfaring', held_on: '2026-03-02' });
  await post(`${base}/tech/${review.id}/findings`, {
    priority: 'hog',
    area: 'nett',
    title: FLAT,
    advice: 'Del nettet i VLAN.',
  });
  const { version } = (await (await page.request.get(`${base}/tech/${review.id}`)).json()) as {
    version: string;
  };
  await post(`${base}/tech/${review.id}/done`, { version });
  await page.goto(`/admin/clients/${id}/funn`);
  await page.getByRole('button', { name: `Plan: ${FLAT}` }).click();
  await page.getByRole('button', { name: 'Legg til 1 i rapport og plan' }).click();
  await expect(page.getByRole('button', { name: 'Sjå planen' })).toBeVisible();
  await page.goto(`/admin/clients/${id}/rapport`);
  const klar = page.getByRole('region', { name: 'Klar til sending' });
  await klar.getByRole('checkbox', { name: 'Eg har lese gjennom rapporten' }).check();
  await klar.getByRole('button', { name: 'Lagre som PDF' }).click();
  await page.getByRole('button', { name: 'Eg har lagra PDF-en' }).click();
  await page.getByRole('button', { name: 'Start ny rapport' }).click();
  const ask = page.getByRole('dialog', { name: 'Starte ny rapport?' });
  await expect(ask).toContainText('ligg uendra under «Til kunden»');
  await ask.getByRole('button', { name: 'Start ny rapport' }).click();
  await expect(page.getByText('Den nye rapporten er tom.')).toBeVisible();
  await page.getByRole('button', { name: 'Gå tilbake til førre rapport' }).click();
  await expect(page.locator('article.bk')).toHaveCount(1);
  await expect(page.getByText(/^Rapporten vart lagra som PDF /)).toBeVisible();
});
