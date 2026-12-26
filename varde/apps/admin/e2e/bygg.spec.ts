// Building a survey without JSON (2.44): a question with everything it can have is tried in the phone beside it, answers
// change places by hand, several questions go and come back, text from Word becomes questions, and what is published
// gives a real client a zone and a finding.
import { expect, test, type Page } from '@playwright/test';
import type { Question } from '../../../packages/schema/src/template/question.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import { editorFixture } from '../test/editor-fixture.js';
import { newSurvey, publish } from './support.js';

const t = (nn: string, en = nn) => ({ nn, en });
const role = editorFixture().content.questions[0]!;
const help = {
  id: 'Q2',
  type: 'single',
  part: 'common',
  texts: { text: t('Kven ringer du når noko sviktar?') },
  options: [
    { id: 'a1', texts: { text: t('Ein kollega') } },
    { id: 'a2', texts: { text: t('Vardahei IT') } },
    { id: 'a3', texts: { text: t('Anna') } },
  ],
} as Question;
const row = (page: Page, id: string) => page.locator(`.vk-sti [data-sel="${id}"]`);
const saved = (page: Page) =>
  expect(page.locator('.vk-lagring')).toHaveText(/^Lagra kl\. \d\d\.\d\d$/);
const phoneOf = (page: Page) => page.frameLocator('iframe[title="Førehandsvising på telefon"]');
const contentOf = async (page: Page, id: string) =>
  (
    (await (await page.request.get(`/api/admin/surveys/versions/${id}`)).json()) as {
      content: TemplateContent;
    }
  ).content;
test.use({ viewport: { width: 1440, height: 900 } });

test('an answer opens a text field, changes places and gives points; a finding is published with it', async ({
  page,
}) => {
  const v = await newSurvey(page, [role, help]);
  const phone = phoneOf(page);
  await row(page, 'Q2').click();
  await expect(phone.locator('[data-question-id]')).toHaveAttribute('data-question-id', 'Q2');
  // The menu lies over the panes: it is seen and pressed where it opens.
  await page.getByRole('button', { name: 'Meir om svar 3' }).click();
  await page.getByRole('button', { name: 'Opnar eit tekstfelt' }).click();
  await expect(page.getByLabel('Teksten over feltet')).toHaveValue('Skriv gjerne meir');
  await phone.locator('[data-id="a1"]').click();
  await expect(phone.getByLabel('Skriv gjerne meir')).toBeHidden();
  await phone.locator('[data-id="a3"]').click();
  await expect(phone.getByLabel('Skriv gjerne meir')).toBeVisible();
  // «Vardahei IT» first: with the keyboard, then back and there again by hand.
  const second = page.getByLabel('Svar 2', { exact: true });
  await second.press('Alt+ArrowUp');
  await expect(page.getByLabel('Svar 1', { exact: true })).toHaveValue('Vardahei IT');
  await expect(page.getByLabel('Svar 1', { exact: true })).toBeFocused();
  const rows = page.locator('.vk-svarrad');
  await rows.nth(0).hover();
  await rows
    .nth(0)
    .locator('.vk-grep')
    .dragTo(rows.nth(2), { targetPosition: { x: 80, y: 40 } });
  await expect(page.getByLabel('Svar 3', { exact: true })).toHaveValue('Vardahei IT');
  await expect(phone.locator('.opt').last()).toContainText('Vardahei IT');

  await page.getByRole('button', { name: 'Risikopoeng' }).click();
  await page.getByRole('group', { name: 'Risiko for Ein kollega' }).getByText('3').click();
  await page.getByRole('group', { name: 'Risiko for Vardahei IT' }).getByText('0').click();
  await page.getByRole('button', { name: 'Lag funn av svara' }).click();
  // The answer with high risk is counted from the start.
  const counted = page.getByRole('group', { name: 'Desse svara tel' });
  await expect(counted.getByLabel('Ein kollega')).toBeChecked();
  await expect(counted.getByLabel('Vardahei IT')).not.toBeChecked();
  await page.getByLabel('Funnet, slik det held fram etter talet').fill('ringer ein kollega først');
  await page.getByLabel('Det vi rår til').fill('Heng opp nummeret ved kvar PC.');
  const read = page.getByRole('region', { name: 'Slik les kunden det' });
  await expect(read).toContainText('3 av 12 ringer ein kollega først');
  await expect(read).toContainText('Vi rår til: Heng opp nummeret ved kvar PC.');
  await saved(page);

  // The words of the finding are proofread and translated like the others: publishing waits for them.
  await page.getByRole('button', { name: /^Gjer klar til publisering/ }).click();
  await expect(page.getByRole('dialog')).toContainText('Dette spørsmålet tel i sona: Q2.');
  await page.getByRole('button', { name: 'Lukk', exact: true }).click();
  const content = await contentOf(page, v.id);
  const q = content.questions.find((x) => x.id === 'Q2')!;
  expect(q.findings![0]).toMatchObject({ answers: ['a1'], severity: 'risk' });
  q.findings![0]!.texts = { text: t('ringer ein kollega'), action: t('Heng opp nummeret') };
  const now = (await (await page.request.get(`/api/admin/surveys/versions/${v.id}`)).json()) as {
    content_hash: string;
  };
  const put = await page.request.put(`/api/admin/surveys/versions/${v.id}`, {
    data: { content_hash: now.content_hash, content },
  });
  expect(put.status()).toBe(200);
  expect((await publish(page, v.id)).status()).toBe(201);
  const guide = (await (await page.request.get('/api/admin/vurdering')).json()) as {
    surveys: { key: string; scored: { id: string }[] }[];
  };
  expect(guide.surveys.find((s) => s.key === v.key)!.scored.map((s) => s.id)).toEqual(['Q2']);
});

test('text from Word becomes questions; several go at once and come back; a hidden one stays', async ({
  page,
}) => {
  const v = await newSurvey(page, [role, help]);
  await row(page, 'Q2').click();
  await page.locator('.vk-seksjon.aktiv').getByRole('button', { name: 'Hent' }).click();
  await page.getByRole('button', { name: 'Lim inn', exact: true }).click();
  await page
    .getByLabel('Spørsmåla dine')
    .fill(
      'Backup:\n1. Har de backup?\n- Ja\n- Nei\n\n2. Kva brukar du? (fleire val)\n- Outlook\n- Anna: …\n\nKor nøgd er du? (1–5)',
    );
  await expect(page.getByRole('list', { name: 'Slik blir det' }).getByRole('listitem')).toHaveCount(
    3,
  );
  await page.getByRole('button', { name: 'Legg inn 3 spørsmål' }).click();
  await expect(row(page, 'Q3')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('.vk-node', { hasText: 'Backup' })).toBeVisible();

  await page.getByRole('button', { name: 'Vel fleire' }).click();
  await row(page, 'Q3').click();
  await row(page, 'Q5').click({ modifiers: ['Shift'] });
  const act = page.getByRole('group', { name: 'Dei valde spørsmåla' });
  await expect(act.getByRole('status')).toHaveText('3 valde');
  await act.getByRole('button', { name: 'Slett' }).click();
  await expect(row(page, 'Q4')).toHaveCount(0);
  await page.locator('.toast').getByRole('button', { name: 'Angre' }).click();
  await expect(page.locator('.vk-sti [data-sel]')).toHaveCount(5);

  await row(page, 'Q4').click();
  await page.getByRole('button', { name: 'Aldri', exact: true }).click();
  await expect(row(page, 'Q4')).toContainText('gøymt');
  await saved(page);
  const content = await contentOf(page, v.id);
  expect(content.questions.map((q) => q.type)).toEqual([
    'single',
    'single',
    'single',
    'multi',
    'scale',
  ]);
  expect(content.questions[3]!.visible_if).toEqual({ '==': ['vis', 'aldri'] });
});

test('a question others ask about can go: the draft goes on being saved and says what is left', async ({
  page,
}) => {
  const v = await newSurvey(page, [
    role,
    help,
    { ...help, id: 'Q3', visible_if: { '==': [{ var: 'Q2' }, 'a1'] } },
  ]);
  await row(page, 'Q2').click();
  await page.getByRole('button', { name: 'Slett spørsmålet' }).click();
  await expect(page.locator('.toast')).toContainText('Q3 spør framleis etter det.');
  await expect(row(page, 'Q3')).toHaveAttribute('aria-current', 'true');
  await page.getByLabel('Spørsmålet', { exact: true }).fill('Kvifor ein kollega?');
  await saved(page);
  expect((await contentOf(page, v.id)).questions[1]!.texts.text.nn).toBe('Kvifor ein kollega?');
  await expect(page.locator('.vk-setning').first()).toContainText('Q2 (sletta)');
  // A condition begun and left waits where it was, also after a reload.
  await page.getByLabel('Spørsmål i vilkår 1').selectOption('R');
  await row(page, 'R').click();
  await expect(row(page, 'Q3').getByTitle('Må fiksast')).toBeVisible();
  await page.reload();
  await row(page, 'Q3').click();
  await expect(page.getByLabel('Spørsmål i vilkår 1')).toHaveValue('R');
  // Until it is finished the question goes to everybody, and that is what the page says.
  await expect(page.locator('.vk-setning').first()).toContainText('Til då gjeld «Alltid».');
  expect((await contentOf(page, v.id)).questions[1]!.visible_if).toBeUndefined();
  await page.getByRole('button', { name: 'Alltid', exact: true }).click();
  await expect(row(page, 'Q3').getByTitle('Må fiksast')).toHaveCount(0);
});

test('advice, leaders and roles have fields of their own', async ({ page }) => {
  const v = await newSurvey(page, [role, help]);
  await page.locator('.vk-node', { hasText: 'Råd på slutten' }).click();
  await page.getByRole('button', { name: 'Nytt råd' }).click();
  const advice = page.getByRole('region', { name: 'Råd 1' });
  await advice.getByLabel('Tittel').fill('Ring oss først');
  await advice.getByLabel('Tekst').fill('Nummeret står på lappen.');
  await advice.getByRole('button', { name: 'Når …' }).click();
  await advice.getByLabel('Svar i vilkår 1').selectOption('a1');
  await expect(advice.locator('.vk-setning')).toContainText('er «Ein kollega»');
  await page.getByRole('button', { name: 'Leiardel' }).click();
  await expect(page.getByRole('heading', { name: 'Berre for leiarar' })).toBeVisible();
  await expect(page.getByLabel('Rollespørsmålet')).toHaveValue('R');
  await saved(page);
  const content = await contentOf(page, v.id);
  expect(content.tips[0]!.when).toEqual({ '==': [{ var: 'Q2' }, 'a1'] });
  expect(content.questions.filter((q) => q.part === 'leader')).toHaveLength(1);
});
