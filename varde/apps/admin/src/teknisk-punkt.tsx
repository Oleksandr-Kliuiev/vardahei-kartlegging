// The control points of a technical review (2.30): the review's own list, written as text and answered point
// by point. Three answers, and none is «Ikkje kontrollert» — pressed once more, an answer goes away again.
// Saved as it is pressed (the page keeps the order of the saves). «Endre lista» opens the text; the answers
// stay with their points. A deviation leads straight to a finding in the same area.
import { useState } from 'react';
import { ApiError, mutate } from './api.js';
import { useFormDraft } from './form-draft.js';
import { Icon } from './icons.js';
import { mayLeave } from './nav.js';
import { ErrorMessage } from './queries.js';
import { areaKey } from './rapport-models.js';
import { useToast } from './shell.js';
import { SjekklisteFelt } from './sjekkliste-felt.js';
import type { NewFinding } from './teknisk-skjema.js';
import type { CheckState, Point, Review, Reworded } from './tiltak-models.js';

const ANSWERS: [CheckState, string][] = [
  ['ok', 'I orden'],
  ['avvik', 'Avvik'],
  ['ikkje_aktuelt', 'Ikkje aktuelt'],
];
const WORD: Record<CheckState, [cls: string, word: string]> = {
  ok: ['chip ok', 'I orden'],
  avvik: ['chip danger', 'Avvik'],
  ikkje_aktuelt: ['chip', 'Ikkje aktuelt'],
};

export function Kontrollpunkt({
  review,
  points,
  locked,
  onSet,
  onList,
  onFinding,
}: {
  review: Review;
  /** The points with their answers as the screen has them: ahead of the server while a save is on its way. */
  points: readonly Point[];
  locked: boolean;
  onSet: (id: string, state: CheckState | null) => void;
  /** Saves the list as text against the text it was edited from; gives the points that look reworded. */
  onList: (content: string, expect: string) => Promise<Reworded[]>;
  onFinding: (start: NewFinding) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [reworded, setReworded] = useState<Reworded[]>([]);
  // An editor that is open stays, also when somebody marks the review done meanwhile: the text is in it.
  if (locked && !points.length && !editing) return null;
  // Settled when the point has an answer again, or the question was answered with no.
  const open = locked
    ? []
    : reworded.filter((w) => points.some((p) => p.id === w.id && p.state === null));
  const groups = [...new Set(points.map((p) => p.group))];
  const answered = points.filter((p) => p.state).length;
  return (
    <section className="kort" aria-labelledby="tg-punkt">
      <div className="kort-hovud">
        <h2 id="tg-punkt">Kontrollpunkt</h2>
        <span className="tg-hogre">
          {points.length > 0 && (
            <span className="under tnum">
              {answered} av {points.length} vurderte
            </span>
          )}
          {!locked && !editing && (
            <button type="button" className="btn sm" onClick={() => setEditing(true)}>
              <Icon name={points.length ? 'blyant' : 'pluss'} small />
              {points.length ? 'Endre lista' : 'Lag ei liste'}
            </button>
          )}
        </span>
      </div>
      <div className="kort-innhald">
        {!editing && open.length > 0 && (
          <div className="tg-konflikt" role="status">
            <p>
              {open.length === 1
                ? 'Eitt punkt er omformulert'
                : `${open.length} punkt er omformulerte`}
              . Gjeld svaret framleis?
            </p>
            <ul className="tg-omord">
              {open.map((w) => (
                <li key={w.id}>
                  <span>
                    «{w.was}» → «{w.text}»{' '}
                    <span className={WORD[w.state][0]}>{WORD[w.state][1]}</span>
                  </span>
                  <span className="sm-dlg-knappar">
                    <button
                      type="button"
                      className="btn sm"
                      aria-label={`Behald svaret for: ${w.text}`}
                      onClick={() => onSet(w.id, w.state)}
                    >
                      Behald svaret
                    </button>
                    <button
                      type="button"
                      className="btn sm"
                      aria-label={`Kontroller på nytt: ${w.text}`}
                      onClick={() => setReworded(reworded.filter((x) => x.id !== w.id))}
                    >
                      Kontroller på nytt
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {editing ? (
          <ListeEndring
            review={review}
            onSave={async (content, expect) => setReworded(await onList(content, expect))}
            onClose={() => setEditing(false)}
            answered={answered}
          />
        ) : !points.length ? (
          <p className="tom">
            Ingen kontrollpunkt. Du kan arbeide utan, eller lage ei liste for denne kunden.
          </p>
        ) : (
          groups.map((group) => (
            <section key={group} className="tg-omr" aria-label={group}>
              <h3>{group}</h3>
              <ul className="tg-punkt">
                {points
                  .filter((p) => p.group === group)
                  .map((p) => (
                    <li key={p.id}>
                      <span id={`tg-${p.id}`}>{p.text}</span>
                      {locked ? (
                        <span className={p.state ? WORD[p.state][0] : 'chip'}>
                          {p.state ? WORD[p.state][1] : 'Ikkje kontrollert'}
                        </span>
                      ) : (
                        <span className="tg-svar" role="group" aria-labelledby={`tg-${p.id}`}>
                          {ANSWERS.map(([s, word]) => (
                            <button
                              key={s}
                              type="button"
                              data-svar={s}
                              aria-pressed={p.state === s}
                              onClick={() => onSet(p.id, p.state === s ? null : s)}
                            >
                              {word}
                            </button>
                          ))}
                        </span>
                      )}
                      {!locked && p.state === 'avvik' && (
                        <button
                          type="button"
                          className="linkbtn tg-lagfunn"
                          aria-label={`Skriv funn om: ${p.text}`}
                          onClick={() =>
                            onFinding({ kind: 'funn', area: areaKey(group), priority: 'hog' })
                          }
                        >
                          Skriv funn
                        </button>
                      )}
                    </li>
                  ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </section>
  );
}

function ListeEndring({
  review,
  onSave,
  onClose,
  answered,
}: {
  review: Review;
  onSave: (content: string, expect: string) => Promise<unknown>;
  onClose: () => void;
  answered: number;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [other, setOther] = useState<string | null>(null);
  // The text the writing began from; the review may be refetched under it.
  const [from, setFrom] = useState(review.list);
  const [keep, setKeep] = useState('');
  const draft = useFormDraft(null, { content: from }, busy, undefined, 'punkt');
  const text = draft.value.content;
  async function save(expect: string) {
    setBusy(true);
    setError(null);
    setOther(null);
    try {
      if (keep.trim()) {
        await mutate('/api/admin/check-lists', 'POST', { name: keep, content: text });
        setKeep('');
        toast(`«${keep.trim()}» ligg no under Skjema og lister · Sjekklister.`);
      }
      await onSave(text, expect);
      draft.finish();
      onClose();
    } catch (e) {
      const body = e instanceof ApiError ? (e.body as { current?: unknown } | null) : null;
      if (typeof body?.current === 'string') setOther(body.current);
      else setError(e as Error);
      setBusy(false);
    }
  }
  return (
    <form
      className="tg-skjema"
      onSubmit={(e) => {
        e.preventDefault();
        void save(from);
      }}
    >
      <SjekklisteFelt id="tg-liste" value={text} onChange={draft.field('content')} />
      {answered > 0 && (
        <p className="under tg-ingress">
          Svara følgjer punkta når du flyttar dei. Omformulerer du eit punkt, spør Varde om svaret
          framleis gjeld. Tek du bort eit punkt, går svaret med.
        </p>
      )}
      <div className="tp-felt">
        <label htmlFor="tg-liste-namn">Lagre òg som sjekkliste (valfritt)</label>
        <input
          id="tg-liste-namn"
          type="text"
          maxLength={120}
          value={keep}
          placeholder="Namn, til dømes «Hotell»"
          onChange={(e) => setKeep(e.target.value)}
        />
      </div>
      {other !== null && (
        <div className="tg-konflikt" role="alert">
          <p>Nokon har endra lista sidan du opna ho. No står det:</p>
          <blockquote>{other || 'Ingen punkt'}</blockquote>
          <span className="sm-dlg-knappar">
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                draft.field('content')(other);
                setFrom(other);
                setOther(null);
              }}
            >
              Bruk denne
            </button>
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                setFrom(other);
                void save(other);
              }}
            >
              Behald min
            </button>
          </span>
        </div>
      )}
      <div className="tg-lagre">
        <button className="btn primary" disabled={busy}>
          Lagre lista
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => {
            if (mayLeave('punkt')) onClose();
          }}
        >
          Avbryt
        </button>
      </div>
      <ErrorMessage error={error} />
    </form>
  );
}
