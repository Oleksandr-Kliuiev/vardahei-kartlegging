import { expect, test } from '@playwright/test';
import { toScale } from './support.js';

test('scale needs every row and displays low/high labels and free text', async ({ page }) => {
  await toScale(page);
  await page.locator('[data-row="a"] button').filter({ hasText: /^1$/ }).click();
  await expect(page.locator('#vidare')).toBeDisabled();
  await expect(page.locator('.skala-endar').first()).toContainText('Låg');
  await expect(page.locator('.skala-endar').first()).toContainText('Høg');
  await page.locator('#fri-Q4').fill('Syntetisk tekst');
  await page.locator('[data-row="b"] button').filter({ hasText: /^5$/ }).click();
  await expect(page.locator('#vidare')).toBeEnabled();
});
for (const n of [0, 10])
  test(`NPS accepts ${n}`, async ({ page }) => {
    await toScale(page);
    await page.locator('#hopp').click();
    await page
      .locator('.skala-knappar button')
      .filter({ hasText: new RegExp(`^${n}$`) })
      .click();
    await expect(page.locator('#vidare')).toBeEnabled();
    await expect(page.locator('.skala-knappar button[aria-checked="true"]')).toHaveText(String(n));
  });

test('one Tab stop per scale row, arrow keys explore without choosing', async ({ page }) => {
  await toScale(page);
  const row = page.locator('[data-row="a"] [role="radio"]');
  await row.first().focus();
  await page.keyboard.press('End');
  await expect(row.last()).toBeFocused();
  await expect(row.last()).toHaveAttribute('aria-checked', 'false');
  await expect(row.last()).toHaveAttribute('tabindex', '0');
  await expect(row.first()).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('Enter');
  await expect(row.last()).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-row="b"] [role="radio"]').first()).toBeFocused();
  await expect(page.locator('#vidare')).toBeDisabled();
});
