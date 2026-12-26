// «Til kunden» beside the rule editor (2.41): what a client reads about the finding of a rule — what it means, what
// we advise and where it stands in the report. It is no version of the rule: it changes nothing that is counted,
// and every report made from now on has it. Vardahei's own words stand in place of the standard ones.
import { type FormEvent, useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { useFormDraft } from './form-draft.js';
import { TextPair } from './funn-fields.js';
import type { ClientWords, RuleDetail } from './funn-models.js';
import { OmradeVal } from './omrade-val.js';
import { longDate } from './overview.js';
import { ErrorMessage } from './queries.js';
import { useToast } from './shell.js';

const EMPTY: ClientWords = { area: 'anna', action: { nn: '', en: '' }, why: { nn: '', en: '' } };

export function Kundetekst({ detail }: { detail: RuleDetail }) {
  const id = useId();
  const queries = useQueryClient();
  const toast = useToast();
  const { text, standard, written } = detail.client;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const start = text ?? EMPTY;
  const draft = useFormDraft(null, start, busy, undefined, 'kundetekst');
  const v = draft.value;
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  const missing = !v.action.nn.trim() || !v.action.en.trim();
  const url = `/api/admin/finding-rules/${encodeURIComponent(detail.key)}/client-text`;
  const expect = written?.at ?? null;
  async function send(work: () => Promise<unknown>, said: string) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await queries.invalidateQueries({ queryKey: ['findings', 'rule', detail.key] });
      void queries.invalidateQueries({ queryKey: ['innsikt'] });
      void queries.invalidateQueries({ queryKey: ['report'] });
      toast(said);
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  function save(e: FormEvent) {
    e.preventDefault();
    if (missing) return setError(new Error('Skriv kva de tilrår, både på nynorsk og engelsk.'));
    void send(() => mutate(url, 'PUT', { ...v, expect }), 'Teksten til kunden er lagra.');
  }
  return (
    <section className="kort funn-kundetekst" aria-labelledby={`${id}-h`}>
      <div className="kort-hovud">
        <h2 id={`${id}-h`}>Til kunden</h2>
        <span className="chip">
          {written ? 'Eigen tekst' : standard ? 'Standardtekst' : 'Ingen tekst'}
        </span>
      </div>
      <form className="kort-innhald felt-grid" noValidate onSubmit={save}>
        <p className="forklaring">
          Dette les kunden i rapportane og i tiltaksplanen. Endringar gjeld for det du skriv frå no
          av, ikkje for det som er godkjent.
        </p>
        <TextPair
          legend="Kva det betyr"
          hint="Kvifor dette er viktig for kunden. Talet står alt i funnet."
          value={v.why}
          optional
          onChange={draft.field('why')}
        />
        <TextPair legend="Kva vi tilrår" value={v.action} onChange={draft.field('action')} />
        <label className="field" htmlFor={`${id}-omr`}>
          <span>Område i rapporten</span>
          <OmradeVal
            id={`${id}-omr`}
            value={v.area}
            known={standard ? [standard.area] : []}
            onChange={draft.field('area')}
          />
        </label>
        <ErrorMessage error={error} />
        <div className="handlingar">
          <button className="btn primary" disabled={busy || !dirty}>
            Lagre teksten
          </button>
          {written && standard && (
            <button
              type="button"
              className="btn"
              disabled={busy || dirty}
              onClick={() =>
                void send(
                  () => mutate(`${url}?expect=${encodeURIComponent(written.at)}`, 'DELETE'),
                  'Standardteksten er i bruk att.',
                )
              }
            >
              Bruk standardteksten
            </button>
          )}
          {written && (
            <small className="under">
              Skriven av {written.by}, {longDate(new Date(written.at))}
            </small>
          )}
        </div>
      </form>
    </section>
  );
}
