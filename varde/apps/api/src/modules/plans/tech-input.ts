// The bodies of the routes of «Teknisk» (2.30). A finding is saved as a whole against the version it was
// opened with (`version`: when the row was last changed), a review by field against what the field said: a
// change made on another screen is never written over.
import { BadRequestException, ConflictException } from '@nestjs/common';
import { z } from 'zod';
import { areaField } from '../insight/report-input.js';
import { CHECK_STATES, MAX_LINE, MAX_POINTS, parseList } from './tech-checks.js';

export const PRIORITIES = ['hog', 'middels', 'lag'] as const;
export type Priority = (typeof PRIORITIES)[number];
export const PRIORITY_WORD: Record<Priority, string> = {
  hog: 'Høg',
  middels: 'Middels',
  lag: 'Låg',
};

/** Control characters other than line breaks and tabs are no text a client reads. */
const CONTROL = /[^\P{Cc}\n\t]/u;
export const text = (max: number) =>
  z
    .string()
    .max(max)
    .refine((t) => !CONTROL.test(t))
    .transform((t) => t.trim());
export const line = (max: number) => text(max).refine((t) => !t.includes('\n'));
/** A day as the date field gives it; «2026-02-31» is no day. */
export const day = z
  .string()
  .regex(/^20\d{2}-\d{2}-\d{2}$/)
  .refine((d) => {
    const at = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(d);
  });
export const area = areaField;
export const priority = z.enum(PRIORITIES);
const version = z.iso.datetime();

export const CreateReview = z.strictObject({
  name: line(160).refine((t) => t.length > 0),
  held_on: day.nullish(),
  /** The report in the bank («Dokument») to read the findings from. */
  document: z.uuid().nullish(),
  /** Where the control points come from; nothing: an empty list to write in. */
  points: z
    .union([
      z.literal('suggested'),
      z.strictObject({ list: z.uuid() }),
      z.strictObject({ review: z.uuid() }),
    ])
    .nullish(),
});
export type CreateReview = z.infer<typeof CreateReview>;

const said = {
  name: line(160).refine((t) => t.length > 0),
  held_on: day.nullable(),
  scope: text(4000),
  summary: text(4000),
  in_order: text(4000),
  unchecked: text(4000),
};
export const REVIEW_FIELDS = Object.keys(said) as (keyof typeof said)[];
/** A review is written by several at once, so it is saved by field: each one names what it replaces
 * (`expect`), as the fields of a conversation do, and a control point is set by itself — an answer another
 * screen gave meanwhile is neither in the way nor written over. */
export const SaveReview = z
  .strictObject({
    ...said,
    expect: z.strictObject(said).partial(),
    /** Answers by the id of the point; null takes one back. */
    points: z.record(z.uuid(), z.enum(CHECK_STATES).nullable()),
  })
  .partial()
  .refine((b) => REVIEW_FIELDS.every((k) => b[k] === undefined || b.expect?.[k] !== undefined));
export type SaveReview = z.infer<typeof SaveReview>;

const finding = {
  priority,
  area,
  title: line(200).refine((t) => t.length > 0),
  place: line(400).default(''),
  detail: text(4000).default(''),
  advice: text(4000).default(''),
};
export const CreateFinding = z.strictObject({
  kind: z.enum(['funn', 'steg']).default('funn'),
  ...finding,
});
export type CreateFinding = z.infer<typeof CreateFinding>;
export const SaveFinding = z.strictObject({ version, ...finding });
export type SaveFinding = z.infer<typeof SaveFinding>;

/** A list as people write it: «# Gruppe», then a point per line. */
export const listContent = z
  .string()
  .max(60_000)
  .refine((t) => !CONTROL.test(t))
  .refine((t) => {
    const points = parseList(t);
    return (
      points.length <= MAX_POINTS &&
      points.every((p) => p.text.length <= MAX_LINE && p.group.length <= 80)
    );
  });
/** The list of one review: `expect` is the text it was edited from. */
export const SavePoints = z.strictObject({ content: listContent, expect: z.string().max(60_000) });
export type SavePoints = z.infer<typeof SavePoints>;
export const CreateList = z.strictObject({
  name: line(120).refine((t) => t.length > 0),
  content: listContent,
});
export const SaveList = CreateList.extend({ version });
export type SaveList = z.infer<typeof SaveList>;

export const Versioned = z.strictObject({ version });

export function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) {
    const long = r.error.issues.some((i) => i.code === 'too_big');
    throw new BadRequestException(
      long ? 'Ein av tekstane er for lang.' : 'Kontroller opplysningane.',
    );
  }
  return r.data;
}

/** The next version of a row: always later than the one it replaces, also within one millisecond. */
export const after = (version: string) =>
  new Date(Math.max(Date.now(), new Date(version).getTime() + 1));

/** The 409 of a form that was opened before somebody else saved. */
export const stale = (by: string | null) =>
  new ConflictException(
    `${by ?? 'Nokon'} har lagra ei endring sidan du opna skjemaet. Last inn på nytt og prøv igjen.`,
  );

/** «2026-12-23» of a stored day, and back. */
export const dayOf = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
export const toDay = (d: string | null | undefined) => (d ? new Date(`${d}T00:00:00Z`) : null);
/** Today in Norway, whatever the server's clock is set to. */
export const today = (now = new Date()) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo' }).format(now);
