// «I dag» (2.17): what waits for you now — deadlines that come close, drafts with what is left before
// publishing, reports that are ready, rounds not opened yet, contacts for the yearly check — the
// place to continue in the workshop, and the open rounds with a short trail per client.
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';
import { lastPlace, placeName, sidan } from './hald-fram.js';
import { Icon, type IconName } from './icons.js';
import type { Progress, Round } from './models.js';
import { follow } from './nav.js';
import { daysTo, Ingress, longDate } from './overview.js';
import { progressQuery } from './progress-page.js';
import { ErrorMessage, useRounds } from './queries.js';
import type { SeminarList } from './seminar-models.js';
import type { SurveySummary } from './survey-models.js';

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
      const check = d >= 0 && !rc.invitation_sent_at && !rc.reminder_sent_at && n === 0;
      const answered = `${n} svar så langt.`;
      const reminded = rc.reminder_sent_at
        ? ` Påminning sendt ${longDate(new Date(rc.reminder_sent_at))}.`
        : '';
      deadlines.push({
        d,
        t: {
          key: `frist:${rc.id}`,
          to: `/admin/rounds/${r.id}/utsending?kunde=${rc.id}${check ? '&tekst=invitasjon' : ''}`,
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
  // marked as sent. One line per round, so 48 clients do not become 48 lines.
  for (const r of input.rounds.filter((x) => x.status === 'open')) {
    const to = `/admin/rounds/${r.id}/utsending`;
    const names = (list: typeof r.round_clients) =>
      list.length === 1 ? list[0]!.client.name : kundar(list.length);
    const shut = r.round_clients.filter((rc) => rc.status === 'draft');
    if (shut.length)
      out.push({
        key: `uopna:${r.id}`,
        to,
        tone: '',
        icon: 'flagg',
        title: `${names(shut)} er ikkje opna for svar`,
        text: `«${r.name}» er open for dei andre. Opne under «Utsending», eller ta kunden ut av runden.`,
      });
    const silent = r.round_clients.filter(
      (rc) =>
        rc.status === 'open' &&
        !rc.invitation_sent_at &&
        !rc.reminder_sent_at &&
        !addressed.has(rc.id) &&
        input.progress.get(rc.id)?.responses_total === 0,
    );
    for (const rc of silent)
      out.push({
        key: `invitasjon:${rc.id}`,
        to: `${to}?kunde=${rc.id}&tekst=invitasjon`,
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

/** A short trail: one stone per answer (up to 24), filled as answers come. No head count (01.12). */
function MiniStig({ n }: { n: number }) {
  const stones = 24,
    on = Math.min(stones, n);
  return (
    <span className="mini-stig" aria-hidden="true">
      {Array.from({ length: stones }, (_, i) => (
        <i
          key={i}
          className={i < on ? 'on' : undefined}
          style={{
            left: `${((100 * i) / (stones - 1)).toFixed(1)}%`,
            top: `${(14 - (10 * i) / (stones - 1)).toFixed(1)}px`,
          }}
        />
      ))}
    </span>
  );
}

function OpenRound({ round, progress }: { round: Round; progress: Progress[] | undefined }) {
  const to = `/admin/rounds/${round.id}`;
  return (
    <section className="kort idag-runde" aria-label={round.name}>
      <div className="kort-hovud">
        <h2>{round.name}</h2>
        <span className="chip ok">Open</span>
      </div>
      <div className="kort-innhald">
        <ul className="mini-stigar">
          {round.round_clients.map((rc) => {
            const n = progress?.find((p) => p.round_client_id === rc.id)?.responses_total;
            return (
              <li key={rc.id}>
                <b>{rc.client.name}</b>
                {n === undefined ? <span>–</span> : <MiniStig n={n} />}
                <span>{n === undefined ? 'Ukjent' : `${n} svar`}</span>
              </li>
            );
          })}
        </ul>
        <a className="lenkje" href={to} onClick={(e) => follow(e, to)}>
          Opne runden
          <Icon name="pil" small />
        </a>
      </div>
    </section>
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
  const open = (rounds.data ?? []).filter((r) => r.status === 'open');
  const progress = useQueries({ queries: open.map((r) => progressQuery(r.id)) });
  const byClient = new Map(
    progress
      .flatMap((p) => (p.isError ? [] : (p.data?.clients ?? [])))
      .map((p) => [p.round_client_id, p]),
  );
  const name = useQueryClient().getQueryData<{ name: string | null }>(['session'])?.name ?? null;
  const loaded = rounds.data && surveys.data;
  const loading =
    pending.isLoading ||
    progress.some((p) => p.isLoading) ||
    seminars.isLoading ||
    reminder.isLoading;
  const failed = [pending, ...progress, seminars, reminder].filter((p) => p.isError);
  const extra = Array.isArray(pending.data) ? pending.data : [];
  const items = loaded
    ? todos({
        rounds: rounds.data ?? [],
        progress: byClient,
        surveys: Array.isArray(surveys.data) ? surveys.data : [],
        contacts: seminars.data?.contacts_to_review ?? 0,
        reminder: typeof reminder.data?.delete_by === 'string' ? reminder.data : null,
      })
    : [];
  const groups = [
    { name: 'Hald fram med samtalar', rows: extra.filter((p) => p.kind === 'talk') },
    { name: 'Dokument som ventar', rows: extra.filter((p) => p.kind !== 'talk') },
  ];
  const total = items.length + extra.length;
  return (
    <>
      <Ingress
        name={name}
        text={
          !loaded
            ? 'Hentar det som ventar …'
            : total
              ? 'Dette ventar på deg.'
              : loading
                ? 'Hentar det som ventar …'
                : failed.length
                  ? 'Noko av oversikta manglar.'
                  : 'Ingenting ventar på deg no.'
        }
      />
      <ErrorMessage error={rounds.error ?? surveys.error} />
      {failed.length > 0 && (
        <p role="alert">
          Fekk ikkje henta heile oversikta.{' '}
          <button
            type="button"
            className="linkbtn"
            onClick={() => failed.forEach((p) => void p.refetch())}
          >
            Prøv igjen
          </button>
        </p>
      )}
      <div className="flate idag">
        <section className="kort s7 idag-ventar" aria-labelledby="idag-ventar">
          <div className="kort-hovud">
            <h2 id="idag-ventar">Ventar på deg</h2>
            {loaded && !loading && !failed.length && <span className="idag-tal">{total} ting</span>}
          </div>
          <div className="kort-innhald">
            {loaded && !loading && !failed.length && total === 0 && (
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
          {open.map((r, i) => (
            <OpenRound key={r.id} round={r} progress={progress[i]?.data?.clients} />
          ))}
          {rounds.data && open.length === 0 && (
            <section className="kort idag-runde">
              <div className="kort-hovud">
                <h2>Opne rundar</h2>
              </div>
              <div className="kort-innhald">
                <p className="idag-ingen">Ingen rundar er opne no.</p>
                <a
                  className="lenkje"
                  href="/admin/rounds?ny=1"
                  onClick={(e) => follow(e, '/admin/rounds?ny=1')}
                >
                  Start ein runde
                  <Icon name="pil" small />
                </a>
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
