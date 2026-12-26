// 2.35 end to end: the work is done from the line on «I dag» — two reminders one after the other, a report read,
// printed and marked as sent, a deadline moved — with the way back; and «Kundar» says who needs somebody.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { login, menu, state } from './support.js';

/** A local calendar date `n` days from today. */
function inDays(n: number) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const line = (page: Page, text: string | RegExp) => page.locator('.ting').filter({ hasText: text });

test('reminders one after the other, with «Angre» in the panel; the clients in the order they need somebody', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await login(page);
  const f = await state(page);
  const name = `${f.mark}-paminning-${randomUUID().slice(0, 6)}`;
  const made = await page.request.post('/api/admin/rounds/launch', {
    data: {
      name,
      template_version_id: f.version,
      open: true,
      clients: [f.client, f.other_client].map((id) => ({ client_id: id, deadline: inDays(3) })),
    },
  });
  expect(made.status()).toBe(201);
  const { round_client_ids } = (await made.json()) as { round_client_ids: string[] };
  for (const rc of round_client_ids)
    expect(
      (
        await page.request.put(`/api/admin/round-clients/${rc}/sent`, {
          data: { kind: 'invitation', sent: true },
        })
      ).ok(),
    ).toBe(true);
  await page.reload();
  const mine = line(page, `svar i «${name}»`);
  await expect(mine).toHaveCount(2);
  const count = page.getByRole('navigation', { name: 'Hovudmeny' }).locator('.nav-tal');
  await expect(count).toBeVisible();

  await mine.filter({ hasText: 'Syntetisk admin kunde' }).getByRole('button').click();
  const panel = page.getByRole('dialog');
  await expect(panel.getByRole('heading')).toHaveText('Påminning til Syntetisk admin kunde');
  await panel.getByLabel('Tekst').fill('Hei! Hugs undersøkinga.');
  await panel.getByRole('button', { name: 'Kopier teksten' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Hei! Hugs undersøkinga.');
  // A double press copies and no more, so the robot takes the time a person does.
  await page.waitForTimeout(500);
  await panel.getByRole('button', { name: /^Merk som sendt/ }).click();
  // On to another reminder that waits; what was done is said here, and can be undone here.
  await expect(panel.getByRole('status').first()).toContainText('Syntetisk admin kunde er merkt');
  await expect(panel.getByRole('heading')).not.toHaveText('Påminning til Syntetisk admin kunde');
  await panel.getByRole('button', { name: 'Angre' }).click();
  await expect(panel.getByRole('heading')).toHaveText('Påminning til Syntetisk admin kunde');
  await panel.getByRole('button', { name: 'Alt sendt' }).click();
  await expect(panel.getByRole('heading')).not.toHaveText('Påminning til Syntetisk admin kunde');
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(mine).toHaveCount(1);
  await expect(mine).toContainText('Syntetisk andre kunde');

  // The client that waits stands among those that need somebody, and its row opens its page.
  await menu(page, 'Kundar');
  await page.getByRole('button', { name: /^Treng deg \d+$/ }).click();
  const row = page.getByRole('row').filter({ hasText: 'Syntetisk andre kunde' });
  await expect(row).toBeVisible();
  await row.click({ position: { x: 400, y: 20 } });
  await expect(
    page.getByRole('heading', { name: 'Syntetisk andre kunde', level: 1 }),
  ).toBeVisible();
  // The same thing waits on its page, with the same button.
  await expect(line(page, `svar i «${name}»`).getByRole('button')).toHaveText('Påminning');
});

test('a report is read before it is printed, printed alone, and marked as sent; «Angre» brings it back', async ({
  page,
}, info) => {
  await page.addInitScript(() => {
    window.print = () => {
      document.documentElement.dataset.printed = 'yes';
    };
  });
  await login(page);
  const f = (await state(page)).rounds.report!;
  const report = line(page, `Rapporten frå «${f.name}»`);
  await report.getByRole('button', { name: /^Les og send/ }).click();
  const panel = page.getByRole('dialog');
  const save = panel.getByRole('button', { name: 'Lagre som PDF' });
  await expect(panel.locator('.rapport-side').first()).toBeVisible();
  await expect(save).toBeDisabled();
  await expect(panel.getByRole('button', { name: /^Merk som sendt/ })).toHaveCount(0);
  const text = await panel.innerText();
  for (const secret of ['ZZRAP', 'ZZTEST', 'ZZLEIARTEKST']) expect(text).not.toContain(secret);
  await panel.getByRole('checkbox', { name: 'Eg har lese gjennom rapporten' }).check();
  await save.click();
  await expect(page.locator('html')).toHaveAttribute('data-printed', 'yes');
  await page.emulateMedia({ media: 'print' });
  const pdf = await page.pdf({ format: 'A4', path: info.outputPath('rapport.pdf') });
  const printed = execFileSync('pdftotext', ['-', '-'], { input: pdf, encoding: 'utf8' });
  expect(printed).toContain(f.name);
  expect(printed).not.toMatch(/Ventar på deg|Eg har lese gjennom|Merk som sendt|Opne rundar/);
  await page.emulateMedia({ media: 'screen' });
  await panel.getByRole('button', { name: /^Merk som sendt/ }).click();
  await expect(report).toHaveCount(0);
  // Another round may wait: the panel goes on only within the same round.
  await expect(panel).toBeHidden();
  await page.getByRole('button', { name: 'Angre' }).click();
  await expect(report).toBeVisible();
});

test('a deadline that is over is moved from the line, and a wrong day is refused in the panel', async ({
  page,
}) => {
  await login(page);
  const f = await state(page);
  const name = `${f.mark}-ute-${randomUUID().slice(0, 6)}`;
  const made = await page.request.post('/api/admin/rounds/launch', {
    data: {
      name,
      template_version_id: f.version,
      open: true,
      clients: [{ client_id: f.client, deadline: inDays(5) }],
    },
  });
  const { round_client_ids } = (await made.json()) as { round_client_ids: string[] };
  const past = await page.request.patch(
    `/api/admin/round-clients/${round_client_ids[0]}/deadline`,
    { data: { deadline: inDays(-2) } },
  );
  expect(past.ok()).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  const late = line(page, `svar i «${name}»`);
  await late.getByRole('button', { name: /^Steng eller flytt/ }).click();
  const panel = page.getByRole('dialog');
  await panel.getByRole('radio', { name: /^Vel ein annan dag/ }).check();
  await panel.getByRole('button', { name: 'Flytt fristen' }).click();
  await expect(panel.getByText('Vel i dag eller seinare.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await panel.getByLabel('Ny frist').fill(inDays(20));
  await panel.getByRole('button', { name: 'Flytt fristen' }).click();
  await expect(panel).toBeHidden();
  await expect(page.locator('.toast')).toContainText('Ny frist for Syntetisk admin kunde');
  // Nothing is late any more; nobody has answered, so the invitation is what is left.
  await expect(line(page, `«${name}»`)).toContainText('Invitasjonen er ikkje merkt som send');
});

test('«Kva som kjem» opened by its address: what is planned by month, and planning for several clients', async ({
  page,
}) => {
  await login(page);
  const f = await state(page);
  await page.goto('/admin?vis=kjem');
  await page.getByRole('button', { name: 'Planlegg for fleire kundar' }).click();
  const dialog = page.getByRole('dialog');
  // The form has its own looks here too, where no other page has brought them.
  await expect(dialog.locator('.op-felt').first()).toHaveCSS('display', 'grid');
  for (const client of ['Syntetisk admin kunde', 'Syntetisk andre kunde'])
    await dialog.getByRole('checkbox', { name: client, exact: true }).first().check();
  await dialog.getByLabel('Namn: Noko anna').fill(`Kurs ${f.mark}`);
  await dialog.getByLabel(`Neste dag: Kurs ${f.mark}`).fill(inDays(40));
  await dialog.getByRole('button', { name: 'Legg til' }).click();
  await expect(dialog).toBeHidden();
  await expect(line(page, `Kurs ${f.mark}`)).toHaveCount(2);
  await page.reload();
  await expect(line(page, `Kurs ${f.mark}`)).toHaveCount(2);
  await page.getByRole('button', { name: /^Ventar på deg/ }).click();
  await expect(page).toHaveURL(/\/admin$/);
});
