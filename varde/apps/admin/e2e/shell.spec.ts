import { expect, test } from '@playwright/test';
import { ORIGIN } from './global-setup.js';
import { login, menu, profil, scenario, state } from './support.js';

test('member login → shell with the name from /auth/me', async ({ page }) => {
  await login(page);
  await expect(page.getByText('Test Admin', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Vardahei IT' })).toBeVisible();
});
test('non-member → 403 and no protected API access', async ({ page }) => {
  await scenario(['other-group']);
  expect((await page.goto('/auth/login'))?.status()).toBe(403);
  await expect(page.locator('body')).toContainText('Du har ikkje tilgang');
  expect((await page.request.get('/api/admin/rounds')).status()).toBe(401);
});
test('seven places in menu order, back navigation and direct reload (2.36)', async ({ page }) => {
  await login(page);
  const places = [
    'I dag',
    'Kundar',
    'Rundar',
    'Seminar',
    'Skjema og lister',
    'Personvern',
    'Innstillingar',
  ];
  expect(
    await page.getByRole('navigation', { name: 'Hovudmeny' }).locator('a').allTextContents(),
  ).toEqual(places);
  for (const label of [...places.slice(1), 'I dag']) {
    await menu(page, label);
    await expect(
      page.getByRole('heading', { name: new RegExp(`^${label}`), level: 1 }),
    ).toBeVisible();
  }
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Innstillingar', level: 1 })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Innstillingar', level: 1 })).toBeVisible();
});
test('old addresses open their new places; ⌘K opens a client page (2.17)', async ({ page }) => {
  await login(page);
  const s = await state(page),
    report = s.rounds.report!;
  await page.goto('/admin/export');
  await expect(page).toHaveURL(/\/admin\/personvern\/eksport$/);
  await expect(
    page.getByRole('navigation', { name: 'Personvern' }).getByRole('link', { name: 'Eksport' }),
  ).toHaveAttribute('aria-current', 'page');
  await page.goto('/admin/deletion');
  await expect(page).toHaveURL(/\/admin\/personvern\/sletting$/);
  await page.goto('/admin/findings');
  await expect(page).toHaveURL(/\/admin\/surveys\/funn$/);
  await expect(page.getByRole('heading', { name: 'Skjema og lister', level: 1 })).toBeVisible();
  // Until 2.36.
  for (const [from, to] of [
    ['/admin/samtalar', /\/admin\/rounds\?slag=samtalar$/],
    ['/admin/tiltak', /\/admin\?vis=kjem$/],
    ['/admin/settings/sjekklister', /\/admin\/surveys\/sjekklister$/],
    [`/admin/rounds/${report.id}/framdrift`, /\/kundar\?vis=framdrift$/],
    [`/admin/rounds/${report.id}/rapportar`, /\/kundar$/],
  ] as const) {
    await page.goto(from);
    await expect(page).toHaveURL(to);
    await expect(page.locator('main h1')).toBeVisible();
  }
  await page.goto(`/admin/reports/${report.rc}`);
  await expect(page).toHaveURL(new RegExp(`/admin/rounds/${report.id}/rapportar/${report.rc}$`));
  await expect(
    page.getByRole('heading', { name: 'Rapport til Syntetisk admin kunde', level: 1 }),
  ).toBeVisible();
  await page.goto(`/admin/dashboard?round=${report.id}`);
  await expect(page).toHaveURL(new RegExp(`/admin/rounds/${report.id}/resultat$`));
  await menu(page, 'I dag');
  await page.keyboard.press('Control+k');
  await page.getByRole('textbox', { name: 'Søk' }).fill('Syntetisk admin kunde');
  await page.keyboard.press('Enter');
  // Old local databases may hold more clients with the fixture name: any of them is right.
  await expect(page).toHaveURL(/\/admin\/clients\/[0-9a-f-]{36}$/);
  await expect(
    page.getByRole('heading', { name: 'Syntetisk admin kunde', level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Planlagt og gjort' })).toBeVisible();
});
test('Logg ut revokes the server session → API 401', async ({ page }) => {
  await login(page);
  await (await profil(page)).getByRole('button', { name: 'Logg ut' }).click();
  await expect(page).toHaveURL(`${ORIGIN}/`);
  expect((await page.request.get('/auth/me')).status()).toBe(401);
  expect((await page.request.get('/api/admin/rounds')).status()).toBe(401);
});
test('logout can be retried and a pending 401 does not sign the user back in', async ({ page }) => {
  await login(page);
  const button = page.getByRole('button', { name: 'Logg ut' });
  await page.route('**/auth/logout', (route) => route.fulfill({ status: 503 }), { times: 1 });
  await profil(page);
  await button.click();
  await expect(page.getByText('Kunne ikkje logge ut. Prøv igjen.')).toBeVisible();

  // Hold a request across logout and deliver its 401 before the logout redirect.
  let release!: () => void;
  const wait = new Promise<void>((done) => {
    release = done;
  });
  const pending = page.waitForRequest('**/api/admin/rounds');
  await page.route('**/api/admin/rounds', async (route) => {
    await wait;
    await route.fulfill({ status: 401, json: {} });
  });
  await page.reload();
  await pending;
  const signIns: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).pathname === '/auth/login') signIns.push(r.method());
  });
  await page.route('**/auth/logout', async (route) => {
    const response = await route.fetch({ maxRedirects: 0 });
    const denied = page.waitForResponse('**/api/admin/rounds');
    release();
    await denied;
    await route.fulfill({ response });
  });
  await profil(page);
  await button.click();
  await expect(page).toHaveURL(`${ORIGIN}/`);
  expect(signIns).toEqual([]);
  expect((await page.request.get('/auth/me')).status()).toBe(401);
});

test('CSP and assets are local; light/dark shell screenshots', async ({ page }, info) => {
  await login(page);
  const response = await page.request.get('/admin');
  const csp = response.headers()['content-security-policy']!;
  for (const policy of [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
  ])
    expect(csp).toContain(policy);
  expect(csp).not.toMatch(/https?:|unsafe-inline|unsafe-eval/);
  const external: string[] = [];
  page.on('request', (r) => {
    if (new URL(r.url()).origin !== ORIGIN) external.push(r.url());
  });
  await page.reload();
  await expect(page.getByText('Test Admin', { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  expect(
    await page.evaluate(() => document.fonts.check('15px "Atkinson Hyperlegible Next Variable"')),
  ).toBe(true);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await info.attach(`shell-${colorScheme}`, {
      body: await page.screenshot({ fullPage: true }),
      contentType: 'image/png',
    });
  }
  expect(external).toEqual([]);
});
test('the marker in the menu stays on its place when the window gets another height', async ({
  page,
}) => {
  await login(page);
  await menu(page, 'Personvern');
  const apart = () =>
    page.evaluate(() => {
      const mark = document.querySelector('.nav-tommel')!.getBoundingClientRect();
      const here = document.querySelector('.nav a[aria-current="page"]')!.getBoundingClientRect();
      return Math.round(Math.abs(mark.top - here.top) + Math.abs(mark.height - here.height));
    });
  for (const height of [900, 760, 1200]) {
    await page.setViewportSize({ width: 1280, height });
    await expect.poll(apart).toBe(0);
  }
});
test('403 from an API uses the Nynorsk denial view', async ({ page }) => {
  await login(page);
  await page.route('**/auth/me', (route) =>
    route.fulfill({ status: 403, contentType: 'application/json', body: '{"message":"denied"}' }),
  );
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Du har ikkje tilgang', exact: true }),
  ).toBeVisible();
});
