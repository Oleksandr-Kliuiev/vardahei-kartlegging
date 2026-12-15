import { devices, expect, test, type Page } from '@playwright/test';
import { fit, type CameraMode } from '../src/landscape/geometry.js';
import { rendererSurvey } from './support.js';

test.use({ ...devices['iPhone 14'], browserName: 'webkit' });

async function rotate(page: Page, mode: CameraMode) {
  const box = page.locator('#landskap');
  await expect(box).toHaveAttribute('data-kamera', mode);
  for (const [width, height] of [
    [844, 390],
    [390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(async () => {
        const size = await box.evaluate((el) => ({
          w: el.clientWidth,
          h: el.clientHeight,
          room: el.querySelector<HTMLElement>('.rom')!.offsetHeight || Infinity,
          overflow: document.documentElement.scrollWidth > window.innerWidth,
        }));
        const expected = Math.min(mode === 'sti' ? size.room : Infinity, fit(mode, size.w).h);
        return !size.overflow && size.w === width && Math.abs(size.h - expected) < 1;
      })
      .toBe(true);
  }
}

test('links without a code show the invalid link screen without sending empty credentials', async ({
  page,
}) => {
  const paths: string[] = [];
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/api/')) paths.push(path);
  });
  for (const path of ['/r/', '/s/', '/r/?c=', '/s/?c=%20']) {
    await page.goto(path);
    await expect(page.locator('h1')).toHaveText('Denne lenkja verkar ikkje');
  }
  expect(paths).toEqual([]);
});

test('WebKit resizes the landscape without observer errors or losing the question', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/r/');
  await expect(page.locator('h1')).toHaveText('Denne lenkja verkar ikkje');
  await rotate(page, 'tilstand');
  await rendererSurvey(page);
  await rotate(page, 'sti');
  await expect(page.locator('#sp-Q1')).toBeVisible();
  await page.locator('.opt[data-id="a"]').click();
  await expect(page.locator('#sp-Q2')).toBeVisible();
  expect(errors).toEqual([]);
});
