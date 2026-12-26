// The dialogs of «Teknisk» (2.30): a new review (by hand, or read from a report in the bank) and one finding.
// Both keep what is written until it is saved; a finding somebody else has saved meanwhile is refused by the
// server, and the text stays on the screen.
import { type FormEvent, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import { useFormDraft } from './form-draft.js';
import { innsiktKey } from './innsikt-models.js';
import { mayLeave } from './nav.js';
import { OmradeVal } from './omrade-val.js';
import type { Area } from './rapport-models.js';
import { Dialog } from './samtale-start.js';
import { useCheckLists } from './sjekkliste-felt.js';
import {
  type FindingRow,
  planDay,
  PRIORITIES,
  PRIORITY,
  type Priority,
  type ReviewHead,
  techUrl,
} from './tiltak-models.js';

const message = (e: unknown) => (e instanceof Error ? e.message : 'Noko gjekk gale. Prøv igjen.');

export interface ReadResult {
  findings: number;
  steps: number;
  unsure: number;
}

export function GjennomgangSkjema({
  client,
  review,
  before = [],
  onClose,
  onSaved,
}: {
  client: string;
  /** «Endre»: only the name and the day of one that exists. */
  review?: ReviewHead | undefined;
  /** The reviews the client has: a new one may take its points from any of them. */
  before?: readonly ReviewHead[];
  onClose: () => void;
  onSaved: (id: string, read: ReadResult | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // What the dialog was opened with: a change made elsewhere meanwhile is refused, not written over.
  const [seen] = useState(review);
  const draft = useFormDraft(
    null,
    { name: seen?.name ?? '', held_on: seen?.held_on ?? '', document: '', points: '' },
    busy,
    undefined,
    'gjennomgang',
  );
  const { name, held_on, document, points } = draft.value;
  const lists = useCheckLists(!review);
  const earlier = before.filter((r) => r.checks.total > 0);
  const bank = useQuery({
    enabled: !review,
    queryKey: [...innsiktKey(client), 'documents'],
    queryFn: () =>
      api<{ id: string; name: string; format: string }[]>(`/api/admin/clients/${client}/documents`),
  });
  // A PDF has lost its columns: the findings are read from the Word file (tech-import.ts).
  const words = (bank.data ?? []).filter((d) => d.format === 'docx');
  const close = () => {
    if (mayLeave('gjennomgang')) onClose();
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError('Skriv inn eit namn.');
    setBusy(true);
    setError('');
    try {
      if (review) {
        await mutate(`${techUrl(client)}/${review.id}`, 'PUT', {
          name,
          held_on: held_on || null,
          expect: { name: seen?.name, held_on: seen?.held_on ?? null },
        });
        draft.finish();
        onSaved(review.id, null);
      } else {
        const made = await mutate<{ id: string; read: ReadResult | null }>(
          techUrl(client),
          'POST',
          {
            name,
            held_on: held_on || null,
            document: document || null,
            points: pointsFrom(points),
          },
        );
        draft.finish();
        onSaved(made.id, made.read);
      }
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={review ? 'Endre gjennomgangen' : 'Ny teknisk gjennomgang'}
      busy={busy}
      onClose={close}
      onSubmit={(e) => void submit(e)}
      footer={
        <>
          {error && (
            <p className="sm-dlg-feil" role="alert">
              {error}
            </p>
          )}
          <span className="sm-dlg-knappar">
            <button type="button" className="btn" disabled={busy} onClick={close}>
              Avbryt
            </button>
            <button className="btn primary" disabled={busy}>
              {review ? 'Lagre' : document ? 'Les rapporten' : 'Opprett'}
            </button>
          </span>
        </>
      }
    >
      <div className="tp-felt">
        <label htmlFor="tg-namn">Namn</label>
        <input
          id="tg-namn"
          type="text"
          maxLength={160}
          value={name}
          placeholder="Nettverk og PC-ar"
          onChange={(e) => draft.field('name')(e.target.value)}
        />
      </div>
      <div className="tp-felt">
        <label htmlFor="tg-dato">Dato for gjennomgangen</label>
        <input
          id="tg-dato"
          type="date"
          value={held_on}
          onChange={(e) => draft.field('held_on')(e.target.value)}
        />
      </div>
      {!review && (
        <div className="tp-felt">
          <label htmlFor="tg-fra">Kontrollpunkt</label>
          <select
            id="tg-fra"
            value={points}
            aria-describedby="tg-fra-hint"
            onChange={(e) => draft.field('points')(e.target.value)}
          >
            <option value="">Ingen liste</option>
            {earlier.length > 0 && (
              <optgroup label="Same punkt som sist">
                {earlier.map((r) => (
                  <option key={r.id} value={`review:${r.id}`}>
                    {[r.name, planDay(r.held_on)].filter(Boolean).join(', ')}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Sjekklister">
              {(lists.data?.lists ?? []).map((l) => (
                <option key={l.id} value={`list:${l.id}`}>
                  {l.name} ({l.points})
                </option>
              ))}
              <option value="suggested">Forslag frå Varde</option>
            </optgroup>
          </select>
          <small id="tg-fra-hint">Du kan endre punkta undervegs, eller arbeide utan.</small>
        </div>
      )}
      {!review && (
        <div className="tp-felt">
          <label htmlFor="tg-dok">Hent funna frå ein Word-rapport</label>
          <select
            id="tg-dok"
            value={document}
            aria-describedby="tg-dok-hint"
            onChange={(e) => {
              const id = e.target.value;
              draft.field('document')(id);
              const doc = words.find((d) => d.id === id);
              if (doc && !name.trim())
                draft.field('name')(doc.name.replace(/\.(docx|pdf)$/i, '').slice(0, 160));
            }}
          >
            <option value="">Nei, eg skriv sjølv</option>
            {words.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <small id="tg-dok-hint">
            {bank.data && !words.length
              ? 'Rapportbanken har ingen Word-rapport. Last han opp under «Dokument» først.'
              : 'Varde les tabellen med funn og lagar eit utkast. Du les gjennom før det er ferdig.'}
          </small>
        </div>
      )}
    </Dialog>
  );
}

/** The choice of the form as the server takes it. */
function pointsFrom(value: string) {
  const [kind, id] = value.split(':');
  if (kind === 'suggested') return 'suggested';
  return id ? { [kind!]: id } : null;
}

export interface NewFinding {
  kind: 'funn' | 'steg';
  title?: string;
  area?: Area;
  priority?: Priority;
}

export function FunnSkjema({
  client,
  review,
  areas,
  row,
  start,
  onClose,
  onSaved,
}: {
  client: string;
  review: string;
  /** Areas in use in the review. */
  areas: readonly Area[];
  row?: FindingRow | undefined;
  start?: NewFinding | undefined;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const kind = row?.kind ?? start?.kind ?? 'funn';
  const draft = useFormDraft(
    null,
    {
      title: row?.title ?? start?.title ?? '',
      priority: row?.priority ?? start?.priority ?? 'middels',
      area: row?.area ?? start?.area ?? 'nett',
      place: row?.place ?? '',
      detail: row?.detail ?? '',
      advice: row?.advice ?? '',
    },
    busy,
    undefined,
    'funn',
  );
  const v = draft.value;
  const close = () => {
    if (mayLeave('funn')) onClose();
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!v.title.trim())
      return setError(kind === 'funn' ? 'Skriv kva de fann.' : 'Skriv kva som bør gjerast.');
    setBusy(true);
    setError('');
    const base = `${techUrl(client)}/${review}/findings`;
    try {
      if (row) await mutate(`${base}/${row.id}`, 'PUT', { version: row.version, ...v });
      // A step is its own advice: written once, it is what goes into the plan.
      else
        await mutate(base, 'POST', {
          kind,
          ...v,
          advice: kind === 'steg' && !v.advice.trim() ? v.title : v.advice,
        });
      draft.finish();
      onSaved();
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  const noun = kind === 'funn' ? 'funn' : 'tilrådd steg';
  return (
    <Dialog
      title={row ? `Endre ${noun}` : kind === 'funn' ? 'Nytt funn' : 'Nytt tilrådd steg'}
      busy={busy}
      onClose={close}
      onSubmit={(e) => void submit(e)}
      footer={
        <>
          {error && (
            <p className="sm-dlg-feil" role="alert">
              {error}
            </p>
          )}
          <span className="sm-dlg-knappar">
            <button type="button" className="btn" disabled={busy} onClick={close}>
              Avbryt
            </button>
            <button className="btn primary" disabled={busy}>
              Lagre
            </button>
          </span>
        </>
      }
    >
      <div className="tp-felt">
        <label htmlFor="tf-tittel">{kind === 'funn' ? 'Kva fann de?' : 'Kva bør gjerast?'}</label>
        <input
          id="tf-tittel"
          type="text"
          maxLength={200}
          value={v.title}
          onChange={(e) => draft.field('title')(e.target.value)}
        />
      </div>
      <div className="tp-par">
        <div className="tp-felt">
          <label htmlFor="tf-pri">Prioritet</label>
          <select
            id="tf-pri"
            value={v.priority}
            onChange={(e) => draft.field('priority')(e.target.value as Priority)}
          >
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY[p][1]}
              </option>
            ))}
          </select>
        </div>
        <div className="tp-felt">
          <label htmlFor="tf-omr">Område</label>
          <OmradeVal id="tf-omr" value={v.area} known={areas} onChange={draft.field('area')} />
        </div>
      </div>
      {kind === 'funn' && (
        <>
          <div className="tp-felt">
            <label htmlFor="tf-kvar">Kvar</label>
            <input
              id="tf-kvar"
              type="text"
              maxLength={400}
              value={v.place}
              placeholder="Eining, nett eller konto"
              onChange={(e) => draft.field('place')(e.target.value)}
            />
          </div>
          <div className="tp-felt">
            <label htmlFor="tf-skildring">Skildring og kva det kan føre til</label>
            <textarea
              id="tf-skildring"
              rows={4}
              maxLength={4000}
              value={v.detail}
              onChange={(e) => draft.field('detail')(e.target.value)}
            />
          </div>
        </>
      )}
      <div className="tp-felt">
        <label htmlFor="tf-rad">Tilråding</label>
        <textarea
          id="tf-rad"
          rows={3}
          maxLength={4000}
          value={v.advice}
          aria-describedby="tf-rad-hint"
          onChange={(e) => draft.field('advice')(e.target.value)}
        />
        <small id="tf-rad-hint">
          Dette blir tiltaket i tiltaksplanen. Aldri passord eller nøklar.
        </small>
      </div>
    </Dialog>
  );
}
