// «Rapportar» of a round (5.1, ADR-025; on the round page since 2.17): choose a client of the closed
// round, read the A4 preview, then save a PDF with the browser's print dialog and send it yourself.
// Varde sends nothing. Only the A4 pages are printed (report.css). The preview is what the client gets
// (Eitt språk, 2.29): the portal's words and «Kunden får», whatever the person sees on the screens.
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import { Icon } from './icons.js';
import type { Round } from './models.js';
import { follow, goTo } from './nav.js';
import { ErrorMessage } from './queries.js';
import { SendtListe } from './sendt.js';
import { ReportSheet, type ReportSprak } from './report-sheet.js';
import {
  type ClientReport,
  hasReportResults,
  LANGUAGE_NAMES,
  type ReportLang,
} from './report-texts.js';
import { useSprak } from './sprak-val.js';
import './report.css';

const A4_PX = 794; // 210 mm at 96 dpi
const FOUND = ['', 'Det viktigaste funnet', 'Dei to viktigaste funna', 'Dei tre viktigaste funna'];
const SETTINGS = '/admin/settings';

/** What the reviewer gets in this report; missing parts say why. */
function contents(r: ClientReport, s: ReportSprak): [boolean, string][] {
  if (!hasReportResults(r))
    return [[false, 'For få svar til ei vurdering. Vurder ei ny innsamling saman med kunden.']];
  const n = r.findings.length;
  const farge = s.ordsett === 'farge';
  return [
    [
      r.zone !== null && r.zone.mean !== null,
      r.zone === null
        ? 'Skjemaet har ingen soner'
        : r.zone.mean === null
          ? farge
            ? 'Ingen sone: for få svar'
            : 'Inga samla vurdering: for få svar'
          : `${farge ? 'Sone' : 'Samla vurdering'} for bedrifta${s.kunde === 'poeng' ? ', poeng' : ''} og svar med høg risiko`,
    ],
    [n > 0, (n > 0 && FOUND[n]) || 'Ingen tydelege funn'],
    [
      r.comparison !== null,
      r.comparison
        ? `Samanlikning med ${r.comparison.round.name}, med atterhald`
        : 'Inga samanlikning med ein tidlegare runde',
    ],
    [n > 0, 'Kva Vardahei føreslår'],
  ];
}

/** The A4 preview scales down to its column; print always uses the real size. */
function useFit() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const fit = () =>
      el.style.setProperty('--forhand-zoom', String(Math.min(1, el.clientWidth / A4_PX)));
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    fit();
    return () => observer.disconnect();
  }, []);
  return ref;
}

/** The reports of one round; `rc` is the client in the address (`…/rapportar/<round client>`). */
export function RoundReports({ round, rc }: { round: Round; rc: string | undefined }) {
  const ready = round.round_clients.filter((c) => c.released);
  const closed = ['closed', 'archived'].includes(round.status);
  if (!closed || !ready.length)
    return (
      <section className="del">
        <h2>Rapportar</h2>
        <p className="under">
          {closed
            ? 'Runden har ingen publiserte tal, så det finst ingen rapport å lage.'
            : 'Rapportane kjem når runden er avslutta. Då blir tala publiserte, og du kan lese gjennom og lagre ein PDF for kvar kunde.'}
        </p>
      </section>
    );
  const selected = ready.some((c) => c.id === rc) ? rc! : '';
  return <ReportView key={selected} round={round} selected={selected} />;
}

function ReportView({ round, selected }: { round: Round; selected: string }) {
  const [lang, setLang] = useState<ReportLang | undefined>();
  const [read, setRead] = useState(false);
  const fit = useFit();
  const [mode, setMode] = useState<'read' | 'fit' | 'full'>(() =>
    window.matchMedia?.('(max-width: 760px)').matches ? 'read' : 'fit',
  );
  const client = round.round_clients.find((rc) => rc.id === selected)?.client_id;
  const reportLink = `/admin/clients/${client}/rapport`;
  const sprak = useSprak();
  const kunde: ReportSprak = { ordsett: sprak.ordsett, kunde: sprak.kunde };
  // Another setting is another sheet: what was read is read again.
  useEffect(() => setRead(false), [sprak.ordsett, sprak.kunde]);
  const report = useQuery({
    queryKey: ['report', selected, lang ?? ''],
    queryFn: () =>
      api<ClientReport>(
        `/api/admin/round-clients/${selected}/report${lang ? `?lang=${lang}` : ''}`,
      ),
    enabled: selected !== '',
  });
  const data = selected ? report.data : undefined;
  // The title becomes the suggested file name of the PDF.
  useEffect(() => {
    if (!data) return;
    const before = document.title;
    document.title = `Rapport ${data.client.name} ${data.round.name}`;
    return () => {
      document.title = before;
    };
  }, [data]);
  const base = `/admin/rounds/${round.id}/rapportar`;
  const choose = (rc: string) => goTo(rc ? `${base}/${rc}` : base);
  const chosen = round.round_clients.find((rc) => rc.id === selected);
  const limited = data ? !hasReportResults(data) : chosen?.report_has_results === false;
  return (
    <div className="rapport">
      <div className="kort rapport-varsel" role="note">
        <span className="chip warn">Førehandsvising</span>
        <p>
          {limited
            ? 'Dette arket forklarer kvifor det er for få svar til ei vurdering. Du kan lagre det som PDF dersom kunden treng ei forklaring.'
            : 'Les gjennom rapporten før du sender han. Varde sender ingenting sjølv: du lagrar PDF-en og sender han til kunden.'}{' '}
          Aldri med i rapporten: initialar, leiarsvar og grupper under tre personar.
        </p>
      </div>
      <div className="flate">
        <section className="kort s5 rapport-kontroll" aria-labelledby="rapport-innhald">
          <div className="kort-hovud">
            <h2 id="rapport-innhald">Innhald</h2>
          </div>
          <div className="kort-innhald">
            <label className="field">
              <span>Kunde</span>
              <select aria-label="Kunde" value={selected} onChange={(e) => choose(e.target.value)}>
                <option value="">Vel kunde</option>
                {round.round_clients
                  .filter((rc) => rc.released)
                  .map((rc) => (
                    <option key={rc.id} value={rc.id}>
                      {rc.client.name}
                      {rc.report_has_results === false && ' · for få svar'}
                    </option>
                  ))}
              </select>
            </label>
            {data && (
              <div className="field">
                <span>Språk</span>
                <div className="seg" role="group" aria-label="Språk i rapporten">
                  {data.languages.map((code) => (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={data.lang === code}
                      onClick={() => {
                        setLang(code);
                        setRead(false);
                      }}
                    >
                      {LANGUAGE_NAMES[code]}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {data && (
              <ul className="sjekk" aria-label="Dette er med">
                {contents(data, kunde).map(([ok, text]) => (
                  <li key={text}>
                    <span className={ok ? 'ok' : 'mangel'}>
                      <Icon name={ok ? 'hake' : 'info'} small />
                    </span>
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            )}
            {data && sprak.visning !== sprak.kunde && (
              <p className="forklaring">
                Slik ser kunden det:{' '}
                {sprak.kunde === 'poeng'
                  ? 'poeng frå 0 til 100 i tillegg til ordet.'
                  : 'ordet og kor mange svar som har høg risiko, utan poeng.'}{' '}
                Det gjeld alle dokument til kunden, same kva du sjølv ser, og blir endra under{' '}
                <a href={SETTINGS} onClick={(e) => follow(e, SETTINGS)}>
                  Innstillingar
                </a>
                .
              </p>
            )}
            <label className="brytar">
              <input
                type="checkbox"
                checked={read}
                disabled={!data}
                onChange={(e) => setRead(e.target.checked)}
              />
              Eg har lese gjennom rapporten
            </label>
            <button
              type="button"
              className="btn primary"
              disabled={!data || !read}
              onClick={() => window.print()}
            >
              <Icon name="ned" small />
              Lagre som PDF
            </button>
            {client && (
              <a className="lenkje" href={reportLink} onClick={(e) => follow(e, reportLink)}>
                Samla kunderapport for {chosen?.client.name}
              </a>
            )}
            {chosen && <SendtListe rc={chosen} kinds={['report']} reportRead={!!data && read} />}
            <p className="forklaring">
              I utskriftsvindauget vel du «Lagre som PDF». Fila får namnet «
              {data ? `Rapport ${data.client.name} ${data.round.name}` : 'Rapport …'}». Menyen og
              denne delen kjem ikkje med.
            </p>
          </div>
        </section>
        <section
          className="s7 rapport-forhand"
          data-mode={mode}
          aria-label="Førehandsvising av rapporten"
          ref={fit}
        >
          {data && (
            <div className="seg rapport-les" role="group" aria-label="Lesemåte">
              {(
                [
                  ['read', 'Les på skjermen'],
                  ['fit', 'Vis A4'],
                  ['full', '100 %'],
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <ErrorMessage error={selected ? report.error : null} />
          {data ? (
            <ReportSheet report={data} sprak={kunde} />
          ) : (
            <div className="rapport-tom">
              <p>{selected ? 'Hentar rapporten …' : 'Vel ein kunde for å sjå rapporten.'}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
