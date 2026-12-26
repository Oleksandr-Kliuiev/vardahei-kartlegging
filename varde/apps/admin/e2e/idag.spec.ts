// «I dag» (2.17, 2.36): what waits links to where the work is done — a deadline within a week to the line of the
// client in its round — and «Hald fram» opens the survey on the question where work stopped.
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { clientRow, login, menu, newSurvey, state } from './support.js';

/** A local calendar date `n` days from today, as the deadline field writes it. */
function inDays(n: number) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

test('a deadline checks the invitation first, then offers the reminder after it was sent', async ({
  page,
}) => {
  await login(page);
  const f = await state(page);
  const made = await page.request.post('/api/admin/rounds/launch', {
    data: {
      name: `${f.mark}-frist-${randomUUID()}`,
      template_version_id: f.version,
      open: true,
      clients: [{ client_id: f.client, deadline: inDays(2) }],
    },
  });
  expect(made.status()).toBe(201);
  const { id, round_client_ids } = (await made.json()) as {
    id: string;
    round_client_ids: string[];
  };
  const rc = round_client_ids[0]!;
  await page.reload();
  const line = page
    .locator('.ting')
    .filter({ has: page.locator(`a.ting-tekst[href="/admin/rounds/${id}/kundar?vald=${rc}"]`) });
  const original = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(line).toHaveCount(1);
  await expect(line).toContainText('Sjekk om invitasjonen er send');
  await line.locator('a.ting-tekst').click();
  // The line leads to the client in its round: marked, and not under the bar at the bottom.
  const row = clientRow(page, 'Syntetisk admin kunde');
  await expect(row).toHaveAttribute('data-vald', 'true');
  const box = (await row.boundingBox())!;
  const bar = (await page.locator('.botnlinje').boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
  await page.setViewportSize(original);
  await row.getByRole('button', { name: 'Invitasjon: Syntetisk admin kunde' }).click();
  const panel = page.getByRole('dialog', { name: 'Invitasjon til Syntetisk admin kunde' });
  await expect(panel.getByRole('textbox', { name: 'Tekst', exact: true })).toBeVisible();
  await panel.getByRole('button', { name: 'Alt sendt' }).click();
  await expect(panel).toBeHidden();
  await expect(row).toContainText(/Sendt \d+\. /);
  // The next thing on the same line is the reminder; and «I dag» says the same.
  await expect(row.getByRole('button', { name: 'Påminning: Syntetisk admin kunde' })).toBeVisible();
  await menu(page, 'I dag');
  await expect(line).toContainText(/Syntetisk admin kunde · Fristen er \S+dag \d+\. /);
  await expect(line).toContainText(/\d+ svar i «.+»\./);
  // An address from before 2.36 opens the text it asked for, over the same line.
  await page.goto(`/admin/rounds/${id}/utsending?kunde=${rc}`);
  const reminder = page.getByRole('dialog', { name: 'Påminning til Syntetisk admin kunde' });
  await expect(reminder.getByRole('textbox', { name: 'Tekst', exact: true })).toHaveValue(
    /^Hugs å svare på undersøkinga innan/,
  );
  await expect(page).toHaveURL(new RegExp(`/admin/rounds/${id}/kundar\\?vald=${rc}$`));
});

test('«Hald fram» opens the survey on the question where the work stopped', async ({ page }) => {
  const v = await newSurvey(page);
  await page.locator('.vk-sti [data-sel="R"]').click();
  await expect(page.locator('.vk-sti [data-sel="R"]')).toHaveAttribute('aria-current', 'true');
  await menu(page, 'I dag');
  const hald = page.getByRole('region', { name: 'Hald fram' });
  await expect(hald).toContainText('Du var på R');
  await hald.getByRole('link', { name: /^Hald fram: / }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/surveys/${v.id}$`));
  await expect(page.locator('.vk-sti [data-sel="R"]')).toHaveAttribute('aria-current', 'true');
});
