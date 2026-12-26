// What waits for somebody (2.17, 2.32; ordered as in the portal concept of 23.12): one line per thing to do,
// by how soon — past its day, within a week, when there is time — and in each group in the order to do it.
import type { IconName } from './icons.js';
import { type Progress, type Round, uninvited } from './models.js';
import { type Coming, KIND, placeOf } from './opplegg-models.js';
import { DAYS, daysTo, longDate } from './overview.js';
import type { SurveySummary } from './survey-models.js';
import { daysBetween, planDay, type PlanOverview, plural } from './tiltak-models.js';

export interface Ting {
  key: string;
  /** Where the work is done; no link for what is done outside Varde. */
  to?: string;
  /** How soon: past its day, within a week, or when there is time. */
  nar: Nar;
  icon: IconName;
  /** Whom it is about, first on the line; left out for what is about no client. */
  who?: string;
  title: string;
  text: string;
}
export type Nar = 0 | 1 | 2;
export const NAR = ['Over tida', 'Dei neste sju dagane', 'Når det passar'] as const;
export interface Reminder {
  delete_by: string;
  overdue: boolean;
}
const kundar = (n: number) => `${n} ${n === 1 ? 'kunde' : 'kundar'}`;
const DAYS_AHEAD = 7;
const NEWS_DAYS = 30;

/** «laurdag 26. desember», as the day is said. */
function weekday(day: string) {
  const [y = 0, m = 1, d = 1] = day.slice(0, 10).split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${DAYS[date.getDay()]} ${longDate(date)}`;
}
function deadlineTitle(deadline: string, d: number) {
  if (d < 0) return `Fristen gjekk ut ${d === -1 ? 'i går' : weekday(deadline)}`;
  if (d === 0) return 'Fristen er i dag';
  return `Fristen er ${d === 1 ? 'i morgon' : weekday(deadline)}`;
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
      nar: input.reminder.overdue ? 0 : 1,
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
          nar: d < 0 ? 0 : 1,
          icon: 'flagg',
          who: rc.client.name,
          title: deadlineTitle(rc.deadline!, d),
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
        nar: 2,
        icon: 'flagg',
        who: names(shut),
        title: 'Ikkje opna for svar',
        text: `«${r.name}» er open for dei andre. Opne under «Utsending», eller ta kunden ut av runden.`,
      });
    const silent = r.round_clients.filter(
      (rc) => !addressed.has(rc.id) && uninvited(rc, input.progress.get(rc.id)?.responses_total),
    );
    for (const rc of silent)
      out.push({
        key: `invitasjon:${rc.id}`,
        to: `/admin/rounds/${r.id}/utsending?kunde=${rc.id}&tekst=invitasjon`,
        nar: 2,
        icon: 'send',
        who: rc.client.name,
        title: 'Invitasjonen er ikkje merkt som send',
        text: `Ingen svar i «${r.name}» enno. Sjekk om invitasjonen er send.`,
      });
  }
  for (const r of input.rounds) {
    // Until it is marked as sent (2.18).
    const pending = r.round_clients.filter((rc) => rc.released && !rc.report_sent_at);
    // A report stays here until it is marked as sent (23.12: it left after a month, and twelve that nobody had
    // sent were seen nowhere). Imported history, never opened here, has none to send.
    if (
      !['closed', 'archived'].includes(r.status) ||
      !r.opened_at ||
      !r.closed_at ||
      !pending.length
    )
      continue;
    const ready = pending.filter((rc) => rc.report_has_results);
    const limited = pending.filter((rc) => !rc.report_has_results);
    // Too few answers is news for a month: no report will ever be sent, so nothing else ends it.
    const recent = (now - new Date(r.closed_at).getTime()) / 86_400_000 <= NEWS_DAYS;
    if (limited.length && recent) {
      const one = limited.length === 1 ? limited[0]! : null;
      out.push({
        key: `innsamling:${r.id}`,
        to: `/admin/rounds/${r.id}/rapportar${one ? `/${one.id}` : ''}`,
        nar: 2,
        icon: 'varsel',
        who: one ? one.client.name : kundar(limited.length),
        title: 'For få svar til ei vurdering',
        text: `«${r.name}» er avslutta. Vurder om det trengst ei ny innsamling.`,
      });
    }
    if (!ready.length) continue;
    const one = ready.length === 1 ? ready[0]! : null;
    out.push({
      key: `rapport:${r.id}`,
      to: `/admin/rounds/${r.id}/rapportar${one ? `/${one.id}` : ''}`,
      nar: 2,
      icon: 'dok',
      who: one ? one.client.name : kundar(ready.length),
      title: one ? `Rapporten frå «${r.name}»` : `Rapportane frå «${r.name}»`,
      text: `Avslutta ${longDate(new Date(r.closed_at))}. Les gjennom og send.`,
    });
  }
  for (const s of input.surveys)
    if (s.draft)
      out.push({
        key: `utkast:${s.draft.id}`,
        to: `/admin/surveys/${s.draft.id}`,
        nar: 2,
        icon: 'skjema',
        title: `Utkast v${s.draft.version_no} av «${s.title ?? s.key}»`,
        text: s.draft.left ? `${s.draft.left} ting att før publisering.` : 'Klar til publisering.',
      });
  for (const r of input.rounds.filter((x) => x.status === 'draft'))
    out.push({
      key: `runde:${r.id}`,
      to: `/admin/rounds/${r.id}/utsending`,
      nar: 2,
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
      nar: 2,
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
        nar: 0,
        icon: 'tiltak',
        who: c.name,
        title: `${plural(c.progress.overdue, 'tiltak', 'tiltak')} over fristen`,
        text: `Først: ${first.title} (frist ${planDay(first.due_on)}).`,
      });
    const days = c.next_review_on ? daysBetween(data.today, c.next_review_on) : null;
    if (days !== null && days <= DAYS_AHEAD)
      out.push({
        key: `statusmote:${c.id}`,
        to,
        nar: days < 0 ? 0 : 1,
        icon: 'kalender',
        who: c.name,
        title: `${days < 0 ? 'Statusmøtet skulle vore' : 'Statusmøte'} ${weekday(c.next_review_on!)}`,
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
      nar: g.some((x) => x.state === 'late') ? 0 : 1,
      icon: KIND[a.kind].icon,
      who: one ? a.client.name : kundar(g.length),
      title: a.title,
      text: one ? `Planlagd ${planDay(a.next)}.` : `Den første var planlagd ${planDay(a.next)}.`,
    };
  });
}

export interface Pending {
  kind: 'talk' | 'referat' | 'report';
  id: string;
  client: string;
  /** Absent from an API before 2.34. */
  client_id?: string;
  round: string;
}
/** A conversation that is not finished, or a document nobody has marked as sent. */
export function inbox(p: Pending): Ting {
  const talk = p.kind === 'talk',
    report = p.kind === 'report';
  return {
    key: p.kind + p.id,
    nar: 2,
    icon: talk ? 'prat' : 'dok',
    who: p.client,
    title: talk ? 'Hald fram med samtalen' : report ? 'Samla kunderapport' : 'Samtalereferat',
    text: talk ? p.round : `${p.round ? p.round + ' · ' : ''}Ikkje sendt`,
    to: report
      ? `/admin/clients/${p.id}/rapport`
      : `/admin/samtalar/${p.id}${talk ? '' : '/referat'}`,
  };
}

/** The groups of the page, without the empty ones. */
export const byTime = (list: readonly Ting[]) =>
  NAR.map((name, nar) => ({ name, nar, rows: list.filter((t) => t.nar === nar) })).filter(
    (g) => g.rows.length > 0,
  );

/** What waits for one client, in the same words as «I dag» and without its name on every line. */
export function clientTodos(
  client: string,
  input: {
    rounds: readonly Round[];
    progress: ReadonlyMap<string, Progress>;
    coming: readonly Coming[];
    plans: PlanOverview | null;
    pending: readonly Pending[];
  },
): Ting[] {
  const list = [
    ...todos({
      rounds: input.rounds.flatMap((r) => {
        const own = r.round_clients.filter((c) => c.client_id === client);
        return own.length ? [{ ...r, round_clients: own }] : [];
      }),
      progress: input.progress,
      surveys: [],
      contacts: 0,
      reminder: null,
    }),
    // «I dag» leads here; from here it leads on to the work itself, or to the line where it is marked as done.
    ...input.coming
      .filter((a) => a.client.id === client)
      .flatMap((a) =>
        comingTodos([a]).map((t) => ({
          ...t,
          to: placeOf(a, client)?.to ?? `/admin/clients/${client}#kunde-opplegg`,
        })),
      ),
    ...(input.plans
      ? planTodos({ ...input.plans, clients: input.plans.clients.filter((c) => c.id === client) })
      : []),
    ...input.pending.filter((p) => p.client_id === client).map(inbox),
  ];
  // The page says whom it is about.
  return list.map((t) => ({ ...t, who: '' })).sort((a, b) => a.nar - b.nar);
}
