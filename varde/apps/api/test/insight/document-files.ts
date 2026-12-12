// Small, entirely synthetic files for the reader and storage tests.
import { TextReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';

export async function word(body?: string) {
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  await zip.add(
    '[Content_Types].xml',
    new TextReader(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
  );
  const p = (s: string) => '<w:p><w:r><w:t>' + s + '</w:t></w:r></w:p>';
  await zip.add(
    'word/document.xml',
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
