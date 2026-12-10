// Eitt språk (2.27, concept of 10.12): the words for how serious something is and whether what goes to the
// client shows points or words are one setting each for the whole portal (`sprak`); whether a person sees
// points or words on the screens is that person's own choice (`visning:<actor>`). Both are written to
// AuditLog. Nothing here changes an answer or a rating: only how they are shown.
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';

export const Ordsett = z.enum(['handling', 'farge', 'tilstand']);
export const Visning = z.enum(['poeng', 'ord']);
export const SprakInput = z.strictObject({ ordsett: Ordsett, kunde: Visning });
export const VisningInput = z.strictObject({ visning: Visning });
export type Sprak = z.infer<typeof SprakInput>;
export type VisningValue = z.infer<typeof Visning>;

/** Until someone saves the setting: the words of «Innsikt» and points, as the concept recommends. */
export const SPRAK_STANDARD: Sprak = { ordsett: 'handling', kunde: 'poeng' };
const KEY = 'sprak';
const personKey = (who: string) => `visning:${who}`;

@Injectable()
export class SprakService {
  constructor(private readonly prisma: PrismaService) {}

  /** The portal's setting; `saved` says whether someone has saved it or it is the default. */
  async sprak(db: Prisma.TransactionClient = this.prisma): Promise<Sprak & { saved: boolean }> {
    const row = await db.appSetting.findUnique({ where: { key: KEY } });
    const stored = row ? SprakInput.safeParse(row.value) : null;
    return stored?.success ? { ...stored.data, saved: true } : { ...SPRAK_STANDARD, saved: false };
  }

  /** The portal's setting with this person's own choice of points or words (points until chosen). */
  async forPerson(who: string): Promise<Sprak & { saved: boolean; visning: VisningValue }> {
    const [sprak, row] = await Promise.all([
      this.sprak(),
      this.prisma.appSetting.findUnique({ where: { key: personKey(who) } }),
    ]);
    const own = row ? VisningInput.safeParse(row.value) : null;
    return { ...sprak, visning: own?.success ? own.data.visning : 'poeng' };
  }

  async save(value: Sprak, who: string) {
    await this.write(KEY, value, who, 'settings.sprak');
    return this.forPerson(who);
  }

  async saveVisning(value: z.infer<typeof VisningInput>, who: string) {
    await this.write(personKey(who), value, who, 'settings.visning');
    return this.forPerson(who);
  }

  private write(key: string, value: object, who: string, what: string) {
    return this.prisma.$transaction(async (tx) => {
      const json = value as Prisma.InputJsonValue;
      await tx.appSetting.upsert({
        where: { key },
        create: { key, value: json, updated_by: who },
        update: { value: json, updated_by: who, updated_at: new Date() },
      });
      await tx.auditLog.create({
        data: { who, what, target: `app_setting:${key.startsWith('visning:') ? 'visning' : key}` },
      });
    });
  }
}
