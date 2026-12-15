import { expect, test } from '@playwright/test';
import { rendererSurvey } from './support.js';
import { draftAt } from './submission-support.js';

const hikerY = async (page: import('@playwright/test').Page) =>
  Number(
    (await page.locator('#landskap .gaar').getAttribute('transform'))?.match(
      /translate\([\d.]+,([\d.]+)\)/,
    )?.[1],
  );

test('hiker walks up the trail when a question is answered', async ({ page }) => {
  await rendererSurvey(page);
  await page.waitForTimeout(1200);
  const before = await hikerY(page);
  await page.locator('.opt[data-id="a"]').click();
  await expect(page.locator('#sp-Q2')).toBeVisible();
  await expect.poll(() => hikerY(page)).toBeLessThan(before);
  await expect(page.locator('#landskap .boble')).toContainText('2');
});
test('camp appears only after both requested parts are acknowledged', async ({ page }) => {
  let fail = true;
  await page.route('**/api/runner/submissions', async (route) => {
    const body = route.request().postDataJSON() as { part: string };
    if (body.part === 'leader' && fail) await route.fulfill({ status: 503, json: {} });
    else await route.fulfill({ response: await route.fetch() });
  });
  await draftAt(page, 'nn', { K0: 'ZZTEST', K1: 'leiar' }, 'review');
  await expect(page.locator('.telt, .baal')).toHaveCount(0);
  await page.locator('#send').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.telt, .baal')).toHaveCount(0);
  fail = false;
  await page.locator('#send').click();
  await expect(page.locator('.slutt')).toBeVisible();
  await expect(page.locator('.telt')).toHaveCount(1);
  await expect(page.locator('.baal')).toHaveCount(1);
  await expect(page.locator('#landskap .boble')).toHaveText('Du er på toppen');
  await expect(page.locator('#landskap')).toHaveAttribute('data-kamera', 'topp');
});
test('reduced motion: nothing moves in the landscape and the camp stands at once', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await draftAt(page, 'nn', { K0: 'ZZTEST', K1: 'kontor' }, 'review');
  await page.locator('#send').click();
  await expect(page.locator('.slutt')).toBeVisible();
  const styles = await page.locator('#landskap *').evaluateAll((nodes) =>
    nodes.map((node) => {
      const s = getComputedStyle(node);
      return { animation: s.animationName, duration: s.transitionDuration };
    }),
  );
  expect(styles.length).toBeGreaterThan(50);
  for (const s of styles) {
    expect(s.animation).toBe('none');
    expect(s.duration).toBe('0s');
  }
  await expect(page.locator('.telt')).toHaveCSS('opacity', '1');
  await expect(page.locator('.vinkearm')).toHaveCSS('opacity', '0');
});

test('theme and motion can change without losing the current step, including on a phone', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  await rendererSurvey(page);
  const step = page.locator('[data-question-id]');
  const id = await step.getAttribute('data-question-id');
  await expect(page.locator('#landskap .fjord .sail')).toBeVisible();
  await expect(page.locator('.sp-steg i')).toBeVisible();
  await page.getByRole('button', { name: 'Slå av rørsle' }).click();
  await expect(page.locator('#landskap .birds')).toHaveCSS('animation-name', 'none');
  await page.getByRole('button', { name: 'Mørkt tema' }).click();
  await expect(page.locator('#landskap .lunar')).toHaveCSS('opacity', '1');
  await expect(step).toHaveAttribute('data-question-id', id!);
  await page.screenshot({ animations: 'disabled', path: info.outputPath('survey-dark.png') });
  await page.getByRole('button', { name: 'Lyst tema' }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator('#landskap .lunar')).toHaveCSS('opacity', '0');
  await page.screenshot({ animations: 'disabled', path: info.outputPath('survey-light.png') });
  await page.setViewportSize({ width: 320, height: 680 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole('button', { name: 'Slå på rørsle' }).click();
  await expect(page.locator('#landskap .birds')).toHaveCSS('animation-name', 'fjord-fuglar');
});

test('in a low window the landscape still fills its width, with the number over the hiker', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await rendererSurvey(page);
  // A laptop of 1366 × 768 and one of 1536 × 864 with the browser's own bars, a small phone, a phone held sideways.
  for (const [width, height] of [
    [1366, 650],
    [1536, 730],
    [375, 553],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect
      .poll(() =>
        page.evaluate(() => {
          const box = document.querySelector('#landskap')!.getBoundingClientRect();
          const [, , w, h] = document
            .querySelector('#landskap svg')!
            .getAttribute('viewBox')!
            .split(' ')
            .map(Number);
          return Math.abs((w! / h!) * box.height - box.width) < 2 && box.height < 160;
        }),
      )
      .toBe(true);
    const off = await page.evaluate(() => {
      const mid = (s: string) => {
        const r = document.querySelector(s)!.getBoundingClientRect();
        return r.left + r.width / 2;
      };
      return Math.abs(mid('#landskap .gaar') - mid('#landskap .boble'));
    });
    expect(off, `${width} × ${height}`).toBeLessThan(60);
    await expect(page.locator('.opt').first()).toBeInViewport({ ratio: 1 });
  }
});

test('the label over the hiker is whole under the top edge, with its words in the middle', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Where the label stands in the picture, and the room on each side of its words.
  const label = () =>
    page.evaluate(() => {
      const box = document.querySelector('#landskap')!.getBoundingClientRect();
      const r = document.querySelector('#landskap .boble')!.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(document.querySelector('.boble-tekst')!);
      const ink = [...range.getClientRects()].filter((x) => x.width > 2);
      return {
        top: r.top - box.top,
        left: Math.min(...ink.map((x) => x.left)) - r.left,
        right: r.right - Math.max(...ink.map((x) => x.right)),
      };
    });
  await draftAt(page, 'nn', { K0: 'ZZTEST', K1: 'kontor' }, 'review');
  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('#landskap .boble')).toContainText('av');
    await expect.poll(async () => (await label()).top, { message: `${width}` }).toBeGreaterThan(0);
  }
  await page.locator('#send').click();
  await expect(page.locator('#landskap .boble')).toHaveText('Du er på toppen');
  const { top, left, right } = await label();
  expect(top).toBeGreaterThan(0);
  expect(Math.abs(left - right)).toBeLessThan(2);
});
