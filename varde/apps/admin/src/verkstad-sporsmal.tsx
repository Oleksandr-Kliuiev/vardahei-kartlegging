// One question in the workshop (2.15): the text as the respondent reads it, the answers, who gets it,
// when it is shown, and the technical details last. Frozen questions (F1–F22) are locked until
// «Rett ordlyden»; a changed wording then asks whether it is spelling or a new meaning.
import type { ReactNode } from 'react';
import type { DeadCondition } from '../../../packages/schema/src/template/dead-conditions.js';
import type { Question } from '../../../packages/schema/src/template/question.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import { Icon, type IconName } from './icons.js';
import { Seg } from './widgets.js';
import { AndreSprak, TekstFelt, issueText, type Issue } from './verkstad-felt.js';
import { canSplit } from './verkstad-endre.js';
import { Funn } from './verkstad-funn.js';
import { Teknisk } from './verkstad-json.js';
import {
  changeType,
  whereOf,
  type FrozenChange,
  type Lang,
  type QuestionType,
} from './verkstad-model.js';
import { leaderOf, sectionsOf } from './verkstad-stader.js';
import { Cairn } from './verkstad-sti.js';
import { Svar } from './verkstad-svar.js';
import { VilkarFelt } from './verkstad-vilkar-felt.js';
import { uten } from './uten.js';

const TYPES: readonly (readonly [QuestionType, string, IconName])[] = [
  ['single', 'Eitt val', 't_single'],
  ['multi', 'Fleire val', 't_multi'],
  ['scale', 'Skala', 't_scale'],
  ['nps', 'NPS', 't_nps'],
  ['text', 'Tekst', 't_text'],
];

export interface SporsmalProps {
  versionId: string;
  content: TemplateContent;
  q: Question;
  lang: Lang;
  languages: readonly Lang[];
  readOnly: boolean;
  issues: readonly Issue[];
  /** The change of this frozen question against the published version, if any. */
  frozen: FrozenChange | undefined;
  unlocked: boolean;
  mark: 'orthographic' | 'semantic' | undefined;
  /** «Rettskriving» was chosen for an earlier wording. */
  markStale: boolean;
  baseLabel: string;
  scored: boolean;
  /** Conditions of this question or its answers that nobody can meet (2.44). */
  dead: readonly DeadCondition[];
  /** Turns the points of risk on for the survey. */
  onScore: () => void;
  onChange: (q: Question) => void;
  onLang: (lang: Lang) => void;
  onUnlock: () => void;
  onMark: (kind: 'orthographic' | 'semantic') => void;
  onRevert: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onMove: (to: number | 'leader') => void;
  /** This question and those after it in the section become a section of their own. */
  onSplit: () => void;
  onSettings: () => void;
  /** Where the question is used, what the last round answered and notes (2.18). */
  more?: ReactNode;
}

export function Sporsmal(p: SporsmalProps) {
  const { q, content, lang } = p;
  const locked = p.readOnly || (!!q.frozen && !p.unlocked);
  // Frozen questions keep their answers for the comparison, and the initials are what the survey is built on. The
  // role question has answers like any other (2.44): every company has roles of its own.
  const fixed = !!q.frozen || !!q.identifier;
  const kind = fixed || !!q.role;
  // A conversation guide (2.20): text questions only, asked to everyone at the table, always shown.
  const interview = content.audience === 'interview';
  const sections = sectionsOf(content);
  const leader = leaderOf(content);
  const s = sections.findIndex((x) => x.questions.includes(q));
  const list = q.part === 'leader' ? leader : sections.flatMap((x) => x.questions);
  const position =
    q.part === 'leader'
      ? `Leiarspørsmål ${leader.indexOf(q) + 1} av ${leader.length}`
      : `${leader.length ? 'Felles del · ' : ''}Spørsmål ${list.indexOf(q) + 1} av ${list.length}`;
  const sectionTitle = s >= 0 ? sections[s]!.title?.nn : undefined;
  const textIssue = p.issues.find((i) => i.path.slice(2).join('.') === 'texts.text.nn');
  const other = p.issues.filter((i) => i !== textIssue);
  const setTexts = (texts: Partial<Question['texts']>) =>
    p.onChange({ ...q, texts: { ...q.texts, ...texts } });
  return (
    <article className="vk-redigering" aria-labelledby={`vk-q-${q.id}`}>
      <header className="vk-hovud">
        <p className="vk-stad" id={`vk-q-${q.id}`}>
          <span className="vk-idmerke">{q.id}</span>
          <span>{position}</span>
          {sectionTitle && (
            <span className="vk-stad-seksjon">
              <Cairn />
              {sectionTitle}
            </span>
          )}
        </p>
        <p className="vk-merker">
          {q.frozen && (
            <span className="chip">
              <Icon name="las" small />
              Fast spørsmål
            </span>
          )}
          {q.part === 'leader' && <span className="chip accent">Leiardel</span>}
          {q.role && <span className="chip accent">Rolle</span>}
          {q.identifier && <span className="chip accent">Initialar</span>}
        </p>
      </header>
      {q.frozen && (
        <Fast
          q={q}
          lang={lang}
          readOnly={p.readOnly}
          unlocked={p.unlocked}
          change={p.frozen}
          mark={p.mark}
          markStale={p.markStale}
          baseLabel={p.baseLabel}
          onUnlock={p.onUnlock}
          onMark={p.onMark}
          onRevert={p.onRevert}
        />
      )}
      {q.role && (
        <p className="vk-info">
          <Icon name="info" small />
          Svaret her avgjer kven som får leiardelen, og deler resultatet etter rolle. Du kan endre
          svara fritt.
        </p>
      )}
      {!interview && (
        <div className="vk-blokk">
          <div className="vk-etikett" id={`vk-type-${q.id}`}>
            Type
          </div>
          <div className="vk-typar" role="group" aria-labelledby={`vk-type-${q.id}`}>
            {TYPES.map(([type, label, icon]) => (
              <button
                key={type}
                type="button"
                aria-pressed={q.type === type}
                className="vk-type"
                disabled={p.readOnly || kind}
                onClick={() => p.onChange(changeType(q, type, p.languages))}
              >
                <Icon name={icon} small />
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="vk-blokk">
        <TekstFelt
          label="Spørsmålet"
          big
          text={q.texts.text}
          lang={lang}
          readOnly={locked}
          placeholder={lang === 'nn' ? 'Skriv spørsmålet slik den som svarar ser det' : undefined}
          onChange={(text) => setTexts({ text })}
        />
        {lang === 'nn' && (
          <AndreSprak text={q.texts.text} languages={p.languages} onLang={p.onLang} />
        )}
        {textIssue && (
          <p className="vk-problem">
            <Icon name="varsel" small />
            {issueText(textIssue)}
          </p>
        )}
        {q.texts.help !== undefined ? (
          <TekstFelt
            label={interview ? 'Rettleiing' : 'Hjelpetekst'}
            text={q.texts.help}
            lang={lang}
            readOnly={locked}
            onChange={(help) => setTexts({ help })}
          />
        ) : (
          !locked && (
            <button
              type="button"
              className="vk-lenkje"
              onClick={() => setTexts({ help: { nn: '' } })}
            >
              <Icon name="pluss" small />
              {interview ? 'Legg til rettleiing' : 'Legg til hjelpetekst'}
            </button>
          )
        )}
      </div>
      <Svar
        version={p.versionId}
        content={content}
        q={q}
        interview={interview}
        lang={lang}
        languages={p.languages}
        locked={locked}
        structureLocked={fixed}
        scored={p.scored && canScore(q)}
        dead={p.dead}
        onChange={p.onChange}
        onScore={canScore(q) ? p.onScore : undefined}
      />
      {other.length > 0 && (
        <ul className="vk-problemliste">
          {other.map((i, n) => (
            <li key={n} className="vk-problem">
              <Icon name="varsel" small />
              {issueText(i)}
              <span className="vk-dempa">
                {' '}
                ({whereOf(content, i.path).replace(`${q.id}: `, '')})
              </span>
            </li>
          ))}
        </ul>
      )}
      {!interview && (
        <div className="vk-to">
          <div className="vk-blokk">
            <div className="vk-etikett">Kven får spørsmålet?</div>
            {kind || p.readOnly ? (
              <p>{q.part === 'leader' ? 'Berre leiarar' : 'Alle tilsette'}</p>
            ) : (
              <Seg
                label="Kven får spørsmålet"
                value={q.part}
                options={[
                  ['common', 'Alle tilsette'],
                  ['leader', 'Berre leiarar'],
                ]}
                onChange={(part) =>
                  p.onMove(part === 'leader' ? 'leader' : Math.max(0, sections.length - 1))
                }
              />
            )}
          </div>
          <div className="vk-blokk">
            <div className="vk-etikett">Svar</div>
            <label className="vk-brytar">
              <input
                type="checkbox"
                checked={!!q.required}
                disabled={p.readOnly || fixed}
                onChange={(e) => {
                  const next = { ...q };
                  if (e.target.checked) next.required = true;
                  else delete next.required;
                  p.onChange(next);
                }}
              />
              Må svarast
            </label>
            <small className="vk-hint">
              {q.required ? 'Ingen «Hopp over» på telefonen.' : 'Den som svarar kan hoppe over.'}
            </small>
          </div>
        </div>
      )}
      {!interview && (
        <VilkarFelt
          content={content}
          q={q}
          version={p.versionId}
          locked={p.readOnly || fixed}
          dead={p.dead}
          onChange={(visible_if) => {
            const next = { ...q };
            if (visible_if === undefined) delete next.visible_if;
            else next.visible_if = visible_if;
            p.onChange(next);
          }}
        />
      )}
      {!interview && (
        <Funn
          q={q}
          lang={lang}
          languages={p.languages}
          readOnly={p.readOnly}
          onChange={p.onChange}
        />
      )}
      {p.more}
      <Fleire versionId={p.versionId} q={q} readOnly={locked || fixed} onApply={p.onChange} />
      {!p.readOnly && (
        <footer className="vk-fot">
          <div className="vk-fot-venstre">
            <button type="button" className="btn sm" onClick={p.onDuplicate}>
              <Icon name="kopi" small />
              Dupliser
            </button>
            <label className="sr-only" htmlFor={`vk-flytt-${q.id}`}>
              Flytt til
            </label>
            <select
              id={`vk-flytt-${q.id}`}
              className="input vk-flytt"
              value=""
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'ny') p.onSplit();
                else if (v) p.onMove(v === 'leader' ? 'leader' : Number(v));
              }}
            >
              <option value="">Flytt til …</option>
              {sections.map((x, i) => (
                <option key={i} value={i} disabled={i === s}>
                  {x.title?.nn || `Seksjon ${i + 1}`}
                </option>
              ))}
              {canSplit(content, q.id) && <option value="ny">Ny seksjon frå og med dette</option>}
              {!kind && !interview && (
                <option value="leader" disabled={q.part === 'leader'}>
                  Berre for leiarar
                </option>
              )}
            </select>
          </div>
          {q.identifier ? (
            <button type="button" className="vk-lenkje" onClick={p.onSettings}>
              <Icon name="tannhjul" small />
              Slå av initialar under «Om skjemaet»
            </button>
          ) : (
            <button type="button" className="btn sm ghost vk-slett" onClick={p.onDelete}>
              <Icon name="slett" small />
              Slett spørsmålet
            </button>
          )}
          {q.frozen && (
            <small className="vk-hint vk-fot-merk">
              Utan dette spørsmålet reknar versjonen si eiga sone, og ho blir ikkje samanlikna med
              tidlegare rundar.
            </small>
          )}
        </footer>
      )}
    </article>
  );
}

/** Points of risk belong to one answer from everybody. */
export const canScore = (q: Question) => q.type === 'single' && q.part === 'common' && !q.role;

function Fast({
  q,
  lang,
  readOnly,
  unlocked,
  change,
  mark,
  markStale,
  baseLabel,
  onUnlock,
  onMark,
  onRevert,
}: {
  q: Question;
  lang: Lang;
  readOnly: boolean;
  unlocked: boolean;
  change: FrozenChange | undefined;
  mark: 'orthographic' | 'semantic' | undefined;
  /** «Rettskriving» was chosen for an earlier wording. */
  markStale: boolean;
  baseLabel: string;
  onUnlock: () => void;
  onMark: (kind: 'orthographic' | 'semantic') => void;
  onRevert: () => void;
}) {
  if (!change)
    return (
      <div className="vk-banner">
        <Icon name="las" small />
        <div>
          <p>
            <b>Fast spørsmål.</b> Ordlyden ligg fast, slik at svara kan samanliknast med tidlegare
            rundar. Svara og risikoscoren kan ikkje endrast.
          </p>
          {!readOnly &&
            (unlocked ? (
              <p className="vk-dempa">
                Du kan no rette ordlyden. Når du har endra noko, vel du om det er rettskriving eller
                ny meining.
              </p>
            ) : (
              <button type="button" className="btn sm" onClick={onUnlock}>
                <Icon name="dok" small />
                Rett ordlyden
              </button>
            ))}
        </div>
      </div>
    );
  const kind = change.semantic ? 'semantic' : mark;
  const before = change.before.texts.text[lang] ?? change.before.texts.text.nn;
  const now = q.texts.text[lang] ?? q.texts.text.nn;
  return (
    <div className={kind ? 'vk-klassifiser ferdig' : 'vk-klassifiser'} id="vk-klassifiser">
      <p className="vk-klassifiser-tittel">
        {kind
          ? `Endringa i ${q.id} er merkt som ${kind === 'semantic' ? 'ny meining' : 'rettskriving'}.`
          : markStale
            ? `Du har endra ${q.id} etter at du valde «Rettskriving». Vel på nytt.`
            : `Du har endra ordlyden i ${q.id}. Kva slags endring er det?`}
      </p>
      {before !== now ? (
        <p className="vk-diff">
          <del>{before}</del>
          <ins>{now}</ins>
        </p>
      ) : (
        <p className="vk-dempa">
          Endringa er i eit av svara, i hjelpeteksten eller på eit anna språk.
        </p>
      )}
      {!readOnly && (
        <fieldset className="vk-val">
          <legend className="sr-only">Kva slags endring</legend>
          <label className="vk-valkort">
            <input
              type="radio"
              name={`merke-${q.id}`}
              checked={kind === 'orthographic'}
              onChange={() => onMark('orthographic')}
            />
            <span>
              <b>Rettskriving.</b> Same meining. Svara kan framleis samanliknast med tidlegare
              rundar.
            </span>
          </label>
          <label className="vk-valkort">
            <input
              type="radio"
              name={`merke-${q.id}`}
              checked={kind === 'semantic'}
              onChange={() => onMark('semantic')}
            />
            <span>
              <b>Ny meining.</b> Spørsmålet blir nytt i statistikken. Versjonen får si eiga sone
              utan samanlikning med før, og dei faste funna som byggjer på spørsmålet, blir ikkje
              rekna.
            </span>
          </label>
        </fieldset>
      )}
      {!readOnly && (
        <button type="button" className="vk-lenkje" onClick={onRevert}>
          <Icon name="angre" small />
          Set tilbake til ordlyden i {baseLabel}
        </button>
      )}
    </div>
  );
}

/** The question as the schema stores it; experts can paste a changed version (same id) and apply it. */
function Fleire({
  versionId,
  q,
  readOnly,
  onApply,
}: {
  versionId: string;
  q: Question;
  readOnly: boolean;
  onApply: (q: Question) => void;
}) {
  return (
    <Teknisk
      title="Fleire innstillingar og teknisk"
      name={`${versionId}:${q.id}`}
      value={q}
      readOnly={readOnly}
      label="Spørsmålet slik det blir lagra (JSON)"
      check={(next) => {
        if (next.id !== q.id) throw new Error('ID-en kan ikkje endrast her.');
      }}
      onApply={onApply}
    >
      {q.type === 'text' && !q.identifier && (
        <label className="vk-sjekk">
          <input
            type="checkbox"
            checked={!!q.uppercase}
            disabled={readOnly}
            onChange={(e) => {
              const rest = uten(q, 'uppercase');
              onApply(e.target.checked ? { ...rest, uppercase: true } : rest);
            }}
          />
          Berre store bokstavar
        </label>
      )}
      <label className="vk-felt">
        Kortnamn i resultatet
        <input
          className="input"
          value={q.texts.short_label?.nn ?? ''}
          placeholder="Til dømes «Låser PC-en»"
          readOnly={readOnly}
          onChange={(e) => {
            const texts = { ...q.texts };
            if (e.target.value) texts.short_label = { nn: e.target.value };
            else delete texts.short_label;
            onApply({ ...q, texts });
          }}
        />
      </label>
      <p className="vk-hint">
        ID-en <code>{q.id}</code> blir laga av seg sjølv og endrar seg ikkje: funn, dashbord og
        vilkår viser til han.
        {q.anchor_key && (
          <>
            {' '}
            Ankernøkkel: <code>{q.anchor_key}</code>.
          </>
        )}
      </p>
    </Teknisk>
  );
}
