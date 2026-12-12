import { execFileSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { pdf } from './document-files.js';

// A real bitmap on the second page. No text operator or alternate text on that page.
export function mixedPdf(count = 1) {
  const pgm = execFileSync('pdftoppm', ['-singlefile', '-scale-to', '1600', '-gray', '-'], {
    input: pdf('Kontroll av kopi'),
  });
  const raster = deflateSync(pgm.subarray(-1600 * 400)).toString('latin1');
  const stream = (content: string) =>
    '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream';
  const scan =
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 100] /Resources << /XObject << /S 7 0 R >> >> /Contents 6 0 R >>';
  const refs = Array.from({ length: count }, (_, i) => i + 8 + ' 0 R');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count ' + (count + 1) + ' /Kids [3 0 R ' + refs.join(' ') + '] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 100] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    stream('BT /F1 12 Tf 16 80 Td (Samandrag) Tj ET'),
    stream('q 400 0 0 100 0 0 cm /S Do Q'),
    stream(raster).replace(
      '<<',
      '<< /Type /XObject /Subtype /Image /Width 1600 /Height 400 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode',
    ),
    ...refs.map(() => scan),
  ];
  const size = objects.length + 1;
  let data = '%PDF-1.4\n';
  let xref = 'xref\n0 ' + size + '\n0000000000 65535 f \n';
  for (const [i, obj] of objects.entries()) {
    xref += String(data.length).padStart(10, '0') + ' 00000 n \n';
    data += i + 1 + ' 0 obj\n' + obj + '\nendobj\n';
  }
  return Buffer.from(
    data +
      xref +
      'trailer\n<< /Root 1 0 R /Size ' +
      size +
      ' >>\nstartxref\n' +
      data.length +
      '\n%%EOF\n',
    'latin1',
  );
}
