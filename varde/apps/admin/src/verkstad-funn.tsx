// «Funn i resultatet og rapporten» (2.44): when enough people answer in a certain way, the survey says what that means
// to Vardahei and to the client. Written here, at the question; made into a rule when the version is published, and
// from then on it stands in the results, among the client's findings and in the report like any other.
import type { Question, QuestionFinding } from '../../../packages/schema/src/template/question.js';
import { Icon } from './icons.js';
import { AREAS, areaName } from './rapport-models.js';
import { TekstFelt } from './verkstad-felt.js';
import { localized, type Lang } from './verkstad-model.js';
import { type Text } from './verkstad-stader.js';
import { Boks, showNew } from './verkstad-tillegg.js';
import { Seg } from './widgets.js';
import { uten } from './uten.js';

/** Can answers to this question become a finding? They are counted for the whole client, never for leaders alone. */
export const canFind = (q: Question) =>
  q.part === 'common' && q.type !== 'text' && !q.identifier && !q.role;

const answersOf = (q: Question): { id: string; label: string }[] =>
  q.type === 'single' || q.type === 'multi'
    ? q.options.map((o, i) => ({ id: o.id, label: o.texts.text.nn || `Svar ${i + 1}` }))
    : q.type === 'scale' || q.type === 'nps'
      ? Array.from({ length: Math.max(0, Math.min(50, q.scale.max - q.scale.min + 1)) }, (_, n) => {
          const v = String(n + q.scale.min);
          return { id: v, label: v };
        })
      : [];

/** A new finding: the shares the ready surveys use, and the answers with high risk when the question has points. */
export function newFinding(q: Question, languages: readonly string[]): QuestionFinding {
  const taken = (q.findings ?? []).map((f) => Number(f.id.slice(1)));
  return {
    id: `f${Math.max(0, ...taken) + 1}`,
    answers: 'options' in q ? q.options.filter((o) => (o.score ?? 0) >= 2).map((o) => o.id) : [],
    medium: 0.15,
    high: 0.3,
    min_count: 2,
    severity: 'risk',
    texts: { text: localized(languages), action: localized(languages) },
  };
}

export function Funn({
  q,
  lang,
  languages,
  readOnly,
  onChange,
}: {
  q: Question;
  lang: Lang;
  languages: readonly Lang[];
  readOnly: boolean;
  onChange: (q: Question) => void;
}) {
  const findings = q.findings ?? [];
  if (!canFind(q) || (readOnly && !findings.length)) return null;
  const set = (next: QuestionFinding[]) => {
    const rest = uten(q, 'findings');
    onChange(next.length ? { ...rest, findings: next } : rest);
  };
  const add = () => set([...findings, newFinding(q, languages)]);
  return (
    <div className="vk-blokk vk-funn">
      {findings.map((f, i) => (
        <EittFunn
          key={f.id}
          q={q}
          f={f}
          name={findings.length > 1 ? `Funn ${i + 1}` : 'Funn'}
          lang={lang}
          readOnly={readOnly}
          onChange={(next) => set(findings.map((x, n) => (n === i ? next : x)))}
          onRemove={() => set(findings.filter((_, n) => n !== i))}
        />
      ))}
      {!readOnly && (
        <div className="vk-funn-ny">
          <button
            type="button"
            className="vk-lenkje"
            onClick={(e) => {
              add();
              showNew(e.currentTarget);
            }}
          >
            <Icon name="lyspare" small />
            {findings.length ? 'Eitt funn til' : 'Lag funn av svara'}
          </button>
          {!findings.length && (
            <small className="vk-hint">
              Når mange nok svarar slik du vel, blir det eit punkt i resultatet og i rapporten til
              kunden.
            </small>
          )}
        </div>
      )}
    </div>
  );
}

const percent = (share: number) => Math.round(share * 100);

function EittFunn({
  q,
  f,
  name,
  lang,
  readOnly,
  onChange,
  onRemove,
}: {
  q: Question;
  f: QuestionFinding;
  name: string;
  lang: Lang;
  readOnly: boolean;
  onChange: (f: QuestionFinding) => void;
  onRemove: () => void;
}) {
  const answers = answersOf(q);
  const share = (key: 'medium' | 'high', label: string) => (
    <label className="vk-felt vk-prosent">
      {label}
      <span>
        <input
          className="input"
          type="number"
          min={1}
          max={100}
          value={percent(f[key])}
          readOnly={readOnly}
          onChange={(e) => {
            const n = Math.max(0, Math.min(100, Math.round(Number(e.target.value)) || 0)) / 100;
            // «Alvorleg» never starts below the finding itself.
            onChange(
              key === 'medium'
                ? { ...f, medium: n, high: Math.max(n, f.high) }
                : { ...f, high: n, medium: Math.min(n, f.medium) },
            );
          }}
        />
        %
      </span>
    </label>
  );
  const read = (t: Text | undefined) => t?.[lang]?.trim() || t?.nn.trim() || '';
  const texts = (next: Partial<QuestionFinding['texts']>) =>
    onChange({ ...f, texts: { ...f.texts, ...next } });
  return (
    <Boks title={name} remove="Slett funnet" onRemove={readOnly ? undefined : onRemove}>
      <div className="vk-felt">
        <span id={`vk-funn-${q.id}-${f.id}`}>Desse svara tel</span>
        <div className="vk-fleire" role="group" aria-labelledby={`vk-funn-${q.id}-${f.id}`}>
          {answers.map((a) => (
            <label key={a.id} className="vk-sjekk">
              <input
                type="checkbox"
                disabled={readOnly}
                checked={f.answers.includes(a.id)}
                onChange={(e) =>
                  onChange({
                    ...f,
                    answers: answers
                      .map((x) => x.id)
                      .filter((id) => (id === a.id ? e.target.checked : f.answers.includes(id))),
                  })
                }
              />
              {a.label}
            </label>
          ))}
        </div>
      </div>
      {q.type === 'scale' && q.rows.length > 1 && (
        <label className="vk-felt">
          I rada
          <select
            className="input"
            value={f.row ?? q.rows[0]!.id}
            disabled={readOnly}
            onChange={(e) => onChange({ ...f, row: e.target.value })}
          >
            {q.rows.map((r, i) => (
              <option key={r.id} value={r.id}>
                {r.texts.text.nn || `Rad ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="vk-tre">
        {share('medium', 'Funn frå')}
        {share('high', 'Alvorleg frå')}
        <label className="vk-felt vk-prosent">
          Og minst
          <span>
            <input
              className="input"
              type="number"
              min={1}
              value={f.min_count}
              readOnly={readOnly}
              onChange={(e) =>
                onChange({ ...f, min_count: Math.max(1, Math.round(Number(e.target.value)) || 1) })
              }
            />
            svar
          </span>
        </label>
      </div>
      <TekstFelt
        label="Funnet, slik det held fram etter talet"
        text={f.texts.text}
        lang={lang}
        readOnly={readOnly}
        placeholder={
          lang === 'nn' ? 'Til dømes: veit ikkje kven dei skal ringe når noko skjer' : undefined
        }
        onChange={(text) => texts({ text })}
      />
      <TekstFelt
        label="Det vi rår til"
        text={f.texts.action}
        lang={lang}
        readOnly={readOnly}
        onChange={(action) => texts({ action })}
      />
      <TekstFelt
        label="Kva det betyr for kunden (valfritt)"
        text={f.texts.why}
        lang={lang}
        multiline
        readOnly={readOnly}
        onChange={(why) => {
          if (Object.values(why).some((v) => v?.trim())) return texts({ why });
          const rest = uten(f.texts, 'why');
          onChange({ ...f, texts: rest });
        }}
      />
      <div className="vk-to">
        <div className="vk-felt">
          <span>Slag</span>
          {readOnly ? (
            <span>{f.severity === 'risk' ? 'Ein risiko' : 'Ei moglegheit'}</span>
          ) : (
            <Seg
              label="Slag funn"
              value={f.severity}
              options={[
                ['risk', 'Ein risiko'],
                ['opportunity', 'Ei moglegheit'],
              ]}
              onChange={(severity) => onChange({ ...f, severity })}
            />
          )}
        </div>
        <label className="vk-felt">
          Område i rapporten
          <select
            className="input"
            value={f.area ?? ''}
            disabled={readOnly}
            onChange={(e) => {
              const rest = uten(f, 'area');
              onChange(e.target.value ? { ...rest, area: e.target.value } : rest);
            }}
          >
            <option value="">Automatisk, ut frå teksten</option>
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {areaName(a)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="vk-funn-prove" aria-label="Slik les kunden det">
        <h4>Slik les kunden det</h4>
        <p>
          <b>
            3 {lang === 'en' ? 'of' : 'av'} 12 {read(f.texts.text) || '…'}
          </b>
        </p>
        {read(f.texts.why) && <p>{read(f.texts.why)}</p>}
        <p>
          <span>{lang === 'en' ? 'We suggest' : 'Vi rår til'}:</span> {read(f.texts.action) || '…'}
        </p>
      </section>
    </Boks>
  );
}
