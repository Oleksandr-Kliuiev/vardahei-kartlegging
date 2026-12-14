import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { word } from '../../api/test/insight/document-files.js';
import { login, scenario } from './support.js';

test('a report draft follows a renewed login, but never a namesake at the same desk', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  await login(page);
  const client = await page.request.post('/api/admin/clients', {
    data: { name: 'ZZ Utkast ' + randomUUID().slice(0, 8) },
  });
  expect(client.status()).toBe(201);
  const base = '/admin/clients/' + ((await client.json()) as { id: string }).id;
  const docs = '/api' + base + '/documents';
  const file = await page.request.post(docs, {
    headers: { 'content-type': 'application/vnd.varde.document', 'x-varde-name': 'plan.docx' },
    data: await word(),
  });
  expect(file.ok()).toBe(true);
  const doc = docs + '/' + ((await file.json()) as { id: string }).id;
  const view = (await (await page.request.get(doc)).json()) as {
    suggestions: { start: number; end: number }[];
  };
  const mark = await page.request.post(doc + '/highlights', {
    data: { ...view.suggestions[0], level: 'bor', area: 'backup' },
  });
  expect(mark.ok()).toBe(true);
  await page.goto(base + '/rapport');
  const comment = page.getByRole('textbox', { name: /^Kommentar til kunden:/ });
  await expect(comment).toHaveValue('');
  const renew = async (text: string) => {
    // The live event stream stays open. Wait for the write and the fresh login.
    await expect(comment).toBeEditable();
    await context.clearCookies();
    const expired = page.waitForResponse(
      (r) => r.url().includes('/report/items/') && r.status() === 401,
    );
    const renewed = page.waitForResponse((r) => r.url().endsWith('/auth/me') && r.status() === 200);
    await comment.fill(text);
    await Promise.all([expired, renewed]);
  };
  const saved = page.waitForResponse(
    (r) => r.url().includes('/report/items/') && r.request().method() === 'PUT' && r.ok(),
  );
  await renew('Kopi avklart');
  await saved;
  await page.reload();
  await expect(comment).toHaveValue('Kopi avklart');

  // Identical display name, different Entra object id. No background replay.
  await scenario(undefined, 'other-operator');
  try {
    await renew('Ulagra personleg merknad');
    await expect(comment).toHaveValue('Kopi avklart');
    expect(
      await page.evaluate(() =>
        Object.keys(sessionStorage).filter(
          (key) => key.startsWith('varde:resume:') || key.includes('varde:rapport:'),
        ),
      ),
    ).toEqual([]);
    await page.reload();
    await expect(comment).toHaveValue('Kopi avklart');
  } finally {
    await scenario();
  }
});
