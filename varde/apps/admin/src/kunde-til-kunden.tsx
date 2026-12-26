// «Til kunden» on the client page (Eitt språk 2.28, the concept's `tilKunden`): everything that goes to
// the client, in one place and with one state. A row per document: the report of each closed round, the
// referat of each finished conversation, and «Samla kunderapport» last; what is not sent first, newest
// first. Varde sends nothing itself: «Sendt» is the mark set by hand on the document's own page.
import { useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { NesteSteg } from './neste-steg.js';
import { Seg } from './widgets.js';
import { shortDay } from './innsikt-models.js';
import { type Round, unsentReports } from './models.js';
import { follow } from './nav.js';
import { longDate } from './overview.js';
import { progressQuery } from './progress-page.js';
import { useReport } from './rapport-models.js';
import { type ClientInterview, rated, useClientInterviews } from './samtale-models.js';
import { useOpplegg } from './opplegg-models.js';
import { usePlan, useReviews } from './tiltak-models.js';
import './kunde-til-kunden.css';

/** A conversation as GET /clients/:id/interviews gives it since 2.29: with the referat's sent mark. */
type MedReferat = ClientInterview & { referat_sent_at?: string | null };

interface Dok {
  key: string;
  title: string;
  under: string;
  /** For the order: the day the document is of (a round closed, a conversation held). */
  day: string;
  sent: string | null;
  /** Not sent and not waiting either: a calm word instead of «Ikkje sendt», not counted. */
  quiet?: string | undefined;
  to: string;
}

const two = (n: number) => String(n).padStart(2, '0');
const localDay = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** «Sendt 4. des.», with the year when it is not this one. */
function sentText(iso: string) {
  const d = new Date(iso);
  const year = d.getFullYear() === new Date().getFullYear() ? '' : ` ${d.getFullYear()}`;
  return `Sendt ${shortDay(localDay(d))}${year}`;
}
/** «9. desember» from a day «2026-12-09». */
function heldText(day: string) {
  const [y = 0, m = 1, d = 1] = day.slice(0, 10).split('-').map(Number);
  return longDate(new Date(y, m - 1, d));
}

/** The report of every closed round released for the client, so it can be opened from here. One not
 * sent waits («Ikkje sendt», counted) as «I dag» says it does: a round run in Varde, with results. A round
 * from before Varde (no opening day) or with too few answers is listed calmly and not counted. */
function roundDocs(rounds: readonly Round[], client: string): Dok[] {
  return rounds.flatMap((r) => {
    const rc = r.round_clients.find((c) => c.client_id === client);
    if (!rc?.released || !['closed', 'archived'].includes(r.status)) return [];
    const sent = rc.report_sent_at ?? null;
    const waiting = unsentReports(r).some((u) => u.id === rc.id);
    const quiet =
      sent || waiting ? undefined : rc.report_has_results === false ? 'For få svar' : 'Ikkje merkt';
    const closed = r.closed_at ?? null;
    return [
      {
        key: `rapport-${rc.id}`,
        title: 'Rapport frå runden',
        under: closed ? `${r.name} · avslutta ${longDate(new Date(closed))}` : r.name,
        day: closed ? localDay(new Date(closed)) : '',
        sent,
        quiet,
        to: `/admin/rounds/${r.id}/rapportar/${rc.id}`,
      },
    ];
  });
}

function referatDocs(list: readonly MedReferat[]): Dok[] {
  return list
    .filter((i) => i.status === 'done')
    .map((i) => ({
      key: `referat-${i.id}`,
      title: 'Samtalereferat',
      under: [
        i.round.name,
        i.held_on && heldText(i.held_on),
        i.counts?.none ? `${rated(i.counts)} av ${rated(i.counts) + i.counts.none} vurderte` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      day: i.held_on ?? (i.done_at ? localDay(new Date(i.done_at)) : ''),
      sent: i.referat_sent_at ?? null,
      to: `/admin/samtalar/${i.id}/referat`,
    }));
}

const newestFirst = (a: Dok, b: Dok) => b.day.localeCompare(a.day);

function Rad({
  title,
  under,
  chip,
  word,
  open,
  to,
}: {
  title: string;
  under: string;
  chip: string;
  word: string;
  open: string;
  to: string;
}) {
  return (
    <li>
      <div className="dok-kva">
        <b>{title}</b>
        <small>{under}</small>
      </div>
      <div className="dok-handling">
        <span className={chip}>{word}</span>
        <a
          className="btn sm"
          href={to}
          aria-label={`${open}: ${title.toLowerCase()}, ${under}`}
          onClick={(e) => follow(e, to)}
        >
          {open}
        </a>
      </div>
    </li>
  );
}

interface DeliveryProps {
  full?: boolean;
  client: string;
  /** The client's rounds, as the page has them. */
  rounds: readonly Round[];
  /** Both rounds and the insight that decides whether to fetch a report. */
  ready: boolean;
  sourceError: Error | null;
  retrySources: () => void;
  /** The number of highlights («Innsikt»): a client report is only there to send with some. */
  highlights: number;
}

function useDelivery({ client, rounds, highlights, sourceError, ready }: DeliveryProps) {
  const talks = useClientInterviews(client);
  // The builder's own query: read only when there is a report to speak of (a read makes its row).
  const report = useReport(client, highlights > 0);
  const list = Array.isArray(talks.data) ? (talks.data as MedReferat[]) : [];
  const docs = [...roundDocs(rounds, client), ...referatDocs(list)];
  const unsent = docs.filter((d) => !d.sent && !d.quiet).sort(newestFirst);
  const error = sourceError ?? talks.error ?? (highlights > 0 ? report.error : null);
  const complete = ready && talks.isSuccess && (!highlights || report.isSuccess);
  return { talks, report, list, docs, unsent, error, complete };
}

export function ClientNextStep(props: DeliveryProps) {
  const { report, list, unsent, error, complete } = useDelivery(props);
  // Without them (an error, an API before 2.30) the next step is what it was.
  const reviews = useReviews(props.client);
  const plan = usePlan(props.client);
  const opplegg = useOpplegg(props.client);
  const open = props.rounds.filter(
    (r) =>
      r.status === 'open' &&
      r.round_clients.some((c) => c.client_id === props.client && c.status === 'open'),
  );
  const progress = useQueries({ queries: open.map((r) => progressQuery(r.id)) });
  const answers = new Map(
    progress.flatMap((p) =>
      (p.data?.clients ?? []).map((c) => [c.round_client_id, c.responses_total] as const),
    ),
  );
  if (error) return null; // The document list below already names the source and offers retry.
  if (
    !complete ||
    reviews.isPending ||
    plan.isPending ||
    opplegg.isPending ||
    progress.some((p) => p.isPending)
  )
    return (
      <div className="s12" role="status">
        Hentar neste steg …
      </div>
    );
  return (
    <NesteSteg
      client={props.client}
      rounds={props.rounds}
      answers={answers}
      talks={list}
      report={props.highlights ? report.data : undefined}
      waiting={unsent[0]}
      reviews={Array.isArray(reviews.data) ? reviews.data : undefined}
      plan={plan.data?.progress ? plan.data : undefined}
      opplegg={opplegg.data?.activities ? opplegg.data : undefined}
    />
  );
}

export function TilKunden(props: DeliveryProps) {
  const { client, rounds, retrySources, highlights, full = false } = props;
  const { talks, report, list, docs, unsent, error, complete } = useDelivery(props);
  const [filter, setFilter] = useState<'all' | 'waiting' | 'sent'>('all');
  const sent = docs.filter((d) => d.sent || d.quiet).sort(newestFirst);
  const samla = highlights > 0 && report.data?.report ? report.data.report : null;
  // Saved as PDF and not marked as sent: it waits like the other documents (counted); before the
  // export it is a draft that is still being written.
  const samlaVentar = samla !== null && !samla.sent && samla.exported !== null;
  const ventar = unsent.length + (samlaVentar ? 1 : 0);
  const shown =
    filter === 'waiting'
      ? unsent
      : filter === 'sent'
        ? sent.filter((d) => d.sent)
        : [...unsent, ...sent];
  const showReport = filter === 'all' || (filter === 'waiting' ? samlaVentar : !!samla?.sent);
  const ongoing = list.find((i) => i.status === 'in_progress');
  const planned = list.find((i) => i.status === 'planned');
  const start = `/admin/clients/${client}/innsikt`;
  const resume = ongoing
    ? `/admin/samtalar/${ongoing.id}`
    : planned
      ? `/admin/samtalar/runde/${planned.round.id}/kundar`
      : '/admin/samtalar';
  const rapport = `/admin/clients/${client}/rapport`;
  return (
    <section className="kort til-kunden" aria-labelledby="kunde-til-kunden">
      <div className="kort-hovud">
        <h2 id="kunde-til-kunden">Til kunden</h2>
        {complete && ventar > 0 && (
          <p className="tnum">
            {ventar} ikkje {ventar === 1 ? 'sendt' : 'sende'}
          </p>
        )}
      </div>
      <div className="kort-innhald">
        {full && (
          <>
            <p className="under">
              Varde sender ingenting. Når du har sendt eit dokument, kan du merke det som sendt på
              sida for dokumentet.
            </p>
            {(docs.length > 0 || samla || filter !== 'all') && (
              <Seg
                label="Dokumentstatus"
                value={filter}
                options={[
                  ['all', 'Alle'],
                  ['waiting', complete ? `Ventar ${ventar}` : 'Ventar'],
                  ['sent', 'Sende'],
                ]}
                onChange={setFilter}
              />
            )}
          </>
        )}
        {error ? (
          <p role="alert">
            Dokumentlista kan vere ufullstendig. {error.message}{' '}
            <button
              type="button"
              className="linkbtn"
              onClick={() => {
                retrySources();
                if (talks.isError) void talks.refetch();
                if (highlights && report.isError) void report.refetch();
              }}
            >
              Prøv igjen
            </button>
          </p>
        ) : (
          !complete && (
            <p className="under" role="status">
              Hentar dokument …
            </p>
          )
        )}
        {shown.length || (showReport && samla) ? (
          <ul className="dok-liste">
            {shown.map((d) => (
              <Rad
                key={d.key}
                title={d.title}
                under={d.under}
                chip={d.sent ? 'chip ok' : d.quiet ? 'chip' : 'chip warn'}
                word={d.sent ? sentText(d.sent) : (d.quiet ?? 'Ikkje sendt')}
                open="Opne"
                to={d.to}
              />
            ))}
            {showReport && samla && (
              <Rad
                title="Samla kunderapport"
                under={`${highlights} høgdepunkt ${highlights === 1 ? 'valt' : 'valde'}`}
                chip={samla.sent ? 'chip ok' : samlaVentar ? 'chip warn' : 'chip'}
                word={samla.sent ? sentText(samla.sent.at) : samlaVentar ? 'Ikkje sendt' : 'Utkast'}
                open={samla.sent || samlaVentar ? 'Opne' : 'Hald fram'}
                to={rapport}
              />
            )}
          </ul>
        ) : !complete ? null : filter !== 'all' ? (
          <p className="tom">Ingen dokument med denne statusen.</p>
        ) : (
          <p className="under">
            Ingenting å sende enno. Rapporten kjem når runden er avslutta. Fullfør samtalen for å få
            eit referat.
          </p>
        )}
        {samla?.previous_sent_at && (
          <p className="under">
            Førre versjon av kunderapporten send {longDate(new Date(samla.previous_sent_at))}.
          </p>
        )}
        {(full || (!docs.length && !samla)) && complete && !error && (
          <div className="dok-start">
            {!highlights && (
              <a className="lenkje" href={start} onClick={(e) => follow(e, start)}>
                Vel høgdepunkt til ein samla kunderapport
              </a>
            )}
            {(!list.length || ongoing || planned) && (
              <a className="lenkje" href={resume} onClick={(e) => follow(e, resume)}>
                {ongoing
                  ? 'Hald fram med samtalen'
                  : planned
                    ? 'Gå til den planlagde samtalen'
                    : 'Gå til samtalar'}
              </a>
            )}
            {!rounds.length && (
              <a
                className="lenkje"
                href="/admin/rounds"
                onClick={(e) => follow(e, '/admin/rounds')}
              >
                Gå til rundar
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
