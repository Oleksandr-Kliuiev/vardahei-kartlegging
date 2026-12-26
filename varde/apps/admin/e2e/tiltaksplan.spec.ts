// The way from a technical report to a followed-up plan (2.30–2.32), as Vardahei walks it: what is planned for the
// client is chosen, the report goes into the bank, its findings are read into a review, a list of points is
// written and answered, the review is done, its
// findings go into the client report and its advice into the plan, a measure is done and a risk accepted, and
// the sheet for the client is printed without anything internal. All content is synthetic.
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { word } from '../../api/test/insight/document-files.js';
import { login, menu } from './support.js';

const p = (s: string) => `<w:p><w:r><w:t>${s}</w:t></w:r></w:p>`;
const ROWS = [
  ['#', 'Prioritet', 'Funn', 'Tilråding'],
  ['1', 'Høg', 'Eitt flatt nett: PC-ar, låsar og TV ligg saman.', 'Del nettet i VLAN.'],
  ['2', 'Middels', 'To PC-ar manglar overvaking.', 'Rull ut overvaking på alle PC-ar.'],
  ['3', 'Låg', 'SNMP «public» på skrivaren.', 'Byt namnet på fellesskapet.'],
];
const report = () =>
  word(
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${p('1. Samandrag')}${p('Kontoret har eitt flatt nett bak ein brannmur frå leverandøren.')}${p('8. Funn og tilrådingar')}<w:tbl>${ROWS.map((r) => `<w:tr>${r.map((c) => `<w:tc>${p(c)}</w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>${p('Kva som er i orden: gjestenettet er skilt frå kontornettet.')}${p('9. Ikkje kontrollert og opne spørsmål')}${p('Oppsettet av brannmuren.')}</w:body></w:document>`,
  );

test('from a technical report to a plan the client can hold on to', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.printed = 'yes';
    };
  });
  await login(page);
  const name = 'Fjordhuset ' + randomUUID().slice(0, 8);
  const made = await page.request.post('/api/admin/clients', { data: { name } });
  const { id } = (await made.json()) as { id: string };
  const sent = await page.request.post(`/api/admin/clients/${id}/documents`, {
    headers: { 'content-type': 'application/vnd.varde.document' },
    data: Buffer.concat([Buffer.from('{"name":"Synfaring.docx"}\n'), await report()]),
  });
  expect(sent.status()).toBe(201);

  await page.goto(`/admin/clients/${id}`);
  // Nothing is planned, and nothing is missing. A survey twice a year is all this client gets by plan.
  const setup = page.getByRole('region', { name: 'Planlagt og gjort' });
  await expect(setup).toContainText('Ingenting er planlagt');
  await setup.getByRole('button', { name: 'Planlegg noko' }).click();
  const add = page.getByRole('dialog', { name: 'Legg til i opplegget' });
  await add.getByRole('checkbox', { name: 'Undersøking' }).check();
  await add.getByLabel('Neste dag: Undersøking blant tilsette').fill('2026-12-01');
  await add.getByLabel('Namn: Noko anna').fill('Øving på dataangrep');
  await add.getByRole('button', { name: 'Legg til' }).click();
  await expect(add).toBeHidden();
  // Two things planned, and nothing done yet under «I dag».
  await expect(setup.getByRole('button', { name: /^Endre: / })).toHaveCount(2);
  await expect(setup).toContainText('Ingenting er gjort for denne kunden enno.');
  await setup.getByRole('button', { name: 'Merk som gjort: Øving på dataangrep' }).click();
  await expect(setup.getByRole('listitem').filter({ hasText: 'Øving' })).toContainText('Gjort');
  // It is time: the round is filled in with the client and a name.
  await setup.getByRole('link', { name: 'Start runde' }).click();
  await expect(page.getByLabel('Namn på den nye runden')).toHaveValue(
    /^Undersøking blant tilsette, /,
  );
  await expect(page.getByRole('checkbox', { name })).toBeChecked();
  await page.goto(`/admin/clients/${id}/teknisk`);

  // The report is read into a draft; Varde says how much, and a human goes on from there.
  await page.getByRole('button', { name: 'Ny gjennomgang' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ny teknisk gjennomgang' });
  await dialog.getByLabel('Dato for gjennomgangen').fill('2026-12-15');
  await dialog
    .getByLabel('Hent funna frå ein Word-rapport')
    .selectOption({ label: 'Synfaring.docx' });
  await expect(dialog.getByLabel('Namn')).toHaveValue('Synfaring');
  await dialog.getByRole('button', { name: 'Les rapporten' }).click();
  await expect(page.getByText('Henta 3 funn frå rapporten.')).toBeVisible();
  const funn = page.getByRole('region', { name: 'Funn (3)' });
  await expect(funn.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByLabel('Dette er i orden')).toHaveValue(/gjestenettet er skilt/);

  // No list was chosen: one is written for this client, and kept for the next.
  await page.getByRole('button', { name: 'Lag ei liste' }).click();
  await page
    .getByLabel('Punkt, eitt per linje')
    .fill(
      '# Nettverk\nGjestenettet er skilt frå kontoret\nAlle einingar er kjende\n# Kjøkken\nKassa har eige nett',
    );
  await page.getByLabel('Lagre òg som sjekkliste (valfritt)').fill(`Hotell ${name}`);
  await page.getByRole('button', { name: 'Lagre lista' }).click();
  const point = (text: string) => page.getByRole('group', { name: text });
  await point('Gjestenettet er skilt frå kontoret')
    .getByRole('button', { name: 'I orden' })
    .click();
  await point('Alle einingar er kjende').getByRole('button', { name: 'Avvik' }).click();
  await expect(page.getByText('2 av 3 vurderte')).toBeVisible();
  // Reworded in the middle of the work: Varde asks whether the answer still holds.
  await page.getByRole('button', { name: 'Endre lista' }).click();
  await page
    .getByLabel('Punkt, eitt per linje')
    .fill('# Nettverk\nGjestenettet er skilt frå kontoret og kassa\nAlle einingar er kjende');
  await page.getByRole('button', { name: 'Lagre lista' }).click();
  await expect(page.getByText('1 av 2 vurderte')).toBeVisible();
  await page.getByRole('button', { name: /^Behald svaret for/ }).click();
  await expect(page.getByText('2 av 2 vurderte')).toBeVisible();

  await page.getByRole('button', { name: 'Merk som ferdig' }).click();
  await expect(page.getByRole('button', { name: 'Opne att' })).toBeVisible();
  // What was pressed just before is in the review that is done.
  await page.reload();
  await expect(page.getByText('2 av 2 vurderte')).toBeVisible();
  // The findings go on from the one list: read once, into the report and the plan.
  await page.getByRole('link', { name: 'Ta funna vidare' }).click();
  const list = page.getByRole('region', { name: 'Funn', exact: true });
  await expect(list.locator('.funn-rad')).toHaveCount(3);
  for (const box of await list.getByRole('checkbox').all()) await box.check();
  await list.getByRole('button', { name: 'Til rapport og plan' }).click();
  await page.getByRole('button', { name: 'Legg til 3 i rapport og plan' }).click();
  await page.getByRole('button', { name: 'Sjå planen' }).click();
  await expect(page.getByRole('region', { name: 'Tiltak (3)' })).toBeVisible();

  // Own words that stay with us, a measure that is done, a risk that is accepted.
  await page.getByRole('button', { name: 'Endre: Del nettet i VLAN' }).click();
  const edit = page.getByRole('dialog', { name: 'Endre tiltaket' });
  await edit.getByLabel('Til oss').fill('Internt: ring leverandøren.');
  await edit.getByLabel('Person').fill('Kari');
  await edit.getByRole('button', { name: 'Lagre' }).click();
  await expect(edit).toBeHidden();
  await page.getByLabel('Status: Del nettet i VLAN').selectOption('done');
  const done = page.getByRole('dialog', { name: 'Del nettet i VLAN' });
  await done.getByLabel(/Kva vart gjort/).fill('Tre soner er sette opp og testa.');
  await done.getByRole('button', { name: 'Lagre' }).click();
  await expect(done).toBeHidden();
  await page.getByLabel('Status: Byt namnet på fellesskapet').selectOption('accepted');
  const risk = page.getByRole('dialog', { name: 'Byt namnet på fellesskapet' });
  await risk.getByRole('button', { name: 'Lagre' }).click();
  await expect(risk.getByRole('alert')).toContainText('Skriv kvifor');
  await risk.getByLabel(/Kvifor er risikoen/).fill('Skrivaren skal bytast i vår.');
  await risk.getByRole('button', { name: 'Lagre' }).click();
  await expect(risk).toBeHidden();
  await expect(page.getByRole('progressbar', { name: 'Gjennomførte tiltak' })).toHaveAttribute(
    'aria-valuenow',
    '33',
  );
  const deal = page.getByRole('region', { name: 'Avtalen med kunden' });
  await expect(deal).toContainText('Ikkje avtalt enno');
  await deal.getByRole('heading', { name: 'Avtalen med kunden' }).click();
  await deal.getByLabel('Avtalt med').fill('dagleg leiar');
  await deal.getByLabel('Avtalt dato').fill('2026-12-20');
  await deal.getByLabel('Neste statusmøte').fill('2026-12-21');
  await deal.getByRole('button', { name: 'Lagre' }).click();
  await expect(page.getByText('Avtalen er lagra.')).toBeVisible();
  await expect(deal.getByRole('button', { name: 'Lagre' })).toBeDisabled();
  // Said without opening it.
  await expect(deal).toContainText(
    /Avtalt med dagleg leiar 20\. des\..* · Neste statusmøte 21\. des\./,
  );

  await page.getByRole('link', { name: 'Ark til kunden' }).click();
  const sheet = page.getByRole('article', { name: `Tiltaksplan for ${name}` });
  await expect(sheet).toContainText('Planen vart avtalt med dagleg leiar 20. desember 2026.');
  await expect(sheet).toContainText('Skrivaren skal bytast i vår.');
  await expect(sheet).not.toContainText('Internt');
  await page.getByRole('button', { name: 'Lagre som PDF' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-printed', 'yes');
  await page.emulateMedia({ media: 'print' });
  await expect(sheet).toBeVisible();
  // The paper is the sheet: the edge of the screen's sheet came along once, by the order of two files.
  await expect(sheet).toHaveCSS('box-shadow', 'none');
  await expect(sheet).toHaveCSS('padding-left', '0px');
  await expect(page.getByRole('navigation', { name: 'Kundesider' })).toBeHidden();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  // The same facts everywhere: what was done without being planned, every client's plans, and «I dag».
  await page.goto(`/admin/clients/${id}`);
  await expect(setup).toContainText('Teknisk gjennomgang · 15. des.');
  await page.goto('/admin/tiltak');
  await expect(page).toHaveURL(/\/admin\?vis=kjem$/);
  await expect(page.getByRole('link', { name: new RegExp(`${name} · Statusmøte`) })).toBeVisible();
  await menu(page, 'I dag');
  await expect(page.getByText(new RegExp(`${name} · Statusmøte`))).toBeVisible();

  // The list is there for the next client, and can be changed.
  await page.goto('/admin/settings/sjekklister');
  await expect(page).toHaveURL(/\/admin\/surveys\/sjekklister$/);
  await expect(page.getByRole('listitem').filter({ hasText: `Hotell ${name}` })).toContainText(
    '3 punkt',
  );

  // The items of the review are in the client report, approved with the words that were read.
  await page.goto(`/admin/clients/${id}/rapport`);
  await expect(page.getByRole('region', { name: 'Klar til sending' })).toContainText(
    'Ingen utkast ventar',
  );
  await expect(page.locator('.kr-ark').first()).toContainText('Dette kontrollerte vi');
  await expect(page.locator('.kr-ark').first()).toContainText('ein teknisk gjennomgang');
});
