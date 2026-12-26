import { activateSession, drafts } from '../src/draft-session.js';
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import type { Question } from '../../../packages/schema/src/template/question.js';
import {
  t,
  hash,
  versions,
  serve,
  shown,
  workshopTests,
  wait,
  open,
  $,
  byText,
  type,
  question,
  choose,
  status,
  trail,
  openAway,
  pick,
} from './verkstad-support.js';
import { settle } from './support.js';

workshopTests();
activateSession('synthetic');

it('a published version is read-only and «Lag utkast» opens the next draft', async () => {
  const api = serve(versions('published'));
  const div = await open('base');
  expect(div.textContent).toContain('Publisert v1');
  expect(div.textContent).toContain('v1 er publisert og låst');
  expect(div.querySelector('.vk-lagring')).toBeNull();
  expect(question(div).readOnly).toBe(true);
  choose(div, 'Q3');
  expect(question(div).readOnly).toBe(true);
  expect(div.textContent).not.toContain('Slett spørsmålet');
  act(() => byText(div, 'Lag utkast v2').click());
  await settle();
  // The server names it: the number on the page can be taken by a draft in the trash.
  expect(api.calls.find((c) => c.url.endsWith('/drafts'))?.body).toEqual({ copy_from: 'base' });
  expect(location.pathname).toBe('/admin/surveys/ny');
});

it('edits save themselves with the hash they were loaded with, then with the new one', async () => {
  const api = serve(versions());
  const div = await open();
  choose(div, 'Q3');
  type(question(div), 'Tek de backup kvar veke?');
  expect(status(div)).toBe('Lagrar …');
  await wait(800);
  expect(api.puts()).toHaveLength(1);
  expect(api.puts()[0]!.body.content_hash).toBe(hash(0));
  expect(api.puts()[0]!.body.content!.questions[2]!.texts.text.nn).toBe('Tek de backup kvar veke?');
  expect(status(div)).toMatch(/^Lagra kl\. \d\d\.\d\d$/);
  type(question(div), 'Tek de backup kvar dag?');
  await wait(800);
  expect(api.puts().map((c) => c.body.content_hash)).toEqual([hash(0), hash(1)]);
});

it('every key of a long run without a pause arrives: fast typing is no endless loop to React', async () => {
  const api = serve(versions());
  const div = await open();
  choose(div, 'Q3');
  const sentence =
    'Kor ofte har du sagt frå om tryggleik på jobb, og kan du lagre innloggingar trygt i ein passordkvelv no?';
  const field = question(div);
  const before = field.value;
  // One task for all the keys, so nothing runs between them, as from a tool that types. A key adds to
  // what the field holds, like in a browser: a key that is turned down is gone for the next one too.
  act(() => {
    for (const letter of sentence) {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(
        field,
        field.value + letter,
      );
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  expect(field.value).toBe(before + sentence);
  expect(status(div)).toBe('Lagrar …');
  await vi.waitFor(
    async () => {
      await settle();
      expect(status(div)).toMatch(/^Lagra kl\./);
    },
    { timeout: 2500 },
  );
  expect(api.puts()).toHaveLength(1);
  expect(api.puts()[0]!.body.content!.questions[2]!.texts.text.nn).toBe(before + sentence);
});

it('a letter typed and taken back inside the pause leaves nothing waiting and nothing to save', async () => {
  const api = serve(versions());
  const div = await open();
  choose(div, 'Q3');
  const text = question(div).value;
  type(question(div), `${text}x`);
  expect(status(div)).toBe('Lagrar …');
  type(question(div), text);
  expect(status(div)).toBe('Alt er lagra');
  await wait(800);
  expect(api.puts()).toHaveLength(0);
  expect(status(div)).toBe('Alt er lagra');
});

it('a text taken back while its save is on the way is saved too, and the status settles', async () => {
  const api = serve(versions(), undefined, [], 300);
  const div = await open();
  choose(div, 'Q3');
  const text = question(div).value;
  type(question(div), `${text} nytt`);
  await wait(750);
  expect(api.puts()).toHaveLength(1);
  type(question(div), text);
  await wait(1400);
  expect(api.puts()).toHaveLength(2);
  expect(api.puts()[1]!.body.content!.questions[2]!.texts.text.nn).toBe(text);
  expect(status(div)).toMatch(/^Lagra kl\./);
});

it('a conflict keeps what was typed and saves over the other version only on purpose', async () => {
  const store = versions();
  const api = serve(store, (n) =>
    n === 1 ? new Response(JSON.stringify({ message: 'Endra.' }), { status: 409 }) : undefined,
  );
  const div = await open();
  choose(div, 'Q3');
  type(question(div), 'Mi endring');
  await wait(800);
  expect($(div, '[role="alert"]').textContent).toContain('endra ein annan stad');
  expect(status(div)).toBe('Ikkje lagra');
  expect(question(div).value).toBe('Mi endring');
  expect(drafts.getItem('varde:verkstad:version')).toContain('Mi endring');
  // While the conflict stands nothing is sent, and one click on «Hent» only asks again.
  type(question(div), 'Mi endring, meir');
  await wait(800);
  expect(api.puts()).toHaveLength(1);
  act(() => byText(div, 'Hent det lagra utkastet').click());
  expect(question(div).value).toBe('Mi endring, meir');
  expect(div.textContent).toContain('Klikk igjen: endringane dine her blir borte');
  store['version'] = { ...store['version']!, content_hash: hash(9) };
  act(() => byText(div, 'Lagre mine over').click());
  await settle();
  expect(api.puts()[1]!.body).toMatchObject({ content_hash: hash(9) });
  expect(api.puts()[1]!.body.content!.questions[2]!.texts.text.nn).toBe('Mi endring, meir');
  expect(div.querySelector('[role="alert"]')).toBeNull();
  expect(status(div)).toMatch(/^Lagra kl\./);
});

it('a draft the server turns down says what to do and saves after the next edit', async () => {
  const api = serve(versions(), (n) =>
    n === 1
      ? new Response(JSON.stringify({ message: 'Kontroller felta.' }), { status: 400 })
      : undefined,
  );
  const div = await open();
  choose(div, 'Q3');
  type(question(div), 'Første');
  await wait(800);
  expect(status(div)).toBe('Ikkje lagra: rett feilen som er merkt');
  type(question(div), 'Andre');
  await wait(800);
  expect(api.puts()).toHaveLength(2);
  expect(status(div)).toMatch(/^Lagra kl\./);
});

it('«Angre» after deleting brings the question back to its place, also after another edit', async () => {
  serve(versions());
  const div = await open();
  choose(div, 'Q3');
  act(() => byText(div, 'Slett spørsmålet').click());
  expect(trail(div)).toEqual(['F1', 'R']);
  expect($(div, '.toast').textContent).toContain('Q3 er sletta.');
  choose(div, 'R');
  type(question(div), 'Kva rolle har du?');
  act(() => byText($(div, '.toast'), 'Angre').click());
  expect(trail(div)).toEqual(['F1', 'R', 'Q3']);
  expect(question(div).value).toBe('Tek de backup?');
  choose(div, 'R');
  expect(question(div).value).toBe('Kva rolle har du?');
});

it('a frozen question is locked until «Rett ordlyden»; the choice holds for that wording only', async () => {
  const api = serve(versions());
  const div = await open();
  expect($(div, '[aria-current="true"][data-sel]').getAttribute('data-sel')).toBe('F1');
  expect(question(div).readOnly).toBe(true);
  expect(div.textContent).toContain('Ordlyden ligg fast');
  act(() => byText(div, 'Rett ordlyden').click());
  expect(question(div).readOnly).toBe(false);
  type(question(div), 'Brukar du MFA (tofaktor)?');
  const title = () => $(div, '.vk-klassifiser-tittel').textContent;
  expect(title()).toBe('Du har endra ordlyden i F1. Kva slags endring er det?');
  act(() => $<HTMLInputElement>(div, 'input[name="merke-F1"]').click());
  expect(title()).toBe('Endringa i F1 er merkt som rettskriving.');
  expect(Object.keys(JSON.parse(drafts.getItem('varde:merke:version')!) as object)).toEqual(['F1']);
  type(question(div), 'Brukar du MFA (to faktorar)?');
  expect(title()).toBe('Du har endra F1 etter at du valde «Rettskriving». Vel på nytt.');
  act(() => div.querySelectorAll<HTMLInputElement>('input[name="merke-F1"]')[1]!.click());
  expect(title()).toBe('Endringa i F1 er merkt som ny meining.');
  await wait(800);
  expect(api.puts().at(-1)!.body.content!.questions[0]).toMatchObject({ anchor_key: 'F1~v2' });
  // Spelling again; after a reload the choice is still there for the same wording.
  act(() => $<HTMLInputElement>(div, 'input[name="merke-F1"]').click());
  await wait(800);
  expect(api.puts().at(-1)!.body.content!.questions[0]).toMatchObject({ anchor_key: 'F1' });
  shown.view!.close();
  const again = await open();
  expect($(again, '.vk-klassifiser-tittel').textContent).toBe(
    'Endringa i F1 er merkt som rettskriving.',
  );
  // And the wording can be worked on from where it was left.
  expect(question(again).readOnly).toBe(false);
});

it('the publish panel holds the focus while open and gives it back when it closes', async () => {
  serve(versions());
  const div = await open();
  const publish = [...div.querySelectorAll('button')].find((b) =>
    b.textContent?.startsWith('Gjer klar til publisering'),
  )!;
  publish.focus();
  act(() => publish.click());
  expect(div.querySelector('.vk-skuff')).not.toBeNull();
  expect($(div, '.vk-flate').inert).toBe(true);
  expect(document.activeElement?.getAttribute('aria-label')).toBe('Lukk');
  expect(div.textContent).toContain('Ingen faste spørsmål er endra.');
  act(() => {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
  });
  expect(div.querySelector('.vk-skuff')).toBeNull();
  expect($(div, '.vk-flate').inert).toBe(false);
  expect(document.activeElement).toBe(publish);
});

it('a new survey starts with «Første spørsmål», and a blocked save leads to what is missing', async () => {
  const store = versions();
  store['version']!.content.questions = [];
  serve(
    store,
    () => new Response(JSON.stringify({ message: 'Kontroller felta.' }), { status: 400 }),
    [{ path: ['intro', 'contact', 'email'], message: 'Invalid email', blocking: true }],
  );
  const div = await open();
  expect(trail(div)).toEqual([]);
  act(() => byText(div, 'Første spørsmål').click());
  // Q3 is taken by the published version, so the new question is Q4.
  expect(trail(div)).toEqual(['Q4']);
  type(question(div), 'Kva tenkjer du om seminaret?');
  await wait(800);
  expect(status(div)).toBe('Ikkje lagra · Vis kva som manglar');
  act(() => byText(div, 'Vis kva som manglar').click());
  expect($(div, '.vk-node-tittel').textContent).toBe('Velkomen');
});

it('opened again, the workshop starts from the saved draft, not from an earlier copy', async () => {
  const api = serve(versions());
  const div = await openAway();
  choose(div, 'Q3');
  type(question(div), 'Første besøk');
  await wait(800);
  act(() => byText(div, 'Bytt').click());
  act(() => byText(div, 'Bytt').click());
  await settle();
  await settle();
  choose(div, 'Q3');
  expect(question(div).value).toBe('Første besøk');
  type(question(div), 'Andre besøk');
  await wait(800);
  expect(api.puts().map((c) => c.body.content_hash)).toEqual([hash(0), hash(1)]);
  expect(div.querySelector('.vk-feilmelding')).toBeNull();
});

it('leaving the workshop right after typing saves what was typed', async () => {
  const api = serve(versions());
  const div = await openAway();
  choose(div, 'Q3');
  type(question(div), 'Rask endring');
  act(() => byText(div, 'Bytt').click());
  await settle();
  expect(api.puts()).toHaveLength(1);
  expect(api.puts()[0]!.body.content!.questions[2]!.texts.text.nn).toBe('Rask endring');
});

it('saves run one after another with the hash the previous one returned', async () => {
  const api = serve(versions(), undefined, [], 2400);
  const div = await open();
  choose(div, 'Q3');
  type(question(div), 'A');
  await wait(800);
  type(question(div), 'AB');
  await wait(800);
  type(question(div), 'ABC');
  await wait(800);
  await wait(4200);
  expect(api.puts().map((c) => c.body.content_hash)).toEqual([hash(0), hash(1)]);
  expect(api.puts()[1]!.body.content!.questions[2]!.texts.text.nn).toBe('ABC');
  expect(div.querySelector('.vk-feilmelding')).toBeNull();
  expect(status(div)).toMatch(/^Lagra kl\./);
}, 15000);

it('work kept in the browser from an older version goes through the conflict choice', async () => {
  const store = versions();
  const kept = structuredClone(store['version']!.content);
  kept.questions[2]!.texts.text.nn = 'Frå førre gong';
  drafts.setItem(
    'varde:verkstad:version',
    JSON.stringify({ content: kept, at: '2026-10-17T10:00:00.000Z', hash: hash(7) }),
  );
  const api = serve(store);
  const div = await open();
  expect(div.textContent).toContain('Utkastet er lagra på nytt sidan då');
  act(() => byText(div, 'Hent dei inn').click());
  await wait(800);
  expect(api.puts()[0]!.body.content_hash).toBe(hash(7));
  expect($(div, '.vk-feilmelding').textContent).toContain(
    'Utkastet er lagra på nytt etter at dette blei skrive. Det du henta inn, er ikkje lagra enno',
  );
});

it('work on offer from an earlier visit is there until the person chooses, also when they type on first', async () => {
  const store = versions();
  const kept = structuredClone(store['version']!.content);
  kept.questions[2]!.texts.text.nn = 'Frå førre gong';
  const name = 'varde:verkstad:version';
  const copy = { content: kept, at: '2026-10-17T10:00:00.000Z', hash: hash(0) };
  drafts.setItem(name, JSON.stringify(copy));
  const api = serve(store);
  const div = await open();
  choose(div, 'R');
  type(question(div), 'Kva rolle har du?');
  await wait(800);
  expect(api.puts()).toHaveLength(1);
  expect(status(div)).toMatch(/^Lagra kl\./);
  expect(div.textContent).toContain('Det finst ulagra endringar');
  expect(drafts.getItem(name)).toContain('Frå førre gong');
  act(() => byText(div, 'Forkast').click());
  expect(drafts.getItem(name)).toBeNull();
});

it.each(['a save that fails', 'leaving before the pause is over', 'closing the tab'])(
  'typing past the offer never takes its place: %s',
  async (how) => {
    const store = versions();
    const kept = structuredClone(store['version']!.content);
    kept.questions[2]!.texts.text.nn = 'Frå førre gong';
    drafts.setItem(
      'varde:verkstad:version',
      JSON.stringify([{ content: kept, at: '2026-10-17T10:05:00', hash: hash(0) }]),
    );
    serve(store, () => new Response('{}', { status: 500 }));
    const div = await open();
    choose(div, 'R');
    type(question(div), 'Skrive no');
    if (how === 'a save that fails') await wait(800);
    if (how === 'closing the tab')
      act(() => void window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
    shown.view!.close();
    await wait(20);

    // The next visit: the newest first, then the earlier work, each with its own time.
    const api = serve(store);
    const again = await open();
    const offer = () => again.querySelector('.vk-varsel')?.textContent ?? '';
    expect(offer()).toContain('Det finst ei eldre utgåve òg.');
    expect(offer()).not.toContain('17. oktober');
    act(() => byText(again, 'Hent dei inn').click());
    choose(again, 'R');
    expect(question(again).value).toBe('Skrive no');
    await wait(800);
    expect(api.puts()).toHaveLength(1);
    expect(offer()).toContain('17. oktober');
    expect(offer()).toContain('kl. 10.05');
    expect(offer()).not.toContain('eldre utgåve');
    act(() => byText(again, 'Hent dei inn').click());
    choose(again, 'Q3');
    expect(question(again).value).toBe('Frå førre gong');
    expect(offer()).toBe('');
    // The server has the newer one by now, so nothing is written over it without a word.
    await wait(800);
    act(() => byText(again, 'Lagre mine over').click());
    await wait(50);
    expect(store['version']!.content.questions[2]!.texts.text.nn).toBe('Frå førre gong');
    expect(drafts.getItem('varde:verkstad:version')).toBeNull();
  },
);

it('a save an earlier visit still tries again stops when the version is opened again', async () => {
  const store = versions();
  let broken = true;
  const api = serve(store, () => (broken ? new Response('{}', { status: 500 }) : undefined));
  const div = await open();
  choose(div, 'R');
  type(question(div), 'Skrive utan nett');
  await wait(800);
  shown.view!.close();
  await wait(20);
  const tries = api.puts().length;
  broken = false;
  const again = await open();
  await wait(5200);
  // Nothing was sent behind the back of the person, who has the choice on the screen.
  expect(api.puts()).toHaveLength(tries);
  expect(again.textContent).toContain('Det finst ulagra endringar');
  act(() => byText(again, 'Hent dei inn').click());
  await wait(800);
  expect(store['version']!.content.questions[1]!.texts.text.nn).toBe('Skrive utan nett');
  expect(drafts.getItem('varde:verkstad:version')).toBeNull();
}, 15_000);

it('a workshop that was left goes on until the server has the work', async () => {
  const store = versions();
  let broken = true;
  serve(store, () => (broken ? new Response('{}', { status: 500 }) : undefined));
  const div = await open();
  choose(div, 'R');
  type(question(div), 'Skrive utan nett');
  shown.view!.close();
  await wait(20);
  expect(drafts.getItem('varde:verkstad:version')).toContain('Skrive utan nett');
  broken = false;
  await wait(5200);
  expect(store['version']!.content.questions[1]!.texts.text.nn).toBe('Skrive utan nett');
  expect(drafts.getItem('varde:verkstad:version')).toBeNull();
}, 15_000);

it('a kept copy the server already has is not offered, and is removed', async () => {
  const store = versions();
  const name = 'varde:verkstad:version';
  const { content } = store['version']!;
  drafts.setItem(name, JSON.stringify({ content, at: '2026-10-17T10:00:00.000Z', hash: hash(7) }));
  serve(store);
  const div = await open();
  expect(div.textContent).not.toContain('Det finst ulagra endringar');
  expect(drafts.getItem(name)).toBeNull();
});

it('changing the question of a rule keeps the rule being written', async () => {
  const store = versions();
  store['version']!.content.questions[2]!.visible_if = { '==': [{ var: 'F1' }, 'nei'] };
  const api = serve(store);
  const div = await open();
  choose(div, 'Q3');
  pick($<HTMLSelectElement>(div, '[aria-label="Spørsmål i vilkår 1"]'), 'R');
  expect($<HTMLSelectElement>(div, '[aria-label="Spørsmål i vilkår 1"]').value).toBe('R');
  expect(div.textContent).not.toContain('Alltid.');
  pick($<HTMLSelectElement>(div, '[aria-label="Svar i vilkår 1"]'), 'test');
  await wait(800);
  expect(api.puts().at(-1)!.body.content!.questions[2]!.visible_if).toEqual({
    '==': [{ var: 'R' }, 'test'],
  });
});

it('a deleted question keeps its id: a new question gets another, and «Angre» brings it back', async () => {
  serve(versions());
  const div = await open();
  choose(div, 'Q3');
  act(() => byText(div, 'Slett spørsmålet').click());
  act(() => $(div, '.vk-seksjon.aktiv .vk-legg').click());
  expect(trail(div)).toEqual(['F1', 'R', 'Q4']);
  act(() => byText($(div, '.toast'), 'Angre').click());
  expect(trail(div)).toEqual(['F1', 'R', 'Q4', 'Q3']);
});

it('the first section without a title cannot be moved: it would melt into its neighbour', async () => {
  const store = versions();
  const [f1, r, q3] = store['version']!.content.questions as [Question, Question, Question];
  delete f1.texts.section_title;
  q3.texts.section_title = t('Andre');
  serve(store);
  const div = await open();
  act(() => [...div.querySelectorAll<HTMLElement>('.vk-seksjon .vk-node')][1]!.click());
  expect(byText(div, 'Flytt opp').disabled).toBe(true);
  act(() => [...div.querySelectorAll<HTMLElement>('.vk-seksjon .vk-node')][0]!.click());
  expect(byText(div, 'Flytt ned').disabled).toBe(true);
  expect(div.textContent).toContain('Gi seksjonen ein tittel før du flyttar han.');
  expect(r.id).toBe('R');
});

it('a press in the phone on a question deleted a moment ago leaves the workshop where it is', async () => {
  serve(versions());
  const div = await open();
  const at = () => div.querySelector('[aria-current="true"][data-sel]')?.getAttribute('data-sel');
  const source = div.querySelector('iframe')!.contentWindow!;
  const tell = (spot: string) =>
    act(() => {
      const data = { type: 'varde:forhand-her', at: spot };
      window.dispatchEvent(new MessageEvent('message', { data, origin: location.origin, source }));
    });
  choose(div, 'Q3');
  act(() => $(div, '.vk-seksjon.aktiv .vk-legg').click());
  expect(at()).toBe('Q4');
  act(() => byText(div, 'Slett spørsmålet').click());
  expect(at()).toBe('Q3');
  // The phone gets the new draft a quarter of a second later.
  tell('R');
  tell('Q4');
  expect(at()).toBe('R');
});

it('undo and redo take the editor along when the chosen question or section comes and goes', async () => {
  serve(versions());
  const div = await open();
  const step = (name: string) => act(() => $(div, `button[aria-label^="${name}"]`).click());
  const at = () => div.querySelector('[aria-current="true"][data-sel]')?.getAttribute('data-sel');
  choose(div, 'R');
  act(() => $(div, '.vk-seksjon.aktiv .vk-legg').click());
  expect(at()).toBe('Q4');
  step('Angre');
  expect([at(), question(div).value]).toEqual(['R', 'Rolle?']);
  step('Gjer om');
  expect(at()).toBe('Q4');
  step('Angre');
  act(() => byText(div, 'Ny seksjon').click());
  expect(div.textContent).toContain('Seksjon 2 av 2');
  step('Angre');
  expect(div.textContent).toContain('Seksjon 1 av 1');
  // Sections go by number. With one in the middle gone, the next one has its number, and that is not where
  // the person was.
  act(() => byText(div, 'Ny seksjon').click());
  choose(div, 'R');
  act(() => byText(div, 'Ny seksjon').click());
  expect(div.textContent).toContain('Seksjon 2 av 3');
  step('Angre');
  expect(div.textContent).toContain('Seksjon 1 av 2');
  step('Gjer om');
  expect(div.textContent).toContain('Seksjon 2 av 3');
  step('Angre');
  // Chosen by the person, the one with that number is the one they get.
  act(() => div.querySelectorAll<HTMLElement>('.vk-seksjon .vk-node')[1]!.click());
  expect(div.textContent).toContain('Seksjon 2 av 2');
});
