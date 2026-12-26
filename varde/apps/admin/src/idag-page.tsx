// «I dag» (2.17): what waits for you now — deadlines that come close, drafts with what is left before
// publishing, reports that are ready, rounds not opened yet, contacts for the yearly check — the
// place to continue in the workshop, and live coverage for the selected round.
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';
import { AnswerChart, RoundHero } from './idag-runde.js';
import { lastPlace, placeName, sidan } from './hald-fram.js';
import { useListState } from './list-state.js';
import { Icon, type IconName } from './icons.js';
import { uninvited, type Progress, type Round } from './models.js';
import { follow, useTitle } from './nav.js';
import { daysTo, Ingress, longDate } from './overview.js';
import { progressQuery } from './progress-page.js';
import { useRounds } from './queries.js';
import { type Coming, KIND, useComing } from './opplegg-models.js';
import type { SeminarList } from './seminar-models.js';
import type { SurveySummary } from './survey-models.js';
import { daysBetween, planDay, type PlanOverview, plural, usePlans } from './tiltak-models.js';

export interface Ting {
  key: string;
  /** Where the work is done; no link for what is done outside Varde. */
  to?: string;
  tone: 'warn' | 'ok' | '';
  icon: IconName;
  title: string;
  text: string;
}
interface Reminder {
  delete_by: string;
  overdue: boolean;
}
const kundar = (n: number) => `${n} ${n === 1 ? 'kunde' : 'kundar'}`;
const DAYS_AHEAD = 7;
const REPORT_DAYS = 30;

function deadlineTitle(name: string, d: number) {
  if (d < 0) return `${name}: fristen gjekk ut for ${-d} ${d === -1 ? 'dag' : 'dagar'} sidan`;
  if (d === 0) return `${name}: fristen er i dag`;
  return `${name}: fristen er ${d === 1 ? 'i morgon' : `om ${d} dagar`}`;
}

/** Everything that waits, in the order to do it: overdue and close deadlines first. */
export function todos(input: {
  rounds: Round[];
  progress: ReadonlyMap<string, Progress>;
  surveys: SurveySummary[];
  contacts: number;
  reminder: Reminder | null;
  now?: number;
}): Ting[] {
  const now = input.now ?? Date.now();
  const out: Ting[] = [];
  if (input.reminder)
    out.push({
      key: 'arkiv',
      tone: 'warn',
      icon: 'varsel',
      title: 'Arkivet frå kartlegging',
      text: `${input.reminder.overdue ? 'Fristen har gått ut.' : 'Fristen nærmar seg.'} Slett arkivet seinast ${input.reminder.delete_by}. Stadfest slettinga med Vardahei IT.`,
    });
  const addressed = new Set<string>();
  const deadlines: { d: number; t: Ting }[] = [];
  for (const r of input.rounds.filter((x) => x.status === 'open'))
    for (const rc of r.round_clients) {
      const d = daysTo(rc.deadline, now);
      if (rc.status !== 'open' || d === null || d > DAYS_AHEAD) continue;
      const n = input.progress.get(rc.id)?.responses_total;
      if (n === undefined) continue;
      addressed.add(rc.id);
      const check = d >= 0 && uninvited(rc, n);
      // Past the deadline there is nobody to remind: the client's card, where it is closed or moved.
      const ask = d < 0 ? `vald=${rc.id}` : `kunde=${rc.id}${check ? '&tekst=invitasjon' : ''}`;
      const answered = `${n} svar så langt.`;
      const reminded = rc.reminder_sent_at
        ? ` Påminning sendt ${longDate(new Date(rc.reminder_sent_at))}.`
        : '';
      deadlines.push({
        d,
        t: {
          key: `frist:${rc.id}`,
          to: `/admin/rounds/${r.id}/utsending?${ask}`,
          tone: 'warn',
          icon: 'flagg',
          title: deadlineTitle(rc.client.name, d),
          text: check
            ? 'Sjekk om invitasjonen er send før du minner kunden på fristen.'
            : d < 0
              ? `${answered}${reminded} Steng for svar eller flytt fristen.`
              : rc.reminder_sent_at
                ? `${answered}${reminded}`
                : `${answered} Hent påminning og send ho til leiaren.`,
        },
      });
    }
  out.push(...deadlines.sort((a, b) => a.d - b.d).map((x) => x.t));
  // The next step in an open round: a client still closed, an invitation nobody has answered or
  // marked as sent. Each invitation leads straight to the matching client.
  for (const r of input.rounds.filter((x) => x.status === 'open')) {
    const to = (list: typeof r.round_clients, task: string) =>
      `/admin/rounds/${r.id}/utsending?oppgave=${task}${list.length === 1 ? '&kunde=' + list[0]!.id : ''}`;
    const names = (list: typeof r.round_clients) =>
      list.length === 1 ? list[0]!.client.name : kundar(list.length);
    const shut = r.round_clients.filter((rc) => rc.status === 'draft');
    if (shut.length)
      out.push({
        key: `uopna:${r.id}`,
        to: to(shut, 'opne'),
        tone: '',
        icon: 'flagg',
        title: `${names(shut)} er ikkje opna for svar`,
        text: `«${r.name}» er open for dei andre. Opne under «Utsending», eller ta kunden ut av runden.`,
      });
    const silent = r.round_clients.filter(
      (rc) => !addressed.has(rc.id) && uninvited(rc, input.progress.get(rc.id)?.responses_total),
    );
    for (const rc of silent)
      out.push({
        key: `invitasjon:${rc.id}`,
        to: `/admin/rounds/${r.id}/utsending?kunde=${rc.id}&tekst=invitasjon`,
        tone: '',
        icon: 'flagg',
        title: `Invitasjonen til ${rc.client.name} er ikkje merkt som send`,
        text: `Ingen svar frå ${rc.client.name} i «${r.name}». Sjekk om invitasjonen er send.`,
      });
  }
  for (const r of input.rounds) {
    // Until it is marked as sent (2.18).
    const pending = r.round_clients.filter((rc) => rc.released && !rc.report_sent_at);
    // A report is news for a month after a round run in Varde closes; imported history (never
    // opened here) has none to send.
    if (
      !['closed', 'archived'].includes(r.status) ||
      !r.opened_at ||
      !r.closed_at ||
      (now - new Date(r.closed_at).getTime()) / 86_400_000 > REPORT_DAYS ||
      !pending.length
    )
      continue;
    const ready = pending.filter((rc) => rc.report_has_results);
    const limited = pending.filter((rc) => !rc.report_has_results);
    if (limited.length) {
      const one = limited.length === 1 ? limited[0]! : null;
      out.push({
        key: `innsamling:${r.id}`,
        to: `/admin/rounds/${r.id}/rapportar${one ? `/${one.id}` : ''}`,
        tone: 'warn',
        icon: 'varsel',
        title: `For få svar til ei vurdering hos ${one ? one.client.name : kundar(limited.length)}`,
        text: `«${r.name}» er avslutta. Vurder om det trengst ei ny innsamling.`,
      });
    }
    if (!ready.length) continue;
    const one = ready.length === 1 ? ready[0]! : null;
    out.push({
      key: `rapport:${r.id}`,
      to: `/admin/rounds/${r.id}/rapportar${one ? `/${one.id}` : ''}`,
      tone: 'ok',
      icon: 'dok',
      title: one
        ? `Rapporten til ${one.client.name} er klar`
        : `Rapportane frå «${r.name}» er klare`,
      text: one
        ? `«${r.name}» er avslutta. Les gjennom rapporten og send han.`
        : `${kundar(ready.length)} ventar. Les gjennom kvar rapport og send han.`,
    });
  }
  for (const s of input.surveys)
    if (s.draft)
      out.push({
        key: `utkast:${s.draft.id}`,
        to: `/admin/surveys/${s.draft.id}`,
        tone: s.draft.left ? 'warn' : 'ok',
        icon: 'skjema',
        title: `Utkast v${s.draft.version_no} av «${s.title ?? s.key}»`,
        text: s.draft.left ? `${s.draft.left} ting att før publisering.` : 'Klar til publisering.',
      });
  for (const r of input.rounds.filter((x) => x.status === 'draft'))
    out.push({
      key: `runde:${r.id}`,
      to: `/admin/rounds/${r.id}/utsending`,
      tone: '',
      icon: 'flagg',
      title: `«${r.name}» er ikkje opna enno`,
      text: r.round_clients.length
        ? `${kundar(r.round_clients.length)} er med. Opne for svar når invitasjonen er klar.`
        : 'Legg til kundar og opne for svar.',
    });
  if (input.contacts > 0)
    out.push({
      key: 'kontaktar',
      to: '/admin/personvern/kontaktar',
      tone: '',
      icon: 'skjold',
      title: `${input.contacts === 1 ? 'Éin kontakt ventar' : `${input.contacts} kontaktar ventar`} på den årlege sjekken`,
      text: 'Personvern · Kontaktar',
    });
  return out;
}

/** The plans that need somebody today (2.31): measures past their day, one row per client, and a status
 * meeting that is over or comes within a week. */
export function planTodos(data: PlanOverview): Ting[] {
  return data.clients.flatMap((c) => {
    const to = `/admin/clients/${c.id}/tiltaksplan`;
    const out: Ting[] = [];
    const first = c.pending[0];
    if (c.progress.overdue && first)
      out.push({
        key: `tiltak:${c.id}`,
        to,
        tone: 'warn',
        icon: 'tiltak',
        title: `${c.name}: ${plural(c.progress.overdue, 'tiltak', 'tiltak')} over fristen`,
        text: `Først: ${first.title} (frist ${planDay(first.due_on)}).`,
      });
    const days = c.next_review_on ? daysBetween(data.today, c.next_review_on) : null;
    if (days !== null && days <= DAYS_AHEAD)
      out.push({
        key: `statusmote:${c.id}`,
        to,
        tone: days < 0 ? 'warn' : '',
        icon: 'kalender',
        title: `Statusmøte med ${c.name} ${days < 0 ? 'skulle vore' : 'er'} ${planDay(c.next_review_on)}`,
        text: `${c.progress.done} av ${c.progress.total} tiltak er gjennomførte. Etter møtet set du ny dato i planen.`,
      });
    return out;
  });
}

/** What is time for (2.32): late, or due within a week. The same thing for several clients is one row. */
export function comingTodos(list: readonly Coming[], now = new Date()): Ting[] {
  const until = new Date(now.getTime() + DAYS_AHEAD * 86_400_000).toISOString().slice(0, 10);
  const groups = new Map<string, Coming[]>();
  for (const a of list.filter((x) => x.next !== null && (x.state === 'late' || x.next <= until))) {
    const key = `${a.kind}|${a.template?.id ?? ''}|${a.title.toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  return [...groups.values()].map((g) => {
    const a = g[0]!;
    const one = g.length === 1;
    return {
      key: `opplegg:${a.id}`,
      to: one ? `/admin/clients/${a.client.id}` : '/admin/tiltak',
      tone: g.some((x) => x.state === 'late') ? 'warn' : '',
      icon: KIND[a.kind].icon,
      title: `${a.title} ${one ? `hos ${a.client.name}` : `for ${kundar(g.length)}`}`,
      text: one ? `Planlagd ${planDay(a.next)}.` : `Den første var planlagd ${planDay(a.next)}.`,
    };
  });
}

function TingRad({ t }: { t: Ting }) {
  const body = (
    <>
      <span className={`ting-ikon ${t.tone}`} aria-hidden="true">
        <Icon name={t.icon} small />
      </span>
      <span className="ting-tekst">
        <b>{t.title}</b>
        <small>{t.text}</small>
      </span>
      {t.to && (
        <span className="ting-gaa" aria-hidden="true">
          <Icon name="chev" small />
        </span>
      )}
    </>
  );
  return t.to ? (
    <a className="ting" href={t.to} onClick={(e) => follow(e, t.to!)}>
      {body}
    </a>
  ) : (
    <div className="ting">{body}</div>
  );
}

/** Only a version that still exists: one in the trash (or removed for good) is not offered. */
function HaldFram({ surveys }: { surveys: SurveySummary[] }) {
  const s = lastPlace();
  if (!s || !surveys.some((t) => t.versions.some((v) => v.id === s.id))) return null;
  const to = `/admin/surveys/${s.id}`;
  return (
    <section className="kort idag-hald" aria-labelledby="idag-hald">
      <div className="kort-hovud">
        <h2 id="idag-hald">Hald fram</h2>
      </div>
      <div className="kort-innhald">
        <TingRad
          t={{
            key: 'hald',
            to,
            tone: '',
            icon: 'skjema',
            title: s.title || 'Skjemaet du arbeidde med',
            text: `Du var på ${placeName(s.node)} ${sidan(s.at)}.`,
          }}
        />
      </div>
    </section>
  );
}

type Pending = { kind: 'talk' | 'referat' | 'report'; id: string; client: string; round: string };
function inbox(p: Pending): Ting {
  const talk = p.kind === 'talk',
    report = p.kind === 'report';
  return {
    key: p.kind + p.id,
    tone: talk ? '' : 'warn',
    icon: 'dok',
    title: `${talk ? 'Hald fram med samtalen' : report ? 'Samla kunderapport' : 'Samtalereferat'} · ${p.client}`,
    text: talk ? p.round : `${p.round ? p.round + ' · ' : ''}Ikkje sendt`,
    to: report
      ? `/admin/clients/${p.id}/rapport`
      : `/admin/samtalar/${p.id}${talk ? '' : '/referat'}`,
  };
}

export function IdagPage() {
  useTitle('I dag');
  const pending = useQuery({
    queryKey: ['innsikt', 'pending-documents'],
    queryFn: () => api<Pending[]>('/api/admin/clients/work/pending'),
    refetchOnMount: 'always',
  });
  const rounds = useRounds();
  const surveys = useQuery({
    queryKey: ['surveys'],
    queryFn: () => api<SurveySummary[]>('/api/admin/surveys'),
    // Drafts come and go (also in the trash): never start from a copy of the list.
    refetchOnMount: 'always',
  });
  const seminars = useQuery({
    queryKey: ['seminars', 'list'],
    queryFn: () => api<SeminarList>('/api/admin/seminars'),
  });
  const reminder = useQuery({
    queryKey: ['archive-reminder'],
    queryFn: () => api<Reminder | null>('/api/admin/cutover/reminder'),
  });
  const plans = usePlans();
  const coming = useComing();
  const [chosen, choose] = useListState('round', '');
  const open = (rounds.data ?? []).filter((r) => r.status === 'open');
  const selected = open.find((r) => r.id === chosen) ?? open[0];
  const progress = useQueries({ queries: open.map((r) => progressQuery(r.id)) });
  const byClient = new Map(
    progress
      .flatMap((p) => (p.isError ? [] : (p.data?.clients ?? [])))
      .map((p) => [p.round_client_id, p]),
  );
  const name = useQueryClient().getQueryData<{ name: string | null }>(['session'])?.name ?? null;
  const loading = progress.some((p) => p.isLoading);
  const sources = [rounds, surveys, seminars, reminder, pending, plans, coming, ...progress];
  const failed = sources.filter((source) => source.isError);
  const loaded = sources.every((source) => source.isSuccess);
  const work = Array.isArray(plans.data?.clients) ? planTodos(plans.data) : [];
  const time = Array.isArray(coming.data) ? comingTodos(coming.data) : [];
  const items = todos({
    rounds: rounds.data ?? [],
    progress: byClient,
    surveys: Array.isArray(surveys.data) ? surveys.data : [],
    contacts: seminars.data?.contacts_to_review ?? 0,
    reminder: typeof reminder.data?.delete_by === 'string' ? reminder.data : null,
  });
  const extra = Array.isArray(pending.data) ? pending.data : [];
  const groups = [
    { name: 'Hald fram med samtalar', rows: extra.filter((p) => p.kind === 'talk') },
    { name: 'Dokument som ventar', rows: extra.filter((p) => p.kind !== 'talk') },
  ];
  const total = items.length + extra.length + work.length + time.length;
  return (
    <>
      <div className="sidetittel idag-hovud">
        <h1>I dag</h1>
        <Ingress
          name={name}
          text={
            failed.length
              ? 'Vi fekk ikkje henta heile lista.'
              : !loaded
                ? 'Hentar det som ventar …'
                : total
                  ? 'Dette ventar på deg.'
                  : 'Ingenting ventar på deg no.'
          }
        />
        {loaded && total > 0 && (
          <a
            className="linkbtn idag-snarveg"
            href="#idag-ventar"
            onClick={(e) => {
              e.preventDefault();
              const title = document.getElementById('idag-ventar');
              title?.focus({ preventScroll: true });
              title?.scrollIntoView?.({ block: 'start' });
            }}
          >
            {total} {total === 1 ? 'oppgåve' : 'oppgåver'}
          </a>
        )}
        {selected && (
          <a
            className="btn primary"
            href="/admin/rounds?ny=1"
            onClick={(e) => follow(e, '/admin/rounds?ny=1')}
          >
            <Icon name="pluss" small />
            Ny runde
          </a>
        )}
      </div>
      {failed.length > 0 && (
        <div role="alert">
          Lista kan vere ufullstendig. {failed[0]?.error?.message}{' '}
          <button
            type="button"
            className="linkbtn"
            onClick={() => failed.forEach((source) => void source.refetch())}
          >
            Prøv igjen
          </button>
        </div>
      )}
      {rounds.data && (
        <RoundHero
          rounds={open}
          selected={selected}
          onSelect={choose}
          progress={byClient}
          loading={loading}
        />
      )}
      <div className="flate idag">
        <section
          className={selected ? 'kort s7 idag-ventar' : 'kort s7 idag-ventar utan-runde'}
          aria-labelledby="idag-ventar"
        >
          <div className="kort-hovud">
            <h2 id="idag-ventar" tabIndex={-1}>
              Ventar på deg
            </h2>
            {loaded && <span className="idag-tal">{total}</span>}
          </div>
          <div className="kort-innhald">
            {!loaded && !failed.length && (
              <p className="under" role="status">
                Hentar resten av lista …
              </p>
            )}
            {loaded && total === 0 && (
              <p className="tom">
                Ingen fristar, utkast eller rapportar ventar. Nye ting dukkar opp her.
              </p>
            )}
            <ul className="ting-liste">
              {items.map((t) => (
                <li key={t.key}>
                  <TingRad t={t} />
                </li>
              ))}
            </ul>
            {time.length > 0 && (
              <details open className="arbeidsliste">
                <summary>Tid for ({time.length})</summary>
                <ul className="ting-liste">
                  {time.map((t) => (
                    <li key={t.key}>
                      <TingRad t={t} />
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {work.length > 0 && (
              <details open className="arbeidsliste">
                <summary>Tiltaksplanar ({work.length})</summary>
                <ul className="ting-liste">
                  {work.map((t) => (
                    <li key={t.key}>
                      <TingRad t={t} />
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {groups
              .filter((g) => g.rows.length)
              .map((g) => (
                <details key={g.name} open className="arbeidsliste">
                  <summary>
                    {g.name} ({g.rows.length})
                  </summary>
                  <ul className="ting-liste">
                    {g.rows.map((p) => (
                      <li key={p.kind + p.id}>
                        <TingRad t={inbox(p)} />
                      </li>
                    ))}
                  </ul>
                </details>
              ))}
          </div>
        </section>
        <div className="s5 idag-side">
          <HaldFram surveys={Array.isArray(surveys.data) ? surveys.data : []} />
          {selected && <AnswerChart key={selected.id} round={selected} progress={byClient} />}
        </div>
      </div>
    </>
  );
}
