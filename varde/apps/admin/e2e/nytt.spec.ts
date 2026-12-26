// «Nytt» (portal concept of 23.12) in a browser: from a client's page the form is for that client; without one the
// client is asked for; on a phone it stands in the bottom bar, and the menu behind «Meny» has every place.
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { login } from './support.js';

test('«Nytt» opens each form with the client filled in, on a wide screen and on a phone', async ({
  page,
}) => {
  await login(page);
  const name = 'Nyttkunde ' + randomUUID().slice(0, 8);
  const made = await page.request.post('/api/admin/clients', { data: { name } });
  const { id } = (await made.json()) as { id: string };
  await page.goto(`/admin/clients/${id}`);
  const open = () =>
    page.locator('main').getByRole('button', { name: 'Nytt', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Nytt' });
  for (const [choice, form] of [
    ['Teknisk gjennomgang', 'Ny teknisk gjennomgang'],
    ['Tiltak', 'Nytt tiltak'],
    ['Noko planlagt', 'Legg til i opplegget'],
  ] as const) {
    await open();
    await expect(panel).toContainText(`For ${name}.`);
    await panel.getByRole('link', { name: choice }).click();
    await expect(page.getByRole('dialog', { name: form })).toBeVisible();
    // The question is out of the address: a reload does not open the form again.
    await expect(page).not.toHaveURL(/ny=/);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await open();
  await panel.getByRole('link', { name: 'Undersøking' }).click();
  await expect(page.getByRole('checkbox', { name })).toBeChecked();

  // Escape gives the focus back; on a phone the button is under the thumb.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/admin');
  const thumb = page.getByRole('navigation', { name: 'Snarvegar' });
  await thumb.getByRole('button', { name: 'Nytt' }).click();
  await page.keyboard.press('Escape');
  await expect(thumb.getByRole('button', { name: 'Nytt' })).toBeFocused();
  await thumb.getByRole('button', { name: 'Nytt' }).click();
  await panel.getByRole('button', { name: 'Tiltak' }).click();
  const choose = page.getByRole('dialog', { name: 'Tiltak: vel kunde' });
  await choose.getByLabel('Finn kunde').fill(name);
  await choose.getByRole('link', { name }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/clients/${id}/tiltaksplan$`));
  await expect(page.getByRole('dialog', { name: 'Nytt tiltak' })).toBeVisible();
  await page.keyboard.press('Escape');
  await thumb.getByRole('button', { name: 'Opne menyen' }).click();
  await page
    .getByRole('navigation', { name: 'Hovudmeny' })
    .getByRole('link', { name: 'Seminar' })
    .click();
  await expect(page.getByRole('heading', { name: 'Seminar', level: 1 })).toBeVisible();
  await expect(page.locator('#sidemeny')).toBeHidden();
});
