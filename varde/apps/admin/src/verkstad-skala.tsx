// The answer field of a text question, and the numbers and rows of a scale or an NPS question (2.15; rows can be
// moved, and the field says more of itself, since 2.44).
import type { Question } from '../../../packages/schema/src/template/question.js';
import { Icon } from './icons.js';
import { ALT } from './tast.js';
import { TekstFelt } from './verkstad-felt.js';
import { moved, withinScale } from './verkstad-endre.js';
import { localized, nextOptionId } from './verkstad-model.js';
import type { SvarProps } from './verkstad-svar.js';
import { Seg } from './widgets.js';
import { uten } from './uten.js';

type TextQ = Extract<Question, { type: 'text' }>;
type Scaled = Extract<Question, { type: 'scale' | 'nps' }>;
/** More steps than this do not fit side by side on a phone. */
const STEPS = 11;

export function Tekstsvar({
  q,
  lang,
  locked,
  structureLocked,
  onChange,
}: SvarProps & { q: TextQ }) {
  const fixed = locked || structureLocked;
  const number = (key: 'max_length' | 'min_length', label: string, placeholder: string) => (
    <label className="vk-felt">
      {label}
      <input
        className="input"
        type="number"
        min={1}
        value={q[key] ?? ''}
        placeholder={placeholder}
        readOnly={fixed}
        onChange={(e) => {
          const rest = uten(q, key);
          const n = Math.max(1, Math.round(Number(e.target.value)) || 1);
          onChange(e.target.value ? { ...rest, [key]: n } : rest);
        }}
      />
    </label>
  );
  return (
    <div className="vk-blokk">
      <div className="vk-etikett">Svarfelt</div>
      {fixed ? (
        <p>{q.single_line ? 'Éi linje' : 'Fleire linjer'}</p>
      ) : (
        <Seg
          label="Svarfelt"
          value={q.single_line ? 'ei' : 'fleire'}
          options={[
            ['ei', 'Éi linje'],
            ['fleire', 'Fleire linjer'],
          ]}
          onChange={(v) => {
            const rest = uten(q, 'single_line');
            onChange(v === 'ei' ? { ...rest, single_line: true } : rest);
          }}
        />
      )}
      <div className="vk-to">
        {number('max_length', 'Høgst teikn', q.single_line ? '80' : '1500')}
        {q.required && number('min_length', 'Minst teikn', '2')}
      </div>
      <TekstFelt
        label="Døme i feltet"
        text={q.texts.placeholder}
        lang={lang}
        readOnly={locked}
        onChange={(placeholder) => onChange({ ...q, texts: { ...q.texts, placeholder } })}
      />
      <small className="vk-hint">
        {q.identifier
          ? 'Initialane blir lagra som ID for personen: éi linje, høgst 8 teikn, i fellesdelen.'
          : 'Står grått i feltet til nokon byrjar å skrive.'}
      </small>
    </div>
  );
}

export function Skala({
  q,
  lang,
  languages,
  locked,
  structureLocked,
  onChange,
}: SvarProps & { q: Scaled }) {
  const editable = !locked && !structureLocked;
  const scale = q.scale;
  const steps = scale.max - scale.min + 1;
  return (
    <div className="vk-blokk">
      <div className="vk-etikett">
        {q.type === 'nps' ? 'Skala 0–10 (NPS)' : `Skala ${scale.min}–${scale.max}`}
      </div>
      <div className="vk-to">
        <TekstFelt
          label={`Tekst ved ${scale.min}`}
          text={scale.low}
          lang={lang}
          readOnly={locked}
          onChange={(low) => onChange({ ...q, scale: { ...scale, low } } as Question)}
        />
        <TekstFelt
          label={`Tekst ved ${scale.max}`}
          text={scale.high}
          lang={lang}
          readOnly={locked}
          onChange={(high) => onChange({ ...q, scale: { ...scale, high } } as Question)}
        />
      </div>
      {q.type === 'scale' && (
        <>
          <div className="vk-to">
            {(['min', 'max'] as const).map((k) => (
              <label key={k} className="vk-felt">
                {k === 'min' ? 'Lågaste tal' : 'Høgaste tal'}
                <input
                  className="input"
                  type="number"
                  value={scale[k]}
                  readOnly={!editable}
                  onChange={(e) =>
                    onChange(
                      withinScale({
                        ...q,
                        scale: { ...scale, [k]: Math.round(Number(e.target.value)) || 0 },
                      }),
                    )
                  }
                />
              </label>
            ))}
          </div>
          {steps > STEPS && (
            <p className="vk-problem">
              <Icon name="varsel" small />
              {steps} steg får ikkje plass på ein telefon. Bruk høgst {STEPS}, til dømes 0–10.
            </p>
          )}
          <Rader
            q={q}
            lang={lang}
            languages={languages}
            locked={locked}
            editable={editable}
            onChange={onChange}
          />
        </>
      )}
    </div>
  );
}

function Rader({
  q,
  lang,
  languages,
  locked,
  editable,
  onChange,
}: Pick<SvarProps, 'lang' | 'languages' | 'locked' | 'onChange'> & {
  q: Extract<Question, { type: 'scale' }>;
  editable: boolean;
}) {
  const move = (i: number, to: number) =>
    to >= 0 && to < q.rows.length && onChange({ ...q, rows: moved(q.rows, i, to) });
  return (
    <>
      <div className="vk-etikett">Rader</div>
      {q.rows.map((r, i) => (
        <div
          key={r.id}
          className="vk-rad-tekst vk-skalarad"
          onKeyDown={(e) => {
            if (!editable || !e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
            e.preventDefault();
            move(i, i + (e.key === 'ArrowUp' ? -1 : 1));
          }}
        >
          <TekstFelt
            label={`Rad ${i + 1}`}
            text={r.texts.text}
            lang={lang}
            readOnly={locked}
            placeholder={q.rows.length === 1 ? 'Kan stå tom når skalaen har éi rad' : undefined}
            onChange={(text) =>
              onChange({
                ...q,
                rows: q.rows.map((x, n) => (n === i ? { ...x, texts: { text } } : x)),
              })
            }
          />
          {editable && q.rows.length > 1 && (
            <span className="vk-rad-knappar">
              <button
                type="button"
                className="iconbtn"
                aria-label={`Flytt rad ${i + 1} opp`}
                title={`Flytt opp (${ALT}↑)`}
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
              >
                <Icon name="oppover" small />
              </button>
              <button
                type="button"
                className="iconbtn"
                aria-label={`Flytt rad ${i + 1} ned`}
                title={`Flytt ned (${ALT}↓)`}
                disabled={i === q.rows.length - 1}
                onClick={() => move(i, i + 1)}
              >
                <Icon name="nedover" small />
              </button>
              <button
                type="button"
                className="iconbtn"
                aria-label={`Fjern rad ${i + 1}`}
                title="Fjern rada"
                onClick={() =>
                  onChange(withinScale({ ...q, rows: q.rows.filter((_, n) => n !== i) }))
                }
              >
                <Icon name="lukk" small />
              </button>
            </span>
          )}
        </div>
      ))}
      {editable && (
        <button
          type="button"
          className="vk-lenkje"
          onClick={() =>
            onChange({
              ...q,
              rows: [
                ...q.rows,
                {
                  id: nextOptionId(
                    q.rows.map((r) => r.id),
                    'r',
                  ),
                  texts: { text: localized(languages) },
                },
              ],
            })
          }
        >
          <Icon name="pluss" small />
          Legg til rad
        </button>
      )}
    </>
  );
}
