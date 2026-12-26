// The importer of our own technical reports (2.30): the three tables they have had, read from the text
// «Dokument» keeps. All content is synthetic.
import { describe, expect, it } from 'vitest';
import { areaOf, headline, readReport } from '../../src/modules/plans/tech-import.js';

const NEW = `Vardahei IT
1. Samandrag
Kontoret har eitt flatt nett bak ein brannmur med internett frå leverandøren.
Alle PC-ane har kryptert disk, men nesten alle manglar oppdateringar frå Windows.
Viktigaste tiltak:
Del nettet.
Nøkkeltal · Verdi
PC-ar · 4
8. Funn og tilrådingar
# · Prioritet · Funn · Tilråding
1 · Høg · Eitt flatt nett 192.168.1.0/24 (Wi-Fi og kabel): PC-ar, låsar og TV saman. · Del nettet i VLAN. Tillat berre naudsynt trafikk.
2 · Middels · Tre PC-ar køyrer Windows 10; støtta tok slutt 14.10.2025. · Byt PC-ane.
3 · Låg · SNMP «public» på skrivaren. · –
4 · Ukjent · Noko anna som ikkje har ein prioritet. · Sjekk · dette · òg.
Kva som er i orden: gjestenettet er skilt frå kontornettet.
9. Ikkje kontrollert og opne spørsmål
Oppsettet av brannmuren.
Microsoft 365: lisensar og MFA.
Vedlegg A. Nettverkstopologi
Ikkje ta med dette.`;

describe('readReport', () => {
  it('reads the numbered table with priority and advice', () => {
    const r = readReport(NEW);
    expect(r.findings.map((f) => [f.kind, f.priority, f.title])).toEqual([
      ['funn', 'hog', 'Eitt flatt nett 192.168.1.0/24 (Wi-Fi og kabel)'],
      ['funn', 'middels', 'Tre PC-ar køyrer Windows 10'],
      ['funn', 'lag', 'SNMP «public» på skrivaren'],
      ['funn', 'middels', 'Noko anna som ikkje har ein prioritet'],
    ]);
    // The whole finding stays under a heading that says less, and is not said twice under one that is it.
    expect(r.findings[0]!.detail).toContain('PC-ar, låsar og TV saman');
    expect(r.findings[2]!.detail).toBe('');
    expect(r.findings[2]!.advice).toBe('');
    // A cell with the separator in it keeps its text; that row and the unknown priority are pointed out.
    expect(r.findings[3]!.advice).toBe('Sjekk · dette · òg.');
    expect(r.unsure).toBe(1);
  });
  it('takes the summary, what is in order and what was not checked, and stops where they end', () => {
    const r = readReport(NEW);
    expect(r.summary.split('\n')).toHaveLength(2);
    expect(r.summary).not.toContain('Viktigaste');
    expect(r.in_order).toBe('gjestenettet er skilt frå kontornettet.');
    expect(r.unchecked).toBe('Oppsettet av brannmuren.\nMicrosoft 365: lisensar og MFA.');
  });
  it('reads «Funn · Kvar · Risiko · Tiltak», and of the steps only the routines', () => {
    const r = readReport(
      'Funn · Kvar · Risiko · Tiltak\nKontoar utan MFA · to kontoar · Høg · Slå på MFA.\nSteg 1 – dei neste vekene\n☐ Slå på MFA for dei to kontoane\nSteg 3 – rutinar og vidare drift\n☐ Test gjenoppretting frå backup',
    );
    expect(r.findings).toEqual([
      {
        kind: 'funn',
        priority: 'hog',
        area: 'innlogging',
        title: 'Kontoar utan MFA',
        place: 'to kontoar',
        detail: '',
        advice: 'Slå på MFA.',
      },
      {
        kind: 'steg',
        priority: 'lag',
        area: 'backup',
        title: 'Test gjenoppretting frå backup',
        place: '',
        detail: '',
        advice: 'Test gjenoppretting frå backup',
      },
    ]);
  });
  it('takes every step when the findings have no measures of their own', () => {
    const r = readReport(
      'Funn · Kvar · Risiko\nDelt innlogging · Resepsjonen · Middels\nSteg 1 – dei neste vekene\n☐ Lag personlege kontoar\nSteg 2 – innan nokre månader\n☐ Byt svitsjen',
    );
    expect(r.findings.map((f) => [f.kind, f.priority])).toEqual([
      ['funn', 'middels'],
      ['steg', 'hog'],
      ['steg', 'middels'],
    ]);
  });
  it('goes on after a row across all columns, and stops at the next section', () => {
    const r = readReport(
      'Funn · Kvar · Risiko · Tiltak\nDette hastar\nOpen fildeling · PC-A · Høg · Slå av.\nDette kan vente\nGammal svitsj · Gangen · Låg · Byt han.\nTilrådingar\nPC · Brukar · Høg · Lisens',
    );
    expect(r.findings.map((f) => f.title)).toEqual(['Open fildeling', 'Gammal svitsj']);
  });
  it('a box under the open questions is a question, never a measure', () => {
    const r = readReport(
      'Funn · Kvar · Risiko\nDelt innlogging · Resepsjonen · Middels\nTilrådingar\nSteg 3 – rutinar\n☐ Øv på phishing\nOpne spørsmål til kunden\n☐ Kven eig iPad-en?',
    );
    expect(r.findings.map((f) => f.title)).toEqual(['Delt innlogging', 'Øv på phishing']);
    expect(r.unchecked).toBe('Kven eig iPad-en?');
  });
  it('makes nothing up from a text it does not know', () => {
    const r = readReport('Ein heilt annan tekst.\nPC · Brukar · Risiko\nA · B · C\nMeir tekst.');
    expect(r).toEqual({ summary: '', in_order: '', unchecked: '', findings: [], unsure: 0 });
    expect(readReport('')).toMatchObject({ findings: [] });
  });
});

it('a heading ends at a statement, not at a number or an abbreviation', () => {
  expect(headline('Brannmuren på 192.168.1.1 er open. Han må stengjast.')).toBe(
    'Brannmuren på 192.168.1.1 er open',
  );
  expect(headline('Sjå pkt. 1 og 3. etasje i bygget')).toBe('Sjå pkt. 1 og 3. etasje i bygget');
  expect(headline('a'.repeat(400), 100)).toHaveLength(100);
});

it('the area is a guess from the words, and «Anna» without any', () => {
  expect(areaOf('Gjestenettet er ikkje skilt frå kontornettet', '')).toBe('nett');
  expect(areaOf('Ingen backup av filene', 'Ingen test av gjenoppretting')).toBe('backup');
  expect(areaOf('Noko heilt anna', '')).toBe('anna');
});
