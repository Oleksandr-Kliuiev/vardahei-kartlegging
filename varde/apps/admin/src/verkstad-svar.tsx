// The answers of a question in the workshop (2.15): rows that look like the runner's options, the risk
// score as four buttons in zone colours, Enter for the next answer and pasting several lines at once. Since 2.44 an
// answer can be dragged, moved with Alt+↑/↓, and has a menu for what it does besides being chosen. Frozen questions
// keep their answers and scores; only the wording can change («Rett ordlyden»).
// A question of a conversation guide is answered by Vardahei's rating: its criteria stand here (3.1).
import { useEffect, useRef, useState } from 'react';
import type { DeadCondition } from '../../../packages/schema/src/template/dead-conditions.js';
import type { Question } from '../../../packages/schema/src/template/question.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import { Icon } from './icons.js';
import { Nedtrekk } from './nedtrekk.js';
import { ALT } from './tast.js';
import { moved, withoutOption, type Choice } from './verkstad-endre.js';
import { Kriteria } from './verkstad-kriteria.js';
import { localized, nextOptionId, type Lang } from './verkstad-model.js';
import { type Text } from './verkstad-stader.js';
import { Skala, Tekstsvar } from './verkstad-skala.js';
import { FREE, Tillegg } from './verkstad-tillegg.js';
import { expressionWords, sourcesFor } from './verkstad-vilkar.js';
import { Vilkar } from './verkstad-vilkar-felt.js';
import { uten } from './uten.js';

export interface SvarProps {
  version: string;
  content: TemplateContent;
  q: Question;
  lang: Lang;
  languages: readonly Lang[];
  /** Nothing can change (published, or a frozen question before «Rett ordlyden»). */
  locked: boolean;
  /** Texts can change, the answers themselves cannot (frozen, initials). */
  structureLocked: boolean;
  /** The risk score 0–3 is on, and this question can have one. */
  scored: boolean;
  dead?: readonly DeadCondition[];
  onChange: (q: Question) => void;
  /** Turns the risk points of the survey on; absent where the question cannot have any. */
  onScore?: (() => void) | undefined;
}

export function Svar(p: SvarProps & { interview?: boolean }) {
  const { q } = p;
  if (p.interview) return <Kriteria q={q} lang={p.lang} locked={p.locked} onChange={p.onChange} />;
  if (q.type === 'text') return <Tekstsvar {...p} q={q} />;
  return (
    <>
      {q.type === 'single' || q.type === 'multi' ? <Valg {...p} q={q} /> : <Skala {...p} q={q} />}
      <Tillegg {...p} q={q} />
    </>
  );
}

function Valg({
  version,
  content,
  q,
  lang,
  languages,
  locked,
  structureLocked,
  scored,
  dead = [],
  onChange,
}: SvarProps & { q: Choice }) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const [focus, setFocus] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [drop, setDrop] = useState<{ at: number; after: boolean } | null>(null);
  /** The answer whose condition is being written: nothing is written before a rule is whole. */
  const [asking, setAsking] = useState<string | null>(null);
  useEffect(() => {
    if (focus === null) return;
    inputs.current[focus]?.focus();
    setFocus(null);
  }, [focus, q.options]);
  const options = q.options;
  const set = (next: Choice['options']) => onChange({ ...q, options: next });
  const setText = (i: number, text: Text) =>
    set(options.map((o, n) => (n === i ? { ...o, texts: { text } } : o)));
  const add = (at: number, text = '') => {
    const id = nextOptionId(options.map((o) => o.id));
    const fresh = { id, texts: { text: { ...localized(languages), [lang]: text } } };
    set([...options.slice(0, at), fresh, ...options.slice(at)]);
    return at;
  };
  const remove = (i: number) => {
    if (options.length > 1) onChange(withoutOption(q, options[i]!.id));
  };
  const move = (i: number, to: number) => {
    if (to < 0 || to >= options.length || to === i) return;
    set(moved(options, i, to));
    setFocus(to);
  };
  const editable = !locked && !structureLocked;
  // Answers taken from another question are that question's: they are not added here.
  const own = !q.choices_from;
  const sources = sourcesFor(content, q);
  const end = () => {
    setDrag(null);
    setDrop(null);
  };
  return (
    <div className="vk-blokk">
      <div className="vk-svar-hovud" aria-hidden="true">
        <span>Svar</span>
        {scored && <span>Risiko 0–3</span>}
      </div>
      <ol className={`vk-svar${scored ? ' med-risiko' : ''}${editable ? '' : ' fast'}`}>
        {options.map((o, i) => {
          const value = o.texts.text[lang] ?? '';
          const name = o.texts.text.nn || `svar ${i + 1}`;
          const alone = q.exclusive_options?.includes(o.id) ?? false;
          const opens = q.free_text?.when?.includes(o.id) ?? false;
          const right = q.scenario?.correct_options.includes(o.id) ?? false;
          const lost = dead.filter((d) => d.part === o.id);
          const at = drop?.at === i ? (drop.after ? ' vk-slipp-etter' : ' vk-slipp-foer') : '';
          return (
            <li
              key={o.id}
              className={`vk-svarrad${drag === i ? ' vk-dreg' : ''}${at}`}
              onDragOver={(e) => {
                if (drag === null) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                const after = e.clientY > r.top + r.height / 2;
                if (drop?.at !== i || drop.after !== after) setDrop({ at: i, after });
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag !== null && drop) {
                  const to = drop.at + (drop.after ? 1 : 0);
                  set(moved(options, drag, to > drag ? to - 1 : to));
                }
                end();
              }}
            >
              <span
                className={editable && options.length > 1 ? 'vk-grep' : 'vk-grep tom-grep'}
                draggable={editable && options.length > 1}
                title={editable ? `Dra for å flytte, eller ${ALT}↑ og ${ALT}↓ i feltet` : undefined}
                aria-hidden="true"
                onDragStart={(e) => {
                  setDrag(i);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', o.id);
                }}
                onDragEnd={end}
              >
                {editable && options.length > 1 && <Icon name="grep" small />}
                <span className={q.type === 'multi' ? 'vk-glyf firkant' : 'vk-glyf'} />
              </span>
              <input
                ref={(el) => {
                  inputs.current[i] = el;
                }}
                className={lang !== 'nn' && o.texts.text.nn && !value ? 'input manglar' : 'input'}
                value={value}
                placeholder={lang === 'nn' ? `Svar ${i + 1}` : undefined}
                aria-label={`Svar ${i + 1}`}
                readOnly={locked}
                onChange={(e) => setText(i, { ...o.texts.text, [lang]: e.target.value })}
                onKeyDown={(e) => {
                  if (!editable) return;
                  if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
                    e.preventDefault();
                    move(i, i + (e.key === 'ArrowUp' ? -1 : 1));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const next = options[i + 1];
                    if (!own || (next && !(next.texts.text[lang] ?? '').trim())) setFocus(i + 1);
                    else setFocus(add(i + 1));
                  } else if (e.key === 'Backspace' && value === '' && options.length > 2) {
                    e.preventDefault();
                    remove(i);
                    setFocus(Math.max(0, i - 1));
                  }
                }}
                onPaste={(e) => {
                  if (!editable || !own) return;
                  const lines = e.clipboardData
                    .getData('text')
                    .split(/\r?\n/)
                    .map((l) => l.trim())
                    .filter(Boolean);
                  if (lines.length < 2) return;
                  e.preventDefault();
                  let next = options.map((x, n) =>
                    n === i ? { ...x, texts: { text: { ...x.texts.text, [lang]: lines[0]! } } } : x,
                  );
                  lines.slice(1).forEach((line, k) => {
                    const id = nextOptionId(next.map((x) => x.id));
                    next = [
                      ...next.slice(0, i + 1 + k),
                      { id, texts: { text: { ...localized(languages), [lang]: line } } },
                      ...next.slice(i + 1 + k),
                    ];
                  });
                  set(next);
                  setFocus(i + lines.length - 1);
                }}
              />
              {scored && (
                <Risiko
                  name={name}
                  score={o.score}
                  disabled={!editable}
                  onChange={(score) =>
                    set(
                      options.map((x, n) => {
                        if (n !== i) return x;
                        const rest = uten(x, 'score');
                        return score === undefined ? rest : { ...rest, score };
                      }),
                    )
                  }
                />
              )}
              {editable && (
                <Nedtrekk
                  label={`Meir om svar ${i + 1}`}
                  outside
                  className="iconbtn vk-svar-meir"
                  knapp={<Icon name="meir" small />}
                >
                  {(close) => {
                    const item = (
                      text: string,
                      run: () => void,
                      opts: { on?: boolean; disabled?: boolean } = {},
                    ) => (
                      <button
                        type="button"
                        className="btn"
                        disabled={opts.disabled}
                        aria-pressed={opts.on}
                        onClick={() => {
                          run();
                          close();
                        }}
                      >
                        {opts.on !== undefined && (
                          <span className="vk-hake" aria-hidden="true">
                            {opts.on && <Icon name="hake" small />}
                          </span>
                        )}
                        {text}
                      </button>
                    );
                    return (
                      <>
                        {item('Flytt opp', () => move(i, i - 1), { disabled: i === 0 })}
                        {item('Flytt ned', () => move(i, i + 1), {
                          disabled: i === options.length - 1,
                        })}
                        {q.type === 'multi' &&
                          item(
                            'Kan ikkje veljast saman med andre',
                            () => {
                              const now = q.exclusive_options ?? [];
                              const next = alone ? now.filter((x) => x !== o.id) : [...now, o.id];
                              const rest = uten(q, 'exclusive_options');
                              onChange(next.length ? { ...rest, exclusive_options: next } : rest);
                            },
                            { on: alone },
                          )}
                        {item(
                          'Opnar eit tekstfelt',
                          () => {
                            const free = q.free_text;
                            const now = free?.when ?? [];
                            const next = opens ? now.filter((x) => x !== o.id) : [...now, o.id];
                            const rest = uten(q, 'free_text');
                            onChange(
                              next.length
                                ? {
                                    ...rest,
                                    free_text: {
                                      texts: free?.texts ?? FREE(languages),
                                      when: next,
                                    },
                                  }
                                : rest,
                            );
                          },
                          { on: opens },
                        )}
                        {(sources.length > 0 || o.visible_if !== undefined) &&
                          item(
                            'Blir berre vist når …',
                            () => setAsking(asking === o.id ? null : o.id),
                            { on: o.visible_if !== undefined },
                          )}
                      </>
                    );
                  }}
                </Nedtrekk>
              )}
              {editable && (
                <button
                  type="button"
                  className="iconbtn vk-svar-x"
                  aria-label={`Fjern svar ${i + 1}`}
                  title="Fjern svaret"
                  disabled={options.length <= 1}
                  onClick={() => remove(i)}
                >
                  <Icon name="lukk" small />
                </button>
              )}
              {lang !== 'nn' && o.texts.text.nn && (
                <p className="vk-svar-merke">
                  <span>Nynorsk: {o.texts.text.nn}</span>
                </p>
              )}
              {(alone || opens || right || o.visible_if !== undefined) && (
                <p className="vk-svar-merke">
                  {alone && <span>Ikkje saman med andre</span>}
                  {opens && <span>Opnar tekstfeltet</span>}
                  {right && <span>Rett svar</span>}
                  {o.visible_if !== undefined && asking !== o.id && (
                    <span>{expressionWords(content, o.visible_if)}</span>
                  )}
                </p>
              )}
              {asking === o.id && editable && (
                <div className="vk-svar-vilkar">
                  <Vilkar
                    content={content}
                    sources={sources}
                    value={o.visible_if}
                    version={version}
                    at={`${q.id}/${o.id}`}
                    locked={false}
                    label={`Når blir «${name}» vist?`}
                    what="svaret"
                    never="Ingen får sjå svaret. Det blir verande i skjemaet."
                    dead={lost}
                    onChange={(visible) =>
                      set(
                        options.map((x) => {
                          if (x.id !== o.id) return x;
                          const rest = uten(x, 'visible_if');
                          return visible === undefined ? rest : { ...rest, visible_if: visible };
                        }),
                      )
                    }
                  />
                  <button type="button" className="btn sm" onClick={() => setAsking(null)}>
                    Ferdig
                  </button>
                </div>
              )}
              {asking !== o.id && lost.length > 0 && (
                <p className="vk-problem vk-svar-merke">
                  <Icon name="varsel" small />
                  Vilkåret til svaret kan aldri stemme. Opne «Blir berre vist når …» i menyen.
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {editable && own && (
        <div className="vk-svar-fot">
          <button type="button" className="vk-lenkje" onClick={() => setFocus(add(options.length))}>
            <Icon name="pluss" small />
            Legg til svar
          </button>
          <small>Enter gir nytt svar. Lim inn fleire linjer for fleire svar.</small>
        </div>
      )}
      {structureLocked && !locked && (
        <small className="vk-hint">
          Svara og risikoscoren i faste spørsmål ligg fast. Du kan rette ordlyden.
        </small>
      )}
      {scored && editable && (
        <small className="vk-hint">
          0 er trygt (grøn), 3 er stor risiko (raud). Poenga blir til ei samla vurdering av kunden
          (sona) i resultatet. Trykk på same tal igjen for å fjerne det.
        </small>
      )}
      {q.type === 'multi' && (editable || q.min_choices || q.max_choices) && (
        <div className="vk-to vk-talval">
          {(['min_choices', 'max_choices'] as const).map((k) => (
            <label key={k} className="vk-felt">
              {k === 'min_choices' ? 'Minst tal val' : 'Høgst tal val'}
              <input
                className="input"
                type="number"
                min={1}
                max={options.length}
                value={q[k] ?? ''}
                placeholder={k === 'min_choices' ? '1' : 'Alle'}
                readOnly={!editable}
                onChange={(e) => {
                  const rest = uten(q, k);
                  const n = Math.max(1, Math.round(Number(e.target.value)) || 1);
                  onChange(e.target.value ? { ...rest, [k]: n } : rest);
                }}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function Risiko({
  name,
  score,
  disabled,
  onChange,
}: {
  name: string;
  score: number | undefined;
  disabled: boolean;
  onChange: (score: number | undefined) => void;
}) {
  return (
    <div className="vk-risiko" role="group" aria-label={`Risiko for ${name}`}>
      {[0, 1, 2, 3].map((v) => (
        <button
          key={v}
          type="button"
          data-v={v}
          aria-pressed={score === v}
          disabled={disabled}
          onClick={() => onChange(score === v ? undefined : v)}
        >
          {v}
        </button>
      ))}
    </div>
  );
}
