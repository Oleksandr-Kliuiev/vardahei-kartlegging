// Check the shared visual shell against server-rendered fixtures, with and without motion.
import { expect, test, type Page } from '@playwright/test';
import { login, menu, profil, state } from './support.js';

async function fits(page: Page, width: number) {
  await page.setViewportSize({ width, height: 882 });
  await expect
    .configure({ soft: true })
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
      message: `${new URL(page.url()).pathname} must fit a ${width}px viewport`,
      timeout: 2200,
    })
    .toBe(width);
}

test('section titles, tools and the client workspace fit desktop and narrow phones', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await login(page);
  const s = await state(page);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const sections = [
    'surveys',
    'surveys/guidar',
    'surveys/sjekklister',
    'surveys/funn',
    'surveys/papirkorg',
    'rounds',
    'clients',
    'seminars',
    'samtalar/oversikt',
    'personvern',
    'personvern/sletting',
    'personvern/kontaktar',
    'personvern/logg',
    'settings',
  ];
  for (const path of sections) {
    await page.goto(`/admin/${path}`);
    await expect(page.locator('main h1')).toBeVisible();
    const ready: Record<string, string> = {
      surveys: '.bib-kort',
      'surveys/funn': '.regel-rad',
      rounds: '.rad-lenkje',
      clients: '.kundetabell-rad',
      settings: '#inn-tittel',
      'personvern/sletting': '.sletting-forhand',
      seminars: 'main .sem-kontaktar',
    };
    if (ready[path]) await expect(page.locator(ready[path]).first()).toBeVisible();
    for (const width of [1440, 390, 320]) {
      await fits(page, width);
      if (
        width !== 320 &&
        [
          'clients',
          'rounds',
          'surveys',
          'surveys/funn',
          'settings',
          'personvern',
          'surveys/sjekklister',
          'seminars',
        ].includes(path)
      )
        await page.screenshot({
          path: info.outputPath(`${path.replace('/', '-')}-${width}.png`),
          animations: 'disabled',
        });
    }
  }
  await fits(page, 1360);
  await page.goto(`/admin/clients/${s.kunde.client}`);
  const tabs = page.getByRole('navigation', { name: 'Kundesider' });
  for (const label of ['Status', 'Funn', 'Tiltaksplan', 'Til kunden']) {
    const tab = tabs.getByRole('link').filter({ hasText: label });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('main .kort').first()).toBeVisible();
    if (label === 'Funn' || label === 'Til kunden') {
      await page.reload();
      await expect(tab).toHaveAttribute('aria-current', 'page');
      await expect(page.getByRole('region', { name: label, exact: true })).toBeVisible();
    }
    await fits(page, 390);
    const actions = page.getByRole('button', { name: 'Meir om kunden' });
    const remove = page.getByRole('button', { name: 'Slett kunden', exact: true });
    await expect(remove).toHaveCount(0);
    if (label === 'Status') {
      await actions.click();
      await expect(remove).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(remove).toHaveCount(0);
    }
    await expect(tab).toBeInViewport({ ratio: 0.95 });
    await page.screenshot({
      path: info.outputPath(`client-${label}-390.png`),
      animations: 'disabled',
    });
    await fits(page, 320);
    // One line that scrolls: the page one is on is in view.
    await expect(tab).toBeInViewport({ ratio: 0.95 });
    await fits(page, 1360);
    await page.screenshot({ path: info.outputPath(`client-${label}.png`), animations: 'disabled' });
  }
  // The page of a source stands under «Funn», with the way back.
  for (const source of ['samtalar', 'teknisk', 'dokument']) {
    await page.goto(`/admin/clients/${s.kunde.client}/${source}`);
    await expect(tabs.getByRole('link', { name: /^Funn/ })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('main .kort').first()).toBeVisible();
    await fits(page, 390);
    await fits(page, 1360);
  }
  await page.locator('.rom-tilbake').filter({ hasText: 'Funn' }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/clients/${s.kunde.client}/funn$`));
  expect(errors).toEqual([]);
});

test('display preferences stay in sync with «Min profil», including reload and replay', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
  await login(page);
  await menu(page, 'Innstillingar');
  await profil(page);
  const top = page.getByRole('group', { name: 'Tema', exact: true });
  const colours = page.getByRole('group', { name: 'Fargetema' });
  const motion = page.getByRole('group', { name: 'Fart på rørsla' });
  const replay = page.getByRole('button', { name: 'Spel av på nytt' });
  await colours.getByRole('button', { name: 'Mørk' }).click();
  await profil(page);
  await expect(top.getByRole('button', { name: 'Mørk' })).toHaveAttribute('aria-pressed', 'true');
  await motion.getByRole('button', { name: 'Sakte film (4×)' }).click();
  const toolbar = page.getByRole('combobox', { name: 'Rørsle', exact: true });
  await profil(page);
  await expect(toolbar).toHaveValue('slow');
  await replay.click();
  await expect(page.locator('.inn-spor i')).toHaveCSS('animation-duration', '3.6s');
  await profil(page);
  await toolbar.selectOption('reduced');
  await expect(replay).toBeDisabled();
  await expect(motion.getByRole('button', { name: 'Utan rørsle' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.reload();
  await expect(replay).toBeDisabled();
  await expect(colours.getByRole('button', { name: 'Mørk' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.screenshot({ path: info.outputPath('tema.png') });
  await profil(page);
  await top.getByRole('button', { name: 'Lys' }).click();
  await expect(colours.getByRole('button', { name: 'Lys' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await motion.getByRole('button', { name: 'Som systemet' }).click();
  await expect(replay).toBeEnabled();
});

test('survey filters, safe preview, finding search and conversation guide shortcut', async ({
  page,
}) => {
  await login(page);
  await menu(page, 'Skjema og lister');
  const filters = page.getByRole('group', { name: 'Skjemastatus' });
  await filters.getByRole('button', { name: /Publiserte/ }).click();
  await expect(page.locator('.bib-kort').first()).toBeVisible();
  const preview = page.locator('.bib-prove').first();
  await expect(preview).toHaveAttribute('href', /^\/r\?preview=/);
  await expect(preview).toHaveAttribute('rel', 'noopener');
  await filters.getByRole('button', { name: /Med utkast/ }).click();
  await expect(page.locator('.bib-kort:not(.har-utkast)')).toHaveCount(0);
  await page.getByRole('link', { name: 'Funn og tiltak' }).click();
  const current = page.locator('.regel-rad[aria-current="true"]');
  await expect(current).toBeVisible();
  const text = await current.innerText();
  const search = page.getByRole('searchbox', { name: 'Finn regel' });
  await search.fill('Ingen regel med denne teksten');
  await expect(page.locator('.regel-rad')).toHaveCount(0);
  await expect(page.locator('#funn-redigering')).toBeVisible();
  await search.fill('');
  expect(await current.innerText()).toBe(text);
  await menu(page, 'Rundar');
  await page.getByRole('button', { name: 'Samtalar', exact: true }).click();
  await page.getByRole('link', { name: 'Lag ein samtaleguide' }).click();
  await expect(page.getByRole('radio', { name: /Samtale med nøkkelpersonar/ })).toBeChecked();
});
