// «Råd på slutten» (2.15, written here since 2.44): what the one who answered reads after the last question. Each piece
// has a title, a text and a condition, or goes to everybody; the first ones that fit are shown, up to a number.
import type { DeadCondition } from '../../../packages/schema/src/template/dead-conditions.js';
import type { TemplateContent, Tip } from '../../../packages/schema/src/template/template.js';
import { Icon } from './icons.js';
import { moved } from './verkstad-endre.js';
import { TekstFelt } from './verkstad-felt.js';
import { localized, type Lang } from './verkstad-model.js';
import { Head, Problems, type NodeProps } from './verkstad-nodar.js';
import { ALWAYS, allSources } from './verkstad-vilkar.js';
import { showNew } from './verkstad-tillegg.js';
import { Vilkar } from './verkstad-vilkar-felt.js';
import { uten } from './uten.js';

export function newTip(c: TemplateContent, languages: readonly string[]): Tip {
  let n = c.tips.length + 1;
  while (c.tips.some((t) => t.id === `raad-${n}`)) n += 1;
  return { id: `raad-${n}`, when: ALWAYS, title: localized(languages), text: localized(languages) };
}

export function Raad(
  p: NodeProps & { version: string; languages: readonly Lang[]; dead: readonly DeadCondition[] },
) {
  const c = p.content;
  const set = (tips: Tip[], more: Partial<TemplateContent> = {}) =>
    p.onChange({ ...c, tips, ...more });
  const at = (i: number, tip: Tip) => set(c.tips.map((x, n) => (n === i ? tip : x)));
  const sources = allSources(c);
  // A new survey shows none; the first piece of advice is meant to be read.
  const add = () =>
    set([...c.tips, newTip(c, p.languages)], c.tips.length ? {} : { max_tips: c.max_tips || 3 });
  return (
    <article className="vk-redigering">
      <Head
        icon="topp"
        title="Råd på slutten"
        note="Etter siste svar kan den som svarar få råd ut frå svara sine. Dei øvste som passar, kjem med."
      />
      <Problems issues={p.issues} content={c} />
      {c.tips.length > 0 && (
        <label className="vk-felt vk-smal">
          Høgst tal råd
          <input
            className="input"
            type="number"
            min={1}
            value={c.max_tips}
            readOnly={p.readOnly}
            onChange={(e) => set(c.tips, { max_tips: Math.max(0, Number(e.target.value) || 0) })}
          />
        </label>
      )}
      {c.tips.map((t, i) => (
        <section key={t.id} className="vk-boksblokk" aria-label={`Råd ${i + 1}`}>
          <header>
            <h3>Råd {i + 1}</h3>
            {!p.readOnly && (
              <span className="vk-rad-knappar">
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={`Flytt råd ${i + 1} opp`}
                  title="Flytt opp"
                  disabled={i === 0}
                  onClick={() => set(moved(c.tips, i, i - 1))}
                >
                  <Icon name="oppover" small />
                </button>
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={`Flytt råd ${i + 1} ned`}
                  title="Flytt ned"
                  disabled={i === c.tips.length - 1}
                  onClick={() => set(moved(c.tips, i, i + 1))}
                >
                  <Icon name="nedover" small />
                </button>
                <button
                  type="button"
                  className="iconbtn"
                  aria-label={`Slett råd ${i + 1}`}
                  title="Slett rådet"
                  onClick={() => set(c.tips.filter((_, n) => n !== i))}
                >
                  <Icon name="slett" small />
                </button>
              </span>
            )}
          </header>
          <TekstFelt
            label="Tittel"
            text={t.title}
            lang={p.lang}
            readOnly={p.readOnly}
            onChange={(title) => at(i, { ...t, title })}
          />
          <TekstFelt
            label="Tekst"
            text={t.text}
            lang={p.lang}
            multiline
            readOnly={p.readOnly}
            onChange={(text) => at(i, { ...t, text })}
          />
          <Vilkar
            content={c}
            sources={sources}
            value={t.when}
            version={p.version}
            at={`end/${t.id}`}
            locked={p.readOnly}
            label="Kven får rådet?"
            what="rådet"
            always="Alle"
            dead={p.dead.filter((d) => d.owner === 'end' && d.part === t.id)}
            onChange={(when) => at(i, { ...t, when: when ?? ALWAYS })}
          />
          {(!p.readOnly || t.reserve || t.closing) && (
            <div className="vk-fleire">
              {(
                [
                  ['reserve', 'Bruk dette når ingen andre råd passar'],
                  ['closing', 'Vis det til slutt, i tillegg til dei andre'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="vk-sjekk">
                  <input
                    type="checkbox"
                    disabled={p.readOnly}
                    checked={!!t[key]}
                    onChange={(e) => {
                      const rest = uten(t, key);
                      at(i, e.target.checked ? { ...rest, [key]: true } : rest);
                    }}
                  />
                  {label}
                </label>
              ))}
            </div>
          )}
        </section>
      ))}
      {c.tips.length === 0 && (
        <p className="vk-info">
          <Icon name="lyspare" small />
          {p.readOnly
            ? 'Dette skjemaet gir ingen råd på slutten.'
            : 'Skjemaet gir ingen råd enno. Eit råd kan gå til alle, eller berre til dei som har svart på ein viss måte.'}
        </p>
      )}
      {!p.readOnly && (
        <div className="vk-knappar">
          <button
            type="button"
            className="btn sm"
            onClick={(e) => {
              add();
              showNew(e.currentTarget);
            }}
          >
            <Icon name="pluss" small />
            Nytt råd
          </button>
        </div>
      )}
    </article>
  );
}
