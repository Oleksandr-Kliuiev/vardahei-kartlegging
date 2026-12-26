// The reports of a closed round, one client after the other (2.35): read it, save the PDF, mark it as sent, and
// the next one is there. The rule is as before: no PDF before somebody has said that it is read. What is read
// here and what is printed are the same sheet, from the same query as the page of the report.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import { Sagt, Val, type WorkOf } from './arbeid-delar.js';
import { EPOST_KOPIERT, rundeTekst } from './epost.js';
import { Icon } from './icons.js';
import type { RoundClient } from './models.js';
import { follow } from './nav.js';
import { longDate } from './overview.js';
import { Panel } from './panel.js';
import { ErrorMessage, useRounds } from './queries.js';
import { ReportSheet } from './report-sheet.js';
import { type ClientReport, LANGUAGE_NAMES, type ReportLang } from './report-texts.js';
import { copy } from './seminar-models.js';
import { useToast } from './shell.js';
import { useSprak } from './sprak-val.js';
import { Seg } from './widgets.js';
import './report.css';

/** The clients of a round with a report to send: enough answers for an assessment. */
export const withReport = (list: readonly RoundClient[]) =>
  list.filter((c) => c.released && c.report_has_results);

export function RapportPanel({ job, said, finish, turn, onClose }: WorkOf<'report'>) {
  const rounds = useRounds();
  const round = rounds.data?.find((r) => r.id === job.round);
  const chosen = job.rc;
  const choose = (id: string) => turn({ ...job, rc: id });
  const list = withReport(round?.round_clients ?? []);
  const rc = list.find((c) => c.id === chosen);
  // From the one on the screen and round: a client that was passed over comes last, not never.
  const from = list.findIndex((c) => c.id === chosen);
  const rest = [...list.slice(from + 1), ...list.slice(0, Math.max(0, from))].filter(
    (c) => !c.report_sent_at,
  );
  const [lang, setLang] = useState<ReportLang | undefined>();
  const [read, setRead] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  const sprak = useSprak();
  const toast = useToast();
  const kunde = { ordsett: sprak.ordsett, kunde: sprak.kunde };
  const report = useQuery({
    queryKey: ['report', chosen, lang ?? ''],
    queryFn: () =>
      api<ClientReport>(`/api/admin/round-clients/${chosen}/report${lang ? `?lang=${lang}` : ''}`),
  });
  const data = report.data;
  // Another language or setting, or other numbers after a new release, is another sheet: it is read again.
  // (Another client is another panel.) The query keeps its answer as long as nothing in it has changed.
  useEffect(() => {
    setRead(false);
    setSaved(false);
    setFailed(null);
  }, [data, sprak.ordsett, sprak.kunde]);
  // The title becomes the suggested file name of the PDF.
  useEffect(() => {
    if (!data) return;
    const before = document.title;
    const ours = `Rapport ${data.client.name} ${data.round.name}`;
    document.title = ours;
    return () => {
      // The page of the report has its own by now, when the way went there.
      if (document.title === ours) document.title = before;
    };
  }, [data]);
  async function sent() {
    if (!rc) return;
    const mark = (on: boolean) =>
      mutate(`/api/admin/round-clients/${rc.id}/sent`, 'PUT', { kind: 'report', sent: on });
    setBusy(true);
    setFailed(null);
    try {
      await mark(true);
      await finish(
        { text: `Rapporten til ${rc.client.name} er merkt som send.`, undo: () => mark(false) },
        rest[0] ? { ...job, rc: rest[0].id } : null,
      );
    } catch (e) {
      setFailed(e as Error);
      setBusy(false);
    }
  }
  const page = `/admin/rounds/${job.round}/rapportar/${chosen}`;
  const print = (
    <button
      type="button"
      className={saved ? 'btn' : 'btn primary'}
      disabled={!data || !read || busy}
      onClick={() => {
        window.print();
        setSaved(true);
      }}
    >
      <Icon name="ned" small />
      Lagre som PDF
    </button>
  );
  return (
    <Panel
      title={`Rapport til ${rc?.client.name ?? 'kunden'}`}
      wide
      busy={busy}
      still={!!said}
      onClose={onClose}
      footer={
        rc?.report_sent_at ? (
          <>
            <p className="arb-kvitt">
              <Icon name="hake" small />
              Sendt {longDate(new Date(rc.report_sent_at))}
            </p>
            {rest[0] && (
              <button type="button" className="btn primary" onClick={() => choose(rest[0]!.id)}>
                Vis {rest[0].client.name}
              </button>
            )}
          </>
        ) : (
          <>
            {saved && (
              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => void sent()}
              >
                {rest[0] ? `Merk som sendt, vis ${rest[0].client.name}` : 'Merk som sendt'}
              </button>
            )}
            {print}
            {saved && data && (
              <button
                type="button"
                className="btn"
                onClick={() => copy(rundeTekst(data, kunde), toast, EPOST_KOPIERT)}
              >
                Kopier e-posttekst
              </button>
            )}
            {!read && <small className="under">Les gjennom først.</small>}
            {saved && (
              <small className="under">Du sender fila sjølv. Varde sender ingenting.</small>
            )}
            <ErrorMessage error={failed} />
          </>
        )
      }
    >
      <Sagt said={said} />
      {list.length > 1 && (
        <div className="arb-ko" role="group" aria-label="Kundar i runden">
          {list.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-current={c.id === chosen || undefined}
              disabled={busy}
              onClick={() => choose(c.id)}
            >
              {c.report_sent_at && (
                <>
                  <Icon name="hake" small />
                  <span className="sr-only">Sendt: </span>
                </>
              )}
              {c.client.name}
            </button>
          ))}
        </div>
      )}
      <ErrorMessage error={rounds.error ?? report.error} />
      {(data?.languages.length ?? 0) > 1 && (
        <Seg
          label="Språk i rapporten"
          value={data!.lang}
          options={data!.languages.map((l) => [l, LANGUAGE_NAMES[l]] as const)}
          onChange={setLang}
        />
      )}
      {data ? (
        <div className="rapport-forhand arb-ark" data-mode="read">
          <ReportSheet report={data} sprak={kunde} />
        </div>
      ) : (
        !report.error && <p role="status">Hentar rapporten …</p>
      )}
      {data && !rc?.report_sent_at && (
        <Val type="checkbox" name="arb-lese" checked={read} onChange={setRead}>
          Eg har lese gjennom rapporten
        </Val>
      )}
      <a className="lenkje" href={page} onClick={(e) => follow(e, page)}>
        Vis som A4, eller registrer ei tidlegare sending
      </a>
      {/* Not before it is read: the browser's own «Skriv ut» goes by the same rule. */}
      {data &&
        read &&
        createPortal(
          <div className="arb-utskrift" aria-hidden="true">
            <ReportSheet report={data} sprak={kunde} />
          </div>,
          document.body,
        )}
    </Panel>
  );
}
