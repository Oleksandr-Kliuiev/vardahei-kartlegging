// The words a client reads about a finding (2.41): Vardahei's own for the rule when somebody has written them,
// else the standard ones, else the rule's advice — a rule nobody has written for still says something. They are
// read by the client report, the report of a round and the measures panel, and written in the rule editor.
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { areaField } from '../insight/report-input.js';
import { type ClientText, STANDARD } from './client-text-standard.js';

const ACTION = 300;
const WHY = 1200;
const two = (max: number, min: 0 | 1) => {
  const text = z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((s) => !/[^\P{Cc}\n]/u.test(s));
  return z.strictObject({ nn: text, en: text });
};
export const ClientTextInput = z.strictObject({
  area: areaField,
  action: two(ACTION, 1).refine((v) => !/\n/.test(v.nn + v.en)),
  why: two(WHY, 0),
  /** When the words on the screen were written; null: the standard ones. */
  expect: z.string().max(40).nullable(),
});
export type ClientTextInput = z.infer<typeof ClientTextInput>;

type Db = Pick<Prisma.TransactionClient, 'findingClientText'>;
const own = (row: { area: string; action: unknown; why: unknown }): ClientText => ({
  area: row.area,
  action: row.action as ClientText['action'],
  why: row.why as ClientText['why'],
});

/** The words of each rule that has some; a rule without is not in the map. */
export async function clientTexts(
  db: Db,
  keys: readonly string[],
): Promise<Map<string, ClientText>> {
  const out = new Map<string, ClientText>();
  if (!keys.length) return out;
  for (const k of keys) if (STANDARD[k]) out.set(k, STANDARD[k]);
  const rows = await db.findingClientText.findMany({ where: { rule_key: { in: [...keys] } } });
  for (const r of rows) out.set(r.rule_key, own(r));
  return out;
}

@Injectable()
export class ClientTexts {
  constructor(private readonly prisma: PrismaService) {}

  /** What the editor shows: the words in use, whether they are Vardahei's own, and the standard ones. */
  async view(key: string) {
    const row = await this.prisma.findingClientText.findUnique({ where: { rule_key: key } });
    const standard = STANDARD[key] ?? null;
    return {
      text: row ? own(row) : standard,
      standard,
      written: row ? { at: row.updated_at, by: row.updated_by } : null,
    };
  }

  /** Only what is said to the client: never which answers make a finding, so no new version of the rule. */
  async save(
    key: string,
    input: ClientTextInput | { expect: string | null; reset: true },
    who: string,
  ) {
    const rule = await this.prisma.findingRule.findFirst({
      where: { key },
      select: { channel: true },
    });
    if (!rule) throw new NotFoundException('Regelen finst ikkje.');
    if (rule.channel !== 'aggregate')
      throw new BadRequestException('Funn frå leiardelen kjem aldri med i ein rapport til kunden.');
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`finding_client_text:${key}`}, 0))`;
      const now = await tx.findingClientText.findUnique({ where: { rule_key: key } });
      if ((now?.updated_at.toISOString() ?? null) !== input.expect)
        throw new ConflictException(
          'Nokon har endra teksten i mellomtida. Last sida på nytt før du lagrar.',
        );
      if ('reset' in input) await tx.findingClientText.deleteMany({ where: { rule_key: key } });
      else {
        const { area, action, why } = input;
        const data = { area, action, why, updated_by: who, updated_at: new Date() };
        await tx.findingClientText.upsert({
          where: { rule_key: key },
          create: { rule_key: key, ...data },
          update: data,
        });
      }
      await tx.auditLog.create({
        data: {
          who,
          what: 'findings.client_text',
          target: `rule:${key}`,
          details: { standard: 'reset' in input },
        },
      });
    });
    return this.view(key);
  }
}
