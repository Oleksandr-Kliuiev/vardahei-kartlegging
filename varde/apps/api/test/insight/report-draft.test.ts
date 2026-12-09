// 2.24 «Skriv forslag» without a model, as pure functions: what a draft of a marked question of a
// conversation is made of (the rating, the guide's criterion for it, «Konklusjon og tiltak», the chosen
// catalogue actions) in both lengths, the guide's own short name of a question, and the sheet: print holds
// approved comments only, and a conversation is on it only as «ein samtale med leiinga» and its day.
import { describe, expect, it } from 'vitest';
import { findingDraft, interviewDraft, sentence } from '../../src/modules/insight/report-draft.js';
import { composeSheet, type SheetItem } from '../../src/modules/insight/report-sheet.js';
import type { DraftSource } from '../../src/modules/interviews/interview-draft.js';
import { guideQuestions, ownShort } from '../../src/modules/interviews/interview-view.js';

const RATED = 'I samtalen med leiinga vart dette vurdert som «Manglar».';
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
    expect(interviewDraft(source(), 'kort', false)).toEqual({
      comment: RATED,
      action: '',
      note: 'Kriterium i guiden: «Ingen har ansvaret, og tilsette veit ikkje kven dei skal gå til»',
    });
    expect(interviewDraft(source({ criterion: 'Inga trening.' }), 'lang', false)).toEqual({
      comment: RATED,
      action: '',
      note: 'Kriterium i guiden: «Inga trening»',
    });
  });

  it('short: the rating and the conclusion', () => {
    const d = interviewDraft(source({ conclusion: 'Pek ut éin IT-ansvarleg' }), 'kort', false);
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
    );
    expect(d).toEqual({
      comment: `${RATED} Pek ut éin IT-ansvarleg. IT-ansvarleg: Éin person med namn og vara.`,
      action: 'IT-ansvarleg og Varslingsliste.',
      note: 'Kriterium i guiden: «Ingen har ansvaret, og tilsette veit ikkje kven dei skal gå til» · Seminartema: «Roller»',
    });
  });

  it('a guide without criteria and no conclusion gives the rating alone; what is in order has no action line', () => {
    const d = interviewDraft(source({ criterion: null, rating: 'ivaretatt' }), 'lang', true);
    expect(d.comment).toBe('I samtalen med leiinga vart dette vurdert som «Ivaretatt».');
    expect(d.action).toBe('');
  });
});

describe('findingDraft', () => {
  const f = {
    key: 'tryggleik.f8',
    tal: '6 av 14',
    text: 'brukar same passord fleire stader',
    action: 'Ein passordhandterar gjer det enkelt å ha eit unikt passord overalt',
  };
  it('does not repeat the finding’s sentence under an item that has it as its title', () => {
    expect(findingDraft(f, null, 'kort', false, true).comment).toBe(
      'Ein passordhandterar gjer det enkelt å ha eit unikt passord overalt.',
    );
  });
  it('says the finding where the title is somebody’s own words', () => {
    expect(findingDraft(f, null, 'kort', false).comment).toBe(
      '6 av 14 brukar same passord fleire stader. Ein passordhandterar gjer det enkelt å ha eit unikt passord overalt.',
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
  const ALL = { samandrag: true, tal: true, tiltak: true, funn: true, bra: true, grunnlag: true };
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
  const sheet = (items: SheetItem[], print: boolean) =>
    composeSheet({
      client: 'Daco',
      now: new Date('2026-12-08T10:00:00Z'),
      sections: ALL,
      items,
      latest: null,
      rounds: new Map(),
      k: 3,
      print,
    });

  it('prints approved comments only, whatever the gate let through', () => {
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
    const screen = sheet(items, false);
    expect(screen.meta).toBe('Daco · Desember 2026 · Utkast');
    expect(screen.funn![0]!.blocks.map((b) => [b.item, b.draft, b.comment])).toEqual([
      ['a', false, 'Kommentar a'],
      ['b', true, 'Kommentar b'],
      ['c', false, null],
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
});
