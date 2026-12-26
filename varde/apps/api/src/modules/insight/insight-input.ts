// What a highlight is (2.23, Kundeinnsikt): its kinds, its levels, the reference of each kind and the
// canonical key (`source`) the unique constraint holds, so one fact is marked once per client.
import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';

/** Kinds of the table. `document` is marked in the document (2.25), `manual` written in the report (2.43): neither
 * is a mark of something the portal has found. */
export const KINDS = ['theme', 'finding', 'interview', 'document', 'manual', 'tech'] as const;
export type Kind = (typeof KINDS)[number];
export const RESERVED: readonly Kind[] = ['document', 'manual'];
export const LEVELS = ['kritisk', 'bor', 'ok'] as const;
export type Level = (typeof LEVELS)[number];

const QUESTION_ID = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const question = z.string().regex(QUESTION_ID);

export const ThemeRef = z.strictObject({ round: z.uuid(), theme: question });
export const FindingRef = z.strictObject({ finding: z.uuid() });
export const InterviewRef = z.strictObject({ interview: z.uuid(), question });
/** A finding of a done technical review (2.30). */
export const TechRef = z.strictObject({ tech: z.uuid() });

export const MarkInput = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('theme'), ref: ThemeRef }),
  z.strictObject({ kind: z.literal('finding'), ref: FindingRef }),
  z.strictObject({ kind: z.literal('interview'), ref: InterviewRef }),
  z.strictObject({ kind: z.literal('tech'), ref: TechRef }),
]);
export type MarkInput = z.infer<typeof MarkInput>;

/** The body of «Høgdepunkt»; a reserved kind is refused by name before its reference is read. */
export function parseMark(body: unknown): MarkInput {
  const kind = (body as { kind?: unknown } | null)?.kind;
  if (typeof kind === 'string' && (RESERVED as readonly string[]).includes(kind))
    throw new BadRequestException('Marker utdrag i dokumentet, og skriv eigne punkt i rapporten.');
  const r = MarkInput.safeParse(body);
  if (!r.success) throw new BadRequestException('Kontroller opplysningane.');
  return r.data;
}

/** The canonical key of a reference: what makes a second mark of the same fact the same row. */
export function sourceOf(input: MarkInput): string {
  if (input.kind === 'theme') return `${input.ref.round}:${input.ref.theme}`;
  if (input.kind === 'finding') return input.ref.finding;
  if (input.kind === 'tech') return input.ref.tech;
  return `${input.ref.interview}:${input.ref.question}`;
}

/** Default level of a source (decision of the brief for 2.23): the finding's level, the theme's zone,
 * the conversation's rating. The admin may change it in the report builder (2.24). */
export const FINDING_LEVEL: Record<'high' | 'medium', Level> = { high: 'kritisk', medium: 'bor' };
/** Zone 0 grøn, 1 gul, 2 oransje, 3 raud. */
export const ZONE_LEVEL: readonly Level[] = ['ok', 'bor', 'bor', 'kritisk'];
/** What is low is still something to put right: only a control point can be «i orden». */
export const PRIORITY_LEVEL: Record<string, Level> = { hog: 'kritisk', middels: 'bor', lag: 'bor' };
export const RATING_LEVEL: Record<'manglar' | 'forbetring' | 'ivaretatt', Level> = {
  manglar: 'kritisk',
  forbetring: 'bor',
  ivaretatt: 'ok',
};
