// The trail (2.15): the survey as the respondent walks it — welcome, sections as cairns, the leader
// branch, the end. Questions can be dragged, moved with Alt+↑/↓ (handled by the page) and searched.
import { useEffect, useRef, useState, type DragEvent } from 'react';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import type { Question } from '../../../packages/schema/src/template/question.js';
import { Icon, type IconName } from './icons.js';
import { type Lang, type Place } from './verkstad-model.js';
import {
  NODE,
  leaderOf,
  ordered,
  sectionKey,
  sectionOfKey,
  sectionsOf,
} from './verkstad-stader.js';
import { IN_LANG } from './verkstad-felt.js';
import type { Struktur } from './verkstad-struktur.js';
import { fixed } from './verkstad-vilkar.js';

/** The cairn of a section, as on the respondent's trail. */
export function Cairn() {
  return (
    <svg className="vk-varde" viewBox="0 0 22 24" aria-hidden="true">
      <ellipse cx="11" cy="21" rx="8.5" ry="2.6" fill="var(--stein-mork)" />
      <ellipse cx="11" cy="16.6" rx="6.8" ry="2.5" fill="var(--stein)" />
      <ellipse cx="11" cy="12.4" rx="5.3" ry="2.3" fill="var(--stein-lys)" />
      <ellipse cx="11" cy="8.6" rx="3.9" ry="2.1" fill="var(--stein)" />
      <ellipse cx="11" cy="5.2" rx="2.4" ry="1.7" fill="var(--stein-mork)" />
    </svg>
  );
}

export interface StiProps {
  content: TemplateContent;
  base: TemplateContent | null;
  selected: string;
  lang: Lang;
  readOnly: boolean;
  /** Issues per trail node (question id or node key). */
  problems: ReadonlyMap<string, number>;
  /** Trail nodes with something not written yet in the language shown (2.44). */
  untranslated: ReadonlySet<string>;
  changedFrozen: ReadonlySet<string>;
  onSelect: (key: string) => void;
  structure: Struktur;
  /** «Hent spørsmål» (2.18): a ready question or one from another survey. */
  onBank?: (where: number | 'leader') => void;
  /** Open notes per question (2.18). */
  notes?: ReadonlyMap<string, number>;
}

function Manglar({ lang }: { lang: Lang }) {
  return (
    <span className="vk-merke vk-utan-sprak" title={`Manglar på ${IN_LANG[lang]}`}>
      {lang}
    </span>
  );
}

export function Sti(p: StiProps) {
  const [query, setQuery] = useState('');
  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ key: string; after: boolean } | null>(null);
  /** «Vel fleire» (2.44): the questions ticked; null while one is chosen at a time. */
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const anchor = useRef('');
  const pick = (id: string, range: boolean) => {
    const next = new Set(picked ?? []);
    const order = ordered(p.content).map((x) => x.id);
    const from = order.indexOf(anchor.current),
      to = order.indexOf(id);
    if (range && from >= 0)
      for (const x of order.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(x);
    else if (next.has(id)) next.delete(id);
    else next.add(id);
    anchor.current = id;
    setPicked(next);
  };
  // Questions that went (deleted, or undone) are not counted on.
  const chosen = p.content.questions.filter((x) => picked?.has(x.id)).map((x) => x.id);
  const sections = sectionsOf(p.content),
    leader = leaderOf(p.content);
  const position = p.content.questions.findIndex((x) => x.id === p.selected) + 1;
  const total = p.content.questions.length;
  const q = query.trim().toLowerCase();
  const match = (x: Question) =>
    !q || `${x.id} ${x.texts.text.nn} ${x.texts.text[p.lang] ?? ''}`.toLowerCase().includes(q);
  const holder = (key: string) => !picked && key === p.selected;
  const activeSection = (i: number) =>
    p.selected === sectionKey(i) || sections[i]?.questions.some((x) => x.id === p.selected);
  const inLeader = p.selected === NODE.leader || leader.some((x) => x.id === p.selected);
  const interview = p.content.audience === 'interview';
  // The chosen stop stays in sight (chosen in the phone, by «Gå til» or on the keyboard). Only the
  // trail scrolls, never the page, and the row never hides under the search at the top.
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const box = nav.current?.parentElement;
    const row = nav.current?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!box || !row || box.scrollHeight <= box.clientHeight) return;
    const head = nav.current?.querySelector<HTMLElement>('.vk-sti-topp')?.offsetHeight ?? 0;
    const b = box.getBoundingClientRect(),
      r = row.getBoundingClientRect();
    if (r.top < b.top + head + 8) box.scrollTop -= b.top + head + 8 - r.top;
    else if (r.bottom > b.bottom - 8) box.scrollTop += r.bottom - b.bottom + 8;
  }, [p.selected]);

  const place = (target: Question, after: boolean): Place => {
    const where: number | 'leader' =
      target.part === 'leader' ? 'leader' : sections.findIndex((s) => s.questions.includes(target));
    const list = where === 'leader' ? leader : sections[where]!.questions;
    const next = list[list.indexOf(target) + 1];
    return after
      ? { in: where, ...(next ? { before: next.id } : {}) }
      : { in: where, before: target.id };
  };
  const over = (e: DragEvent, key: string, after: boolean) => {
    if (!drag) return;
    e.preventDefault();
    if (drop?.key !== key || drop.after !== after) setDrop({ key, after });
  };
  const end = () => {
    setDrag(null);
    setDrop(null);
  };

  const row = (key: string, icon: IconName | 'varde', label: string, count?: number) => (
    <button
      type="button"
      className="vk-rad vk-node"
      aria-current={holder(key) ? 'true' : undefined}
      onClick={() => p.onSelect(key)}
      {...(p.problems.get(key) ? { 'data-problem': '' } : {})}
    >
      <span className="vk-ikon">{icon === 'varde' ? <Cairn /> : <Icon name={icon} small />}</span>
      <span className="vk-tekst">{label}</span>
      <span className="vk-flagg">
        {count !== undefined && <span className="vk-tal">{count}</span>}
        {p.untranslated.has(key) && <Manglar lang={p.lang} />}
        {p.problems.get(key) ? <span className="vk-feil" title="Må fiksast" /> : null}
      </span>
    </button>
  );
  const question = (x: Question) => {
    if (!match(x)) return null;
    const isNew = p.base !== null && !p.base.questions.some((b) => b.id === x.id);
    const text = x.texts.text[p.lang] || x.texts.text.nn;
    const dropHere = drop?.key === x.id;
    return (
      <li
        key={x.id}
        className={dropHere ? (drop.after ? 'vk-slipp-etter' : 'vk-slipp-foer') : undefined}
      >
        <button
          type="button"
          className={`vk-rad${x.part === 'leader' ? ' vk-leiarrad' : ''}${drag === x.id ? ' vk-dreg' : ''}`}
          data-sel={x.id}
          aria-current={!picked && x.id === p.selected ? 'true' : undefined}
          aria-pressed={picked ? picked.has(x.id) : undefined}
          draggable={!p.readOnly && !q && !picked}
          onClick={(e) => {
            const more = !p.readOnly && (e.metaKey || e.ctrlKey || e.shiftKey);
            if (more && !picked) anchor.current = p.selected;
            if (picked || more) pick(x.id, e.shiftKey);
            else p.onSelect(x.id);
          }}
          onDragStart={(e) => {
            setDrag(x.id);
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', x.id);
          }}
          onDragEnd={end}
          onDragOver={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            over(e, x.id, e.clientY > r.top + r.height / 2);
          }}
          onDrop={(e) => {
            e.preventDefault();
            const from = sectionOfKey(drag ?? '');
            // A section dropped on a question goes where that question's section is.
            if (from !== null) {
              const to = sections.findIndex((s) => s.questions.includes(x));
              if (to >= 0) p.structure.moveSection(from, to);
            } else if (drag && drop) p.structure.move(drag, place(x, drop.after));
            end();
          }}
        >
          <span className="vk-ikon">
            {picked ? (
              <span className="vk-kryss">{picked.has(x.id) && <Icon name="hake" small />}</span>
            ) : (
              <span className="vk-prikk" />
            )}
          </span>
          <span className="vk-tekst">
            <span className="vk-id">{x.id}</span>
            <span className={text ? 'vk-ord' : 'vk-ord vk-ordlaus'}>{text || 'Nytt spørsmål'}</span>
          </span>
          <span className="vk-flagg">
            {x.role && (
              <span title="Rollespørsmål">
                <Icon name="leiar" small />
              </span>
            )}
            {x.visible_if !== undefined &&
              (fixed(x.visible_if) === 'aldri' ? (
                <span className="vk-merke">gøymt</span>
              ) : (
                <span title="Blir vist med vilkår">
                  <Icon name="greiner" small />
                </span>
              ))}
            {x.findings && (
              <span title="Kan gi funn">
                <Icon name="lyspare" small />
              </span>
            )}
            {x.frozen && (
              <span title="Fast spørsmål">
                <Icon name="las" small />
              </span>
            )}
            {p.changedFrozen.has(x.id) ? (
              <span className="vk-merke">endra</span>
            ) : isNew ? (
              <span className="vk-merke">ny</span>
            ) : null}
            {p.notes?.get(x.id) ? (
              <span
                className="vk-notat"
                title={
                  p.notes.get(x.id) === 1
                    ? 'Éin open kommentar'
                    : `${p.notes.get(x.id)} opne kommentarar`
                }
              >
                <Icon name="prat" small />
                {p.notes.get(x.id)}
              </span>
            ) : null}
            {p.untranslated.has(x.id) && <Manglar lang={p.lang} />}
            {p.problems.get(x.id) ? <span className="vk-feil" title="Må fiksast" /> : null}
          </span>
        </button>
      </li>
    );
  };
  const header = (key: string, i: number | 'leader', label: string, count: number) => (
    <div
      onDragOver={(e) => over(e, key, true)}
      onDrop={(e) => {
        e.preventDefault();
        const list = i === 'leader' ? leader : sections[i]!.questions;
        const from = sectionOfKey(drag ?? '');
        if (from !== null) {
          if (typeof i === 'number' && i !== from) p.structure.moveSection(from, i);
        } else if (drag)
          p.structure.move(drag, { in: i, ...(list[0] ? { before: list[0].id } : {}) });
        end();
      }}
      className={drop?.key === key ? 'vk-slipp-etter' : undefined}
      // A section with a title is dragged whole (2.44); without one it would melt into its neighbour.
      draggable={!p.readOnly && !q && !picked && typeof i === 'number' && sections.length > 1}
      onDragStart={(e) => {
        if (e.target !== e.currentTarget) return;
        setDrag(key);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', label);
      }}
      onDragEnd={end}
    >
      {row(key, i === 'leader' ? 'leiar' : 'varde', label, count)}
    </div>
  );
  return (
    <nav
      // A conversation guide (2.20) has no welcome, end or phone: the class lets the workshop drop them.
      className={interview ? 'vk-sti vk-sti-samtale' : 'vk-sti'}
      aria-label="Innhaldet i skjemaet"
      ref={nav}
    >
      <div className="vk-sti-topp">
        <input
          type="search"
          className="input"
          placeholder="Finn spørsmål"
          aria-label="Finn spørsmål"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <p className="vk-sti-tal">
          {interview
            ? `${p.content.questions.length} spørsmål · `
            : leader.length
              ? `${p.content.questions.length - leader.length} felles · ${leader.length} for leiarar`
              : `${total} spørsmål · `}
          {!leader.length &&
            `${sections.length} ${sections.length === 1 ? 'seksjon' : 'seksjonar'}`}
          {!p.readOnly && total > 1 && (
            <button
              type="button"
              className="vk-lenkje vk-velfleire"
              aria-pressed={picked !== null}
              title="Flytt, dupliser eller slett fleire spørsmål på éin gong"
              onClick={() => {
                anchor.current = '';
                setPicked(picked ? null : new Set());
              }}
            >
              {picked ? 'Ferdig' : 'Vel fleire'}
            </button>
          )}
        </p>
        {total > 0 && (
          <div className="vk-kart">
            <span className="vk-strek" aria-hidden="true">
              <i style={{ transform: `scaleX(${position / total})` }} />
            </span>
            <span className="tnum">
              Heile skjemaet · {position > 0 ? `${position} av ${total}` : `${total} spørsmål`}
            </span>
          </div>
        )}
      </div>
      <ul className="vk-liste">
        {!q && (
          <>
            <li>{row(NODE.settings, 'tannhjul', 'Om skjemaet')}</li>
            {!interview && <li>{row(NODE.intro, 'flagg', 'Velkomen')}</li>}
            {p.content.invitation && (
              <li>{row(NODE.invitation, 'send', 'Invitasjon og plakat')}</li>
            )}
          </>
        )}
        {!sections.length && !p.readOnly && !q && (
          <li className="vk-tom">
            <button type="button" className="vk-legg" onClick={() => p.structure.add(0)}>
              <Icon name="pluss" small />
              Første spørsmål
            </button>
          </li>
        )}
        {sections.map((s, i) => {
          const rows = s.questions.map(question).filter(Boolean);
          if (q && !rows.length) return null;
          return (
            <li
              key={`s${i}:${s.questions[0]?.id ?? ''}`}
              className={activeSection(i) ? 'vk-seksjon aktiv' : 'vk-seksjon'}
            >
              {header(
                sectionKey(i),
                i,
                s.title?.[p.lang] || s.title?.nn || 'Seksjon utan namn',
                s.questions.length,
              )}
              <ul>{rows}</ul>
              {!p.readOnly && !q && !picked && (
                <div className="vk-legg-rad">
                  <button type="button" className="vk-legg" onClick={() => p.structure.add(i)}>
                    <Icon name="pluss" small />
                    Spørsmål
                  </button>
                  {p.onBank && (
                    <button type="button" className="vk-legg" onClick={() => p.onBank?.(i)}>
                      <Icon name="kopi" small />
                      Hent
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
        {p.structure.hasLeader && (
          <li className={inLeader ? 'vk-seksjon vk-leiardel aktiv' : 'vk-seksjon vk-leiardel'}>
            {header(NODE.leader, 'leader', 'Berre for leiarar', leader.length)}
            <ul>{leader.map(question)}</ul>
            {!p.readOnly && !q && !picked && (
              <div className="vk-legg-rad">
                <button type="button" className="vk-legg" onClick={() => p.structure.add('leader')}>
                  <Icon name="pluss" small />
                  Leiarspørsmål
                </button>
                {p.onBank && (
                  <button type="button" className="vk-legg" onClick={() => p.onBank?.('leader')}>
                    <Icon name="kopi" small />
                    Hent
                  </button>
                )}
              </div>
            )}
          </li>
        )}
        {!q && !interview && <li>{row(NODE.end, 'topp', 'Råd på slutten')}</li>}
      </ul>
      {!p.readOnly && (
        <div className="vk-sti-fot">
          {picked ? (
            <Fleire
              ids={chosen}
              content={p.content}
              structure={p.structure}
              onDone={() => setPicked(null)}
            />
          ) : (
            <>
              <button type="button" className="btn sm" onClick={() => p.structure.addSection()}>
                <Icon name="pluss" small />
                Ny seksjon
              </button>
              {!interview && !p.structure.hasLeader && (
                <button
                  type="button"
                  className="btn sm ghost"
                  title="Ekstra spørsmål til dei som har ansvar"
                  onClick={() => p.structure.startLeader()}
                >
                  <Icon name="leiar" small />
                  Leiardel
                </button>
              )}
            </>
          )}
        </div>
      )}
    </nav>
  );
}

/** What can be done with the ticked questions. */
function Fleire({
  ids,
  content,
  structure,
  onDone,
}: {
  ids: string[];
  content: TemplateContent;
  structure: Struktur;
  onDone: () => void;
}) {
  const sections = sectionsOf(content);
  const none = ids.length === 0;
  const act = (run: () => void) => () => {
    run();
    onDone();
  };
  return (
    <div className="vk-fleire-handling" role="group" aria-label="Dei valde spørsmåla">
      <p role="status">{none ? 'Trykk på spørsmåla du vil velje' : `${ids.length} valde`}</p>
      <select
        className="input vk-flytt"
        aria-label="Flytt dei valde til"
        value=""
        disabled={none}
        onChange={(e) => {
          const v = e.target.value;
          if (v)
            act(() => structure.moveMany(ids, { in: v === 'leader' ? 'leader' : Number(v) }))();
        }}
      >
        <option value="">Flytt til …</option>
        {sections.map((s, i) => (
          <option key={i} value={i}>
            {s.title?.nn || `Seksjon ${i + 1}`}
          </option>
        ))}
        {structure.hasLeader && <option value="leader">Berre for leiarar</option>}
      </select>
      <button
        type="button"
        className="btn sm"
        disabled={none}
        onClick={act(() => structure.duplicate(ids))}
      >
        Dupliser
      </button>
      <button
        type="button"
        className="btn sm ghost vk-slett"
        disabled={none}
        onClick={act(() => structure.removeMany(ids))}
      >
        Slett
      </button>
    </div>
  );
}
