// What the report of a client is made of (2.24, «Rapport»): its sections, the areas, dues and comment
// states of an item in the words of the concept (`OMR`, `NAAR`, `KJELDE`; the word of a level is the portal's
// set, sprak-ord.ts), and the bodies of its routes.
// Every field is saved against the value the screen last saw (`expect`), as a conversation's fields are.
import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { LEVELS } from './insight-input.js';

/** «endring» is «Sidan førre rapport», «uvisst» «Ikkje kontrollert og opne spørsmål» (2.41), «vidare» «Vegen
 * vidare» (2.42). */
export const SECTIONS = [
  'samandrag',
  'tal',
  'endring',
  'tiltak',
  'funn',
  'bra',
  'uvisst',
  'vidare',
  'grunnlag',
] as const;
export type Section = (typeof SECTIONS)[number];
export const TONES = ['kort', 'lang'] as const;
export type Tone = (typeof TONES)[number];

/** The six areas of the concept, in its order, and «Anna» last. */
export const OMR = {
  innlogging: 'Innlogging og tilgangar',
  nett: 'Nettverk',
  einingar: 'PC-ar og einingar',
  backup: 'Backup og beredskap',
  folk: 'Vanar og opplæring',
  program: 'Programvare og lisensar',
  anna: 'Anna',
} as const;
/** One of the seven, or a name of its own (23.12): what a client needs is not always foreseen. */
export type Area = string;
export const AREAS: readonly Area[] = Object.keys(OMR);
/** A name of one's own is a heading like the others, however it was typed. */
export const areaName = (area: Area): string =>
  (OMR as Record<string, string>)[area] ?? area.charAt(0).toUpperCase() + area.slice(1);
/** The areas in use in the order they are shown: the known ones, then the own names, «Anna» last. */
export function sortAreas(used: Iterable<Area>): Area[] {
  const own = new Set(used);
  const known = AREAS.filter((a) => a !== 'anna' && own.has(a));
  const free = [...own].filter((a) => !AREAS.includes(a)).sort((a, b) => a.localeCompare(b, 'nb'));
  return [...known, ...free, ...(own.has('anna') ? ['anna'] : [])];
}

export const NAAR = {
  no: 'Så snart som mogleg',
  tre: 'Innan tre månader',
  seks: 'Innan seks månader',
} as const;
export type Due = keyof typeof NAAR;
export const DUES = Object.keys(NAAR) as Due[];

export const KJELDE = {
  runde: 'Kartlegging blant tilsette',
  samtale: 'Samtale med leiinga',
  dok: 'Teknisk kartlegging',
} as const;

export type Status = 'tom' | 'utkast' | 'godkjend';

/** Longest text of a field: a comment is a paragraph or two, a title and an action one line. */
const LONG = 4000;
const LINE = 300;
const text = (max: number) => z.string().max(max);
const INTRO = 2000;

const flag = z.boolean();
export const ReportFieldInput = z.union([
  z.strictObject({ field: z.enum(SECTIONS), value: flag, expect: flag }),
  // «Eg har lese gjennom»: `seen` is the fingerprint of the print sheet the screen showed (GET's
  // `report.mark`), so the mark is set for what the person read and nothing newer.
  z.strictObject({
    field: z.literal('read'),
    value: flag,
    expect: flag,
    seen: z.string().max(64).optional(),
  }),
  z.strictObject({ field: z.literal('tone'), value: z.enum(TONES), expect: z.enum(TONES) }),
  z.strictObject({ field: z.literal('intro'), value: text(INTRO), expect: text(LONG) }),
]);
export type ReportFieldInput = z.infer<typeof ReportFieldInput>;

/** «Nettverk» written by hand is the known area, not a second one with the same name. */
export const areaField = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine((a) => !/\p{Cc}/u.test(a))
  .transform(
    (a) => Object.entries(OMR).find(([, name]) => name.toLowerCase() === a.toLowerCase())?.[0] ?? a,
  );
const due = z.enum(DUES as [Due, ...Due[]]).nullable();
const level = z.enum(LEVELS);
export const ItemFieldInput = z.discriminatedUnion('field', [
  z.strictObject({ field: z.literal('included'), value: flag, expect: flag }),
  z.strictObject({ field: z.literal('area'), value: areaField, expect: areaField }),
  z.strictObject({ field: z.literal('due'), value: due, expect: due }),
  z.strictObject({ field: z.literal('level'), value: level, expect: level }),
  z.strictObject({ field: z.literal('title'), value: text(LINE), expect: text(LONG) }),
  z.strictObject({ field: z.literal('action'), value: text(LINE), expect: text(LONG) }),
  z.strictObject({ field: z.literal('comment'), value: text(LONG), expect: text(LONG) }),
  z.strictObject({ field: z.literal('note'), value: text(LONG), expect: text(LONG) }),
]);
export type ItemFieldInput = z.infer<typeof ItemFieldInput>;

/** The points to follow up in the order somebody wants them (2.42), all of them. */
export const OrderInput = z.strictObject({ items: z.array(z.uuid()).min(1).max(500) });

/** «Skriv forslag» names the comment the screen shows, so a stale screen is refused. */
export const ExpectComment = z.strictObject({ expect: text(LONG) });
/** «Godkjenn» names every text of the item the client reads as the screen shows it: the comment, and
 * the title and the action line (another screen may have changed those meanwhile). */
export const ApproveInput = z.strictObject({
  expect: text(LONG),
  title: text(LONG).optional(),
  action: text(LONG).optional(),
});
export type ApproveInput = z.infer<typeof ApproveInput>;

/** Control characters other than line breaks and tabs cannot be stored as text the client reads. */
const CONTROL = /[^\P{Cc}\n\t]/u;

function parse<T>(schema: z.ZodType<T>, body: unknown, what: string): T {
  const r = schema.safeParse(body);
  if (!r.success) {
    const long = r.error.issues.some((i) => i.code === 'too_big');
    throw new BadRequestException(long ? `${what} er for lang.` : 'Kontroller opplysningane.');
  }
  return r.data;
}

export function parseReportField(body: unknown): ReportFieldInput {
  const input = parse(ReportFieldInput, body, 'Innleiinga');
  if (input.field === 'intro' && CONTROL.test(input.value))
    throw new BadRequestException('Teksten har teikn som ikkje kan lagrast.');
  return input;
}
export function parseItemField(body: unknown): ItemFieldInput {
  const input = parse(ItemFieldInput, body, 'Teksten');
  if (typeof input.value === 'string') {
    if (CONTROL.test(input.value))
      throw new BadRequestException('Teksten har teikn som ikkje kan lagrast.');
    // A title and an action line are one line each on the sheet.
    if ((input.field === 'title' || input.field === 'action') && /\n/.test(input.value))
      throw new BadRequestException('Skriv dette på éi linje.');
  }
  return input;
}
export function parseApprove(body: unknown): ApproveInput {
  return parse(ApproveInput, body, 'Teksten');
}
export function parseExpect(body: unknown): string {
  return parse(ExpectComment, body, 'Teksten').expect;
}
/** «Merk som sendt» or «Angre» (2.29). */
const fingerprint = z.string().regex(/^[a-f0-9]{32}$/);
const SentInput = z.strictObject({
  sent: z.boolean(),
  seen: fingerprint,
  version: z.number().int().positive(),
});
export type SentInput = z.infer<typeof SentInput>;
export function parseSent(body: unknown): SentInput {
  return parse(SentInput, body, 'Merket');
}
export function parsePrint(body: unknown) {
  return parse(z.strictObject({ confirm: fingerprint.optional() }), body ?? {}, 'Merket').confirm;
}
