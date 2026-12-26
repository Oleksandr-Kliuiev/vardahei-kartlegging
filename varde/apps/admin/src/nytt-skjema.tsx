import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { Icon, type IconName } from './icons.js';
import { goTo, mayLeave } from './nav.js';
import { useFormDraft } from './form-draft.js';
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
  // A guide is copied from a guide, a survey from a survey: they stand in two lists (2.36).
  const copies = surveys.filter(
    (s) =>
      (s.audience === 'interview') === interview &&
      s.versions.some((v) => v.status === 'published'),
  );
  const starts = STARTS.filter((s) => s.id === 'copy' || (s.id === 'interview') === interview);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const draft = useFormDraft(
    copyFrom ? 'copy-' + copyFrom : interview ? 'interview' : 'survey',
    {
      start: copyFrom ? 'copy' : interview ? 'interview' : 'client_survey',
      initials: true,
      english: false,
      withRole: true,
      copyOf: copyFrom ?? copies[0]?.id ?? '',
      title: null as string | null,
    },
    busy,
    (v) => (starts.some((s) => s.id === v.start) ? v : null),
    'skjema',
  );
  const { start, initials, english, withRole, copyOf, title } = draft.value;
  const setTitle = draft.field('title'),
    setStart = draft.field('start'),
    setInitials = draft.field('initials'),
    setEnglish = draft.field('english'),
    setWithRole = draft.field('withRole'),
    setCopyOf = draft.field('copyOf');
  const source = copies.find((s) => s.id === copyOf);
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
        draft.finish();
        goTo(`/admin/surveys/${v.id}`);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err : new Error('Noko gjekk gale.')))
      .finally(() => setBusy(false));
  }
  return (
    <section className="del bib-ny" aria-labelledby="bib-ny-tittel">
      <h2 id="bib-ny-tittel">{interview ? 'Ny samtaleguide' : 'Nytt skjema'}</h2>
      {draft.notice}
      <form onSubmit={create}>
        <fieldset className="bib-startar">
          <legend>{interview ? 'Kva vil du starte frå?' : 'Kva slags skjema?'}</legend>
          <div className="bib-rutenett">
            {starts.map((s) => (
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
            <label htmlFor="bib-namn">{interview ? 'Namn på guiden' : 'Namn på skjemaet'}</label>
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
            <small id="bib-namn-hint">
              {interview
                ? 'Står i samtalen. Han kan endrast seinare.'
                : 'Tittelen dei som svarar ser. Han kan endrast seinare.'}
            </small>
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
            {interview ? 'Lag guiden' : 'Lag skjemaet'}
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => {
              if (mayLeave('skjema')) {
                draft.finish();
                onClose();
              }
            }}
          >
            Avbryt
          </button>
        </div>
      </form>
    </section>
  );
}
