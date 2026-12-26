// What the leader of a client sends out: the texts with their link. The client of a round itself is a line of its
// table and a panel (runde-tabell.tsx, arbeid-kunde.tsx).
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import type { Invitation } from './models.js';
import { ErrorMessage } from './queries.js';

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
