// «Når blir spørsmålet vist?» (2.15, for answers and advice too since 2.44): rules as a sentence — question,
// comparison, answer — joined by «alle må gjelde» or «eitt er nok», with groups for the mix of the two. Rules being
// filled in live here; the content gets complete rules only. A condition the rules cannot express stands as it is,
// shown in words, until somebody writes it anew.
import { useRef, useState } from 'react';
import type { DeadCondition } from '../../../packages/schema/src/template/dead-conditions.js';
import type { Expression } from '../../../packages/schema/src/template/expression.js';
import type { Question } from '../../../packages/schema/src/template/question.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import { Icon } from './icons.js';
import { Seg } from './widgets.js';
import { keepHalf, readHalf, type Stad } from './verkstad-halve.js';
import { canonical } from './verkstad-model.js';
import {
  ALWAYS,
  NEVER,
  OPS,
  RARE,
  anyComplete,
  asks,
  conditionWords,
  expressionWords,
  fixed,
  freshRule,
  halfOf,
  isGroup,
  readCondition,
  shortName,
  sourcesFor,
  withOp,
  writeCondition,
  type Condition,
  type Group,
  type Op,
  type Rule,
} from './verkstad-vilkar.js';

const EMPTY: Condition = { logic: 'og', rules: [] };
type When = 'alltid' | 'nar' | 'aldri';

export function VilkarFelt({
  content,
  q,
  version,
  locked,
  dead = [],
  onChange,
}: {
  content: TemplateContent;
  q: Question;
  version: string;
  locked: boolean;
  dead?: readonly DeadCondition[];
  onChange: (visible: Expression | undefined) => void;
}) {
  return (
    <Vilkar
      content={content}
      sources={sourcesFor(content, q)}
      value={q.visible_if}
      version={version}
      at={q.id}
      locked={locked}
      label="Når blir spørsmålet vist?"
      never="Ingen får spørsmålet. Det blir verande i skjemaet, så du kan ta det fram att."
      dead={dead.filter((d) => d.owner === q.id && d.part === undefined)}
      onChange={onChange}
    />
  );
}

/** What a dead condition means, in words. */
export const deadWords = (d: DeadCondition, what: string): string =>
  d.why === 'later'
    ? `Vilkåret spør etter ${d.reads}, som kjem etter dette. Då blir ${what} aldri vist.`
    : `Vilkåret spør etter eit svar som ikkje finst lenger i ${d.reads}.`;

export function Vilkar({
  content,
  sources,
  value,
  version,
  at,
  locked,
  label,
  what = 'spørsmålet',
  never,
  always = 'Alltid',
  dead = [],
  onChange,
}: {
  content: TemplateContent;
  /** The questions that can be asked about: they come before. */
  sources: readonly Question[];
  value: Expression | undefined;
  /** The draft and the place in it: what is begun waits there until it is finished (verkstad-halve.ts). */
  version: string;
  at: Stad;
  locked: boolean;
  label: string;
  what?: string;
  /** What «Aldri» means here; not a choice when absent. */
  never?: string;
  /** What «no condition» is called here. */
  always?: string;
  dead?: readonly DeadCondition[];
  onChange: (value: Expression | undefined) => void;
}) {
  const still = fixed(value);
  const read = readCondition(value);
  const box = useRef<HTMLDivElement>(null);
  const start = (): Condition =>
    readHalf(version, at, value) ?? (read && read !== 'avansert' ? read : EMPTY);
  const [draft, setDraft] = useState<Condition>(start);
  // The condition as this editor last wrote it: anything else came from outside (undo, «Teknisk», a
  // restored draft) and replaces the rules being filled in.
  const now = canonical(value ?? null);
  const [synced, setSynced] = useState(now);
  if (now !== synced) {
    setSynced(now);
    setDraft(start());
  }
  const kindOf = (id: string) => content.questions.find((x) => x.id === id)?.type;
  const write = (next: Expression | undefined) => {
    const w = canonical(next ?? null);
    if (w === now) return;
    setSynced(w);
    onChange(next);
  };
  const update = (next: Condition) => {
    setDraft(next);
    // Nothing asked yet is «always»; advice always has a condition, so that one is written out.
    const written = writeCondition(next, kindOf) ?? (never === undefined ? ALWAYS : undefined);
    write(written);
    keepHalf(version, at, written, halfOf(next) ? next : null);
  };
  const last = sources.at(-1);
  const rules = draft.rules;
  const when: When =
    read === 'avansert' || rules.length ? 'nar' : still === 'aldri' ? 'aldri' : 'alltid';
  const choose = (to: When) => {
    if (to === when) return;
    if (to === 'nar') {
      update({ logic: 'og', rules: [freshRule(last)] });
      // The rules open under the choice: bring them into sight.
      requestAnimationFrame(() => box.current?.scrollIntoView?.({ block: 'nearest' }));
      return;
    }
    setDraft(EMPTY);
    keepHalf(version, at, value, null);
    write(to === 'aldri' ? NEVER : never === undefined ? ALWAYS : undefined);
  };
  const setAt = (i: number, r: Rule | Group | null) =>
    update({
      ...draft,
      rules: rules.flatMap((x, n) => (n !== i ? [x] : r === null ? [] : [r])),
    });
  return (
    <div className="vk-blokk" ref={box}>
      <div className="vk-etikett">{label}</div>
      {locked ? (
        <p>{when === 'alltid' ? `${always}.` : expressionWords(content, value!)}</p>
      ) : (
        <Seg
          label={label}
          value={when}
          options={[
            ['alltid', always],
            ...(sources.length || when === 'nar' ? ([['nar', 'Når …']] as const) : []),
            ...(never !== undefined ? ([['aldri', 'Aldri']] as const) : []),
          ]}
          onChange={choose}
        />
      )}
      {when === 'aldri' && never && <small className="vk-hint">{never}</small>}
      {!locked && when !== 'nar' && !sources.length && (
        <small className="vk-hint">Eit vilkår kan spørje etter svar som kjem før dette.</small>
      )}
      {!locked && read === 'avansert' && (
        <div className="vk-vilkar">
          <Setning text={expressionWords(content, value!)} />
          <div className="vk-vilkar-fot">
            <button
              type="button"
              className="vk-lenkje"
              onClick={() => update({ logic: 'og', rules: [freshRule(last)] })}
            >
              <Icon name="blyant" small />
              Skriv vilkåret på nytt
            </button>
          </div>
        </div>
      )}
      {!locked && read !== 'avansert' && rules.length > 0 && (
        <div className="vk-vilkar">
          <Setning
            text={
              anyComplete(draft)
                ? conditionWords(content, draft)
                : `Vel spørsmål og svar. Til då gjeld «${always}».`
            }
          />
          {anyComplete(draft) && halfOf(draft) && (
            <p className="vk-problem">
              <Icon name="varsel" small />
              Eitt av vilkåra er ikkje ferdig, og gjeld ikkje enno.
            </p>
          )}
          {rules.map((r, i) => {
            const word = i === 0 ? 'Når' : draft.logic === 'og' ? 'og' : 'eller';
            return isGroup(r) ? (
              <Gruppe
                key={i}
                group={r}
                n={i + 1}
                word={word}
                sources={sources}
                onChange={(g) => setAt(i, g)}
              />
            ) : (
              <Regel
                key={i}
                rule={r}
                n={`${i + 1}`}
                word={word}
                sources={sources}
                onChange={(next) => setAt(i, next)}
              />
            );
          })}
          <div className="vk-vilkar-fot">
            <button
              type="button"
              className="vk-lenkje"
              onClick={() => update({ ...draft, rules: [...rules, freshRule(last)] })}
            >
              <Icon name="pluss" small />
              Eitt vilkår til
            </button>
            <button
              type="button"
              className="vk-lenkje"
              title="Fleire vilkår som høyrer saman, til dømes: A, og anten B eller C"
              onClick={() =>
                update({
                  ...draft,
                  rules: [
                    ...rules,
                    {
                      logic: draft.logic === 'og' ? 'eller' : 'og',
                      rules: [freshRule(last), freshRule(last)],
                    },
                  ],
                })
              }
            >
              <Icon name="pluss" small />
              Ei gruppe
            </button>
            {rules.length > 1 && (
              <Seg
                label="Korleis vilkåra heng saman"
                value={draft.logic}
                options={[
                  ['og', 'Alle må gjelde'],
                  ['eller', 'Eitt er nok'],
                ]}
                onChange={(logic) => update({ ...draft, logic })}
              />
            )}
          </div>
        </div>
      )}
      {dead.map((d, i) => (
        <p key={i} className="vk-problem">
          <Icon name="varsel" small />
          {deadWords(d, what)}
        </p>
      ))}
    </div>
  );
}

function Setning({ text }: { text: string }) {
  return (
    <p className="vk-setning">
      <Icon name="greiner" small />
      <span>{text}</span>
    </p>
  );
}

function Gruppe({
  group,
  n,
  word,
  sources,
  onChange,
}: {
  group: Group;
  n: number;
  word: string;
  sources: readonly Question[];
  onChange: (g: Group | null) => void;
}) {
  const set = (rules: Rule[]) => onChange(rules.length ? { ...group, rules } : null);
  return (
    <fieldset className="vk-gruppe">
      <legend>
        {word} {group.logic === 'og' ? 'alle desse gjeld' : 'eitt av desse gjeld'}
      </legend>
      {group.rules.map((r, i) => (
        <Regel
          key={i}
          rule={r}
          n={`${n}.${i + 1}`}
          word={i === 0 ? '' : group.logic === 'og' ? 'og' : 'eller'}
          sources={sources}
          onChange={(next) =>
            set(group.rules.flatMap((x, k) => (k !== i ? [x] : next === null ? [] : [next])))
          }
        />
      ))}
      <div className="vk-vilkar-fot">
        <button
          type="button"
          className="vk-lenkje"
          onClick={() => set([...group.rules, freshRule(sources.at(-1))])}
        >
          <Icon name="pluss" small />
          Eitt til i gruppa
        </button>
        <button
          type="button"
          className="vk-lenkje dempa"
          onClick={() => onChange({ ...group, logic: group.logic === 'og' ? 'eller' : 'og' })}
        >
          {group.logic === 'og' ? 'Byt til «eitt er nok»' : 'Byt til «alle må gjelde»'}
        </button>
      </div>
    </fieldset>
  );
}

function Regel({
  rule: r,
  n,
  word,
  sources,
  onChange,
}: {
  rule: Rule;
  /** «2», or «2.1» in a group: what tells the fields apart for a screen reader. */
  n: string;
  word: string;
  sources: readonly Question[];
  onChange: (r: Rule | null) => void;
}) {
  const src = sources.find((s) => s.id === r.q);
  const options = src && (src.type === 'single' || src.type === 'multi') ? src.options : [];
  const rows = src?.type === 'scale' && src.rows.length > 1 ? src.rows : [];
  const asked = asks(r.op);
  const ops = src ? OPS[src.type] : OPS.single;
  const rare = RARE[r.op];
  // Outside the range nobody has answered; a count is of the answers there are.
  const [min, max] =
    src?.type === 'scale' || src?.type === 'nps'
      ? [src.scale.min, src.scale.max]
      : [0, Math.max(1, options.length)];
  return (
    <div className={`vk-regel${rows.length ? ' med-rad' : ''}`}>
      <span className="vk-regel-ord">{word}</span>
      <select
        className="input vk-regel-q"
        aria-label={`Spørsmål i vilkår ${n}`}
        value={src ? r.q : ''}
        onChange={(e) => onChange(freshRule(sources.find((s) => s.id === e.target.value)))}
      >
        <option value="">Vel spørsmål</option>
        {sources.map((s) => (
          <option key={s.id} value={s.id}>
            {`${s.id} ${shortName(s)}`}
          </option>
        ))}
      </select>
      {rows.length > 0 && (
        <select
          className="input vk-regel-rad"
          aria-label={`Rad i vilkår ${n}`}
          value={r.row ?? ''}
          onChange={(e) => onChange({ ...r, row: e.target.value })}
        >
          {rows.map((x, i) => (
            <option key={x.id} value={x.id}>
              {x.texts.text.nn || `Rad ${i + 1}`}
            </option>
          ))}
        </select>
      )}
      <select
        className="input vk-regel-op"
        aria-label={`Samanlikning i vilkår ${n}`}
        value={r.op}
        disabled={!src}
        onChange={(e) => onChange(withOp(r, e.target.value as Op, src))}
      >
        {ops.map(([op, label]) => (
          <option key={op} value={op}>
            {label}
          </option>
        ))}
        {rare && <option value={r.op}>{rare}</option>}
      </select>
      {asked === 'fleire' ? (
        <fieldset className="vk-fleire">
          <legend className="sr-only">Svar i vilkår {n}</legend>
          {options.map((o, i) => (
            <label key={o.id} className="vk-sjekk">
              <input
                type="checkbox"
                checked={r.v.includes(o.id)}
                onChange={(e) =>
                  onChange({
                    ...r,
                    v: e.target.checked ? [...r.v, o.id] : r.v.filter((v) => v !== o.id),
                  })
                }
              />
              {o.texts.text.nn || `Svar ${i + 1}`}
            </label>
          ))}
        </fieldset>
      ) : asked === 'eitt' ? (
        <select
          className="input vk-regel-v"
          aria-label={`Svar i vilkår ${n}`}
          value={options.some((o) => o.id === r.v[0]) ? r.v[0] : ''}
          disabled={!src}
          onChange={(e) => onChange({ ...r, v: e.target.value ? [e.target.value] : [] })}
        >
          <option value="">Vel svar</option>
          {options.map((o, i) => (
            <option key={o.id} value={o.id}>
              {o.texts.text.nn || `Svar ${i + 1}`}
            </option>
          ))}
        </select>
      ) : asked === 'tal' ? (
        <input
          className="input vk-regel-v"
          type="number"
          aria-label={`Tal i vilkår ${n}`}
          min={min}
          max={max}
          placeholder={`${min}–${max}`}
          value={r.v[0] ?? ''}
          onChange={(e) => onChange({ ...r, v: e.target.value === '' ? [] : [e.target.value] })}
        />
      ) : (
        <span className="vk-regel-v" />
      )}
      <button
        type="button"
        className="iconbtn vk-regel-x"
        aria-label={`Fjern vilkår ${n}`}
        title="Fjern vilkåret"
        onClick={() => onChange(null)}
      >
        <Icon name="lukk" small />
      </button>
    </div>
  );
}
