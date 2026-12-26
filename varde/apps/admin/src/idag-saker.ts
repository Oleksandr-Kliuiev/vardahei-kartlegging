// What waits for somebody (2.17, 2.32; ordered as in the portal concept of 23.12): one line per thing to do,
// by how soon — past its day, within a week, when there is time — and in each group in the order to do it.
import type { IconName } from './icons.js';
import { type Progress, type Round, uninvited } from './models.js';
import { type Coming, every, KIND, placeOf } from './opplegg-models.js';
import { DAYS, daysTo, longDate, todayValue } from './overview.js';
import type { SurveySummary } from './survey-models.js';
import { daysBetween, type PlanOverview, who } from './tiltak-models.js';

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
  /** What is done with it right here (2.35); the line itself leads to the page it belongs to. */
  act?: Act;
}
/** Work that is done in the panel over the page (arbeid.tsx), by what it is about; the panel reads the rest. */
export type Job =
  | { type: 'message'; kind: 'invitation' | 'reminder'; rc: string; queue?: string[] }
  | { type: 'deadline'; rc: string }
  | { type: 'measure'; client: string; ids: string[] }
  | { type: 'report'; round: string; rc: string }
  | { type: 'start'; activities: string[] };
/** The button of a line: work in the panel, something marked as done at once, or the page where it is done. */
export type Act = { word: string } & (
  { job: Job } | { done: { client: string; activity: string; title: string } } | { to: string }
);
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
export function weekday(day: string) {
  const [y = 0, m = 1, d = 1] = day.slice(0, 10).split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${DAYS[date.getDay()]} ${longDate(date)}`;
}
/** «11. desember»: the year only when it is not this one. */
const dayWords = (day: string | null) => (day ? weekday(day).replace(/^\S+ /, '') : '');
/** A thing in the middle of a line: «undersøking blant tilsette», and «KI på jobb» as it is. */
const inline = (t: string) => (/^\p{Lu}[\p{Ll} ]/u.test(t) ? t[0]!.toLowerCase() + t.slice(1) : t);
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
      const reminded = rc.reminder_sent_at ? new Date(rc.reminder_sent_at) : null;
      // Reminded this week: there is nothing more to do before the day itself.
      if (d >= 0 && reminded && (now - reminded.getTime()) / 86_400_000 <= DAYS_AHEAD) continue;
      // Past the deadline there is nobody to remind: the client's card, where it is closed or moved.
      const ask = d < 0 ? `vald=${rc.id}` : `kunde=${rc.id}${check ? '&tekst=invitasjon' : ''}`;
      const said = reminded ? ` Påminning sendt ${longDate(reminded)}.` : '';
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
            ? `Ingen svar i «${r.name}» enno. Sjekk om invitasjonen er send.`
            : `${n} svar i «${r.name}».${said}`,
          act:
            d < 0
              ? { word: 'Steng eller flytt', job: { type: 'deadline', rc: rc.id } }
              : {
                  word: check ? 'Invitasjon' : 'Påminning',
                  job: { type: 'message', kind: check ? 'invitation' : 'reminder', rc: rc.id },
                },
        },
      });
    }
  out.push(...deadlines.sort((a, b) => a.d - b.d).map((x) => x.t));
  // Every client of an open round is closed for answers: it is for somebody to end it, or no report comes.
  for (const r of input.rounds.filter((x) => x.status === 'open'))
    if (
      r.round_clients.length &&
      r.round_clients.every((rc) => rc.status === 'closed' || rc.status === 'archived')
    )
      out.push({
        key: `avslutt:${r.id}`,
        to: `/admin/rounds/${r.id}/utsending`,
        nar: 2,
        icon: 'flagg',
        who:
          r.round_clients.length === 1
            ? r.round_clients[0]!.client.name
            : kundar(r.round_clients.length),
        title: `«${r.name}» kan avsluttast`,
        text: 'Ingen kan svare lenger. Rapportane kjem når runden er avslutta.',
        act: { word: 'Gå til runden', to: `/admin/rounds/${r.id}/utsending` },
      });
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
        act: { word: 'Opne for svar', to: to(shut, 'opne') },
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
        act: {
          word: 'Invitasjon',
          job: { type: 'message', kind: 'invitation', rc: rc.id },
        },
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
        act: { word: 'Sjå arket', to: `/admin/rounds/${r.id}/rapportar${one ? `/${one.id}` : ''}` },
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
      text: `Avslutta ${longDate(new Date(r.closed_at))}`,
      act: { word: 'Les og send', job: { type: 'report', round: r.id, rc: ready[0]!.id } },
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
        act: { word: 'Hald fram', to: `/admin/surveys/${s.draft.id}` },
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
      act: { word: 'Gå til runden', to: `/admin/rounds/${r.id}/utsending` },
    });
  if (input.contacts > 0)
    out.push({
      key: 'kontaktar',
      to: '/admin/personvern/kontaktar',
      nar: 2,
      icon: 'skjold',
      title: `${input.contacts === 1 ? 'Éin kontakt ventar' : `${input.contacts} kontaktar ventar`} på den årlege sjekken`,
      text: 'Personvern · Kontaktar',
      act: { word: 'Sjå over', to: '/admin/personvern/kontaktar' },
    });
  return out;
}

/** The plans that need somebody (2.31, 2.35): measures past their day, those due within a week, and a status
 * meeting that is over or comes within a week. One line per client and kind: the panel takes them one by one. */
export function planTodos(data: PlanOverview): Ting[] {
  return data.clients.flatMap((c) => {
    const to = `/admin/clients/${c.id}/tiltaksplan`;
    const out: Ting[] = [];
    const days = (d: string | null) => (d ? daysBetween(data.today, d) : null);
    const line = (nar: 0 | 1, list: typeof c.pending) => {
      const [first] = list;
      if (!first) return;
      const one = list.length === 1;
      const said = nar === 0 ? 'Skulle vore gjort' : 'Frist';
      out.push({
        key: `tiltak${nar}:${c.id}`,
        to,
        nar,
        icon: 'tiltak',
        who: c.name,
        title: one
          ? first.title
          : nar === 0
            ? `${list.length} tiltak over fristen`
            : `${list.length} tiltak med frist dei neste sju dagane`,
        text: one
          ? `${said} ${dayWords(first.due_on)} · ${who(first)}`
          : `Først: ${first.title} (frist ${dayWords(first.due_on)})`,
        act: {
          word: 'Oppdater',
          job: { type: 'measure', client: c.id, ids: list.map((a) => a.id) },
        },
      });
    };
    line(
      0,
      c.pending.filter((a) => (days(a.due_on) ?? 0) < 0),
    );
    line(
      1,
      c.pending.filter((a) => {
        const d = days(a.due_on);
        return d !== null && d >= 0 && d <= DAYS_AHEAD;
      }),
    );
    const meeting = days(c.next_review_on);
    if (meeting !== null && meeting <= DAYS_AHEAD)
      out.push({
        key: `statusmote:${c.id}`,
        to,
        nar: meeting < 0 ? 0 : 1,
        icon: 'kalender',
        who: c.name,
        title: `${meeting < 0 ? 'Statusmøtet skulle vore' : 'Statusmøte'} ${weekday(c.next_review_on!)}`,
        text: `${c.progress.done} av ${c.progress.total} tiltak er gjennomførte. Etter møtet set du ny dato i planen.`,
        act: { word: 'Opne planen', to },
      });
    return out;
  });
}

/** What is time for (2.32): late, or due within a week. The same thing for several clients is one line: a
 * survey is one round to start for all of them. */
export function comingTodos(list: readonly Coming[], now = new Date()): Ting[] {
  // By the calendar here: at half past midnight it is still yesterday in UTC.
  const until = todayValue(new Date(now.getTime() + DAYS_AHEAD * 86_400_000));
  const groups = new Map<string, Coming[]>();
  for (const a of list.filter((x) => x.next !== null && (x.state === 'late' || x.next <= until))) {
    const key = `${a.kind}|${a.template?.id ?? ''}|${a.title.toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  return [...groups.values()].map((g) => {
    const a = g[0]!;
    const one = g.length === 1;
    const place = placeOf(a, a.client.id);
    return {
      key: `opplegg:${a.id}`,
      to: one ? `/admin/clients/${a.client.id}` : KJEM,
      nar: g.some((x) => x.state === 'late') ? 0 : 1,
      icon: KIND[a.kind].icon,
      who: one ? a.client.name : kundar(g.length),
      title: a.kind === 'runde' ? `Tid for ${inline(a.title)}` : a.title,
      text: `${a.state === 'late' ? `Planlagd ${dayWords(a.next)}` : weekday(a.next!).replace(/^./, (x) => x.toUpperCase())} · ${every(a.every_months).toLowerCase()}`,
      act:
        a.kind === 'runde'
          ? {
              word: one ? 'Start runde' : 'Start éin runde',
              job: { type: 'start', activities: g.map((x) => x.id) },
            }
          : !one
            ? { word: 'Sjå kundane', to: KJEM }
            : place
              ? { word: place.word, to: place.to }
              : {
                  word: 'Gjort i dag',
                  done: { client: a.client.id, activity: a.id, title: a.title },
                },
    };
  });
}
/** «I dag», showing what is planned. */
export const KJEM = '/admin?vis=kjem';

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
  const to = report
    ? `/admin/clients/${p.id}/rapport`
    : `/admin/samtalar/${p.id}${talk ? '' : '/referat'}`;
  return {
    key: p.kind + p.id,
    nar: 2,
    icon: talk ? 'prat' : 'dok',
    who: p.client,
    title: talk ? 'Samtalen er ikkje fullført' : report ? 'Samla kunderapport' : 'Samtalereferat',
    text: talk ? p.round : `${p.round ? p.round + ' · ' : ''}Ikkje sendt`,
    to,
    act: { word: talk ? 'Hald fram' : 'Les og send', to },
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
  // The page says whom it is about; how many others a round has is not about this one.
  return list
    .map((t) => ({
      ...t,
      who: '',
      ...(t.key.startsWith('runde:') ? { text: 'Ingen kan svare før runden er opna.' } : {}),
    }))
    .sort((a, b) => a.nar - b.nar);
}

/** Each message knows the others of its kind, so the panel can go on to the next without the list. */
export function withQueues(list: readonly Ting[]): Ting[] {
  const queue = { invitation: [] as string[], reminder: [] as string[] };
  const message = (t: Ting) =>
    t.act && 'job' in t.act && t.act.job.type === 'message' ? t.act.job : null;
  for (const t of list) {
    const job = message(t);
    if (job) queue[job.kind].push(job.rc);
  }
  return list.map((t) => {
    const job = message(t);
    return job ? { ...t, act: { word: t.act!.word, job: { ...job, queue: queue[job.kind] } } } : t;
  });
}
