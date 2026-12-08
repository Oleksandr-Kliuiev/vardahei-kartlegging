// 2.23 «Innsikt» end to end: the fixture client (e2e/server.cjs «kunde», one closed round with
// findings) gets a finished conversation; on its page the tab «Innsikt» marks a theme, a finding and a
// rated question as «Høgdepunkt»; a reload keeps all three; each is taken away again.
import { expect, test, type Locator, type Page } from '@playwright/test';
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

const toggles = (card: Locator) => card.getByRole('button', { name: /^Høgdepunkt: / });

test('marks a theme, a finding and a conversation answer; they survive a reload and can be taken away', async ({
  page,
}) => {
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
  const guide = await publishedGuide(page, `Samtaleguide innsikt ${s.mark}`);
  const round = await api('/api/admin/interview-rounds', {
    name: `Innsikt samtalar ${s.mark}`,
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

  // The client page: «Oversikt» as before, «Innsikt» beside it with its own address.
  await page.goto(`/admin/clients/${kunde.client}`);
  await expect(page.getByRole('heading', { name: NAME, level: 1 })).toBeVisible();
  const tabs = page.getByRole('navigation', { name: 'Kundesider' });
  await expect(tabs.getByRole('link', { name: 'Oversikt' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await tabs.getByRole('link', { name: 'Innsikt' }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/clients/${kunde.client}/innsikt$`));

  const rundar = page.getByRole('region', { name: 'Rundar' });
  const samtalar = page.getByRole('region', { name: 'Samtalar' });
  const panel = page.getByRole('complementary', { name: 'Høgdepunkt' });
  await expect(rundar.getByText(kunde.name, { exact: false }).first()).toBeVisible();
  await expect(samtalar.getByText('18. november 2026')).toBeVisible();
  await expect(panel).toContainText('Ingen høgdepunkt enno.');

  const theme = rundar
    .locator('.hp-liste')
    .first()
    .getByRole('button', { name: /^Høgdepunkt: / })
    .first();
  const finding = rundar
    .locator('.hp-liste')
    .nth(1)
    .getByRole('button', { name: /^Høgdepunkt: / })
    .first();
  const answer = toggles(samtalar).first();
  const names: string[] = [];
  for (const b of [theme, finding, answer]) {
    names.push((await b.getAttribute('aria-label'))!);
    await expect(b).toHaveAttribute('aria-pressed', 'false');
    await b.click();
    await expect(b).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(panel).toContainText('3 valde');
  await expect(panel).toContainText('Samtale med leiinga');

  await page.reload();
  for (const name of names)
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  await expect(panel).toContainText('3 valde');

  for (const name of names) {
    const b = page.getByRole('button', { name, exact: true });
    await b.click();
    await expect(b).toHaveAttribute('aria-pressed', 'false');
  }
  await expect(panel).toContainText('Ingen høgdepunkt enno.');
  await page.reload();
  for (const name of names)
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
});
