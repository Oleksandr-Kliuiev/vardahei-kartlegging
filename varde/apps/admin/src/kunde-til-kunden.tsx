// «Til kunden» on the client page (Eitt språk 2.28, the concept's `tilKunden`): everything that goes to
// the client, in one place and with one state. A row per document: the report of each closed round, the
// referat of each finished conversation, and «Samla kunderapport» last; what is not sent first, newest
// first. Varde sends nothing itself: «Sendt» is the mark set by hand on the document's own page.
import { Suspense, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { useArbeid } from './arbeid.js';
import type { Job } from './idag-saker.js';
import { nextStep } from './neste-steg.js';
import { Icon } from './icons.js';
import { Seg } from './widgets.js';
import { shortDay } from './innsikt-models.js';
import { type Round, unsentReports } from './models.js';
import { follow } from './nav.js';
import { longDate } from './overview.js';
import { pageOnDemand } from './on-demand.js';
import { progressQuery } from './progress-page.js';
import { type Report, useReport } from './rapport-models.js';
import { type ClientInterview, rated, useClientInterviews } from './samtale-models.js';
import { useOpplegg } from './opplegg-models.js';
import { usePlan, useReviews } from './tiltak-models.js';
import './idag.css';
import './kunde-til-kunden.css';

// Small pictures of slides are drawn by the editor's own schema, which is as large as the rest of the page.
const KundePresentasjonar = pageOnDemand(
  async () => (await import('./kunde-presentasjonar.js')).KundePresentasjonar,
);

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
  /** Read and sent from here, in the panel (2.35). */
  job?: Job;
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
        title: `Rapport frå «${r.name}»`,
        under: closed ? `Avslutta ${longDate(new Date(closed))}` : 'Runden er avslutta',
        day: closed ? localDay(new Date(closed)) : '',
        sent,
        quiet,
        to: `/admin/rounds/${r.id}/rapportar/${rc.id}`,
        ...(waiting ? { job: { type: 'report' as const, round: r.id, rc: rc.id } } : {}),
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

/** The client reports from before the one being worked on (2.41): what was sent, and the last of a report that
 * nobody has marked. */
function formerDocs(report: Report['report'] | undefined, client: string): Dok[] {
  const history = report?.history ?? [];
  const last = new Map([...history].reverse().map((v) => [v.number, v.version]));
  return history
    .filter(
      (v) =>
        v.version !== report!.version &&
        (v.sent || (v.number < report!.number && last.get(v.number) === v.version)),
    )
    .map((v) => ({
      key: `kunderapport-${v.version}`,
      title: `Samla kunderapport frå ${longDate(new Date(v.at))}`,
      under: v.version ? `Versjon ${v.version}` : 'Lagra før innhaldet blei teke vare på',
      day: localDay(new Date(v.at)),
      sent: v.sent?.at ?? null,
      quiet: v.sent ? undefined : 'Ikkje merkt',
      to: `/admin/clients/${client}/rapport${v.kept ? `?versjon=${v.version}` : ''}`,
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
  job,
}: {
  title: string;
  under: string;
  chip: string;
  /** Null: nothing to say, the button says what is left. */
  word: string | null;
  open: string;
  to: string;
  job?: Job | undefined;
}) {
  const arbeid = useArbeid();
  const btn = { className: 'btn', 'aria-label': `${open}: ${title.toLowerCase()}, ${under}` };
  return (
    <li>
      <div className="ting">
        <span className="ting-ikon" aria-hidden="true">
          <Icon name="dok" small />
        </span>
        <span className="ting-tekst">
          <b>{title}</b>
          <small>{under}</small>
        </span>
        {word && <span className={chip}>{word}</span>}
        {job ? (
          <button {...btn} type="button" onClick={(e) => arbeid.open(job, e.currentTarget)}>
            {open}
          </button>
        ) : (
          <a {...btn} href={to} onClick={(e) => follow(e, to)}>
            {open}
          </a>
        )}
      </div>
    </li>
  );
}

export interface DeliveryProps {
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
  const former = highlights > 0 ? formerDocs(report.data?.report, client) : [];
  const docs = [...roundDocs(rounds, client), ...referatDocs(list), ...former];
  const unsent = docs.filter((d) => !d.sent && !d.quiet).sort(newestFirst);
  const error = sourceError ?? talks.error ?? (highlights > 0 ? report.error : null);
  const complete = ready && talks.isSuccess && (!highlights || report.isSuccess);
  return { talks, report, list, docs, unsent, error, complete };
}

/** What is best done next for the client, from the same facts as the documents: undefined while they are
 * fetched, null when nothing is; and the source that failed, with another try. */
export function useNextStep(props: DeliveryProps & { open?: number | undefined }) {
  const { talks, report, list, unsent, error, complete } = useDelivery(props);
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
  const retry = () => {
    if (talks.isError) void talks.refetch();
    if (report.isError) void report.refetch();
  };
  if (error) return { step: null, error, retry };
  if (
    !complete ||
    reviews.isPending ||
    plan.isPending ||
    opplegg.isPending ||
    progress.some((p) => p.isPending)
  )
    return { step: undefined, error: null, retry };
  const step = nextStep({
    client: props.client,
    rounds: props.rounds,
    answers,
    talks: list,
    report: props.highlights ? report.data : undefined,
    waiting: unsent[0],
    reviews: Array.isArray(reviews.data) ? reviews.data : undefined,
    plan: plan.data?.progress ? plan.data : undefined,
    opplegg: opplegg.data?.activities ? opplegg.data : undefined,
    open: props.open,
  });
  return { step, error: null, retry };
}

/** How many documents wait to be sent; undefined until it is known. */
export function useUnsent(props: DeliveryProps) {
  const { unsent, report, complete } = useDelivery(props);
  const samla = props.highlights > 0 ? report.data?.report : null;
  return complete ? unsent.length + (samla && !samla.sent && samla.exported ? 1 : 0) : undefined;
}

export function TilKunden(props: DeliveryProps) {
  const { client, retrySources, highlights } = props;
  const { talks, report, docs, unsent, error, complete } = useDelivery(props);
  const plan = usePlan(client).data?.progress;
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
  const included = report.data?.items?.filter((i) => i.included).length ?? highlights;
  const base = `/admin/clients/${client}`;
  return (
    <section className="til-kunden" aria-labelledby="kunde-til-kunden">
      <h2 id="kunde-til-kunden" className="sr-only">
        Til kunden
      </h2>
      <p className="under">
        Varde sender ingenting sjølv. Du lagrar fila, sender ho og merkjer det her.
      </p>
      {docs.length > 6 && (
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
      {complete && filter !== 'all' && !shown.length && !(showReport && samla) && (
        <p className="kort tom">Ingen dokument med denne statusen.</p>
      )}
      <ul className="kort ting-kort til-kunden-liste">
        {complete && showReport && (
          <Rad
            title="Samla kunderapport"
            under={
              samla && included
                ? `${included} funn ${included === 1 ? 'er valt' : 'er valde'} under «Funn»`
                : (samla?.number ?? 1) > 1
                  ? 'Ny rapport · ingen funn er valde enno'
                  : 'Ingen funn er valde enno'
            }
            chip={samla?.sent ? 'chip ok' : 'chip'}
            word={samla?.sent ? sentText(samla.sent.at) : samlaVentar ? 'Ikkje sendt' : null}
            open={
              !samla || !included ? 'Vel funn' : samla.sent || samlaVentar ? 'Opne' : 'Skriv og les'
            }
            to={samla && included ? `${base}/rapport` : `${base}/funn`}
          />
        )}
        {/* A status, not a letter: made anew each time and marked by nobody, so it never waits. */}
        {complete && filter === 'all' && !!plan?.total && (
          <Rad
            title="Tiltaksplan"
            under={`${plan.done} av ${plan.total} tiltak ${plan.total === 1 ? 'gjennomført' : 'gjennomførte'}`}
            chip="chip"
            word={null}
            open="Opne"
            to={`${base}/tiltaksplan?vis=ark`}
          />
        )}
        {shown.map((d) => (
          <Rad
            key={d.key}
            title={d.title}
            under={d.under}
            chip={d.sent ? 'chip ok' : 'chip'}
            word={d.sent ? sentText(d.sent) : (d.quiet ?? null)}
            open={d.sent || d.quiet ? 'Opne' : 'Les og send'}
            to={d.to}
            job={d.job}
          />
        ))}
      </ul>
      {complete && !docs.length && (
        <p className="under">
          Rapporten frå ein runde kjem når runden er avslutta, og referatet når samtalen er
          fullført.
        </p>
      )}
      <Suspense fallback={<p role="status">Hentar presentasjonane …</p>}>
        <KundePresentasjonar client={client} />
      </Suspense>
    </section>
  );
}
