// «Slett heile skjemaet» (11.11): a survey nobody uses goes whole, published version too, after a hold.
// A short press first shows the hint; the hold after it must still complete (the button used to slide
// from under the pointer when the hint went away).
import { expect, test } from '@playwright/test';
import { login, menu, newSurvey, publish } from './support.js';

test('a published survey nobody uses is deleted whole, also after a short press', async ({
  page,
}) => {
  const v = await newSurvey(page);
  expect((await publish(page, v.id)).status()).toBe(201);
  const name = `Skal slettast ${v.id.slice(0, 8)}`;
  const renamed = await page.request.put(`/api/admin/surveys/${v.template_id}/name`, {
    data: { name },
  });
  expect(renamed.status()).toBe(200);
  // Published and renamed past the page, so it is read anew.
  await page.goto('/admin/surveys');
  const card = page.locator('.bib-kortvegg').filter({ hasText: name });
  await card.getByRole('button', { name: `Slett ${name}`, exact: true }).click();
  const question = page.getByRole('group', { name: `Stadfest sletting for ${name}` });
  await expect(question).toContainText('den eine versjonen');
  const hold = question.getByRole('button', { name: 'Slett heile skjemaet' });
  await hold.click();
  await expect(question.getByRole('status')).toContainText('Hald inne knappen');
  await expect(question).toBeVisible();
  await hold.hover();
  await page.mouse.down();
  await expect(page.getByText(`«${name}» er sletta.`)).toBeVisible();
  await page.mouse.up();
  await expect(card).toHaveCount(0);
  const left = (await (await page.request.get('/api/admin/surveys')).json()) as { id: string }[];
  expect(left.some((s) => s.id === v.template_id)).toBe(false);
});

test('a survey used in a round has no way to be deleted', async ({ page }) => {
  await login(page);
  await menu(page, 'Skjema og lister');
  const used = page
    .locator('.bib-kortvegg')
    .filter({ hasText: /Brukt i \d+ rund/ })
    .filter({ hasNotText: 'Utkast' });
  await expect(used.first()).toBeVisible();
  await expect(used.first().getByRole('button', { name: /^Slett / })).toHaveCount(0);
});
