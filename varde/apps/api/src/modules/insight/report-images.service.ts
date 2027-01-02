// Pictures in a report (2.43): a drawing of the network, a photo of a rack. The browser makes them smaller and draws
// them anew before it sends them, so a photo has no place and no phone in it; the server takes the three formats it
// can tell by their first bytes, and nothing else. They live and go with the report; one that is
// taken out of it goes a week later (report-doc-tidy.ts).
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  StreamableFile,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { receive } from './documents.service.js';
import { type Actor } from './insight.service.js';
import { ReportStore } from './report-store.js';

const MAX = 4 * 1024 * 1024;
/** Of the report and the presentations together. */
const MANY = 100;
const starts = (b: Buffer, bytes: readonly number[], at = 0) =>
  bytes.every((x, i) => b[at + i] === x);
export function formatOf(b: Buffer): 'png' | 'jpeg' | 'webp' | null {
  if (starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (starts(b, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (starts(b, [0x52, 0x49, 0x46, 0x46]) && starts(b, [0x57, 0x45, 0x42, 0x50], 8)) return 'webp';
  return null;
}
/** Where and with what a photo was taken stands in an EXIF or an XMP block. A picture the editor has drawn has none. */
export function tells(b: Buffer): boolean {
  const has = (s: string) => b.includes(s, 0, 'latin1');
  if (has('Exif\0\0') || has('http://ns.adobe.com/xap/') || has('XML:com.adobe.xmp')) return true;
  const format = formatOf(b);
  // The blocks of a PNG and a WebP by their names; a JPEG has no more places for it.
  if (format === 'png')
    for (let at = 8; at + 8 <= b.length; at += 12 + b.readUInt32BE(at))
      if (b.toString('latin1', at + 4, at + 8) === 'eXIf') return true;
  if (format === 'webp')
    for (let at = 12; at + 8 <= b.length;) {
      const size = b.readUInt32LE(at + 4);
      if (['EXIF', 'XMP '].includes(b.toString('latin1', at, at + 4))) return true;
      at += 8 + size + (size % 2);
    }
  return false;
}

@Injectable()
export class ReportImages {
  constructor(
    private readonly prisma: PrismaService,
    private readonly store: ReportStore,
  ) {}

  async add(id: string, body: unknown, actor: Actor) {
    const client = await this.store.client(id);
    const bytes = await receive(body);
    if (bytes.length > MAX) throw new PayloadTooLargeException('Vel eit bilete på høgst 4 MB.');
    const format = formatOf(bytes);
    if (!format || tells(bytes))
      throw new BadRequestException('Vel eit bilete i formatet PNG, JPEG eller WebP.');
    const { report } = await this.store.load(client);
    const made = await this.prisma.$transaction(async (tx) => {
      await this.store.lock(tx, report.id);
      if (
        (await tx.clientReportImage.count({ where: { report_id: report.id, unused_at: null } })) >=
        MANY
      )
        throw new ConflictException(
          'Kunden har så mange bilete som det er plass til. Ta ut nokre først.',
        );
      const image = await tx.clientReportImage.create({
        data: { report_id: report.id, format, bytes, created_by: actor.name },
        select: { id: true },
      });
      await tx.auditLog.create({
        data: {
          who: actor.audit,
          what: 'insight.report.image',
          target: `client:${client.id}`,
          details: { report: report.id, image: image.id, size: bytes.length },
        },
      });
      return image;
    });
    return { id: made.id };
  }

  async read(id: string, image: string) {
    const client = await this.store.client(id);
    const row = await this.prisma.clientReportImage.findFirst({
      where: { id: image, report: { client_id: client.id } },
    });
    if (!row) throw new NotFoundException('Biletet finst ikkje.');
    return new StreamableFile(row.bytes, { type: `image/${row.format}` });
  }
}
