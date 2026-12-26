// Two kinds of work in an open round (2.35): the text the leader sends — an invitation or a reminder — and a
// deadline that is over. Varde sends nothing: the text is copied, and marked as sent by hand.
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import { Avklart, forgetTexts, Sagt, useKept, Val, type WorkOf } from './arbeid-delar.js';
import { weekday } from './idag-saker.js';
import { Icon } from './icons.js';
import type { Invitation, Round, RoundClient } from './models.js';
import { daysTo, longDate, todayValue } from './overview.js';
import { Panel } from './panel.js';
import { progressQuery } from './progress-page.js';
import { ErrorMessage, useRounds } from './queries.js';
import { reminderText } from './round-client.js';
import { deadlineText } from './runde-frist.js';
import { Seg } from './widgets.js';

/** A client in a round, by its id in the round, with its answers when they are known. */
export function useDeltakar(id: string) {
  const rounds = useRounds();
  const round = rounds.data?.find((r) => r.round_clients.some((c) => c.id === id));
  const rc = round?.round_clients.find((c) => c.id === id);
  // A round nobody can answer yet has nothing to tell.
  const query = useQuery({
    ...progressQuery(round?.id ?? ''),
    enabled: !!round && round.status !== 'draft',
  });
  const progress = query.data?.clients.find((c) => c.round_client_id === id);
  const answers = progress?.responses_total;
  const find = (other: string) =>
    rounds.data?.flatMap((r) => r.round_clients).find((c) => c.id === other);
  return { round, rc, progress, answers, find, asked: rounds.isSuccess, error: rounds.error };
}
/** Two presses closer than this are one. */
const DOUBLE = 400;
const SPRAK: Record<string, string> = { nn: 'Nynorsk', en: 'English', nb: 'Bokmål' };

/** A reminder of the last days is this one, already sent; an older one was for another deadline. */
const RECENT = 7 * 86_400_000;
const markedAt = (rc: RoundClient | undefined, kind: 'invitation' | 'reminder') => {
  const at = kind === 'invitation' ? rc?.invitation_sent_at : rc?.reminder_sent_at;
  return at && (kind === 'invitation' || Date.now() - Date.parse(at) < RECENT) ? at : null;
};

export function MeldingPanel({ job, said, finish, turn, onClose, kept }: WorkOf<'message'>) {
  const { round, rc, answers, find, error } = useDeltakar(job.rc);
  const [lang, setLang] = useState('nn');
  const typed = useKept(kept, `${job.kind}:${job.rc}:${lang}`);
  /** When it was copied: the same button then marks it as sent, but not on the second half of a double press. */
  const [copied, setCopied] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const invitation = useQuery({
    queryKey: ['rounds', 'invitation', job.rc, lang],
    queryFn: () => api<Invitation>(`/api/admin/round-clients/${job.rc}/invitation?lang=${lang}`),
  });
  const inv = job.kind === 'invitation';
  const word = inv ? 'Invitasjon' : 'Påminning';
  const name = rc?.client.name ?? 'kunden';
  const from = invitation.data;
  const languages = from?.languages ?? ['nn', 'en'];
  const text =
    typed.value ??
    (from ? (inv ? from.text : reminderText(lang, from.link, rc?.deadline ?? null)) : '');
  // Whoever somebody else has taken meanwhile is not next.
  const rest = (job.queue ?? []).filter((id) => id !== job.rc && !markedAt(find(id), job.kind));
  const next = rest[0];
  const onward = next ? { ...job, rc: next, queue: rest } : null;
  const already = markedAt(rc, job.kind);
  async function copy() {
    setFailed(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(Date.now());
    } catch {
      field.current?.select();
      setFailed(new Error('Kunne ikkje kopiere. Teksten er merkt: kopier han sjølv.'));
    }
  }
  async function sent() {
    setBusy(true);
    setFailed(null);
    const mark = (on: boolean) =>
      mutate(`/api/admin/round-clients/${job.rc}/sent`, 'PUT', { kind: job.kind, sent: on });
    // Taking back a new reminder would take the earlier one with it: that is done in the round.
    const before = inv ? rc?.invitation_sent_at : rc?.reminder_sent_at;
    try {
      await mark(true);
      await finish(
        {
          text: `${inv ? 'Invitasjonen' : 'Påminninga'} til ${name} er merkt som send.`,
          undo: before ? undefined : () => mark(false),
        },
        onward,
      );
      typed.drop();
    } catch (e) {
      setFailed(e as Error);
      setBusy(false);
    }
  }
  const nextName = next && (find(next)?.client.name ?? 'neste');
  return (
    <Panel
      title={`${word} til ${name}`}
      busy={busy}
      still={!!said}
      onClose={onClose}
      footer={
        <>
          {already && !busy ? (
            <Avklart next={nextName} onNext={() => turn(onward!)} onClose={onClose}>
              {inv ? 'Invitasjonen' : 'Påminninga'} vart merkt som send{' '}
              {longDate(new Date(already))}.
            </Avklart>
          ) : (
            <>
              {copied !== null && (
                <p className="arb-kvitt" role="status">
                  <Icon name="hake" small />
                  Teksten er kopiert
                </p>
              )}
              <button
                key="fram"
                type="button"
                className="btn primary"
                disabled={!from}
                aria-disabled={busy || undefined}
                onClick={() => {
                  if (busy) return;
                  if (copied === null) void copy();
                  else if (Date.now() - copied > DOUBLE) void sent();
                }}
              >
                {copied === null
                  ? 'Kopier teksten'
                  : nextName
                    ? `Merk som sendt, vis ${nextName}`
                    : 'Merk som sendt'}
              </button>
              {copied === null && (
                <button
                  type="button"
                  className="btn"
                  disabled={busy || !rc}
                  onClick={() => void sent()}
                >
                  Alt sendt
                </button>
              )}
            </>
          )}
          <ErrorMessage error={failed} />
        </>
      }
    >
      <Sagt said={said} />
      {rc && round && (
        <p>
          {[
            rc.deadline && `${deadlineText(rc.deadline)}.`,
            answers !== undefined && `${answers} svar i «${round.name}».`,
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      )}
      <p className="under">
        Leiaren hos kunden sender teksten frå si eiga e-post eller i Teams. Varde sender ingenting.
      </p>
      <ErrorMessage error={error ?? invitation.error} />
      {languages.length > 1 && (
        <Seg
          label="Språk"
          value={lang}
          options={languages.map((l) => [l, SPRAK[l] ?? l] as const)}
          onChange={(l) => {
            setLang(l);
            setCopied(null);
          }}
        />
      )}
      <label className="arb-felt">
        <span>Tekst</span>
        <textarea
          ref={field}
          className="input"
          rows={9}
          value={from ? text : 'Hentar teksten …'}
          readOnly={!from}
          onChange={(e) => {
            typed.set(e.target.value);
            setCopied(null);
          }}
        />
      </label>
      <button
        type="button"
        className="linkbtn arb-meir"
        disabled={busy}
        onClick={() => turn({ type: 'client', rc: job.rc })}
      >
        Lenkja åleine, plakat med QR-kode og resten av kunden i runden
      </button>
    </Panel>
  );
}

/** So many days after a day, today unless another is given. */
const inDays = (n: number, from?: string) => {
  const d = from ? new Date(`${from.slice(0, 10)}T12:00:00`) : new Date();
  d.setDate(d.getDate() + n);
  return todayValue(d);
};

/** Back to the day it was, when nobody has set another one since: that would close the link for everyone. */
async function moveBack(id: string, from: string, to: string) {
  const all = await api<Round[]>('/api/admin/rounds');
  const now = all.flatMap((r) => r.round_clients).find((c) => c.id === id);
  if (now?.deadline?.slice(0, 10) !== from)
    throw new Error('Fristen er endra på ein annan skjerm sidan. Han blir ståande.');
  return mutate(`/api/admin/round-clients/${id}/deadline`, 'PATCH', { deadline: to });
}

export function FristPanel({ job, said, finish, onClose, kept }: WorkOf<'deadline'>) {
  const { round, rc, answers, error } = useDeltakar(job.rc);
  const [choice, setChoice] = useState<'short' | 'long' | 'day' | 'close'>(
    job.close ? 'close' : 'short',
  );
  const [day, setDay] = useState('');
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  const name = rc?.client.name ?? 'Kunden';
  const shut = rc?.status === 'draft';
  const over = (daysTo(rc?.deadline ?? null) ?? -1) < 0;
  // Moved or closed on another screen: there is nothing to decide here.
  const settled =
    !rc || busy
      ? null
      : rc.status !== 'open' && !(shut && job.any)
        ? 'Kunden er alt stengd for svar.'
        : !over && !job.any
          ? `Fristen er alt flytta til ${weekday(rc.deadline!)}.`
          : null;
  // From today when the day is over, else from the day it is: a new deadline is a later one.
  const [short, long] = over
    ? [inDays(3), inDays(7)]
    : [inDays(7, rc!.deadline!), inDays(14, rc!.deadline!)];
  const to = choice === 'day' ? day : choice === 'long' ? long : short;
  const wrong = choice === 'day' && (!day || (daysTo(day) ?? 0) < 0);
  const counted =
    answers === undefined
      ? 'Svara er med i resultatet.'
      : answers === 0
        ? 'Ingen har svart enno.'
        : answers === 1
          ? 'Det eine svaret er med i resultatet.'
          : `Dei ${answers} svara er med i resultatet.`;
  async function save() {
    if (wrong) {
      setAsked(true);
      document.getElementById('arb-dag')?.focus();
      return;
    }
    const url = `/api/admin/round-clients/${job.rc}`;
    const before = rc?.deadline?.slice(0, 10);
    setBusy(true);
    setFailed(null);
    try {
      if (choice === 'close') {
        await mutate(`${url}/close`);
        await finish({ text: `${name} er stengd for svar.` });
      } else {
        await mutate(`${url}/deadline`, 'PATCH', { deadline: to });
        forgetTexts(kept, job.rc);
        await finish({
          text: `Ny frist for ${name}: ${weekday(to)}.`,
          undo: before ? () => moveBack(job.rc, to, before) : undefined,
        });
      }
    } catch (e) {
      setFailed(e as Error);
      setBusy(false);
    }
  }
  const radio = (value: typeof choice) => ({
    name: 'arb-frist',
    checked: choice === value,
    onChange: () => setChoice(value),
  });
  const same = shut ? undefined : over ? 'Den same lenkja verkar att.' : 'Lenkja er den same.';
  return (
    <Panel
      title={settled ? name : over && !shut ? `${name}: fristen er ute` : `Frist for ${name}`}
      busy={busy}
      still={!!said}
      onClose={onClose}
      footer={
        settled ? (
          <Avklart onNext={onClose} onClose={onClose}>
            {settled}
          </Avklart>
        ) : (
          <>
            <button
              type="button"
              className={choice === 'close' ? 'btn fare' : 'btn primary'}
              disabled={busy || !rc}
              onClick={() => void save()}
            >
              {choice === 'close' ? 'Steng for svar' : 'Flytt fristen'}
            </button>
            <ErrorMessage error={failed} />
          </>
        )
      }
    >
      <Sagt said={said} />
      <ErrorMessage error={error} />
      {!settled && (
        <>
          <p>
            {rc?.deadline && `${deadlineText(rc.deadline)}. `}
            {answers !== undefined && round && `${answers} svar i «${round.name}». `}
            {shut
              ? 'Kunden er ikkje opna for svar enno.'
              : over
                ? 'Folk kan ikkje svare før du flyttar fristen.'
                : ''}
          </p>
          <fieldset className="arb-gruppe">
            <legend>Kva vil du gjere?</legend>
            <Val {...radio('short')} note={same}>
              Flytt til {weekday(short)}
            </Val>
            <Val {...radio('long')} note={same}>
              Flytt til {weekday(long)}
            </Val>
            <Val {...radio('day')} note={same}>
              Vel ein annan dag
            </Val>
            {choice === 'day' && (
              <label className="arb-felt">
                <span>Ny frist</span>
                <input
                  id="arb-dag"
                  className="input"
                  type="date"
                  min={todayValue()}
                  value={day}
                  aria-invalid={(asked && wrong) || undefined}
                  aria-describedby={asked && wrong ? 'arb-dag-feil' : undefined}
                  onChange={(e) => setDay(e.target.value)}
                />
                {asked && wrong && (
                  <small className="felt-feil" id="arb-dag-feil">
                    Vel i dag eller seinare.
                  </small>
                )}
              </label>
            )}
            {!shut && (
              <Val
                {...radio('close')}
                note={`Lenkja sluttar å verke, og kan ikkje opnast att i denne runden. ${counted}`}
              >
                Steng for svar
              </Val>
            )}
          </fieldset>
        </>
      )}
    </Panel>
  );
}
