// 2.24 «Skriv forslag» without a model, as pure functions: what a draft of a marked question of a
// conversation is made of (the rating, the guide's criterion for it, «Konklusjon og tiltak», the chosen
// catalogue actions) in both lengths, the guide's own short name of a question, and the sheet: print holds
// approved comments only, and a conversation is on it only as «ein samtale med leiinga» and its day.
// Eitt språk (2.29): the words of the portal's set on the sheet and in a draft, and a round's number as
// the client gets it (points or the share of answers with high risk).
import { describe, expect, it } from 'vitest';
import {
  findingDraft,
  interviewDraft,
  sentence,
  themeDraft,
} from '../../src/modules/insight/report-draft.js';
import {
  composeSheet,
  type SheetItem,
  type SheetRound,
} from '../../src/modules/insight/report-sheet.js';
import type { DocSprak } from '../../src/modules/insight/sprak-ord.js';
import type { DraftSource } from '../../src/modules/interviews/interview-draft.js';
import { guideQuestions, ownShort } from '../../src/modules/interviews/interview-view.js';
import type { InsightTheme } from '../../src/modules/reports/round-insight.js';

const RATED = 'I samtalen med leiinga vart dette vurdert som «Må følgjast opp».';
const source = (over: Partial<DraftSource> = {}): DraftSource => ({
  text: 'Er det definert kven som har ansvaret for IT hos dykk?',
  rating: 'manglar',
  criterion: 'Ingen har ansvaret, og tilsette veit ikkje kven dei skal gå til',
  conclusion: '',
  actions: [],
  ...over,
});

describe('interviewDraft', () => {
  it('short: the rating alone while nothing is concluded; the criterion is a note for Vardahei', () => {
    expect(interviewDraft(source(), 'kort', false, 'handling')).toEqual({
      comment: RATED,
      action: '',
      note: 'Kriterium i guiden: «Ingen har ansvaret, og tilsette veit ikkje kven dei skal gå til»',
    });
    expect(
      interviewDraft(source({ criterion: 'Inga trening.' }), 'lang', false, 'handling'),
    ).toEqual({
      comment: RATED,
      action: '',
      note: 'Kriterium i guiden: «Inga trening»',
    });
  });

  it('short: the rating and the conclusion', () => {
    const d = interviewDraft(
      source({ conclusion: 'Pek ut éin IT-ansvarleg' }),
      'kort',
      false,
      'handling',
    );
    expect(d.comment).toBe(`${RATED} Pek ut éin IT-ansvarleg.`);
  });

  it('long: the conclusion and what the chosen actions are', () => {
    const d = interviewDraft(
      source({
        conclusion: 'Pek ut éin IT-ansvarleg.',
        actions: [
          {
            name: 'IT-ansvarleg',
            description: 'Éin person med namn og vara',
            seminar_topic: 'Roller',
          },
          { name: 'Varslingsliste', description: '', seminar_topic: 'Roller' },
        ],
      }),
      'lang',
      false,
      'handling',
    );
    expect(d).toEqual({
      comment: `${RATED} Pek ut éin IT-ansvarleg. IT-ansvarleg: Éin person med namn og vara.`,
      action: 'IT-ansvarleg og Varslingsliste.',
      note: 'Kriterium i guiden: «Ingen har ansvaret, og tilsette veit ikkje kven dei skal gå til» · Seminartema: «Roller»',
    });
  });

  it('a guide without criteria and no conclusion gives the rating alone; what is in order has no action line', () => {
    const d = interviewDraft(
      source({ criterion: null, rating: 'ivaretatt' }),
      'lang',
      true,
      'handling',
    );
    expect(d.comment).toBe('I samtalen med leiinga vart dette vurdert som «I orden».');
    expect(d.action).toBe('');
  });

  it('says the rating in the portal’s set of words', () => {
    const said = (rating: DraftSource['rating'], ordsett: DocSprak['ordsett']) =>
      interviewDraft(source({ rating }), 'kort', false, ordsett).comment;
    expect(said('manglar', 'tilstand')).toBe(
      'I samtalen med leiinga vart dette vurdert som «Manglar».',
    );
    expect(said('forbetring', 'farge')).toBe(
      'I samtalen med leiinga vart dette vurdert som «Gul».',
    );
    expect(said('forbetring', 'handling')).toBe(
      'I samtalen med leiinga vart dette vurdert som «Bør rettast».',
    );
  });
});

describe('themeDraft', () => {
  const theme: InsightTheme = {
    id: 'F3',
    label: 'Deling av filer',
    mean: 1.23,
    zone: 1,
    critical: 0.37,
  };
  const first = (sprak: DocSprak, t = theme) =>
    themeDraft(t, 'kort', false, sprak)!.comment.split('. ')[0];
  it('points 0–100 or the share with high risk as the client gets it, never «risikoscore av 3»', () => {
    const poeng = themeDraft(theme, 'kort', false, { ordsett: 'handling', kunde: 'poeng' })!;
    expect(poeng.comment).toMatch(
      /^På området «Deling av filer» er vurderinga «Bør rettast», med 59 av 100 poeng\. Det meste fungerer/,
    );
    expect(poeng.comment).not.toMatch(/risikoscore|av 3/);
    const ord = themeDraft(theme, 'kort', false, { ordsett: 'handling', kunde: 'ord' })!;
    expect(ord.comment).toMatch(
      /^På området «Deling av filer» er vurderinga «Bør rettast»\. 37 % av svara har høg risiko\. Det meste/,
    );
    expect(ord.comment).not.toMatch(/poeng/);
    // A share privacy hid says the word alone.
    expect(first({ ordsett: 'tilstand', kunde: 'ord' }, { ...theme, critical: null })).toBe(
      'På området «Deling av filer» er vurderinga «Forbetringspotensial»',
    );
    // «Farge» keeps the zone of the round, orange included.
    expect(first({ ordsett: 'farge', kunde: 'poeng' }, { ...theme, zone: 2, mean: 2 })).toBe(
      'På området «Deling av filer» ligg svara i oransje sone, med 33 av 100 poeng',
    );
    expect(
      themeDraft({ ...theme, mean: null, zone: null }, 'kort', false, {
        ordsett: 'handling',
        kunde: 'poeng',
      }),
    ).toBeNull();
  });
});

describe('findingDraft', () => {
  const f = {
    key: 'tryggleik.f8',
    tal: '6 av 14',
    text: 'brukar same passord fleire stader',
    action: 'Ein passordhandterar gjer det enkelt å ha eit unikt passord overalt',
    client: {
      area: 'innlogging',
      action: 'Ta i bruk ein passordhandterar',
      why: 'Eitt passord på avvegar opnar fleire system',
    },
  };
  it('does not repeat the finding’s sentence under an item that has it as its title', () => {
    expect(findingDraft(f, null, 'kort', false, true)).toEqual({
      comment: 'Eitt passord på avvegar opnar fleire system.',
      action: 'Ta i bruk ein passordhandterar.',
      // The rule's own advice is a note to Vardahei: it never stands in what the client reads.
      note: 'Ein passordhandterar gjer det enkelt å ha eit unikt passord overalt. · Funn-regel F8',
    });
  });
  it('says the finding where the title is somebody’s own words', () => {
    expect(findingDraft(f, null, 'kort', false).comment).toBe(
      '6 av 14 brukar same passord fleire stader. Eitt passord på avvegar opnar fleire system.',
    );
  });
});

describe('sentence', () => {
  it('adds a full stop only where a sentence does not end', () => {
    expect(sentence(' Lag ei liste ')).toBe('Lag ei liste.');
    expect(sentence('Er det gjort?')).toBe('Er det gjort?');
    expect(sentence('')).toBe('');
  });
});

describe('ownShort', () => {
  it('is the guide’s short name, and null when the guide gives none', () => {
    const text =
      'Er det definert kven som har ansvaret for IT hos dykk, eller «flyt» det litt rundt?';
    const [named, bare] = guideQuestions({
      questions: [
        { id: 'N1', texts: { text: { nn: text }, short_label: { nn: 'Ansvar for IT' } } },
        { id: 'N2', texts: { text: { nn: text } } },
      ],
    });
    expect(ownShort(named!)).toBe('Ansvar for IT');
    expect(ownShort(bare!)).toBeNull();
  });
});

describe('composeSheet', () => {
  const ALL = {
    samandrag: true,
    tal: true,
    endring: true,
    tiltak: true,
    funn: true,
    bra: true,
    uvisst: true,
    vidare: true,
    grunnlag: true,
  };
  const item = (id: string, over: Partial<SheetItem> = {}): SheetItem => ({
    id,
    origin: 'samtale',
    level: 'kritisk',
    area: 'anna',
    due: 'no',
    title: `Tittel ${id}`,
    action: `Tiltak ${id}`,
    comment: `Kommentar ${id}`,
    status: 'godkjend',
    active: true,
    round: null,
    talk: { id: 'talk-1', held_on: '2026-11-18' },
    ...over,
  });
  const HANDLING: DocSprak = { ordsett: 'handling', kunde: 'poeng' };
  const sheet = (
    items: SheetItem[],
    legacy: boolean,
    sprak = HANDLING,
    latest: SheetRound | null = null,
  ) =>
    composeSheet({
      client: 'ZZ Test AS',
      now: new Date('2026-12-08T10:00:00Z'),
      sections: ALL,
      items,
      latest,
      rounds: new Map(),
      k: 3,
      legacy,
      sprak,
    });

  it('ends with the way on: the plan, the next meeting and whom to ask; not in a report without points', () => {
    const vidare = (items: SheetItem[], next: { planned: boolean; meeting: string | null }) =>
      composeSheet({
        client: 'ZZ Test AS',
        now: new Date('2026-12-08T10:00:00Z'),
        sections: ALL,
        items,
        latest: null,
        rounds: new Map(),
        k: 3,
        sprak: HANDLING,
        next,
      }).vidare;
    expect(vidare([item('a')], { planned: true, meeting: '2027-01-12' })).toMatchObject({
      text: 'Tiltaka følgjer vi opp i ein tiltaksplan, med ansvar og frist for kvart av dei. Neste statusmøte er 12. januar 2027.',
      contact: { name: 'Vardahei IT' },
    });
    expect(vidare([item('a')], { planned: false, meeting: null })!.text).toBe(
      'Vi går gjerne gjennom rapporten saman med dykk, så de kan velje kva som skal gjerast først.',
    );
    expect(vidare([], { planned: true, meeting: null })).toBeUndefined();
    // A sheet composed without it is the sheet it was: its fingerprint holds.
    expect(sheet([item('a')], true)).not.toHaveProperty('vidare');
  });

  it('counts the active documents once per source without exposing their identifiers', () => {
    const doc = (id: string, document: string, over: Partial<SheetItem> = {}) =>
      item(id, { origin: 'dok', talk: null, document, ...over });
    const items = [
      doc('a', 'private-1'),
      doc('b', 'private-1'),
      doc('c', 'private-2', { status: 'utkast' }),
      doc('d', 'private-3', { active: false }),
    ];
    const printed = sheet(items, true);
    expect(printed.grunnlag).toBe('Eitt dokument frå den tekniske kartlegginga.');
    expect(printed.samandrag).toContain(
      'Rapporten byggjer på eitt dokument frå den tekniske kartlegginga.',
    );
    expect(JSON.stringify(printed)).not.toContain('private-');
    expect(sheet(items, false).grunnlag).toBe('2 dokument frå den tekniske kartlegginga.');
    expect(sheet([item('e'), ...items], true).grunnlag).toBe(
      'Ein samtale med leiinga 18. november 2026 og eitt dokument frå den tekniske kartlegginga.',
    );
  });

  it('keeps an approved action with no deadline, after dated actions, in preview and print', () => {
    for (const legacy of [true, false]) {
      const rows = sheet(
        [item('a', { due: null }), item('b'), item('c', { due: null, action: '' })],
        legacy,
      ).tiltak;
      expect(rows?.map((row) => row.action)).toEqual(['Tiltak b', 'Tiltak a']);
      expect(rows?.[1]?.due).toBe('Utan frist');
    }
  });

  it('a report from before it was a document is its approved comments, and stays that', () => {
    const items = [
      item('a'),
      item('b', { status: 'utkast' }),
      item('c', { comment: ' ', status: 'tom' }),
      item('d', { active: false }),
    ];
    const printed = JSON.stringify(sheet(items, true));
    expect(printed).toContain('Kommentar a');
    for (const gone of ['Kommentar b', 'Tittel b', 'Tiltak b', 'Tittel c', 'Tittel d', 'Utkast'])
      expect(printed, gone).not.toContain(gone);
    // The report as it is edited (2.43) has every finding that is in it, whatever is written yet.
    const now = sheet(items, false);
    expect(now.meta).toBe('ZZ Test AS · Desember 2026');
    expect(now.funn![0]!.blocks.map((b) => [b.item, b.comment])).toEqual([
      ['a', 'Kommentar a'],
      ['b', 'Kommentar b'],
      ['c', null],
    ]);
  });

  it('says of conversations only how many and when', () => {
    const one = sheet([item('a')], true);
    expect(one.samandrag).toBe(
      'Rapporten byggjer på ein samtale med leiinga. 1 punkt må følgjast opp. Det viktigaste først: Tittel a.',
    );
    expect(one.grunnlag).toBe('Ein samtale med leiinga 18. november 2026.');
    const two = sheet(
      [item('a'), item('b', { level: 'ok', talk: { id: 'talk-2', held_on: '2026-12-01' } })],
      true,
    );
    expect(two.samandrag).toContain('Rapporten byggjer på 2 samtalar med leiinga.');
    expect(two.samandrag).toContain('1 punkt må følgjast opp og 1 er i orden.');
    expect(two.grunnlag).toBe(
      'Ein samtale med leiinga 18. november og ein samtale med leiinga 1. desember 2026.',
    );
  });

  it('speaks the portal’s set of words and gives the round’s number as the client gets it', () => {
    const items = [
      item('a'),
      item('b'),
      item('c', { level: 'bor' }),
      item('d', { level: 'ok', due: null }),
    ];
    const round: SheetRound = {
      id: 'r',
      name: 'Runde 2',
      closed: '2026-12-01',
      respondents: 18,
      zone: 1,
      mean: 1.23,
      critical: 0.37,
    };
    const handling = sheet(items, true, HANDLING, round);
    expect(handling.samandrag).toContain(
      '2 punkt må følgjast opp, 1 bør rettast, og 1 er i orden.',
    );
    expect(handling.funn![0]!.blocks[0]!.source).toBe('Samtale med leiinga · Må følgjast opp');
    expect(handling.bra![0]!.source).toBe('Samtale med leiinga · I orden');
    expect(handling.tal).toEqual({
      zone: 1,
      zone_label: 'Samla vurdering i kartlegginga',
      zone_word: 'Bør rettast',
      zone_note: '59 av 100 poeng',
      respondents: 18,
      follow: 3,
    });
    expect(handling.sprak).toEqual(HANDLING);

    const farge = sheet(items, true, { ordsett: 'farge', kunde: 'ord' }, round);
    expect(farge.samandrag).toContain('2 punkt: raud, 1: gul, 1: grøn.');
    expect(farge.funn![0]!.blocks[0]!.source).toBe('Samtale med leiinga · Raud');
    expect(farge.tal).toMatchObject({
      zone_label: 'Sone i kartlegginga',
      zone_word: 'Gul',
      zone_note: '37 % av svara har høg risiko',
    });
    expect(JSON.stringify(farge)).not.toMatch(/poeng/);

    const tilstand = sheet(
      [item('a'), item('d', { level: 'ok' })],
      true,
      { ordsett: 'tilstand', kunde: 'poeng' },
      { ...round, zone: 3, mean: 2.4 },
    );
    expect(tilstand.samandrag).toContain('1 punkt: manglar, 1: ivaretatt.');
    expect(tilstand.tal).toMatchObject({ zone_word: 'Manglar', zone_note: '20 av 100 poeng' });
    // A hidden number says nothing under the word.
    expect(sheet(items, true, HANDLING, { ...round, mean: null }).tal!.zone_note).toBeNull();
    // The setting is part of the sheet, so its fingerprint (the read-through mark) follows it.
    expect(JSON.stringify(sheet(items, true, { ordsett: 'handling', kunde: 'ord' }))).not.toBe(
      JSON.stringify(sheet(items, true, HANDLING)),
    );
  });
});
