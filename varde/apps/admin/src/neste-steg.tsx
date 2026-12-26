import { follow } from './nav.js';
import { uninvited, type Round } from './models.js';
import { daysTo } from './overview.js';
import { deadlineText } from './runde-frist.js';
import type { ClientInterview } from './samtale-models.js';
import type { Report } from './rapport-models.js';
import { Icon } from './icons.js';
import {
  type Activity,
  type ActivityState,
  factsOf,
  type Kind,
  type Opplegg,
  placeOf,
} from './opplegg-models.js';
import { type Plan, planDay, plural, type ReviewHead } from './tiltak-models.js';
import './neste-steg.css';

interface Inputs {
  client: string;
  report?: Report | undefined;
  talks: readonly ClientInterview[];
  rounds: readonly Round[];
  /** Answers so far per client of a round (`round_client_id`), when they are known. */
  answers?: ReadonlyMap<string, number> | undefined;
  waiting?: { title: string; under: string; to: string } | undefined;
  /** The technical reviews and the action plan (2.30, 2.31), when they are known. */
  reviews?: readonly ReviewHead[] | undefined;
  plan?: Plan | undefined;
  /** What is planned for the client (2.32). Without a report or a plan in it, neither is asked for. */
  opplegg?: Opplegg | undefined;
}
interface Step {
  title: string;
  detail: string;
  action: string;
  to: string;
}

// One destination from the same facts as the delivery list. Opening it never sends or edits anything.
export function nextStep(inputs: Inputs): Step | null {
  const { client, report, talks, rounds, answers, waiting, reviews = [], plan, opplegg } = inputs;
  const planned = opplegg?.activities ?? [];
  const wants = (kind: Kind) => !planned.length || planned.some((a) => a.kind === kind);
  const due = (state: ActivityState) => planned.find((a) => a.state === state);
  const time = (a: Activity) => ({
    title: `Tid for: ${a.title}`,
    detail: factsOf(a),
    action: placeOf(a, client)?.word ?? 'Sjå opplegget',
    to: placeOf(a, client)?.to ?? base + '#kunde-opplegg',
  });
  const base = '/admin/clients/' + client;
  // A promise that is late comes before everything else.
  if (plan?.progress.overdue)
    return {
      title: 'Følg opp tiltaka som er over fristen',
      detail: `${plural(plan.progress.overdue, 'tiltak', 'tiltak')} skulle vore ferdig. Set ny frist, eller skriv kva som er gjort.`,
      action: 'Opne tiltaksplanen',
      to: base + '/tiltaksplan',
    };
  const to = base + '/rapport';
  if (report?.items?.length) {
    const r = report.report;
    const included = report.items.filter(
      (i) => i.included && i.available && (i.level === 'ok' ? r.sections.bra : r.sections.funn),
    );
    const missing = included.find((i) => !i.comment.trim());
    const point = missing ?? included.find((i) => i.status !== 'godkjend');
    if (point)
      return {
        title: missing
          ? 'Skriv ein kommentar til kunden'
          : point.stale
            ? 'Kjelda har endra seg'
            : 'Les gjennom utkastet',
        detail: missing
          ? 'Eit valt høgdepunkt manglar ein kommentar.'
          : 'Sjekk teksten mot kjelda før du godkjenner han.',
        action: missing ? 'Skriv kommentar' : 'Sjekk utkastet',
        to: to + '?punkt=' + encodeURIComponent(point.highlight),
      };
    if (!included.length)
      return {
        title: 'Vel kva kunden skal sjå',
        detail: 'Ingen høgdepunkt er med i rapporten enno.',
        action: 'Vel høgdepunkt',
        to: report.items.some((i) => i.available) ? to : base + '/innsikt',
      };
    if (!r.sent && r.exported)
      return {
        title: 'Følg opp kunderapporten',
        detail:
          'Når du har sendt ' +
          (r.version ? 'versjon ' + r.version : 'PDF-en') +
          ', kan du merke han som sendt.',
        action: 'Sjekk sendinga',
        to: to + '?steg=sending',
      };
    if (!r.sent && !r.read)
      return {
        title: 'Les gjennom kunderapporten',
        detail: 'Alle valde kommentarar er godkjende. Sjekk førehandsvisinga før du lagrar PDF-en.',
        action: 'Les rapporten',
        to: to + '?steg=les',
      };
    if (!r.sent)
      return {
        title: 'Rapporten er klar til å lagrast',
        detail: 'Lagre PDF-en og send han til kunden utanfor Varde.',
        action: 'Gå til PDF',
        to: to + '?steg=sending',
      };
  }
  const talking = talks.find((i) => i.status === 'in_progress');
  if (talking)
    return {
      title: 'Hald fram med samtalen',
      detail: talking.round.name,
      action: 'Opne samtalen',
      to: '/admin/samtalar/' + talking.id,
    };
  if (waiting)
    return {
      title: 'Sjekk om dokumentet er sendt',
      detail: waiting.title + ' · ' + waiting.under,
      action: 'Opne dokumentet',
      to: waiting.to,
    };
  // The same facts as «I dag» goes by (idag-page.tsx), so the two pages never say different things.
  const mine = rounds
    .filter((r) => r.status === 'open' || r.status === 'draft')
    .flatMap((r) => r.round_clients.filter((c) => c.client_id === client).map((rc) => ({ r, rc })));
  const place = (r: Round, query: string) => `/admin/rounds/${r.id}/utsending?${query}`;
  const open = mine.filter((x) => x.r.status === 'open' && x.rc.status === 'open');
  const late = open.find((x) => (daysTo(x.rc.deadline ?? null) ?? 0) < 0);
  if (late)
    return {
      title: 'Steng for svar eller flytt fristen',
      detail: `${late.r.name} · ${deadlineText(late.rc.deadline!)}`,
      action: 'Gå til kunden i runden',
      to: place(late.r, `vald=${late.rc.id}`),
    };
  const silent = open.find((x) => uninvited(x.rc, answers?.get(x.rc.id)));
  if (silent)
    return {
      title: 'Sjekk invitasjonen',
      detail: `${silent.r.name} · ingen svar enno`,
      action: 'Hent invitasjonen',
      to: place(silent.r, `kunde=${silent.rc.id}&tekst=invitasjon`),
    };
  const shut = mine.find((x) => x.rc.status === 'draft');
  if (shut)
    return {
      title: 'Opne for svar',
      detail: `${shut.r.name} · ikkje opna enno`,
      action: 'Gå til kunden i runden',
      to: place(shut.r, `vald=${shut.rc.id}`),
    };
  const draft = reviews.find((r) => r.status === 'draft');
  if (draft)
    return {
      title: 'Gjer ferdig den tekniske gjennomgangen',
      detail: `${draft.name} · utkast`,
      action: 'Opne gjennomgangen',
      to: `${base}/teknisk?gjennomgang=${draft.id}`,
    };
  const done = reviews.find((r) => r.status === 'done');
  if (
    done &&
    !report &&
    wants('rapport') &&
    done.findings.hog + done.findings.middels + done.findings.lag > 0
  )
    return {
      title: 'Ta funna med i kunderapporten',
      detail: `${done.name} er ferdig, men ikkje noko er med i rapporten enno.`,
      action: 'Opne gjennomgangen',
      to: `${base}/teknisk?gjennomgang=${done.id}`,
    };
  const overdue = due('late');
  if (overdue) return time(overdue);
  // What was found is offered whatever was planned: a finding nobody does anything about helps no one.
  if (plan?.candidates.length)
    return {
      title: plan.actions.length ? 'Legg nye tiltak i planen' : 'Lag tiltaksplanen',
      detail: `${plural(plan.candidates.length, 'tilråding', 'tilrådingar')} er klare for planen.`,
      action: 'Opne tiltaksplanen',
      to: base + '/tiltaksplan',
    };
  if (plan?.progress.total && !plan.plan.agreed_on)
    return {
      title: 'Avtal planen med kunden',
      detail: 'Gå gjennom tiltaka, fristane og kven som gjer kva. Skriv inn når de vart samde.',
      action: 'Opne tiltaksplanen',
      to: base + '/tiltaksplan',
    };
  if (open[0]) {
    const { r, rc } = open[0];
    const n = answers?.get(rc.id);
    return {
      title: 'Følg med på svara',
      detail: [r.name, n === undefined ? '' : `${n} svar`, rc.deadline && deadlineText(rc.deadline)]
        .filter(Boolean)
        .join(' · '),
      action: 'Gå til kunden i runden',
      to: place(r, `vald=${rc.id}`),
    };
  }
  const meeting = talks.find((i) => i.status === 'planned');
  if (meeting)
    return {
      title: 'Førebu samtalen',
      detail: meeting.round.name,
      action: 'Opne samtalerunden',
      to: '/admin/samtalar/runde/' + meeting.round.id,
    };
  if (!report && !talks.length && !rounds.length && !reviews.length && !planned.length)
    return {
      title: 'Legg til det du veit om kunden',
      detail: 'Har du ein rapport frå før? Hent ut høgdepunkt frå ein PDF eller eit Word-dokument.',
      action: 'Opne rapportbanken',
      to: base + '/dokument',
    };
  const soon = due('soon');
  if (soon) return time(soon);
  if (
    !report &&
    wants('rapport') &&
    (rounds.some((r) => r.has_data) || talks.some((i) => i.status === 'done'))
  )
    return {
      title: 'Sjå etter høgdepunkt',
      detail: 'Vel kva du vil ta med i kunderapporten.',
      action: 'Opne innsikt',
      to: base + '/innsikt',
    };
  const pending = plan ? plan.progress.open + plan.progress.doing : 0;
  if (plan && pending > 0)
    return {
      title: plan.plan.next_review_on ? 'Følg planen' : 'Avtal neste statusmøte',
      detail: `${plan.progress.done} av ${plan.progress.total} tiltak er gjennomførte.${
        plan.plan.next_review_on ? ` Neste statusmøte er ${planDay(plan.plan.next_review_on)}.` : ''
      }`,
      action: 'Opne tiltaksplanen',
      to: base + '/tiltaksplan',
    };
  return null;
}

export function NesteSteg(props: Inputs) {
  const step = nextStep(props);
  return (
    <section className="kort s12 neste-steg" aria-label="Neste steg" data-done={!step}>
      <span className="neste-symbol">
        <Icon name={step ? 'flagg' : 'hake'} />
      </span>
      <div>
        <span className="neste-ord">Neste steg</span>
        <h2>{step?.title ?? 'Ingenting ventar på deg no'}</h2>
        {step && <p>{step.detail}</p>}
      </div>
      {step && (
        <a className="btn primary" href={step.to} onClick={(e) => follow(e, step.to)}>
          {step.action}
          <Icon name="pil" small />
        </a>
      )}
    </section>
  );
}
