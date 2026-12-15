import {
  BadRequestException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { execFile } from 'node:child_process';

const maxScans = 10;
const maxPages = 2000;
// Ten dense pages take about a minute on two shared processors.
const perStep = 40_000;
const perFile = 120_000;
const tookTooLong = () =>
  new BadRequestException('Det tok for lang tid å lese PDF-fila. Del henne i mindre delar.');
const invalid = () =>
  new BadRequestException('PDF-fila kan ikkje lesast. Vel ei gyldig fil utan passord.');

// Pipes only. One bounded raster at a time per upload, no filenames, temporary files or
// subprocess diagnostics in responses or logs. Include rendering in the total time budget.
function read(
  command: 'pdftotext' | 'pdfimages' | 'pdftoppm' | 'tesseract',
  args: string[],
  input: Buffer,
  deadline: number,
  maxBuffer: number,
): Promise<Buffer> {
  const timeout = Math.min(perStep, deadline - Date.now());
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
        // A signal of somebody else: the container is out of memory. The file may be fine.
        if (err.code === 'ENOENT' || err.signal || command === 'tesseract')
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

const isBlank = (page: string) =>
  !page.trim() || /^(?:side\s+)?\d{1,4}(?:\s*(?:av|\/)\s*\d{1,4})?$/i.test(page.trim());
const words = (page: string) => page.toLowerCase().match(/\p{L}{3,}/gu) ?? [];

/** Pages with a picture as large as most of a sheet. Apps for scanning print their own name on every
 * page, so such a page has text in it and is still a scan. */
async function pictures(bytes: Buffer, deadline: number) {
  const list = await read('pdfimages', ['-list', '-'], bytes, deadline, 1024 * 1024);
  const found = new Set<number>();
  for (const line of list.toString('latin1').split('\n')) {
    const m =
      /^\s*(\d+)\s+\d+\s+(?:image|stencil)\s+(\d+)\s+(\d+)\s.*\s(\d+)\s+(\d+)\s+\S+\s+\S+%$/.exec(
        line,
      );
    if (!m) continue;
    const [page = 0, width = 0, height = 0, across = 0, down = 0] = m.slice(1).map(Number);
    if ((width / across) * (height / down) > 60) found.add(page);
  }
  return found;
}

export async function readPdf(bytes: Buffer, maxText: number) {
  if (
    !/^%PDF-\d\.\d/.test(bytes.subarray(0, 9).toString('ascii')) ||
    !bytes.subarray(-4096).includes('%%EOF')
  )
    throw invalid();
  const deadline = Date.now() + perFile;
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
  const numbers = (which: (page: string) => boolean) =>
    pages.flatMap((page, i) => (which(page) ? [i + 1] : []));
  const scans = numbers(isBlank);
  if (scans.length > maxScans)
    throw new PayloadTooLargeException(
      'Del PDF-fila i delar med høgst 10 sider utan tekst i kvar.',
    );
  const recognise = async (n: number) => {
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
      // `--oem 1`: the newer engine alone is twice as fast and misreads less (14.12).
      'stdin stdout -l nor+eng --oem 1 --psm 6 -c preserve_interword_spaces=1'.split(' '),
      image,
      deadline,
      512 * 1024,
    );
    return text.toString('utf8');
  };
  const ocr: number[] = [];
  const unreadable: number[] = [];
  for (const n of scans) {
    const text = await recognise(n);
    if (text.trim()) {
      pages[n - 1] = text;
      ocr.push(n);
    } else unreadable.push(n);
  }
  // Pages with a stamp only. They have some text, so they never stop the file: a page there is no
  // room or time for is named to the reader instead.
  const short = numbers((page) => !isBlank(page) && page.replace(/\s/g, '').length < 100);
  const large = short.length
    ? await pictures(bytes, deadline).catch(() => new Set<number>())
    : new Set<number>();
  for (const [i, n] of short.filter((page) => large.has(page)).entries()) {
    const room = scans.length + i < maxScans && deadline - Date.now() > 2 * perStep;
    const text = room ? await recognise(n).catch(() => null) : null;
    const own = pages[n - 1] ?? '';
    const known = new Set(words(own));
    if (text === null) unreadable.push(n);
    else if (words(text).some((word) => !known.has(word))) {
      pages[n - 1] = own.trimEnd() + '\n' + text;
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
  const inOrder = (list: number[]) => list.sort((a, b) => a - b);
  return { text, ocr: inOrder(ocr), unreadable: inOrder(unreadable) };
}
