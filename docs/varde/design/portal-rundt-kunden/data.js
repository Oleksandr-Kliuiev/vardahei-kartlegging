// Invented clients and answers. The day in the prototype is Wednesday 23 December 2026.
window.lagData = () => ({
  kundar: [
    { id: 'fh', n: 'Fjordhuset Hotell AS', k: 'Kari Lunde', r: 'dagleg leiar', sone: 'gul', no: 74, for: 68, neste: ['Undersøking', '12. april'] },
    { id: 'sk', n: 'Strandkroa', k: 'Jon Vik', r: 'dagleg leiar', sone: 'raud', no: 49, neste: null },
    { id: 'bm', n: 'Bremuseet i Dalen', k: 'Eli Bakke', r: 'avdelingsleiar', sone: 'gul', no: 71, for: 60, neste: ['Statusmøte', '14. jan.'] },
    { id: 'so', n: 'Sognekraft Montasje', k: 'Per Haug', r: 'IT-kontakt', sone: 'gron', no: 86, for: 72, neste: ['Statusmøte', '20. jan.'] },
    { id: 'db', n: 'Dalen Bygg AS', k: 'Siv Dale', r: 'kontorleiar', sone: 'gul', no: 63, neste: null },
    { id: 'kr', n: 'Kaikanten Rekneskap', k: 'Ola Nes', r: 'partnar', sone: 'gron', no: 88, neste: ['Undersøking', '27. des.'] },
    { id: 'lf', n: 'Lusterfrukt SA', k: 'Marit Ness', r: 'dagleg leiar', sone: 'gul', no: 66, neste: null },
    { id: 'es', n: 'Elvebakken Skule', k: 'Arne Moe', r: 'rektor', sone: 'gul', no: 70, neste: ['Undersøking', '27. des.'] },
    { id: 'tk', n: 'Tindevegen Klatresenter', k: 'Ida Fure', r: 'dagleg leiar', sone: null, neste: null },
    { id: 'vt', n: 'Vikøyri Tannklinikk', k: 'Nina Berge', r: 'klinikkleiar', sone: 'gron', no: 84, neste: ['Undersøking', '27. des.'] },
    { id: 'ha', n: 'Hamnelageret AS', k: 'Geir Sande', r: 'driftsleiar', sone: null, neste: ['Samtale', '7. jan.'] },
    { id: 'nt', n: 'Nordfjell Transport', k: 'Tor Eide', r: 'dagleg leiar', sone: null, neste: null },
  ],
  // What waits: one line per thing to do, and the panel where it is done.
  saker: [
    { id: 's1', nar: 0, type: 'frist', kunde: 'sk', t: 'Fristen gjekk ut måndag 21. desember', d: '4 svar i Tryggleik desember', knapp: 'Steng eller flytt', ikon: 'flagg' },
    { id: 's2', nar: 0, type: 'tiltak', kunde: 'db', tiltak: 'p1', t: 'Slå på MFA for alle', d: 'Skulle vore gjort 11. desember · Vardahei IT', knapp: 'Oppdater', ikon: 'tiltak' },
    { id: 's3', nar: 0, type: 'gjort', kunde: 'fh', plan: 'a1', t: 'Øving på dataangrep', d: 'Planlagd 20. desember · kvart år', knapp: 'Gjort i dag', ikon: 'kalender' },
    { id: 's4', nar: 1, type: 'paminning', kunde: 'db', t: 'Fristen er laurdag 26. desember', d: '7 svar så langt', knapp: 'Påminning', ikon: 'flagg', dag: 'laurdag 26. desember' },
    { id: 's5', nar: 1, type: 'paminning', kunde: 'lf', t: 'Fristen er laurdag 26. desember', d: '2 svar så langt', knapp: 'Påminning', ikon: 'flagg', dag: 'laurdag 26. desember' },
    { id: 's6', nar: 1, type: 'runde', kundar: ['kr', 'es', 'vt'], t: 'Tid for undersøking blant tilsette', d: 'Kvar 6. månad · sundag 27. desember', knapp: 'Start éin runde', ikon: 'flagg' },
    { id: 's7', nar: 1, type: 'tiltak', kunde: 'bm', tiltak: 'p3', t: 'Byt ruter i resepsjonen', d: 'Frist 28. desember · Vardahei IT', knapp: 'Oppdater', ikon: 'tiltak' },
    { id: 's8', nar: 2, type: 'rapport', kundar: ['bm', 'es', 'fh', 'kr', 'so', 'vt'], t: 'Rapportane frå Tryggleik haust 2026', d: 'Avslutta 2. november', knapp: 'Les og send', ikon: 'dok' },
    { id: 's9', nar: 2, type: 'invitasjon', kunde: 'tk', t: 'Invitasjonen er ikkje merkt som send', d: 'Ingen svar enno · frist fredag 1. januar', knapp: 'Invitasjon', ikon: 'send', dag: 'fredag 1. januar' },
    { id: 's10', nar: 2, type: 'samtale', kunde: 'fh', t: 'Samtalen er ikkje fullført', d: '3 av 27 spørsmål er vurderte', knapp: 'Hald fram', ikon: 'prat' },
  ],
  sendt: { bm: false, es: false, fh: false, kr: false, so: false, vt: false },
  funn: {
    fh: [
      { id: 'f1', niva: 'raud', t: '12 av 14 har mistenkt at dei klikka på svindel', rad: 'Sjekk innloggingsloggen for kontoane, og køyr ei svindeløving.', k: 'Undersøking', fra: 'Tryggleik haust 2026' },
      { id: 'f2', niva: 'raud', t: 'Eitt flatt nett: PC-ar, låsar og TV ligg saman', rad: 'Del nettet i soner.', k: 'Teknisk', fra: 'Synfaring 15. desember' },
      { id: 'f3', niva: 'raud', t: 'Ingen har testa kopien av bookingdata', rad: 'Set opp kopi, og test at data kan hentast att.', k: 'Teknisk', fra: 'Synfaring 15. desember' },
      { id: 'f4', niva: 'raud', t: '6 av 14 har ikkje passordhandterar', rad: 'Prøv passordhandterar med to–tre personar, og så resten.', k: 'Undersøking', fra: 'Tryggleik haust 2026' },
      { id: 'f5', niva: 'raud', t: '6 av 14 har ikkje lært å kjenne att svindel-e-post', rad: 'Kort gjennomgang på eit møte, og ein test nokre veker etter.', k: 'Undersøking', fra: 'Tryggleik haust 2026' },
      { id: 'f6', niva: 'raud', t: '5 av 14 veit ikkje om PC-en blir oppdatert', rad: 'Sjekk oppdateringane, og fortel folk at det skjer automatisk.', k: 'Undersøking', fra: 'Tryggleik haust 2026' },
      { id: 'f7', niva: 'raud', t: 'Ingen er peika ut som ansvarleg for IT', rad: 'Peik ut ein ansvarleg og ein stadfortredar.', k: 'Samtale', fra: 'Nøkkelpersonar haust 2026' },
      { id: 'f8', niva: 'gul', t: '4 av 14 veit ikkje kven dei skal melde frå til', rad: 'Éi side på veggen og i Teams: kven ringjer du?', k: 'Undersøking', fra: 'Tryggleik haust 2026' },
      { id: 'f9', niva: 'gul', t: 'To PC-ar manglar overvaking', rad: 'Rull ut overvaking på alle PC-ar.', k: 'Teknisk', fra: 'Synfaring 15. desember' },
      { id: 'f10', niva: 'gul', t: 'Delt passord i resepsjonen', rad: 'Gje kvar tilsett eigen konto.', k: 'Teknisk', fra: 'Synfaring 15. desember' },
      { id: 'f11', niva: 'gul', t: 'Skrivaren har standardpassord', rad: 'Byt passordet på skrivaren.', k: 'Teknisk', fra: 'Synfaring 15. desember' },
      { id: 'f12', niva: 'gul', t: 'Rutinen for nye og tidlegare tilsette er ikkje skriven', rad: 'Skriv ein kort rutine for start og slutt.', k: 'Samtale', fra: 'Nøkkelpersonar haust 2026' },
    ],
    sk: [
      { id: 'g1', niva: 'raud', t: '5 av 6 har ikkje MFA på e-posten', rad: 'Slå på MFA for alle.', k: 'Undersøking', fra: 'Tryggleik vår 2026' },
      { id: 'g2', niva: 'raud', t: 'Kassa og gjestenettet deler nett', rad: 'Skil kassa ut i eige nett.', k: 'Teknisk', fra: 'Synfaring 15. desember' },
    ],
    db: [
      { id: 'h1', niva: 'raud', t: '4 av 10 brukar same passord fleire stader', rad: 'Innfør passordhandterar.', k: 'Undersøking', fra: 'Tryggleik vår 2026' },
      { id: 'h2', niva: 'gul', t: 'Rutinen for nye tilsette manglar', rad: 'Lag rutine for nye tilsette.', k: 'Samtale', fra: 'Nøkkelpersonar haust 2026', plan: true },
    ],
    so: [{ id: 'i1', niva: 'gul', t: 'Fem bilar har nettbrett utan skjermlås', rad: 'Krev skjermlås på alle einingar.', k: 'Teknisk', fra: 'Synfaring 15. desember', plan: true, rapport: true }],
    bm: [{ id: 'j1', niva: 'gul', t: 'Ruteren i resepsjonen får ikkje oppdateringar', rad: 'Byt ruter i resepsjonen.', k: 'Dokument', fra: 'Synfaringsrapport.docx', plan: true, rapport: true }],
  },
  tiltak: {
    fh: [
      { id: 'q1', t: 'Slå på MFA for alle', pri: 'raud', kven: 'Vardahei IT', frist: '1. juni', status: 'gjort', kva: 'Slått på for alle 24 kontoane.' },
      { id: 'q2', t: 'Skil gjestenettet frå kontoret', pri: 'raud', kven: 'Vardahei IT', frist: '15. august', status: 'gjort', kva: 'Eige nett for gjester, testa.' },
      { id: 'q3', t: 'Skriv ein plan for dagen systema er nede', pri: 'gul', kven: 'Kunden', frist: '31. januar', status: 'arbeid' },
    ],
    db: [
      { id: 'p1', t: 'Slå på MFA for alle', pri: 'raud', kven: 'Vardahei IT', frist: '11. desember', sein: true, status: 'open' },
      { id: 'p2', t: 'Lag rutine for nye tilsette', pri: 'gul', kven: 'Kunden', frist: '12. januar', status: 'open' },
    ],
    bm: [
      { id: 'p3', t: 'Byt ruter i resepsjonen', pri: 'gul', kven: 'Vardahei IT', frist: '28. desember', status: 'open' },
      { id: 'p4', t: 'Kurs i svindel-e-post', pri: 'gul', kven: 'Vardahei IT', frist: '1. februar', status: 'open' },
    ],
    so: [
      { id: 'r1', t: 'Krev skjermlås på alle einingar', pri: 'gul', kven: 'Vardahei IT', frist: '23. mars', status: 'open' },
      { id: 'r2', t: 'Test at kopien kan hentast att', pri: 'raud', kven: 'Vardahei IT', frist: '10. desember', status: 'gjort', kva: 'Henta att heile filområdet på to timar.' },
    ],
  },
  plan: {
    fh: [
      { id: 'a1', kind: 'kalender', t: 'Øving på dataangrep', d: 'Planlagd 20. desember · kvart år', sein: true },
      { id: 'a2', kind: 'flagg', t: 'Undersøking blant tilsette', d: '12. april 2027 · kvar 6. månad' },
      { id: 'a3', kind: 'teknisk', t: 'Teknisk gjennomgang', d: '15. desember 2027 · kvart år' },
    ],
    kr: [{ id: 'a4', kind: 'flagg', t: 'Undersøking blant tilsette', d: '27. desember · kvar 6. månad' }],
    es: [{ id: 'a5', kind: 'flagg', t: 'Undersøking blant tilsette', d: '27. desember · kvar 6. månad' }],
    vt: [{ id: 'a6', kind: 'flagg', t: 'Undersøking blant tilsette', d: '27. desember · kvar 6. månad' }],
    ha: [{ id: 'a7', kind: 'prat', t: 'Samtale med leiinga', d: '7. januar · kvart år' }],
  },
  historie: {
    fh: [
      { kind: 'teknisk', t: 'Synfaring desember', d: '15. desember · 5 funn' },
      { kind: 'prat', t: 'Samtale med nøkkelpersonar', d: '3. desember · ikkje fullført', sak: 's10' },
      { kind: 'flagg', t: 'Tryggleik haust 2026', d: '2. november · 14 svar', sone: 'gul', no: 74 },
      { kind: 'flagg', t: 'Tryggleik vår 2026', d: '4. mai · 12 svar', sone: 'gul', no: 68 },
    ],
  },
  rundar: [
    { id: 'td', t: 'Tryggleik desember', slag: 'Undersøking', open: true, frist: 'Neste frist 26. desember', kundar: [['db', 7, '26. des.'], ['ha', 6, '1. jan.'], ['lf', 2, '26. des.'], ['sk', 4, '21. des.', true], ['tk', 0, '1. jan.']] },
    { id: 'on', t: 'Oppfølging Nordfjell', slag: 'Undersøking', open: true, frist: 'Frist 12. januar', kundar: [['nt', 3, '12. jan.']] },
    { id: 'np', t: 'Nøkkelpersonar haust 2026', slag: 'Samtalar', open: true, frist: '2 av 4 er fullførte', kundar: [['fh', 3], ['bm', 27], ['so', 0], ['db', 27]] },
    { id: 'th', t: 'Tryggleik haust 2026', slag: 'Undersøking', open: false, frist: 'Avslutta 2. november', kundar: [['bm', 8], ['es', 16], ['fh', 14], ['kr', 5], ['so', 16], ['vt', 7]] },
    { id: 'tv', t: 'Tryggleik vår 2026', slag: 'Undersøking', open: false, frist: 'Avslutta 4. mai', kundar: [['fh', 12], ['sk', 5], ['bm', 8], ['so', 12], ['db', 10], ['lf', 12]] },
  ],
  paminna: {}, invitert: { db: true, ha: true, lf: true, sk: true }, nye: 0,
});
