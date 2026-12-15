import { follow } from './nav.js';
import { uninvited, type Round } from './models.js';
import { daysTo } from './overview.js';
import { deadlineText } from './runde-frist.js';
import type { ClientInterview } from './samtale-models.js';
import type { Report } from './rapport-models.js';
import { Icon } from './icons.js';
import './neste-steg.css';

interface Inputs {
  client: string;
  report?: Report | undefined;
  talks: readonly ClientInterview[];
  rounds: readonly Round[];
  /** Answers so far per client of a round (`round_client_id`), when they are known. */
  answers?: ReadonlyMap<string, number> | undefined;
  waiting?: { title: string; under: string; to: string } | undefined;
}
interface Step {
  title: string;
  detail: string;
  action: string;
  to: string;
}

// One destination from the same facts as the delivery list. Opening it never sends or edits anything.
export function nextStep({ client, report, talks, rounds, answers, waiting }: Inputs): Step | null {
  const base = '/admin/clients/' + client;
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
  const planned = talks.find((i) => i.status === 'planned');
  if (planned)
    return {
      title: 'Førebu samtalen',
      detail: planned.round.name,
      action: 'Opne samtalerunden',
      to: '/admin/samtalar/runde/' + planned.round.id,
    };
  if (!report && !talks.length && !rounds.length)
    return {
      title: 'Legg til det du veit om kunden',
      detail: 'Har du ein rapport frå før? Hent ut høgdepunkt frå ein PDF eller eit Word-dokument.',
      action: 'Opne rapportbanken',
      to: base + '/dokument',
    };
  if (!report && (rounds.some((r) => r.has_data) || talks.some((i) => i.status === 'done')))
    return {
      title: 'Sjå etter høgdepunkt',
      detail: 'Vel kva du vil ta med i kunderapporten.',
      action: 'Opne innsikt',
      to: base + '/innsikt',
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
