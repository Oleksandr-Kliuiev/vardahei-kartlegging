import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import type { Invitation, Progress, RoundClient } from './models.js';
import { follow, useDraftGuard } from './nav.js';
import { dayText, daysTo, todayValue } from './overview.js';
import { ErrorMessage, useAction } from './queries.js';
import { SendtListe } from './sendt.js';
import { useToast } from './shell.js';
import { Dialog } from './samtale-start.js';
import { ResponseCount } from './widgets.js';

/** A short reminder, built from the invitation link and the deadline (Varde itself sends nothing). */
export function reminderText(lang: string, link: string, deadline: string | null): string {
  const date = deadline
    ? new Date(deadline).toLocaleDateString(lang === 'en' ? 'en-GB' : 'nb-NO', {
        day: 'numeric',
        month: 'long',
      })
    : '';
  if (lang === 'en')
    return `A reminder to answer the survey${date ? ` by ${date}` : ''}. It only takes a few minutes.\n\n${link}`;
  return `Hugs å svare på undersøkinga${date ? ` innan ${date}` : ''}. Det tek berre nokre minutt.\n\n${link}`;
}

export function SendOut({
  id,
  deadline = null,
  first = 'invitation',
  company,
}: {
  id: string;
  deadline?: string | null;
  /** The text shown first: a link from «I dag» about a deadline asks for the reminder. */
  first?: 'invitation' | 'reminder';
  company?: string;
}) {
  const [kind, setKind] = useState<'invitation' | 'reminder'>(first);
  const [lang, setLang] = useState('nn');
  const [message, setMessage] = useState('');
  const invitation = useQuery({
    queryKey: ['rounds', 'invitation', id, lang],
    queryFn: () => api<Invitation>(`/api/admin/round-clients/${id}/invitation?lang=${lang}`),
  });
  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage(company ? `${label} til ${company} er kopiert.` : 'Kopiert');
    } catch {
      setMessage('Kunne ikkje kopiere. Merk teksten og kopier sjølv.');
    }
  }
  const shown =
    kind === 'reminder' && invitation.data
      ? reminderText(lang, invitation.data.link, deadline)
      : (invitation.data?.text ?? '');
  return (
    <div className="utsending">
      {company && (
        <strong>
          {kind === 'invitation' ? 'Invitasjon' : 'Påminning'} · {company}
        </strong>
      )}
      <p>
        Teksten er skriven for at leiaren sender han frå si eiga e-post eller i Teams. Fortel gjerne
        om undersøkinga på eit møte først, så ingen trur det er svindel.
      </p>
      <div className="knappar" role="group" aria-label="Type tekst">
        {(['invitation', 'reminder'] as const).map((k) => (
          <button
            key={k}
            aria-pressed={kind === k}
            onClick={() => {
              setKind(k);
              setMessage('');
            }}
          >
            {k === 'invitation' ? 'Invitasjon' : 'Påminning'}
          </button>
        ))}
      </div>
      <div className="knappar">
        {(invitation.data?.languages ?? ['nn', 'en']).map((code) => (
          <button
            key={code}
            aria-pressed={lang === code}
            onClick={() => {
              setLang(code);
              setMessage('');
            }}
          >
            {{ nn: 'Nynorsk', en: 'English', nb: 'Bokmål' }[code] ?? code}
          </button>
        ))}
      </div>
      <ErrorMessage error={invitation.error} />
      {invitation.data && (
        <>
          <textarea readOnly aria-label="Tekst til tilsette" value={shown} />
          <input readOnly aria-label="Lenkje til kartlegginga" value={invitation.data.link} />
          <div className="knappar">
            <button
              onClick={() => {
                void copy(shown, kind === 'invitation' ? 'Invitasjonen' : 'Påminninga');
              }}
            >
              Kopier tekst
            </button>
            <button
              onClick={() => {
                void copy(invitation.data.link, 'Lenkja');
              }}
            >
              Kopier lenkje
            </button>
            <a
              className="knapp"
              href={`/admin/poster/${id}?lang=${lang}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Plakat med QR-kode
            </a>
          </div>
        </>
      )}
      <p role="status">{message}</p>
    </div>
  );
}

const statusText: Record<string, string> = {
  draft: 'Ikkje opna',
  open: 'Open',
  closed: 'Stengd for svar',
  archived: 'Arkivert',
};
const statusChip: Record<string, string> = {
  draft: 'chip',
  open: 'chip accent',
  closed: 'chip',
  archived: 'chip',
};

export function RoundClientCard({
  rc,
  round,
  progress,
  loading = false,
  reportReady = false,
  asked = false,
  message = null,
}: {
  rc: RoundClient;
  /** The round the client card belongs to (its report lives on the round page). */
  round: string;
  progress?: Progress | undefined;
  /** The answers are being fetched: the ring shows «–», not a zero that is not true (09.12). */
  loading?: boolean;
  /** The round is closed and released snapshots exist for this client (5.1). */
  reportReady?: boolean;
  message?: 'invitation' | 'reminder' | null;
  asked?: boolean;
}) {
  const action = useAction();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [closing, setClosing] = useState(false);
  const dateField = useRef<HTMLInputElement>(null);
  const current = rc.deadline?.slice(0, 10) ?? '';
  const [date, setDate] = useState(current);
  const [since, setSince] = useState(current);
  const editable = ['draft', 'open'].includes(rc.status);
  const dirty = date !== since;
  const changed = dirty && since !== current;
  // A new date is not a new deadline until it is saved: leaving the page asks first (14.12).
  useDraftGuard(dirty && editable);
  useEffect(() => {
    if (!dirty) {
      setDate(current);
      setSince(current);
    }
  }, [dirty, current]);
  const [removing, setRemoving] = useState(false);
  const [send, setSend] = useState(asked && !!message && rc.status === 'open');
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!asked) return;
    if (message) card.current?.focus({ preventScroll: true });
    card.current?.scrollIntoView?.({ block: 'start' });
  }, [asked, message]);
  const report = `/admin/rounds/${round}/rapportar/${rc.id}`;
  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => {
      setConfirm(false);
    }, 5000);
    return () => {
      clearTimeout(timer);
    };
  }, [confirm]);
  useEffect(() => {
    if (!removing) return;
    const timer = setTimeout(() => {
      setRemoving(false);
    }, 5000);
    return () => {
      clearTimeout(timer);
    };
  }, [removing]);
  const base = `/api/admin/round-clients/${rc.id}`;
  const run = (work: () => Promise<unknown>) => {
    action.mutate(work);
  };
  // A client that is not opened and whose deadline has passed cannot be opened: said at the date
  // field, where it is mended, instead of as an answer from the server under the last button.
  const late = (daysTo(date || null) ?? 0) < 0;
  const invalid = late || !date || changed;
  const expired = rc.status === 'open' && (daysTo(current || null) ?? 0) < 0;
  const lateId = `frist-feil-${rc.id}`;
  return (
    <article className="kort kundekort" aria-label={rc.client.name} ref={card} tabIndex={-1}>
      <div className="kundekort-topp">
        <div>
          <h3>{rc.client.name}</h3>
        </div>
        <span className={expired ? 'chip danger' : (statusChip[rc.status] ?? 'chip')}>
          {expired ? 'Fristen har gått ut' : (statusText[rc.status] ?? rc.status)}
        </span>
      </div>
      <div className="kundekort-midt">
        <ResponseCount
          value={loading ? null : (progress?.responses_total ?? (rc.status === 'draft' ? 0 : null))}
          label={
            loading
              ? 'Hentar svar'
              : progress
                ? `${progress.responses_total} svar`
                : rc.status === 'draft'
                  ? '0 svar'
                  : 'Svar er ikkje tilgjengelege'
          }
        />
        <dl>
          <dt>Siste svar</dt>
          <dd>{dayText(progress?.last_response_day)}</dd>
        </dl>
      </div>
      <div className="knappar">
        {rc.status === 'draft' && (
          <button
            disabled={action.isPending || invalid || dirty}
            aria-describedby={late ? lateId : undefined}
            onClick={() => run(() => mutate(`${base}/open`))}
          >
            Opne
          </button>
        )}
        {rc.status === 'open' && (
          <button disabled={action.isPending} onClick={() => setClosing(true)}>
            Steng for svar
          </button>
        )}
        <label>
          Frist{' '}
          <input
            ref={dateField}
            type="date"
            aria-label={`Frist for ${rc.client.name}`}
            value={date}
            min={todayValue()}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? lateId : undefined}
            disabled={!editable || action.isPending}
            onChange={(e) => setDate(e.target.value)}
          />
          {invalid && editable && (
            <small className="felt-feil" id={lateId}>
              {changed
                ? 'Fristen er endra på ein annan skjerm. Hent gjeldande frist.'
                : !date
                  ? 'Vel ein frist.'
                  : rc.status === 'draft'
                    ? 'Fristen har gått ut. Vel ein ny frist for å opne.'
                    : 'Fristen har gått ut. Vel i dag eller seinare.'}
            </small>
          )}
        </label>
        {dirty && editable && (
          <>
            <span className="muted" role="status">
              Ikkje lagra enno.{' '}
              {current ? `Gjeldande frist: ${dayText(current)}.` : 'Ingen frist er sett.'}
            </span>
            <button
              disabled={action.isPending || invalid}
              onClick={() => {
                action.mutate(() => mutate(`${base}/deadline`, 'PATCH', { deadline: date }), {
                  onSuccess: () => {
                    setSince(date);
                    toast(`Ny frist for ${rc.client.name}: ${dayText(date)}.`);
                  },
                });
              }}
            >
              Lagre fristen
            </button>
            <button
              disabled={action.isPending}
              onClick={() => {
                setDate(current);
                setSince(current);
              }}
            >
              {changed ? 'Hent gjeldande frist' : 'Avbryt'}
            </button>
          </>
        )}
        {rc.status === 'open' && (
          <button
            className="fare"
            disabled={action.isPending}
            onClick={() => {
              if (!confirm) {
                setConfirm(true);
                return;
              }
              setConfirm(false);
              run(() => mutate(`${base}/reissue`));
            }}
          >
            {confirm ? 'Gamle lenkjer sluttar å verke. Stadfest' : 'Ny lenkje'}
          </button>
        )}
        {reportReady && (
          <a className="knapp" href={report} onClick={(e) => follow(e, report)}>
            Rapport frå runden
          </a>
        )}
        {/* Picked by mistake, or not taking part after all (wave B). Only while nothing is lost by
            it: the server refuses a client that has answers, a started session or released numbers. */}
        {(rc.status === 'draft' || progress?.responses_total === 0) &&
          ['draft', 'open', 'closed'].includes(rc.status) && (
            <button
              className="fare"
              disabled={action.isPending}
              aria-label={`Ta ${rc.client.name} ut av runden`}
              onClick={() => {
                if (!removing) {
                  setRemoving(true);
                  return;
                }
                setRemoving(false);
                run(() => mutate(base, 'DELETE'));
              }}
            >
              {removing ? 'Kunden og lenkja blir borte. Stadfest' : 'Ta ut av runden'}
            </button>
          )}
        {rc.status === 'open' && (
          <button
            aria-expanded={send}
            title="Varde sender ingenting sjølv. Du får teksten og lenkja, og leiaren hos kunden sender dei."
            onClick={() => {
              setSend(!send);
            }}
          >
            {asked && message === 'reminder' ? 'Hent påminning' : 'Hent invitasjon'}
          </button>
        )}
      </div>
      {rc.status !== 'draft' && (
        <SendtListe
          rc={rc}
          kinds={
            rc.status === 'open'
              ? ['invitation', 'reminder']
              : reportReady
                ? ['invitation', 'reminder', 'report']
                : ['invitation', 'reminder']
          }
        />
      )}
      {closing && rc.status === 'open' && (
        <Dialog
          title={`Steng for svar hos ${rc.client.name}?`}
          onClose={() => setClosing(false)}
          busy={action.isPending}
          onSubmit={(e) => {
            e.preventDefault();
            setClosing(false);
            run(() => mutate(`${base}/close`));
          }}
          footer={
            <div className="sm-dlg-knappar">
              <button type="button" autoFocus className="btn" onClick={() => setClosing(false)}>
                Avbryt
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setClosing(false);
                  dateField.current?.focus();
                }}
              >
                Endre fristen
              </button>
              <button type="submit" className="btn fare" disabled={action.isPending}>
                Steng for svar
              </button>
            </div>
          }
        >
          <p>
            {progress ? `De har fått ${progress.responses_total} svar. ` : ''}Lenkja sluttar å
            verke. Du kan ikkje opne innsamlinga att for denne kunden i denne runden. Dei andre
            kundane kan svare som før.
          </p>
        </Dialog>
      )}
      <ErrorMessage error={action.error} />
      {send && rc.status === 'open' && (
        <SendOut
          id={rc.id}
          deadline={rc.deadline ?? null}
          company={rc.client.name}
          first={asked && message ? message : 'invitation'}
        />
      )}
    </article>
  );
}
