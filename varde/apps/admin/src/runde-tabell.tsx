// The clients of a round as one table (2.36, the portal concept of 23.12): how many have answered, the deadline,
// whether the invitation has gone, and the one thing to do now, in the words of «I dag» and in the same panel. The
// rest of a client in the round is behind «…». A closed round says how its reports stand instead.
import { useEffect, useRef } from 'react';
import { mutate } from './api.js';
import { useArbeid } from './arbeid.js';
import { todos, withQueues } from './idag-saker.js';
import { Icon } from './icons.js';
import { type Progress, type Round, type RoundClient, unsentReports } from './models.js';
import { follow } from './nav.js';
import { daysTo, isDone } from './overview.js';
import { useAction } from './queries.js';
import { kortDag } from './norsk.js';
import { fristDag } from './runde-frist.js';
import { useToast } from './shell.js';
import './runde-tabell.css';

/** Not opened yet, and nothing in the way of it: its deadline is a day people can still answer on. */
export const canOpen = (rc: RoundClient) =>
  rc.status === 'draft' && !!rc.deadline && (daysTo(rc.deadline) ?? -1) >= 0;

export function RundeTabell({
  round,
  progress,
  vald,
}: {
  round: Round;
  /** What each client has answered, by its id in the round; empty when that could not be read. */
  progress: ReadonlyMap<string, Progress>;
  /** The client the way here was about: its line is marked, and in sight. */
  vald?: string | undefined;
}) {
  const { act, open, busy } = useArbeid();
  const opening = useAction();
  const toast = useToast();
  const marked = useRef<HTMLDivElement>(null);
  // Braces: a newer Chrome answers with a promise, and an effect must give React nothing but its way back.
  useEffect(() => {
    marked.current?.scrollIntoView?.({ block: 'nearest' });
  }, [vald]);
  const done = isDone(round);
  const unsent = new Set(unsentReports(round).map((rc) => rc.id));
  // The same line as on «I dag», so the two never say different things.
  const lines = new Map(
    withQueues(todos({ rounds: [round], progress, surveys: [], contacts: 0, reminder: null })).map(
      (t) => [t.key, t.act] as const,
    ),
  );
  const heads = done ? ['Kunde', 'Svar', 'Rapport'] : ['Kunde', 'Svar', 'Frist', 'Invitasjon'];

  function what(rc: RoundClient) {
    const name = rc.client.name;
    const btn = (word: string, press: (from: Element) => void, wait = false) => (
      <button
        type="button"
        className="btn"
        aria-label={`${word}: ${name}`}
        aria-busy={wait || undefined}
        disabled={wait}
        onClick={(e) => press(e.currentTarget)}
      >
        {word}
      </button>
    );
    if (done) {
      if (unsent.has(rc.id))
        return btn('Les og send', (from) =>
          open({ type: 'report', round: round.id, rc: rc.id }, from),
        );
      if (!rc.released) return null;
      const to = `/admin/rounds/${round.id}/rapportar/${rc.id}`;
      const word = rc.report_has_results === false ? 'Sjå arket' : 'Sjå rapporten';
      return (
        <a className="btn" href={to} aria-label={`${word}: ${name}`} onClick={(e) => follow(e, to)}>
          {word}
        </a>
      );
    }
    if (rc.status === 'draft')
      return canOpen(rc)
        ? btn(
            'Opne for svar',
            () =>
              opening.mutate(() => mutate(`/api/admin/round-clients/${rc.id}/open`), {
                onSuccess: () => toast(`${name} er open for svar.`),
                onError: (e) => toast(e.message),
              }),
            opening.isPending,
          )
        : btn('Vel ny frist', (from) => open({ type: 'deadline', rc: rc.id, any: true }, from));
    const own = lines.get(`frist:${rc.id}`) ?? lines.get(`invitasjon:${rc.id}`);
    if (own && !('to' in own))
      return btn(own.word, (from) => act(rc.id, own, from), busy === rc.id);
    return rc.status === 'open' && rc.reminder_sent_at ? (
      <span className="rt-paminna">
        <Icon name="hake" small />
        Påminna {kortDag(rc.reminder_sent_at)}
      </span>
    ) : null;
  }

  function state(rc: RoundClient, n: number | undefined) {
    if (done)
      return (
        <span role="cell" className="rt-rapport">
          {rc.report_sent_at ? (
            `Sendt ${kortDag(rc.report_sent_at)}`
          ) : (
            <small>
              {!rc.released
                ? 'Ingen tal'
                : rc.report_has_results === false
                  ? 'For få svar'
                  : unsent.has(rc.id)
                    ? 'Ikkje sendt'
                    : 'Ikkje merkt'}
            </small>
          )}
        </span>
      );
    const late = (daysTo(rc.deadline) ?? 0) < 0;
    return (
      <>
        <span role="cell" className={late && rc.status !== 'closed' ? 'rt-frist sein' : 'rt-frist'}>
          {rc.status === 'closed' || rc.status === 'archived' ? (
            <small>Stengd</small>
          ) : rc.deadline ? (
            fristDag(rc.deadline)
          ) : (
            <small>Ingen</small>
          )}
        </span>
        <span role="cell" className="rt-inv">
          {rc.status === 'draft' ? (
            <small>Ikkje opna</small>
          ) : rc.invitation_sent_at ? (
            `Sendt ${kortDag(rc.invitation_sent_at)}`
          ) : // Whoever has answered, has got it.
          n || rc.reminder_sent_at ? (
            'Sendt'
          ) : (
            <small>Ikkje merkt</small>
          )}
        </span>
      </>
    );
  }

  return (
    <div
      className={done ? 'kort rundetabell ferdig' : 'kort rundetabell'}
      role="table"
      aria-label="Kundar i runden"
    >
      <div role="row" className="rundetabell-hovud">
        {heads.map((t) => (
          <span key={t} role="columnheader">
            {t}
          </span>
        ))}
        <span role="columnheader">
          <span className="sr-only">Kva som kan gjerast</span>
        </span>
      </div>
      {round.round_clients.map((rc) => {
        const to = `/admin/clients/${rc.client_id}`;
        const n = progress.get(rc.id)?.responses_total ?? (rc.status === 'draft' ? 0 : undefined);
        const own = rc.id === vald;
        return (
          <div
            key={rc.id}
            role="row"
            className="rundetabell-rad"
            data-vald={own || undefined}
            ref={own ? marked : undefined}
          >
            <span role="cell" className="rt-namn">
              <a href={to} onClick={(e) => follow(e, to)}>
                {rc.client.name}
              </a>
            </span>
            <span role="cell" className="rt-svar">
              <b>{n ?? '–'}</b>
              <span className="rt-smal"> svar</span>
            </span>
            {state(rc, n)}
            <span role="cell" className="rt-gjer">
              {what(rc)}
              <button
                type="button"
                className="btn meny-knapp"
                aria-label={`Meir om ${rc.client.name} i runden`}
                title="Meir"
                aria-haspopup="dialog"
                onClick={(e) => open({ type: 'client', rc: rc.id }, e.currentTarget)}
              >
                <Icon name="meir" />
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}
