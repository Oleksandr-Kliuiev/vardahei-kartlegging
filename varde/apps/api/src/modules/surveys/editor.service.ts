import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { z } from 'zod';
import { emptyTexts, unfinishedIn, unfinishedTexts } from '@varde/schema/template/respondent-texts';
import { TemplateContentShape, type TemplateContent } from '@varde/schema/template/template';
import type { LocalizedText } from '@varde/schema/template/texts';
import { PrismaService } from '../../prisma/prisma.service.js';
import { namesOf } from '../auth/people.js';
import { contentHash, sourceHash } from './hashes.js';
import { type FrozenChange, frozenBefore, PublishService } from './publish.service.js';
import { createOwnRules, versionOf } from '../findings/own-rules.js';
import { MetricsService } from '../metrics/metrics.service.js';
import { createEditorMetrics, editorMetricPrefix } from './editor-metrics.js';
import { SettingsService } from './settings.service.js';
import { keyOf, starterContent } from './starters.js';
import { withStandardCriteria } from './interview-guide.js';
import {
  emptyContent,
  issues,
  validated,
  validatedDraft,
  type TemplateInput,
  type DraftInput,
  type SaveInput,
} from './editor-contract.js';

/** The name of a copy: nynorsk from the form, the other languages empty for «Omsetjing». */
function renamed(text: LocalizedText, title: string): LocalizedText {
  return {
    nn: title,
    ...(text.en === undefined ? {} : { en: '' }),
    ...(text.nb === undefined ? {} : { nb: '' }),
  };
}

/** A copy is a survey of its own (2.44): the locks of the one it came from hold a comparison with rounds the copy
 * does not have, so its questions can be changed and taken out like any others. */
function unlocked(c: TemplateContent): TemplateContent {
  return {
    ...c,
    questions: c.questions.map((q) => {
      const own = { ...q };
      delete own.frozen;
      delete own.anchor_key;
      return own;
    }),
  };
}

/** What is left before a draft can be published: issues, empty texts, languages not approved. */
function leftOf(v: { content: unknown; translation_acceptance: unknown }): number {
  const shape = TemplateContentShape.safeParse(v.content);
  if (!shape.success) return Math.max(1, issues(v.content).length);
  const c = shape.data,
    hash = sourceHash(c);
  const accepted = v.translation_acceptance as Record<string, { source_hash?: string } | undefined>;
  // A language counts until it is approved for this source and every required text is written in it,
  // as publishing demands (2.16 review).
  const unfinished = unfinishedTexts(c);
  const languages = c.required_languages.filter(
    (l) =>
      accepted[l]?.source_hash !== hash ||
      // Written in Nynorsk but not in this language (an empty Nynorsk text counts once, above).
      unfinished.some((t) => t.text.nn.trim() && !(t.text[l] ?? '').trim()),
  ).length;
  return issues(c).length + emptyTexts(c).length + languages;
}

/** Texts still to be translated, in the language that lacks most (2.44): «1 ting att» hid forty of them. */
function missingOf(content: unknown): { lang: string; texts: number } | null {
  const shape = TemplateContentShape.safeParse(content);
  if (!shape.success) return null;
  return shape.data.required_languages
    .filter((lang) => lang !== 'nn')
    .map((lang) => ({ lang, texts: unfinishedIn(shape.data, lang).length }))
    .reduce<{ lang: string; texts: number } | null>(
      (most, x) => (x.texts > (most?.texts ?? 0) ? x : most),
      null,
    );
}

@Injectable()
export class EditorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly publisher: PublishService,
    private readonly settings: SettingsService,
    private readonly metrics: MetricsService,
  ) {}

  /** The library (2.16): each survey by its title, with its versions, rounds and open draft. */
  async list() {
    const templates = await this.prisma.surveyTemplate.findMany({
      orderBy: { key: 'asc' },
      include: {
        versions: {
          where: { deleted_at: null },
          orderBy: { version_no: 'desc' },
          select: {
            id: true,
            version_no: true,
            label: true,
            status: true,
            identification: true,
            required_languages: true,
            created_at: true,
            published_at: true,
            published_by: true,
            content: true,
            translation_acceptance: true,
            _count: { select: { rounds: true, interview_rounds: true } },
          },
        },
        _count: { select: { versions: { where: { deleted_at: { not: null } } } } },
      },
    });
    const names = await namesOf(
      this.prisma,
      templates.flatMap((t) => t.versions.map((v) => v.published_by)),
    );
    // A draft in the trash keeps its number and its name, so the next draft goes on after it (14.12).
    const last = new Map(
      (
        await this.prisma.templateVersion.groupBy({
          by: ['template_id'],
          _max: { version_no: true },
        })
      ).map((row) => [row.template_id, row._max.version_no ?? 0]),
    );
    return templates
      .filter((t) => t.versions.length > 0)
      .map((t) => {
        const latest = t.versions[0]?.content as Partial<TemplateContent> | undefined;
        const draft = t.versions.find((v) => v.status === 'draft');
        return {
          id: t.id,
          key: t.key,
          audience: t.audience,
          title: t.name?.trim() || latest?.intro?.title?.nn?.trim() || t.key,
          // The title inside the latest version, so the page can say what respondents read.
          content_title: latest?.intro?.title?.nn?.trim() || null,
          name: t.name,
          question_count: latest?.questions?.length ?? 0,
          languages: t.required_languages,
          rounds: t.versions.reduce((n, v) => n + v._count.rounds, 0),
          // Conversation rounds on any version (11.11): a survey in use cannot be deleted.
          interview_rounds: t.versions.reduce((n, v) => n + v._count.interview_rounds, 0),
          // Drafts in the trash: deleting the whole survey takes them too, and the question says so (15.12).
          trashed: t._count.versions,
          draft: draft
            ? {
                id: draft.id,
                version_no: draft.version_no,
                left: leftOf(draft),
                missing: missingOf(draft.content),
              }
            : null,
          next_version_no: (last.get(t.id) ?? 0) + 1,
          versions: t.versions.map((v) => ({
            id: v.id,
            label: v.label,
            version_no: v.version_no,
            status: v.status,
            identification: v.identification,
            required_languages: v.required_languages,
            created_at: v.created_at,
            published_at: v.published_at,
            published_by: v.published_by ? (names[v.published_by] ?? null) : null,
            rounds: v._count.rounds,
          })),
        };
      });
  }
  /**
   * A new name for the survey in Varde (11.11), without a new version: the library, the pickers and
   * «Samtalar» show it at once. Published versions are untouched (they cannot change), so a respondent
   * still reads the title that was published. An empty name falls back to that title.
   */
  async rename(id: string, name: string, who: string) {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.surveyTemplate.findUnique({ where: { id }, select: { name: true } });
      if (before === null) throw new NotFoundException('Skjemaet finst ikkje.');
      const after = name.trim() || null;
      if (before.name === after) return { name: after };
      await tx.surveyTemplate.update({ where: { id }, data: { name: after } });
      await tx.auditLog.create({
        data: {
          who,
          what: 'surveys.rename',
          target: `survey_template:${id}`,
          // The old name, so the journal reads without the row it describes.
          details: { from: before.name, to: after },
        },
      });
      return { name: after };
    });
  }
  /**
   * Deletes a survey whole, published versions and all (11.11), when nothing uses it: no round, no
   * conversation round, no FUNN rule built on its own numbers. A published version stays immutable for
   * everything else; the trigger lets this one transaction through (SET LOCAL varde.slett_skjema).
   * Its notes go with it, and so do the per-version numbers a publish made (`auto.<version>.`).
   */
  async remove(id: string, who: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM survey_template WHERE id = ${id}::uuid FOR UPDATE`;
      const t = await tx.surveyTemplate.findUnique({
        where: { id },
        include: {
          versions: {
            orderBy: { version_no: 'desc' },
            select: {
              id: true,
              label: true,
              status: true,
              content: true,
              _count: { select: { rounds: true, interview_rounds: true } },
            },
          },
        },
      });
      if (t === null) throw new NotFoundException('Skjemaet finst ikkje.');
      const rounds = t.versions.reduce((n, v) => n + v._count.rounds, 0);
      const talks = t.versions.reduce((n, v) => n + v._count.interview_rounds, 0);
      if (rounds + talks > 0)
        throw new ConflictException(
          talks > 0
            ? `Skjemaet er brukt i ${talks} ${talks === 1 ? 'samtalerunde' : 'samtalerundar'}. Slett dei først.`
            : `Skjemaet er brukt i ${rounds} ${rounds === 1 ? 'runde' : 'rundar'}, så det kan ikkje slettast.`,
        );
      await this.unplanned(tx, id);
      const prefixes = t.versions.map((v) => editorMetricPrefix(v.id));
      const rules = await tx.findingRule.findMany({ select: { key: true, definition: true } });
      // The findings the survey carries itself (2.44) go with it.
      const mine = rules
        .map((r) => r.key)
        .filter((k) => k.startsWith(`${t.key}.`) && versionOf(k) !== null);
      const used = rules.filter(
        (r) =>
          !mine.includes(r.key) && prefixes.some((p) => JSON.stringify(r.definition).includes(p)),
      );
      if (used.length > 0)
        throw new ConflictException(
          `Funn-regelen «${used[0]!.key}» byggjer på tala i skjemaet. Ta regelen bort først.`,
        );
      await tx.$executeRaw`SELECT set_config('varde.slett_skjema', 'on', true)`;
      await tx.findingClientText.deleteMany({ where: { rule_key: { in: mine } } });
      await tx.findingRule.deleteMany({ where: { key: { in: mine } } });
      for (const p of prefixes)
        await tx.metricDefinition.deleteMany({ where: { key: { startsWith: p } } });
      await tx.templateVersion.deleteMany({ where: { template_id: id } });
      await tx.surveyTemplate.delete({ where: { id } });
      const latest = t.versions[0]?.content as Partial<TemplateContent> | undefined;
      await tx.auditLog.create({
        data: {
          who,
          what: 'surveys.delete',
          target: `survey_template:${id}`,
          // What it was, so the journal reads without the rows that are gone.
          details: {
            title: t.name?.trim() || latest?.intro?.title?.nn?.trim() || t.key,
            key: t.key,
            versions: t.versions.map((v) => `${v.label}:${v.status}`),
          },
        },
      });
      return { id };
    });
  }
  /** One version for the workshop, with the names of who approved and published it. */
  async view(id: string) {
    const v = await this.get(id);
    const accepted = Object.values(
      v.translation_acceptance as Record<string, { accepted_by?: string } | undefined>,
    ).map((a) => a?.accepted_by);
    const basis = Object.values(
      v.acceptance_basis as Record<string, { by?: string } | undefined>,
    ).map((a) => a?.by);
    // Every question id any version of the survey has used (2.18 review): a new question never gets
    // the id of a deleted one, so earlier answers and notes never attach to a different question.
    const ids = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT DISTINCT q->>'id' AS id
      FROM template_version, jsonb_array_elements(content->'questions') AS q
      WHERE template_id = ${v.template_id}::uuid AND jsonb_typeof(content->'questions') = 'array'`;
    return {
      ...v,
      people: await namesOf(this.prisma, [v.published_by, ...accepted, ...basis]),
      used_ids: ids.map((r) => r.id).filter(Boolean),
      frozen_before: v.status === 'published' ? await this.frozenBefore(v) : [],
    };
  }
  /** Locked questions of the versions before this one that it does without (2.44): one that comes back is still
   * locked, and the workshop asks of its changes what publishing asks. */
  private async frozenBefore(v: { template_id: string; version_no: number }) {
    const published = await this.prisma.templateVersion.findMany({
      where: {
        template_id: v.template_id,
        status: 'published',
        version_no: { lte: v.version_no },
      },
      orderBy: { version_no: 'desc' },
      select: { content: true },
    });
    return frozenBefore(published.map((x) => x.content as unknown as TemplateContent));
  }
  async get(id: string) {
    const version = await this.prisma.templateVersion.findUnique({
      where: { id },
      include: { template: true },
    });
    if (!version || version.deleted_at) throw new NotFoundException('Versjonen finst ikkje.');
    return version;
  }
  private audit(tx: Prisma.TransactionClient, who: string, what: string, id: string) {
    return tx.auditLog.create({
      data: { who, what: `surveys.${what}`, target: `template_version:${id}` },
    });
  }
  /** A free key for a title: the title's own, else with -2, -3 … */
  private async freeKey(tx: Prisma.TransactionClient, wanted: string) {
    const taken = new Set(
      (
        await tx.surveyTemplate.findMany({
          where: { key: { startsWith: wanted } },
          select: { key: true },
        })
      ).map((t) => t.key),
    );
    // «auto» names the metrics a workshop version makes for itself (`auto.<version>.`).
    taken.add('auto');
    let key = wanted;
    for (let n = 2; taken.has(key); n += 1) key = `${wanted}-${n}`;
    return key;
  }
  /**
   * A new survey (2.16): by its title from a start for its kind, with the structure questions and the
   * defaults of «Innstillingar»; or a copy of a published version under a new title; or, as before,
   * an empty draft under a given key.
   */
  async create(input: z.infer<typeof TemplateInput>, who: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const base = input.copy_from
          ? await tx.templateVersion.findUnique({
              where: { id: input.copy_from },
              include: { template: true },
            })
          : null;
        if (input.copy_from && (!base || base.status !== 'published'))
          throw new BadRequestException('Vel ein publisert versjon å kopiere.');
        const audience = (base?.template.audience ?? input.audience) as TemplateContent['audience'];
        const langs = (base?.required_languages ??
          input.required_languages) as TemplateContent['required_languages'];
        const identification = (base?.identification ??
          input.identification) as TemplateContent['identification'];
        if (!langs.includes('nn') || (audience === 'client_survey' && !langs.includes('en')))
          throw new BadRequestException('Nynorsk er obligatorisk; kundeskjema krev òg engelsk.');
        if (new Set(langs).size !== langs.length)
          throw new BadRequestException('Vel kvart språk éin gong.');
        const title = input.title?.trim() ?? input.key!;
        const key = input.key ?? (await this.freeKey(tx, keyOf(title)));
        let content: TemplateContent;
        if (base) {
          content = { ...unlocked(validated(base.content)), key };
          // The copy takes the new name, and the name in the other languages is cleared instead of
          // kept from the survey it came from: «Omsetjing» then asks for it, as it does for a new
          // survey, and the old name never goes out to anyone answering in English.
          content.intro = { ...content.intro, title: renamed(content.intro.title, title) };
        } else if (input.title !== undefined) {
          const { contact, sender } = await this.settings.defaults(tx);
          content = {
            ...starterContent({
              title,
              audience,
              identification,
              required_languages: langs,
              contact,
              sender,
              with_role_question: input.with_role_question,
            }),
            key,
          };
        } else content = emptyContent({ key, audience, identification, required_languages: langs });
        const template = await tx.surveyTemplate.create({
          data: { key, audience, required_languages: langs },
        });
        const version = await tx.templateVersion.create({
          data: {
            template_id: template.id,
            label: 'v1',
            version_no: 1,
            origin: 'authored',
            identification,
            required_languages: langs,
            content,
            content_hash: contentHash(content),
          },
        });
        await this.audit(tx, who, 'create', version.id);
        return version;
      });
    } catch (e) {
      return this.unique(e);
    }
  }
  private unique(e: unknown): never {
    if (typeof e === 'object' && e !== null && 'code' in e && e.code === 'P2002')
      throw new ConflictException('Nøkkel eller versjonsnamn er allereie i bruk.');
    throw e;
  }
  async draft(templateId: string, input: z.infer<typeof DraftInput>, who: string) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM survey_template WHERE id = ${templateId}::uuid FOR UPDATE`;
        const template = await tx.surveyTemplate.findUnique({ where: { id: templateId } });
        if (!template) throw new NotFoundException('Skjemaet finst ikkje.');
        // One draft per survey (decision 3 of 17.10): the open one is where work goes on.
        const open = await tx.templateVersion.findFirst({
          where: { template_id: templateId, status: 'draft', deleted_at: null },
        });
        if (open)
          throw new ConflictException(
            `Det finst alt eit utkast (v${open.version_no}). Opne det i staden.`,
          );
        const previous = await tx.templateVersion.findFirst({
          where: { template_id: templateId },
          orderBy: { version_no: 'desc' },
        });
        const base = input.copy_from
          ? await tx.templateVersion.findUnique({ where: { id: input.copy_from } })
          : null;
        if (
          input.copy_from &&
          (!base || base.template_id !== templateId || base.status !== 'published')
        )
          throw new BadRequestException('Vel ein publisert versjon av dette skjemaet.');
        const content =
          (base
            ? {
                ...withStandardCriteria(validated(base.content)),
                required_languages: template.required_languages as z.infer<
                  typeof TemplateInput
                >['required_languages'],
              }
            : null) ??
          emptyContent({
            key: template.key,
            audience: template.audience as TemplateContent['audience'],
            identification: previous?.identification === 'none' ? 'none' : 'initials',
            required_languages:
              template.required_languages as TemplateContent['required_languages'],
          });
        const version = await tx.templateVersion.create({
          data: {
            template_id: templateId,
            label: input.label ?? `v${(previous?.version_no ?? 0) + 1}`,
            version_no: (previous?.version_no ?? 0) + 1,
            origin: 'authored',
            identification: base?.identification ?? previous?.identification ?? 'initials',
            required_languages: template.required_languages,
            content: content,
            content_hash: contentHash(content),
          },
        });
        await this.audit(tx, who, 'draft', version.id);
        return version;
      });
    } catch (e) {
      return this.unique(e);
    }
  }
  /** All mutations lock template then version, including publish, so publication cannot race a save. */
  async locked<T>(
    id: string,
    hash: string,
    work: (
      tx: Prisma.TransactionClient,
      v: Awaited<ReturnType<EditorService['get']>>,
    ) => Promise<T>,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.templateVersion.findUnique({ where: { id } });
      if (!found || found.deleted_at) throw new NotFoundException('Versjonen finst ikkje.');
      await tx.$queryRaw`SELECT id FROM survey_template WHERE id = ${found.template_id}::uuid FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM template_version WHERE id = ${id}::uuid FOR UPDATE`;
      const v = await tx.templateVersion.findUniqueOrThrow({
        where: { id },
        include: { template: true },
      });
      if (v.status !== 'draft')
        throw new ConflictException('Publiserte versjonar kan ikkje endrast.');
      if (v.content_hash !== hash)
        throw new ConflictException('Ein annan har endra utkastet. Hent versjonen på nytt.');
      return work(tx, v);
    });
  }
  save(id: string, input: z.infer<typeof SaveInput>, who: string) {
    const content = validatedDraft(input.content);
    return this.locked(id, input.content_hash, async (tx, v) => {
      if (content.key !== v.template.key || content.audience !== v.template.audience)
        throw new BadRequestException('Nøkkel og målgruppe kan ikkje endrast.');
      const version = await tx.templateVersion.update({
        where: { id },
        data: {
          content,
          content_hash: contentHash(content),
          identification: content.identification,
          required_languages: content.required_languages,
          translation_acceptance: {},
        },
      });
      await tx.surveyTemplate.update({
        where: { id: v.template_id },
        data: { required_languages: content.required_languages },
      });
      await this.audit(tx, who, 'save', id);
      return version;
    });
  }
  /**
   * Move a draft to the trash (2.19). Published versions stay (they hold the history); a survey whose
   * only version is this draft disappears from the library with it and comes back on restore.
   */
  discard(id: string, hash: string, who: string) {
    return this.locked(id, hash, async (tx, v) => {
      const rounds = await tx.round.count({ where: { template_version_id: id } });
      if (rounds > 0)
        throw new ConflictException('Utkastet er brukt i ein runde og kan ikkje slettast.');
      const siblings = await tx.templateVersion.count({
        where: { template_id: v.template_id, id: { not: id }, deleted_at: null },
      });
      await tx.templateVersion.update({
        where: { id },
        data: { deleted_at: new Date(), deleted_by: who },
      });
      await this.audit(tx, who, 'trash', id);
      return { id, template_id: v.template_id, survey_removed: siblings === 0 };
    });
  }
  /** The trash (2.19): deleted drafts, newest first, and whether each can come back now. */
  async trash() {
    const rows = await this.prisma.templateVersion.findMany({
      where: { deleted_at: { not: null } },
      orderBy: { deleted_at: 'desc' },
      include: { template: true },
    });
    const open = new Set(
      (
        await this.prisma.templateVersion.findMany({
          where: {
            template_id: { in: rows.map((r) => r.template_id) },
            status: 'draft',
            deleted_at: null,
          },
          select: { template_id: true },
        })
      ).map((r) => r.template_id),
    );
    const names = await namesOf(
      this.prisma,
      rows.map((r) => r.deleted_by),
    );
    return rows.map((r) => {
      const content = r.content as Partial<TemplateContent>;
      return {
        id: r.id,
        template_id: r.template_id,
        version_no: r.version_no,
        audience: r.template.audience,
        title: r.template.name?.trim() || content.intro?.title?.nn?.trim() || r.template.key,
        question_count: content.questions?.length ?? 0,
        deleted_at: r.deleted_at,
        deleted_by: r.deleted_by ? (names[r.deleted_by] ?? null) : null,
        can_restore: !open.has(r.template_id),
      };
    });
  }
  /** Bring a draft back from the trash, unless the survey has got another open draft since. */
  restore(id: string, who: string) {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.templateVersion.findUnique({ where: { id } });
      if (!found || !found.deleted_at)
        throw new NotFoundException('Utkastet ligg ikkje i papirkorga.');
      await tx.$queryRaw`SELECT id FROM survey_template WHERE id = ${found.template_id}::uuid FOR UPDATE`;
      const open = await tx.templateVersion.findFirst({
        where: { template_id: found.template_id, status: 'draft', deleted_at: null },
      });
      if (open)
        throw new ConflictException(
          `Skjemaet har alt eit utkast (v${open.version_no}). Slett eller publiser det først.`,
        );
      await tx.templateVersion.update({
        where: { id },
        data: { deleted_at: null, deleted_by: null },
      });
      await this.audit(tx, who, 'restore', id);
      return { id, template_id: found.template_id };
    });
  }
  /** A survey planned for clients («Opplegg», 2.32) is in use: without it the plan would mean any survey. */
  private async unplanned(tx: Prisma.TransactionClient, id: string) {
    const n = await tx.clientActivity.count({ where: { template_id: id } });
    if (n > 0)
      throw new ConflictException(
        `Skjemaet er planlagt for ${n} ${n === 1 ? 'kunde' : 'kundar'}. Ta det ut av opplegget deira først.`,
      );
  }
  /** Remove a draft from the trash for good; a survey with nothing left goes with it. */
  purge(id: string, who: string) {
    return this.prisma.$transaction(async (tx) => {
      const found = await tx.templateVersion.findUnique({ where: { id } });
      if (!found || !found.deleted_at)
        throw new NotFoundException('Utkastet ligg ikkje i papirkorga.');
      await tx.$queryRaw`SELECT id FROM survey_template WHERE id = ${found.template_id}::uuid FOR UPDATE`;
      await tx.templateVersion.delete({ where: { id } });
      const left = await tx.templateVersion.count({ where: { template_id: found.template_id } });
      if (left === 0) {
        await this.unplanned(tx, found.template_id);
        await tx.surveyTemplate.delete({ where: { id: found.template_id } });
      }
      await this.audit(tx, who, 'purge', id);
      return { id, survey_removed: left === 0 };
    });
  }
  /**
   * «Eg har lese korrektur» / «Godkjenn English» (2.16). One language at a time: approving Nynorsk
   * asks only that the Nynorsk texts are whole, so the words can be read and signed off while the
   * translation is still being written (wave C). Publishing still waits for every language.
   */
  accept(id: string, hash: string, lang: 'nn' | 'en' | 'nb', who: string) {
    return this.locked(id, hash, async (tx, v) => {
      const content = validatedDraft(v.content);
      if (!v.required_languages.includes(lang))
        throw new BadRequestException('Språket er ikkje valt.');
      const waiting = unfinishedIn(content, lang);
      if (waiting.length)
        throw new BadRequestException(
          `Språket har ${waiting.length} ${waiting.length === 1 ? 'tekst som manglar' : 'tekstar som manglar'}. Skriv dei først.`,
        );
      const acceptance = await this.publisher.acceptIn(tx, id, lang, who);
      await this.audit(tx, who, `translation.${lang}`, id);
      return acceptance;
    });
  }
  publish(id: string, hash: string, marks: Record<string, FrozenChange>, who: string) {
    return this.locked(id, hash, async (tx, v) => {
      await this.publisher.publishIn(tx, id, who, marks);
      const content = validated(v.content);
      await createEditorMetrics(tx, id, content);
      const defs = await this.metrics.definitionsForVersion(v, v.template.key, undefined, tx);
      await createOwnRules(tx, { version_no: v.version_no, content }, defs, who);
      await this.audit(tx, who, 'editor_metrics', id);
      return { id, status: 'published' };
    });
  }
}
