import {
  BadRequestException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { execFile } from 'node:child_process';

const maxScans = 10;
const maxPages = 2000;
const tookTooLong = () =>
  new BadRequestException('Det tok for lang tid å lese PDF-fila. Del henne i mindre delar.');
const invalid = () =>
  new BadRequestException('PDF-fila kan ikkje lesast. Vel ei gyldig fil utan passord.');

// Pipes only. One bounded raster at a time per upload, no filenames, temporary files or
// subprocess diagnostics in responses or logs. Include rendering in the total time budget.
function read(
  command: 'pdftotext' | 'pdftoppm' | 'tesseract',
  args: string[],
  input: Buffer,
  deadline: number,
  maxBuffer: number,
): Promise<Buffer> {
  const timeout = Math.min(15_000, deadline - Date.now());
  if (timeout <= 0) throw tookTooLong();
  return new Promise((resolve, reject) => {
    const child = execFile(
      command,
      args,
      {
        encoding: 'buffer',
        timeout,
        killSignal: 'SIGKILL',
        maxBuffer,
        // Do not pass the API environment, credentials or the workspace's executable search path.
        env: {
          PATH: '/usr/bin:/bin:/opt/homebrew/bin:/usr/local/bin',
          OMP_THREAD_LIMIT: '1',
          LC_ALL: 'C',
        },
      },
      (err, data) => {
        if (!err) return resolve(data);
        if (err.killed) return reject(tookTooLong());
        if (err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER')
          return reject(new PayloadTooLargeException('PDF-fila er for stor. Del henne opp først.'));
        if (err.code === 'ENOENT' || command === 'tesseract')
          return reject(
            new ServiceUnavailableException(
              'Tekstlesaren er ikkje tilgjengeleg. Prøv igjen seinare.',
            ),
          );
        reject(invalid());
      },
    );
    child.stdin?.on('error', () => {
      /* Early exit is handled by the callback. */
    });
    child.stdin?.end(input);
  });
}

export async function readPdf(bytes: Buffer, maxText: number) {
  if (
    !/^%PDF-\d\.\d/.test(bytes.subarray(0, 9).toString('ascii')) ||
    !bytes.subarray(-4096).includes('%%EOF')
  )
    throw invalid();
  const deadline = Date.now() + 60_000;
  const raw = await read(
    'pdftotext',
    ['-layout', '-enc', 'UTF-8', '-', '-'],
    bytes,
    deadline,
    4 * maxText,
  );
  const pages = raw
    .toString('utf8')
    .replace(/\f$/, '')
    .split('\f', maxPages + 1);
  if (pages.length > maxPages)
    throw new PayloadTooLargeException('Vel ei PDF-fil med høgst 2 000 sider.');
  const scans: number[] = [];
  for (const [i, page] of pages.entries()) {
    if (!page.trim() || /^(?:side\s+)?\d{1,4}(?:\s*(?:av|\/)\s*\d{1,4})?$/i.test(page.trim()))
      scans.push(i + 1);
  }
  if (scans.length > maxScans)
    throw new PayloadTooLargeException(
      'Del PDF-fila i delar med høgst 10 sider utan tekst i kvar.',
    );
  const ocr: number[] = [];
  for (const n of scans) {
    const page = String(n);
    const image = await read(
      'pdftoppm',
      ['-f', page, '-l', page, '-singlefile', '-scale-to', '2200', '-gray', '-'],
      bytes,
      deadline,
      5_000_000,
    );
    const text = await read(
      'tesseract',
      ['stdin', 'stdout', '-l', 'nor+eng', '--psm', '6', '-c', 'preserve_interword_spaces=1'],
      image,
      deadline,
      512 * 1024,
    );
    if (text.toString('utf8').trim()) {
      pages[n - 1] = text.toString('utf8');
      ocr.push(n);
    }
  }
  // Keep column boundaries on table-like rows. Do not turn indents into empty columns.
  const text = pages
    .map((page) =>
      page
        .split('\n')
        .map((line) => line.trim().replace(/ {3,}/g, ' · '))
        .join('\n'),
    )
    .join('\n\n');
  return { text, ocr, unreadable: scans.filter((n) => !ocr.includes(n)) };
}
