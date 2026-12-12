import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { Icon, type IconName } from './icons.js';
import { goTo, mayLeave, useDraftGuard } from './nav.js';
import { ErrorMessage } from './queries.js';
import type { EditorVersion, SurveySummary } from './survey-models.js';

type Start = 'client_survey' | 'seminar_live' | 'seminar_after' | 'interview' | 'copy';
const STARTS: { id: Start; title: string; text: string; icon: IconName }[] = [
  {
    id: 'client_survey',
    title: 'Undersøking hos kundar',
    text: 'Med eller utan initialar, del for leiarar, risiko og råd. Nynorsk og engelsk.',
    icon: 'folk',
  },
  {
    id: 'seminar_live',
    title: 'Spørsmål på seminaret',
    text: 'Korte spørsmål som deltakarane svarar på medan seminaret går.',
    icon: 'graf',
  },
  {
    id: 'seminar_after',
    title: 'Etter seminaret',
    text: 'Kort og utan namn, etter seminaret.',
    icon: 'flagg',
  },
  {
    id: 'interview',
    title: 'Samtale med nøkkelpersonar',
    text: 'Guide til samtalen hos kunden: dei 27 spørsmåla i Kartlegging nøkkelpersonar. Berre nynorsk.',
    icon: 'prat',
  },
  {
    id: 'copy',
    title: 'Kopi av eit skjema',
    text: 'Startar frå den nyaste publiserte versjonen av eit skjema du har.',
    icon: 'kopi',
  },
];

export function NyttSkjema({
  surveys,
  copyFrom,
  interview,
  onClose,
}: {
  surveys: SurveySummary[];
  /** «Kopier» on a card opens this form on that survey (wave C). */
  interview: boolean;
  copyFrom?: string | undefined;
  onClose: () => void;
}) {
  const queries = useQueryClient();
  const [start, setStart] = useState<Start>(
    copyFrom ? 'copy' : interview ? 'interview' : 'client_survey',
  );
  const [initials, setInitials] = useState(true);
  const [english, setEnglish] = useState(false);
  const [withRole, setWithRole] = useState(true);
  const copies = surveys.filter((s) => s.versions.some((v) => v.status === 'published'));
  const [copyOf, setCopyOf] = useState(copyFrom ?? copies[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const source = copies.find((s) => s.id === copyOf);
  const [title, setTitle] = useState<string | null>(null);
  const [origin] = useState({ start, copyOf });
  const savedForm = useDraftGuard(
    busy ||
      !!title?.trim() ||
      start !== origin.start ||
      (start === 'copy' && origin.copyOf !== copyOf) ||
      !initials ||
      english ||
      !withRole,
  );
  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const field = new FormData(e.currentTarget).get('title');
    const title = typeof field === 'string' ? field.trim() : '';
    const published = source?.versions.find((v) => v.status === 'published');
    const body =
      start === 'copy'
        ? {
            title,
            audience: source?.audience ?? 'client_survey',
            identification: 'initials',
            required_languages: source?.languages ?? ['nn', 'en'],
            copy_from: published?.id,
          }
        : {
            title,
            audience: start,
            identification: start === 'client_survey' && initials ? 'initials' : 'none',
            required_languages: start === 'client_survey' || english ? ['nn', 'en'] : ['nn'],
            with_role_question: withRole && start !== 'interview',
          };
    setBusy(true);
    setError(null);
    mutate<EditorVersion>('/api/admin/surveys', 'POST', body)
      .then((v) => {
        void queries.invalidateQueries({ queryKey: ['surveys'] });
        setTitle(null);
        savedForm();
        goTo(`/admin/surveys/${v.id}`);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err : new Error('Noko gjekk gale.')))
      .finally(() => setBusy(false));
  }
  return (
    <section className="del bib-ny" aria-labelledby="bib-ny-tittel">
      <h2 id="bib-ny-tittel">Nytt skjema</h2>
      <form onSubmit={create}>
        <fieldset className="bib-startar">
          <legend>Kva slags skjema?</legend>
          <div className="bib-rutenett">
            {STARTS.map((s) => (
              <label key={s.id} className="bib-start">
                <input
                  type="radio"
                  name="start"
                  value={s.id}
                  checked={start === s.id}
                  disabled={s.id === 'copy' && !copies.length}
                  onChange={() => setStart(s.id)}
                />
                <span className="bib-start-ikon" aria-hidden="true">
                  <Icon name={s.icon} small />
                </span>
                <span className="bib-start-tekst">
                  <b>{s.title}</b>
                  <small>{s.text}</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="bib-felt">
          {start === 'copy' && (
            <label>
              Kopi av
              <select className="input" value={copyOf} onChange={(e) => setCopyOf(e.target.value)}>
                {copies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title ?? s.key}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="bib-namnfelt">
            <label htmlFor="bib-namn">Namn på skjemaet</label>
            <input
              id="bib-namn"
              key={start === 'copy' ? `kopi-${copyOf}` : 'ny'}
              className="input"
              name="title"
              required
              maxLength={120}
              value={
                title ?? (start === 'copy' && source ? `${source.title ?? source.key} (kopi)` : '')
              }
              onChange={(e) => setTitle(e.target.value)}
              aria-describedby="bib-namn-hint"
            />
            <small id="bib-namn-hint">Tittelen dei som svarar ser. Han kan endrast seinare.</small>
          </div>
          {start === 'client_survey' && (
            <fieldset className="bib-val">
              <legend>Identifikasjon</legend>
              <label>
                <input type="radio" checked={initials} onChange={() => setInitials(true)} />
                Med initialar
              </label>
              <label>
                <input type="radio" checked={!initials} onChange={() => setInitials(false)} />
                Utan namn
              </label>
            </fieldset>
          )}
          {start !== 'copy' && start !== 'interview' && (
            <label
              className="bib-sjekk"
              title="Av, om ingen her skal skiljast etter rolle (til dømes eit intervju med éin nøkkelperson)."
            >
              <input
                type="checkbox"
                checked={withRole}
                onChange={(e) => setWithRole(e.target.checked)}
              />
              Rollespørsmål
            </label>
          )}
          {(start === 'seminar_live' || start === 'seminar_after') && (
            <label className="bib-sjekk">
              <input
                type="checkbox"
                checked={english}
                onChange={(e) => setEnglish(e.target.checked)}
              />
              Òg på engelsk
            </label>
          )}
        </div>
        <ErrorMessage error={error} />
        <div className="knappar">
          <button type="submit" className="btn primary" disabled={busy}>
            Lag skjemaet
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => {
              if (mayLeave()) onClose();
            }}
          >
            Avbryt
          </button>
        </div>
      </form>
    </section>
  );
}
