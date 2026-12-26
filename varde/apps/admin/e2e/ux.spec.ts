import { test, expect } from '@playwright/test';
import { clientRow, login, menu, newSurvey, startRound, state } from './support.js';

test('each create form can cancel navigation and preserve the input', async ({ page }) => {
  await login(page);
  const cases = [
    ['Seminar', 'Nytt seminar', 'Tema', 'Hald fram med seminaret'],
    ['Skjema og lister', 'Nytt skjema', 'Namn på skjemaet', 'Hald fram med skjemaet'],
    ['Kundar', 'Ny kunde', 'Kundenamn', 'Hald fram med kunden'],
    ['Kundar', 'Legg til fleire', 'Eitt namn per linje', 'Hald fram med kundelista'],
  ] as const;
  const dialogs: string[] = [];
  let leave = false;
  page.on('dialog', async (d) => {
    dialogs.push(d.type());
    if (leave) await d.accept();
    else await d.dismiss();
  });
  for (const [section, action, name, resume] of cases) {
    await menu(page, section);
    await page.getByRole('button', { name: action, exact: true }).click();
    const field = page.getByRole('textbox', { name, exact: true });
    await field.fill('Prøve på utkast');
    leave = false;
    await menu(page, 'I dag');
    await expect(field).toHaveValue('Prøve på utkast');
    leave = true;
    await menu(page, 'I dag');
    await expect(page.getByRole('heading', { name: /^I dag/, level: 1 })).toBeVisible();
    await menu(page, section);
    await page.reload();
    await page.getByRole('button', { name: resume, exact: true }).click();
    await expect(field).toHaveValue('Prøve på utkast');
    await expect(page.getByText(/Henta utkastet/)).toBeVisible();
    await page.getByRole('button', { name: 'Avbryt', exact: true }).click();
    await expect(page.getByRole('button', { name: action, exact: true })).toBeVisible();
  }
  expect(dialogs).toEqual(Array(12).fill('confirm'));
  // A round asks first which kind it is; the wizard that is filled in is then one press away.
  await startRound(page);
  const field = page.getByRole('textbox', { name: 'Namn på den nye runden', exact: true });
  await field.fill('Prøve på utkast');
  leave = true;
  await menu(page, 'I dag');
  await menu(page, 'Rundar');
  await page.getByRole('button', { name: 'Hald fram med runden', exact: true }).click();
  await expect(field).toHaveValue('Prøve på utkast');
  await page.getByRole('button', { name: 'Avbryt', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Ny runde', exact: true })).toBeVisible();
});

test('round tabs fit without sideways scrolling and all retain the chosen company', async ({
  page,
}, info) => {
  await login(page);
  const s = await state(page),
    f = s.rounds.dashboard!;
  await page.goto(`/admin/rounds/${f.id}/resultat?kunde=${f.rc}`);
  const selected = page.locator('#dashboard-client');
  await expect(selected).toHaveValue(s.client);
  const tabs = page.getByRole('navigation', { name: 'Runden', exact: true });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 844 });
    for (const name of ['Kundar', 'Resultat']) {
      const links = tabs.getByRole('link');
      await expect(links).toHaveCount(2);
      expect(await tabs.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      for (const link of await links.all()) {
        const box = (await link.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      await tabs.getByRole('link', { name, exact: true }).click();
      await expect(tabs.getByRole('link', { name, exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      );
    }
    await expect(selected).toHaveValue(s.client);
    await expect(page.locator('main .fold').first()).toBeVisible();
    await page.screenshot({ path: info.outputPath(`round-${width}.png`) });
  }
});

test('phone overlay keeps background controls inert and restores keyboard focus', async ({
  page,
}, info) => {
  await newSurvey(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const opener = page.locator('.vk-telefonknapp');
  await opener.click();
  const close = page.getByRole('button', { name: 'Lukk telefonen' });
  await expect(close).toBeFocused();
  await expect(page.locator('.vk-redigering-flate')).toHaveAttribute('inert', '');
  await page.screenshot({ path: info.outputPath('phone.png') });
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('.vk-telefon'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await expect(page.locator('.vk-redigering-flate')).not.toHaveAttribute('inert', '');
  await page.getByRole('button', { name: 'Omsetjing', exact: true }).click();
  const search = page.getByLabel('Finn tekst', { exact: true });
  await search.fill('xyz-0-treff');
  await expect(page.getByText('Ingen tekstar passar søket.')).toBeVisible();
  await search.clear();
  await expect(page.locator('.vk-oms-rad textarea').first()).toBeVisible();
});

test('filtering rules cannot silently change the editor target or save a sample', async ({
  page,
}) => {
  await login(page);
  await page.goto('/admin/surveys/funn');
  await page
    .locator('.regel-rad')
    .filter({ has: page.locator('.kjeldebrikke', { hasText: /^F12$/ }) })
    .click();
  await expect(page.locator('#funn-tittel')).toContainText('F12');
  const input = page.getByLabel('Funnet, nynorsk', { exact: true });
  await input.fill('Utkast til F12');
  await page.getByLabel('Finn regel').fill('F5');
  await expect(page.locator('.funn-sokvarsel')).toContainText('Du redigerer F12');
  await expect(page.locator('#funn-redigering')).toContainText('Døme med oppdikta tal');
  page.once('dialog', (d) => void d.dismiss());
  await page.locator('.regel-rad').first().click();
  await expect(input).toHaveValue('Utkast til F12');
  await page.getByLabel('Finn regel').fill('xyz-0-treff');
  await expect(page.locator('.funn-sokvarsel')).toContainText('Du redigerer F12');
});

test('back restores the list search and logo opens the task list', async ({ page }) => {
  await login(page);
  await menu(page, 'Kundar');
  const field = page.getByLabel('Finn kunde', { exact: true });
  await field.fill('Syntetisk');
  await page.locator('.kt-namn a').first().click();
  await expect(field).toHaveCount(0);
  await page.goBack();
  await expect(field).toHaveValue('Syntetisk');
  await page.locator('a.merke').click();
  await expect(page.getByRole('heading', { name: /^I dag/, level: 1 })).toBeVisible();
});

test('journal switches to the requested area and follows the next page', async ({ page }) => {
  await login(page);
  const requests: string[] = [];
  await page.route('**/api/admin/audit?*', (route) => {
    const query = new URL(route.request().url()).searchParams;
    const area = query.get('area'),
      more = query.has('before');
    if (area) requests.push(area + (more ? '+' : ''));
    const what = area === 'seminar' ? 'seminars.create' : 'clients.update';
    return route.fulfill({
      json: {
        items: [{ who: 'syntetisk', what, at: '2026-10-15T12:00:00Z', target: null }],
        next: more ? null : 'next',
      },
    });
  });
  await page.goto('/admin/personvern/logg');
  const list = page.locator('.logg li');
  await expect(list).toHaveCount(1);
  await page
    .getByRole('group', { name: 'Område' })
    .getByRole('button', { name: 'Seminar' })
    .click();
  const button = page.getByRole('button', { name: 'Vis fleire hendingar' });
  await button.click();
  await expect(list).toHaveCount(2);
  await expect(button).toHaveCount(0);
  expect(requests).toContain('seminar');
  expect(requests.at(-1)).toBe('seminar+');
});

test('the search combines a client and a report, and opens the catalogue and a new round', async ({
  page,
}) => {
  await login(page);
  await page.keyboard.press('Control+k');
  const search = page.getByRole('textbox', { name: 'Søk' });
  await search.fill('rapport syntetisk admin kunde');
  const match = page
    .getByRole('option', { name: /Samla kunderapport · Syntetisk admin kunde/ })
    .first();
  await expect(match).toBeVisible();
  await match.click();
  await expect(page).toHaveURL(/\/admin\/clients\/[0-9a-f-]+\/rapport$/);
  await page.keyboard.press('Control+k');
  await search.fill('tiltakskatalog');
  await page.keyboard.press('Enter');
  await expect(page.locator('#tiltakskatalog')).toBeFocused();
  await page.keyboard.press('Control+k');
  await search.fill('ny undersøking');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('textbox', { name: 'Namn på den nye runden' })).toBeVisible();
});

test('the keyboard stays in a dialog and in the search, and the skip link asks nothing', async ({
  page,
}) => {
  await login(page);
  const s = await state(page),
    f = s.rounds.dashboard!;
  const asked: string[] = [];
  page.on('dialog', async (d) => {
    asked.push(d.message());
    await d.accept();
  });
  await menu(page, 'Kundar');
  await page.getByRole('button', { name: 'Ny kunde', exact: true }).click();
  await page.getByLabel('Kundenamn', { exact: true }).fill('Halvskriven');
  await page.locator('.hopp').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#innhald')).toBeFocused();
  expect(asked).toEqual([]);
  await page.getByRole('button', { name: 'Avbryt', exact: true }).click();

  await page.keyboard.press('Control+k');
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown');
  const chosen = page.locator('.palett-liste [aria-selected=true]');
  await expect(chosen).toBeInViewport({ ratio: 1 });
  // A long name of a round is cut at the edge, and does not push the lines out of the box.
  expect(
    await page.locator('.palett-liste').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBe(0);
  // Measured when the box has opened: until then its animation scales the box, and the measures with it.
  await page
    .locator('.palett')
    .evaluate((box) => Promise.all(box.getAnimations().map((a) => a.finished)));
  expect(
    await chosen.evaluate((el) => {
      const list = el.parentElement!.getBoundingClientRect(),
        row = el.getBoundingClientRect();
      return row.top >= list.top && row.bottom <= list.bottom;
    }),
  ).toBe(true);
  await page.locator('.palett-bakgrunn').click({ position: { x: 5, y: 5 } });
  await expect(page.locator('.palett')).toHaveCount(0);

  await page.goto(`/admin/rounds/${f.id}/kundar?vald=${f.rc}`);
  await expect(clientRow(page, 'Syntetisk admin kunde').first()).toBeVisible();
  const close = page.getByRole('button', { name: 'Avslutt runden', exact: true });
  await close.click();
  const dialog = page.getByRole('dialog');
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab');
    // The browser's own controls come between the last and the first button; nothing on the page does.
    const outside = await page.evaluate(() => {
      const el = document.activeElement;
      return el !== document.body && !el?.closest('[role=dialog]');
    });
    expect(outside).toBe(false);
  }
  await dialog.getByRole('button', { name: 'Avbryt' }).click();
  await expect(close).toBeFocused();
});
