// What a question can have besides its answers (2.44): a text field under them, the right answer with an explanation,
// points of risk, answers taken from an earlier question. Each is a link until somebody wants it, then a block of its
// own with a way out — so a plain question stays plain.
import { useState, type ReactNode } from 'react';
import type { Question } from '../../../packages/schema/src/template/question.js';
import { Icon } from './icons.js';
import { TekstFelt } from './verkstad-felt.js';
import { canonical, localized } from './verkstad-model.js';
import type { Choice } from './verkstad-endre.js';
import type { SvarProps } from './verkstad-svar.js';
import { shortName, sourcesFor } from './verkstad-vilkar.js';
import { Seg } from './widgets.js';
import { uten } from './uten.js';

type WithFree = Exclude<Question, { type: 'text' }>;

/** The words over a new text field: English where the survey has it, else written in «Omsetjing». */
export const FREE = (languages: readonly string[]) => ({
  text: {
    ...localized(languages),
    nn: 'Skriv gjerne meir',
    ...(languages.includes('en') ? { en: 'Feel free to add more' } : {}),
  },
});
const without = (q: Question, key: 'free_text' | 'scenario' | 'choices_from'): Question =>
  uten(q, key);

/** What a press adds stands further down: bring its last box into sight, with the cursor in its first field. */
export function showNew(from: HTMLElement) {
  const page = from.closest('.vk-redigering');
  const before = new Set(page?.querySelectorAll('.vk-boksblokk'));
  requestAnimationFrame(() => {
    const fresh = [...(page?.querySelectorAll<HTMLElement>('.vk-boksblokk') ?? [])].find(
      (x) => !before.has(x),
    );
    fresh?.scrollIntoView?.({ block: 'nearest' });
    fresh?.querySelector<HTMLElement>('input, select, textarea')?.focus({ preventScroll: true });
  });
}

/** One of the blocks: its name, what it is for, and a way to take it off again. */
export function Boks({
  title,
  hint,
  remove,
  onRemove,
  children,
}: {
  title: string;
  hint?: string;
  remove?: string;
  onRemove?: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <section className="vk-boksblokk" aria-label={title}>
      <header>
        <h3>{title}</h3>
        {onRemove && (
          <button
            type="button"
            className="iconbtn"
            aria-label={remove ?? `Fjern ${title.toLowerCase()}`}
            title={remove ?? 'Fjern'}
            onClick={onRemove}
          >
            <Icon name="lukk" small />
          </button>
        )}
      </header>
      {hint && <small className="vk-hint">{hint}</small>}
      {children}
    </section>
  );
}

export function Tillegg(p: SvarProps & { q: WithFree }) {
  const { q, content, languages, locked, structureLocked, scored, onChange, onScore } = p;
  const editable = !locked && !structureLocked;
  const choice = q.type === 'single' || q.type === 'multi' ? q : null;
  const sources = choice ? sourcesFor(content, q).filter((s) => s.type === 'multi') : [];
  const [picking, setPicking] = useState(false);
  const links: { text: string; run: () => void }[] = [];
  if (editable) {
    if (!q.free_text)
      links.push({
        text: 'Tekstfelt under svara',
        run: () => onChange({ ...q, free_text: { texts: FREE(languages) } }),
      });
    if (!scored && onScore) links.push({ text: 'Risikopoeng', run: onScore });
    if (choice && !choice.scenario)
      links.push({
        text: 'Rett svar og forklaring',
        run: () =>
          onChange({
            ...choice,
            scenario: {
              correct_options: [],
              explanation: { title: localized(languages), text: localized(languages) },
            },
          }),
      });
    if (choice && !choice.choices_from && sources.length && !picking)
      links.push({ text: 'Svar frå eit anna spørsmål', run: () => setPicking(true) });
  }
  return (
    <>
      {editable && q.type === 'multi' && (
        <small className="vk-hint">
          Fleire val gir ikkje risikopoeng. Lag eit funn av svara i staden.
        </small>
      )}
      {links.length > 0 && (
        <div className="vk-tillegg" role="group" aria-label="Legg til på spørsmålet">
          {links.map((l) => (
            <button
              key={l.text}
              type="button"
              className="vk-lenkje"
              onClick={(e) => {
                l.run();
                showNew(e.currentTarget);
              }}
            >
              <Icon name="pluss" small />
              {l.text}
            </button>
          ))}
        </div>
      )}
      {choice && (choice.choices_from || picking) && (
        <Lante
          {...p}
          q={choice}
          sources={sources}
          editable={editable}
          onClose={() => setPicking(false)}
        />
      )}
      {q.free_text && <Tekstfelt {...p} editable={editable} />}
      {choice?.scenario && <Fasit {...p} q={choice} editable={editable} />}
    </>
  );
}

function Tekstfelt({
  q,
  lang,
  locked,
  editable,
  onChange,
}: SvarProps & { q: WithFree; editable: boolean }) {
  const free = q.free_text!;
  const options = 'options' in q ? q.options : [];
  const set = (when: string[] | undefined) =>
    onChange({
      ...q,
      free_text: { texts: free.texts, ...(when?.length ? { when } : {}) },
    });
  return (
    <Boks
      title="Tekstfelt under svara"
      remove="Fjern tekstfeltet"
      onRemove={editable ? () => onChange(without(q, 'free_text')) : undefined}
    >
      <TekstFelt
        label="Teksten over feltet"
        text={free.texts.text}
        lang={lang}
        readOnly={locked}
        onChange={(text) => onChange({ ...q, free_text: { ...free, texts: { text } } })}
      />
      {options.length > 0 && editable && (
        <>
          <Seg
            label="Når tekstfeltet blir vist"
            value={free.when ? 'val' : 'alltid'}
            options={[
              ['alltid', 'Alltid'],
              ['val', 'Når eit visst svar er valt'],
            ]}
            onChange={(v) => set(v === 'val' ? [options.at(-1)!.id] : undefined)}
          />
          {free.when && (
            <div className="vk-fleire" role="group" aria-label="Svar som opnar tekstfeltet">
              {options.map((o, i) => (
                <label key={o.id} className="vk-sjekk">
                  <input
                    type="checkbox"
                    checked={free.when!.includes(o.id)}
                    onChange={(e) =>
                      set(
                        e.target.checked
                          ? [...free.when!, o.id]
                          : free.when!.filter((x) => x !== o.id),
                      )
                    }
                  />
                  {o.texts.text.nn || `Svar ${i + 1}`}
                </label>
              ))}
            </div>
          )}
        </>
      )}
    </Boks>
  );
}

function Fasit({
  q,
  lang,
  locked,
  editable,
  onChange,
}: SvarProps & { q: Choice; editable: boolean }) {
  const s = q.scenario!;
  const set = (next: typeof s) => onChange({ ...q, scenario: next });
  return (
    <Boks
      title="Rett svar og forklaring"
      hint="Den som svarar, ser forklaringa når skjemaet er sendt."
      remove="Fjern rett svar og forklaring"
      onRemove={editable ? () => onChange(without(q, 'scenario')) : undefined}
    >
      <div className="vk-fleire" role="group" aria-label="Rette svar">
        {q.options.map((o, i) => (
          <label key={o.id} className="vk-sjekk">
            <input
              type="checkbox"
              disabled={!editable}
              checked={s.correct_options.includes(o.id)}
              onChange={(e) =>
                set({
                  ...s,
                  correct_options: e.target.checked
                    ? [...s.correct_options, o.id]
                    : s.correct_options.filter((x) => x !== o.id),
                })
              }
            />
            {o.texts.text.nn || `Svar ${i + 1}`}
          </label>
        ))}
      </div>
      <TekstFelt
        label="Overskrift"
        text={s.explanation.title}
        lang={lang}
        readOnly={locked}
        onChange={(title) => set({ ...s, explanation: { ...s.explanation, title } })}
      />
      <TekstFelt
        label="Forklaring"
        text={s.explanation.text}
        lang={lang}
        multiline
        readOnly={locked}
        onChange={(text) => set({ ...s, explanation: { ...s.explanation, text } })}
      />
    </Boks>
  );
}

/** Only what somebody chose in an earlier question comes up here: its answers, by the same ids. */
function Lante({
  q,
  languages,
  sources,
  editable,
  onChange,
  onClose,
}: SvarProps & { q: Choice; sources: Choice[]; editable: boolean; onClose: () => void }) {
  const src = sources.find((s) => s.id === q.choices_from);
  // «Ingen av desse» in the other question is no answer to ask more about.
  const taken = (s: Choice) =>
    s.options
      .filter((o) => !s.exclusive_options?.includes(o.id))
      .map((o) => {
        const mine = q.options.find((x) => x.id === o.id && q.choices_from === s.id);
        return mine ?? { id: o.id, texts: { text: { ...localized(languages), ...o.texts.text } } };
      });
  const take = (s: Choice) => {
    const rest = uten(q, 'exclusive_options', 'min_choices', 'findings') as Choice;
    onChange({ ...rest, choices_from: s.id, options: taken(s) });
  };
  const stale =
    src && canonical(taken(src).map((o) => o.id)) !== canonical(q.options.map((o) => o.id));
  return (
    <Boks
      title="Svar frå eit anna spørsmål"
      hint="Berre det som vart valt der, kjem opp her."
      remove="Bruk eigne svar"
      onRemove={
        editable
          ? () => {
              onClose();
              if (q.choices_from) onChange(without(q, 'choices_from'));
            }
          : undefined
      }
    >
      <label className="vk-felt">
        Hent svara frå
        <select
          className="input"
          value={q.choices_from ?? ''}
          disabled={!editable}
          onChange={(e) => {
            const s = sources.find((x) => x.id === e.target.value);
            if (s) take(s);
          }}
        >
          <option value="" disabled>
            Vel eit spørsmål med fleire val
          </option>
          {sources.map((s) => (
            <option key={s.id} value={s.id}>{`${s.id} ${shortName(s)}`}</option>
          ))}
        </select>
      </label>
      {stale && editable && (
        <p className="vk-problem">
          <Icon name="varsel" small />
          <span>
            Svara i {src.id} er endra sidan du henta dei.{' '}
            <button type="button" className="linkbtn" onClick={() => take(src)}>
              Hent på nytt
            </button>
          </span>
        </p>
      )}
    </Boks>
  );
}
