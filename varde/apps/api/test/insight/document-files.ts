// Small, entirely synthetic files for the reader and storage tests.
import { execFileSync } from 'node:child_process';
import { deflateSync } from 'node:zlib';
import { TextReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';

export async function word(body?: string, part = 'document') {
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  await zip.add(
    '[Content_Types].xml',
    new TextReader(
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/${part}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    ),
  );
  const p = (s: string) => '<w:p><w:r><w:t>' + s + '</w:t></w:r></w:p>';
  await zip.add(
    `word/${part}.xml`,
    new TextReader(
      body ??
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
          p('Samandrag') +
          p('Intern prøve 🔐 &amp; kontroll') +
          p('Prioriterte tiltak') +
          '<w:tbl><w:tr><w:tc>' +
          p('Sjekk kopi') +
          '</w:tc><w:tc>' +
          p('Innan mai') +
          '</w:tc></w:tr></w:tbl></w:body></w:document>',
    ),
  );
  return Buffer.from(await zip.close());
}

export function pdf(value = 'Kontroll av kopi') {
  const stream = 'BT /F1 12 Tf 16 80 Td (' + value + ') Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 100] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
  ];
  let text = '%PDF-1.4\n',
    xref = 'xref\n0 6\n0000000000 65535 f \n';
  for (const [i, obj] of objects.entries()) {
    xref += String(text.length).padStart(10, '0') + ' 00000 n \n';
    text += i + 1 + ' 0 obj\n' + obj + '\nendobj\n';
  }
  return Buffer.from(
    text + xref + 'trailer\n<< /Root 1 0 R /Size 6 >>\nstartxref\n' + text.length + '\n%%EOF\n',
  );
}

// A real bitmap on the second page. No text operator or alternate text on that page, unless a
// `stamp` is given: then the picture is as large as a sheet, with the stamp as text below.
export function mixedPdf(count = 1, stamp = '') {
  const pgm = execFileSync('pdftoppm', ['-singlefile', '-scale-to', '1600', '-gray', '-'], {
    input: pdf('Kontroll av kopi'),
  });
  const raster = deflateSync(pgm.subarray(-1600 * 400)).toString('latin1');
  const stream = (content: string) =>
    '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream';
  const [width, height] = stamp ? [1200, 300] : [400, 100];
  const scan = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 4 0 R >> /XObject << /S 7 0 R >> >> /Contents 6 0 R >>`;
  const refs = Array.from({ length: count }, (_, i) => i + 8 + ' 0 R');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count ' + (count + 1) + ' /Kids [3 0 R ' + refs.join(' ') + '] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 100] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    stream('BT /F1 12 Tf 16 80 Td (Samandrag) Tj ET'),
    stream(
      `q ${width} 0 0 ${height} 0 0 cm /S Do Q` +
        (stamp && ` BT /F1 12 Tf 16 8 Td (${stamp}) Tj ET`),
    ),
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
