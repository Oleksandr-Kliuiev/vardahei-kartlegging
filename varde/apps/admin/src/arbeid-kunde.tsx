// One client of a round (2.36): what stood on its card until the round became one table. How it stands, the texts
// and what is marked as sent, the link with its poster and a new one, and the ways out of the round.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import { forgetTexts, Sagt, type WorkOf } from './arbeid-delar.js';
import { useDeltakar } from './arbeid-runde.js';
import { Icon } from './icons.js';
import type { Invitation } from './models.js';
import { follow } from './nav.js';
import { dayText, daysTo, isDone } from './overview.js';
import { Panel } from './panel.js';
import { ErrorMessage, useAction } from './queries.js';
import { deadlineText } from './runde-frist.js';
import { SendtListe, type Sendt } from './sendt.js';
import './runde-tabell.css';

export const RC_STATUS: Record<string, string> = {
  draft: 'Ikkje opna for svar',
  open: 'Open for svar',
  closed: 'Stengd for svar',
  archived: 'Arkivert',
};
const PLAKAT: Record<string, string> = { nn: 'nynorsk', en: 'engelsk', nb: 'bokmål' };

/** Something that cannot be taken back: the button asks first, and says what goes. */
function Sikker({
  label,
  text,
  yes,
  busy,
  onYes,
}: {
  label: string;
  text: string;
  yes: string;
  busy: boolean;
  onYes: () => void;
}) {
  const [asking, ask] = useState(false);
  if (!asking)
    return (
      <button type="button" className="btn fare" disabled={busy} onClick={() => ask(true)}>
        {label}
      </button>
    );
  return (
    <div className="rk-spor" role="group" aria-label={label}>
      <p>{text}</p>
      <div className="rk-knappar">
        <button
          type="button"
          className="btn fare"
          disabled={busy}
          autoFocus
          onClick={() => {
            ask(false);
            onYes();
          }}
        >
          {yes}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => ask(false)}>
          Avbryt
        </button>
      </div>
    </div>
  );
}

export function KundeIRundenPanel({ job, said, finish, turn, onClose, kept }: WorkOf<'client'>) {
  const { round, rc, progress, asked, error } = useDeltakar(job.rc);
  const action = useAction();
  const [message, setMessage] = useState('');
  const open = rc?.status === 'open';
  const invitation = useQuery({
    queryKey: ['rounds', 'invitation', job.rc, 'nn'],
    queryFn: () => api<Invitation>(`/api/admin/round-clients/${job.rc}/invitation?lang=nn`),
    enabled: open,
  });
  if (!rc || !round)
    return (
      <Panel title="Kunden i runden" onClose={onClose}>
        <ErrorMessage error={error} />
        {!error && <p role="status">{asked ? 'Kunden er ikkje med i runden.' : 'Hentar …'}</p>}
      </Panel>
    );
  const name = rc.client.name;
  const base = `/api/admin/round-clients/${rc.id}`;
  const done = isDone(round);
  const editable = !done && (open || rc.status === 'draft');
  const report = done && rc.released === true;
  const answers = progress?.responses_total;
  const kinds: Sendt[] = report ? ['invitation', 'reminder', 'report'] : ['invitation', 'reminder'];
  // Only while nothing is lost by it: the server refuses a client that has answers, or a round that is over.
  const canLeave =
    !done &&
    (rc.status === 'draft' || answers === 0) &&
    ['draft', 'open', 'closed'].includes(rc.status);
  const link = invitation.data?.link;
  const page = `/admin/rounds/${round.id}/rapportar/${rc.id}`,
    client = `/admin/clients/${rc.client_id}`;
  const late = (daysTo(rc.deadline) ?? 0) < 0;
  async function copy() {
    try {
      await navigator.clipboard.writeText(link!);
      setMessage('Lenkja er kopiert.');
    } catch {
      setMessage('Kunne ikkje kopiere. Merk lenkja og kopier sjølv.');
    }
  }
  return (
    <Panel title={name} busy={action.isPending} still={!!said} onClose={onClose}>
      <Sagt said={said} />
      <p className="under">
        I «{round.name}».{' '}
        <a className="lenkje" href={client} onClick={(e) => follow(e, client)}>
          Opne kunden
        </a>
      </p>
      <dl className="rk-fakta">
        <dt>Status</dt>
        <dd>{RC_STATUS[rc.status] ?? rc.status}</dd>
        <dt>Svar</dt>
        <dd>
          {answers ?? (rc.status === 'draft' ? 0 : '–')}
          {progress?.last_response_day && `, siste ${dayText(progress.last_response_day)}`}
        </dd>
        {editable && (
          <>
            <dt>Frist</dt>
            <dd>{rc.deadline ? deadlineText(rc.deadline).replace(/^Frist(en)? /, '') : 'Ingen'}</dd>
          </>
        )}
      </dl>
      {editable && (
        <div className="rk-knappar">
          <button
            type="button"
            className="btn"
            onClick={() => turn({ type: 'deadline', rc: rc.id, any: true })}
          >
            <Icon name="kalender" small />
            Endre fristen
          </button>
        </div>
      )}
      {rc.status !== 'draft' && (
        <section className="rk-del" aria-labelledby="rk-sendt">
          <h3 id="rk-sendt">Sendt til kunden</h3>
          {open && !late && (
            <div className="rk-knappar">
              <button
                type="button"
                className="btn"
                onClick={() => turn({ type: 'message', kind: 'invitation', rc: rc.id })}
              >
                Hent invitasjon
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => turn({ type: 'message', kind: 'reminder', rc: rc.id })}
              >
                Hent påminning
              </button>
            </div>
          )}
          <SendtListe rc={rc} kinds={kinds} />
          {report && (
            <a className="lenkje" href={page} onClick={(e) => follow(e, page)}>
              Rapport frå runden
            </a>
          )}
        </section>
      )}
      {open && (
        <section className="rk-del" aria-labelledby="rk-lenkje">
          <h3 id="rk-lenkje">Lenkje til skjemaet</h3>
          <ErrorMessage error={invitation.error} />
          <input
            className="input"
            readOnly
            aria-label="Lenkje til kartlegginga"
            value={link ?? 'Hentar lenkja …'}
          />
          <div className="rk-knappar">
            <button type="button" className="btn" disabled={!link} onClick={() => void copy()}>
              <Icon name="kopi" small />
              Kopier lenkja
            </button>
            {(invitation.data?.languages ?? []).map((lang, _, all) => (
              <a
                key={lang}
                className="btn"
                href={`/admin/poster/${rc.id}?lang=${lang}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Plakat med QR-kode{all.length > 1 && ` på ${PLAKAT[lang] ?? lang}`}
              </a>
            ))}
          </div>
          <p role="status">{message}</p>
          <div className="rk-knappar">
            <Sikker
              label="Lag ny lenkje"
              text="Den gamle lenkja sluttar å verke, også på plakatar og i e-post som er send."
              yes="Lag ny lenkje"
              busy={action.isPending}
              onYes={() =>
                action.mutate(() => mutate(`${base}/reissue`), {
                  onSuccess: () => {
                    forgetTexts(kept, rc.id);
                    setMessage('Den nye lenkja er klar. Send ut teksten på nytt.');
                  },
                })
              }
            />
          </div>
        </section>
      )}
      {(canLeave || open) && (
        <section className="rk-del" aria-labelledby="rk-ut">
          <h3 id="rk-ut">Avslutt for denne kunden</h3>
          <div className="rk-knappar">
            {open && (
              <button
                type="button"
                className="btn"
                onClick={() => turn({ type: 'deadline', rc: rc.id, any: true, close: true })}
              >
                Steng for svar
              </button>
            )}
            {canLeave && (
              <Sikker
                label="Ta ut av runden"
                text={`${name} og lenkja blir borte frå runden. Ingen har svart, så ingen svar går tapt.`}
                yes="Ta ut av runden"
                busy={action.isPending}
                onYes={() =>
                  action.mutate(async () => {
                    await mutate(base, 'DELETE');
                    await finish({ text: `${name} er teken ut av runden.` });
                  })
                }
              />
            )}
          </div>
        </section>
      )}
      <ErrorMessage error={action.error} />
    </Panel>
  );
}
