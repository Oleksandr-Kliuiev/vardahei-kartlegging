// 2.34 «Funn» end to end: the fixture client (e2e/server.cjs «kunde», one closed round with findings) gets a
// finished conversation. On its page a finding and a rated question go into the report and out again; then both
// go into the report and the plan in one reading, and stand in the plan and approved in the report.
import { expect, test, type Page } from '@playwright/test';
import { login, state } from './support.js';

const NAME = 'Syntetisk kunde med funn';

/** The guide as «Nytt skjema → Samtale» makes it, published with Nynorsk only. */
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

test('findings of a survey and a conversation go into the report and the plan, read once', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  await login(page);
  const s = await state(page);
  const { kunde } = s;
  const api = async (url: string, data?: object) => {
    const r = await page.request.post(url, data === undefined ? {} : { data });
    expect(r.ok(), `${url}: ${await r.text()}`).toBe(true);
    return r.json() as Promise<{ id: string }>;
  };
  // A finished conversation with the client: N2 «Manglar», N3 «Forbetringspotensial».
  const guide = await publishedGuide(page, `Samtaleguide funn ${s.mark}`);
  const round = await api('/api/admin/interview-rounds', {
    name: `Funn samtalar ${s.mark}`,
    template_version_id: guide,
    clients: [kunde.client],
  });
  const view = (await (
    await page.request.get(`/api/admin/interview-rounds/${round.id}`)
  ).json()) as { interviews: { id: string }[] };
  const talk = view.interviews[0]!.id;
  await api(`/api/admin/interviews/${talk}/start`, {
    held_on: '2026-11-18',
    interviewees: [{ role: 'dagleg leiar' }],
  });
  for (const [q, value] of [
    ['N2', 'manglar'],
    ['N3', 'forbetring'],
  ] as const)
    expect(
      (
        await page.request.put(`/api/admin/interviews/${talk}/answers/${q}`, {
          data: { field: 'rating', value, expect: null },
        })
      ).ok(),
    ).toBe(true);
  await api(`/api/admin/interviews/${talk}/done`);

  await page.goto(`/admin/clients/${kunde.client}`);
  await expect(page.getByRole('heading', { name: NAME, level: 1 })).toBeVisible();
  const tabs = page.getByRole('navigation', { name: 'Kundesider' });
  await expect(tabs.getByRole('link', { name: 'Status' })).toHaveAttribute('aria-current', 'page');
  await tabs.getByRole('link', { name: /^Funn/ }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/clients/${kunde.client}/funn$`));

  // Both sources in one list, each with the way back to where it was found.
  const list = page.getByRole('region', { name: 'Funn', exact: true });
  const rows = list.locator('.funn-rad');
  const survey = rows.filter({ hasText: 'MFA' });
  const question = rows.filter({ hasText: `Funn samtalar ${s.mark}` }).first();
  await expect(survey.getByRole('link', { name: new RegExp(kunde.name) })).toBeVisible();
  await expect(question).toContainText('Må følgjast opp');

  // «Rapport» on and off, also after a reload.
  for (const row of [survey, question]) {
    const on = row.getByRole('button', { name: /^Rapport: / });
    await expect(on).toHaveAttribute('aria-pressed', 'false');
    await on.click();
    await expect(on).toHaveAttribute('aria-pressed', 'true');
  }
  await page.reload();
  for (const row of [survey, question]) {
    const on = row.getByRole('button', { name: /^Rapport: / });
    await expect(on).toHaveAttribute('aria-pressed', 'true');
    await on.click();
    await expect(on).toHaveAttribute('aria-pressed', 'false');
  }

  // Into both in one reading. The conversation has no conclusion, so its measure has to be written.
  for (const row of [survey, question]) await row.getByRole('checkbox').check();
  await expect(list.getByRole('group', { name: 'Valde funn' })).toContainText('2 valde');
  await list.getByRole('button', { name: 'Til rapport og plan' }).click();
  const panel = page.getByRole('dialog', { name: `2 tiltak til ${NAME}` });
  await panel.getByRole('button', { name: 'Legg til 2 i rapport og plan' }).click();
  await expect(panel.getByText('Skriv kva som skal gjerast.')).toBeVisible();
  await panel.locator('textarea:focus').fill('Peik ut ein ansvarleg for IT.');
  await page.screenshot({ path: info.outputPath('til-plan.png') });
  await panel.getByRole('button', { name: 'Legg til 2 i rapport og plan' }).click();
  await expect(panel).toBeHidden();
  for (const row of [survey, question])
    for (const word of ['Rapport', 'Plan'])
      await expect(row.getByRole('button', { name: new RegExp(`^${word}: `) })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
  await page.getByRole('button', { name: 'Sjå planen' }).click();
  await expect(page.getByRole('region', { name: 'Tiltak (2)' })).toContainText(
    'Peik ut ein ansvarleg for IT',
  );

  // The same words are approved in the report: nothing to write there.
  await page.goto(`/admin/clients/${kunde.client}/rapport`);
  const ready = page.getByRole('region', { name: 'Klar til sending' });
  await expect(ready).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Med i rapporten (2)' })).toBeVisible();
  await expect(page.getByText(/manglar kommentar|har ikkje tiltak/)).toHaveCount(0);

  // Left as the fixture made it: the other tests start from a client with no plan and no report.
  const plan = (await (
    await page.request.get(`/api/admin/clients/${kunde.client}/plan`)
  ).json()) as { actions: { id: string; version: string }[] };
  for (const a of plan.actions)
    expect(
      (
        await page.request.delete(
          `/api/admin/clients/${kunde.client}/plan/actions/${a.id}?version=${encodeURIComponent(a.version)}`,
        )
      ).ok(),
    ).toBe(true);
  await page.goto(`/admin/clients/${kunde.client}/funn`);
  for (const row of [survey, question]) {
    await row.getByRole('button', { name: /^Rapport: / }).click();
    await row.getByRole('button', { name: /^Slett: / }).click();
    const dialog = page.getByRole('dialog', { name: 'Slette punktet?' });
    await expect(dialog).toContainText('kommentar');
    await dialog.getByRole('button', { name: 'Slett' }).click();
    await expect(row.getByRole('button', { name: /^Slett: / })).toHaveCount(0);
  }
});
