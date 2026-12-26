import { randomBytes, randomUUID } from 'node:crypto';
import { PassThrough, Writable, type Readable } from 'node:stream';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ZipWriter, TextReader } from '@zip.js/zip.js';
import { PrivacyService, type PrivacySession } from '../privacy/privacy.service.js';
import { analyseRows, analyseCsv } from '../exports/analyse.js';
import { csv } from '../exports/csv.js';
import { handoverDocuments } from '../insight/documents-retention.js';
import { highlightsCsv } from '../insight/insight-retention.js';
import { handoverPictures, reportCsv, sentReportsCsv } from '../insight/report-retention.js';
import { activitiesCsv, planCsv, techCsv } from '../plans/plan-retention.js';
import { interviewsCsv } from '../interviews/interview-retention.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const TTL = 10 * 60_000;
/** A handover waiting for its one download: the answers as text, the documents still in the database. */
interface Ready {
  client: { id: string; name: string };
  password: string;
  files: Record<string, string>;
  expires: number;
  timer: NodeJS.Timeout;
}
@Injectable()
export class HandoverService implements OnModuleDestroy {
  private readonly logger = new Logger('handover');
  private readonly ready = new Map<string, Ready>();
  constructor(
    private readonly privacy: PrivacyService,
    private readonly prisma: PrismaService,
  ) {}
  async create(
    client: string,
    reason: string,
    recipient: string,
    session: PrivacySession | undefined,
  ) {
    if (!reason.trim() || !recipient.trim())
      throw new BadRequestException('Skriv inn grunngjeving og mottakar.');
    const data = await this.privacy.handover(client, reason, recipient, session);
    const names = new Map([[data.client.slug, data.client.name]]);
    const details = (part: 'common' | 'leader') =>
      analyseCsv(
        data.bundles.flatMap((b) =>
          b.rows
            .filter((r) => r.part === part)
            .flatMap((r) => {
              const rows = analyseRows(b.content, [r], names);
              if (rows.length) return rows;
              const role = b.content.questions.find((q) => q.role);
              const label =
                role && 'options' in role
                  ? (role.options.find((o) => o.id === r.role)?.texts.text.nn ?? r.role)
                  : r.role;
              // Skipping every question is valid. Still return that submission's identity and day.
              return [
                [
                  r.respondent_key ?? '',
                  data.client.name,
                  'Innsending utan svar',
                  '',
                  '',
                  '',
                  label,
                  b.content.intro.title.nn,
                  part === 'leader' ? 'B' : 'A',
                  '',
                  '',
                  r.submitted_day,
                  r.source_id ?? r.submission_id,
                ],
              ];
            }),
        ),
      );
    const files = {
      'svar.csv': details('common'),
      'leiar.csv': details('leader'),
      'samla.csv': csv(
        ['Runde', 'Population', 'Metric', 'Gruppe', 'n', 'Teljar', 'Nemnar', 'Manglar', 'Utdatert'],
        data.snapshots.map((s) => [
          s.round,
          s.population,
          s.metric,
          s.group,
          s.n,
          s.numerator,
          s.denominator,
          s.missing,
          s.stale,
        ]),
      ),
      // Conversations with key people (2.20) after the privacy read above, which is in AuditLog.
      'samtalar.csv': await interviewsCsv(this.prisma, client),
      // What Vardahei marked as important on the client page (2.23): references only.
      'hogdepunkt.csv': await highlightsCsv(this.prisma, client),
      // The report built from them (2.24): the approved comments only, never drafts or «Til oss».
      'rapport.csv': await reportCsv(this.prisma, client),
      // The reports the client was sent (2.41), as they were given.
      'sende-rapportar.csv': await sentReportsCsv(this.prisma, client),
      // The done technical reviews (2.30) and the action plan (2.31), without Vardahei's own notes.
      'teknisk.csv': await techCsv(this.prisma, client),
      'tiltaksplan.csv': await planCsv(this.prisma, client),
      'opplegg.csv': await activitiesCsv(this.prisma, client),
    };
    const password = randomBytes(18).toString('base64url');
    const id = randomUUID();
    const timer = setTimeout(() => {
      this.ready.delete(id);
    }, TTL);
    timer.unref();
    const expires = Date.now() + TTL;
    this.ready.set(id, { client: data.client, password, files, expires, timer });
    return { handover_id: id, password };
  }
  /** The one download. The archive is made while it is sent: with a client's documents in it, a whole
   * archive in memory killed the app (14.12). */
  take(id: string, now = Date.now()): Readable {
    const file = this.ready.get(id);
    if (!file) throw new NotFoundException('Fila finst ikkje lenger.');
    this.ready.delete(id);
    clearTimeout(file.timer);
    if (file.expires <= now) throw new NotFoundException('Fila har gått ut på tid.');
    const out = new PassThrough();
    this.write(file, out).catch((e: unknown) => {
      // The download breaks off, so half an archive never looks like a whole one.
      if (!out.destroyed) this.logger.error(`not sent: ${(e as Error).message}`);
      out.destroy(e as Error);
    });
    return out;
  }
  private async write({ client, password, files }: Ready, out: PassThrough) {
    const zip = new ZipWriter(Writable.toWeb(out) as WritableStream, {
      password,
      encryptionStrength: 3,
      useWebWorkers: false,
      level: 0,
    });
    for (const [name, text] of Object.entries(files)) await zip.add(name, new TextReader(text));
    const documents = await handoverDocuments(this.prisma, client.id, zip);
    const pictures = await handoverPictures(this.prisma, client.id, zip);
    await zip.add(
      'LES-MEG.txt',
      new TextReader(
        'Data frå Vardahei IT til ' +
          client.name +
          '.\r\nSvar frå alle rundar er i svar.csv; svar frå leiarane er i leiar.csv. Initialar er tomme i anonyme rundar.\r\nInnsending utan svar tyder at ingen spørsmålsvar vart sende inn.\r\nSamtalar med nøkkelpersonar, med vurderingane og notata til Vardahei IT, er i samtalar.csv.\r\nDet Vardahei IT har merkt som høgdepunkt, er i hogdepunkt.csv.\r\nKommentarane Vardahei IT har godkjent til rapporten, er i rapport.csv. Rapportane de har fått, er i sende-rapportar.csv.\r\nFunna og kontrollpunkta frå ferdige tekniske gjennomgangar er i teknisk.csv, og tiltaksplanen er i tiltaksplan.csv. Det som er planlagt for dykk, er i opplegg.csv.\r\n' +
          (documents
            ? 'Rapportane og dokumenta Vardahei IT har lagra for dykk, ligg i mappa dokument, kvart som original og som rein tekst. Filnamna står i dokument.csv.\r\n'
            : '') +
          (pictures ? 'Bileta i rapportane ligg i mappa rapportbilete.\r\n' : '') +
          'Samla publiserte tal for dykkar verksemd er i samla.csv. Tomme felt er undertrykte av omsyn til personvern.\r\nFila er kryptert med AES-256. Opne med 7-Zip og passordet som vart vist ved utleveringa.\r\nOppbevar data trygt og del dei berre med den godkjende mottakaren.\r\n',
      ),
    );
    await zip.close();
  }
  /** After an erasure: an archive made before it still holds what was erased. */
  clear() {
    for (const f of this.ready.values()) clearTimeout(f.timer);
    this.ready.clear();
  }
  onModuleDestroy() {
    this.clear();
  }
}
