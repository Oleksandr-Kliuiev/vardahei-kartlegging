// Beside the sheet (2.43): every finding of the client, those in the report and those that are not, so nobody has to
// remember what was left out; the parts of the report; and what is worth a look before it is sent.
import { useEffect, useState } from 'react';
import { type FindingRow, KJELDE, parts, useFindings } from './funnliste-models.js';
import { Icon } from './icons.js';
import { type Dokument } from './rapport-dok-lagring.js';
import { type RapportLagring } from './rapport-lagring.js';
import {
  type Merknad,
  type Report,
  type ReportItem,
  SECTIONS,
  type Section,
  sortAreas,
} from './rapport-models.js';
import { OPPHAV } from './rapport-mengd.js';
import { RapportPunkt } from './rapport-punkt.js';
import { partOf } from '@varde/schema/report-doc';
import { NivaMerke } from './sprak-val.js';

/** The findings that are not in the report. One of an earlier round is there for the report it was in: the new round says
 * how it stands now. */
export const uteAv = (rows: readonly FindingRow[] | undefined) =>
  (rows ? parts(rows, false).main : []).filter((r) => !r.in_report && !r.older);

const RANK = { kritisk: 0, bor: 1, ok: 2 };

function Ute({
  rows,
  busy,
  onAdd,
}: {
  rows: readonly FindingRow[];
  busy: ReadonlySet<string>;
  onAdd: (row: FindingRow) => void;
}) {
  return (
    <ul className="ri-liste">
      {rows.map((r) => (
        <li key={r.key} className="ri-rad ute">
          <span className="ri-tekst">
            <NivaMerke level={r.level} />
            <span>{r.title}</span>
            <small>
              {r.kind === 'theme' ? 'Tema' : KJELDE[r.kind]} · {r.source.name}
            </small>
          </span>
          <button
            type="button"
            className="btn sm"
            aria-label={`Legg til: ${r.title}`}
            disabled={busy.has(r.key)}
            onClick={(e) => {
              // The row goes: the next one is where the keyboard is.
              const li = e.currentTarget.closest('li');
              const next = li?.nextElementSibling ?? li?.previousElementSibling;
              next?.querySelector('button')?.focus({ preventScroll: true });
              onAdd(r);
            }}
          >
            Legg til
          </button>
        </li>
      ))}
    </ul>
  );
}

export function RapportInnhald({
  client,
  report,
  dok,
  store,
  notes,
  urgent,
  open,
  current,
  setOpen,
  busy,
  making,
  writing,
  onAdd,
  onOut,
  onPart,
  onShow,
  onShowBlock,
  onTiltak,
  onDraft,
  onDraftAll,
  onOwn,
  onReset,
  onAccept,
  onChoose,
  onRefresh,
}: {
  client: string;
  report: Report;
  dok: Dokument;
  store: RapportLagring;
  notes: readonly Merknad[];
  /** How many that must be followed up are left out. */
  urgent: number;
  /** The finding whose choices are open. */
  open: string | null;
  /** The finding the cursor stands in on the sheet. */
  current: string | null;
  setOpen: (item: string | null) => void;
  busy: ReadonlySet<string>;
  making: boolean;
  writing: ReadonlySet<string>;
  onAdd: (row: FindingRow) => void;
  onOut: (item: ReportItem) => void;
  onPart: (section: Section, on: boolean) => void;
  onShow: (item: string) => void;
  onShowBlock: (key: string) => void;
  onTiltak: (item: string) => void;
  onDraft: (item: string) => void;
  onDraftAll: () => void;
  onOwn: () => void;
  onReset: (keys: string[]) => void;
  /** «Teksten min er rett»: what has changed behind it is seen. */
  onAccept: (keys: string[]) => void;
  onChoose: (key: string, value: string | null) => void;
  onRefresh: () => void;
}) {
  const found = useFindings(client);
  const [sure, setSure] = useState(false);
  // What is open stays where it is while its level is chosen: the next field must not slide away.
  const [held, setHeld] = useState<{ id: string; level: ReportItem['level'] } | null>(null);
  if (open !== (held?.id ?? null)) {
    const item = report.items.find((i) => i.id === open);
    setHeld(item ? { id: item.id, level: item.level } : null);
  }
  const rank = (i: ReportItem) => RANK[held?.id === i.id ? held.level : i.level];
  const items = report.items
    .filter((i) => i.included && i.available)
    .sort((a, b) => rank(a) - rank(b));
  const areas = sortAreas(items.map((i) => i.area));
  const all = found.data ? parts(found.data.rows, false) : null;
  const out = uteAv(found.data?.rows);
  // What is in order first: nothing else on this list says what it is.
  const quiet = (all?.good ?? [])
    .filter((r) => !r.in_report)
    .sort((a, b) => Number(b.level === 'ok') - Number(a.level === 'ok'));
  const filled = new Set((dok.doc.content ?? []).map((n) => partOf(String(n.attrs?.['key']))));
  const empty = items.filter(
    (i) => !i.comment.trim() && i.kind !== 'document' && i.kind !== 'manual',
  );
  // The panel follows the cursor on the sheet, inside itself: the page stands still.
  useEffect(() => {
    const row = current ? document.getElementById(`ri-${current}`) : null;
    const box = row?.closest<HTMLElement>('.rapport-rull');
    if (!row || !box || box.scrollHeight <= box.clientHeight) return;
    const [r, b] = [row.getBoundingClientRect(), box.getBoundingClientRect()];
    if (r.top < b.top || r.bottom > b.bottom) box.scrollTop += r.top - b.top - 48;
  }, [current]);
  const tone = (store.value('r:tone') ?? report.report.tone) as string;
  const on = (s: Section) => (store.value(`r:${s}`) ?? report.report.sections[s]) as boolean;
  const offered = SECTIONS.filter(
    ([s]) => (s !== 'endring' && s !== 'uvisst') || report.report.has[s],
  );
  const nameOf = (key: string) => SECTIONS.find(([s]) => s === partOf(key))?.[1] ?? 'teksten';
  const goneOf = (item: string) => dok.gone.filter((k) => k.endsWith(`/${item}`));
  /** Written, moved or deleted by hand: the part can be had as Varde writes it. */
  const touched = (s: Section) => [...dok.own, ...dok.gone].some((k) => k.startsWith(`${s}/`));
  const line = (key: string, text: string, ...acts: [string, () => void][]) => (
    <li key={key}>
      <Icon name="varsel" small />
      <span>
        {text}{' '}
        {acts.map(([act, run]) => (
          <button key={act} type="button" className="linkbtn" onClick={run}>
            {act}
          </button>
        ))}
      </span>
    </li>
  );
  return (
    <div className="ri">
      {(notes.length > 0 || dok.news || dok.moved.length > 0 || urgent > 0) && (
        <section className="kort ri-sjekk" aria-labelledby="ri-sjekk">
          <h2 id="ri-sjekk">Verdt å sjå på</h2>
          <ul>
            {dok.news &&
              line('nytt', 'Kjeldene seier noko anna no enn då du lagra rapporten.', [
                'Oppdater rapporten',
                onRefresh,
              ])}
            {urgent > 0 &&
              line(
                'ute',
                `${urgent === 1 ? 'Eitt funn' : `${urgent} funn`} som må følgjast opp, er ikkje med.`,
                [
                  'Vis',
                  () => {
                    const el = document.getElementById('ri-ute');
                    el?.scrollIntoView?.({ block: 'start' });
                    el?.focus({ preventScroll: true });
                  },
                ],
              )}
            {dok.moved.length > 0 &&
              line(
                'tal',
                dok.moved.length === 1
                  ? `Det «${nameOf(dok.moved[0]!)}» byggjer på, er endra sidan du skreiv teksten.`
                  : `Det ${dok.moved.length} av tekstane dine byggjer på, er endra sidan du skreiv dei.`,
                ['Vis', () => onShowBlock(dok.moved[0]!)],
                [OPPHAV, () => onReset(dok.moved)],
                ['Behald min', () => onAccept(dok.moved)],
              )}
            {notes.map((n) => {
              const first = n.items[0]!;
              const out = (ids: readonly string[]) => () =>
                ids.forEach((id) => {
                  const item = report.items.find((i) => i.id === id);
                  if (item) onOut(item);
                });
              const act: [string, () => void] = n.key.startsWith('likt:')
                ? ['Ta ut den fyrste', out([first])]
                : n.key === 'borte'
                  ? ['Ta ut', out(n.items)]
                  : n.key === 'tiltak'
                    ? ['Skriv tiltak', () => onTiltak(first)]
                    : ['Vis', () => onShow(first)];
              return line(n.key, n.text, act);
            })}
          </ul>
        </section>
      )}
      <section className="kort" aria-labelledby="ri-med">
        <div className="ri-hovud">
          <h2 id="ri-med">Med i rapporten ({items.length})</h2>
          <button type="button" className="btn sm" disabled={making} onClick={onOwn}>
            <Icon name="pluss" small />
            Eige punkt
          </button>
        </div>
        {items.length > 0 ? (
          <ul className="ri-liste">
            {items.map((i) => (
              <li
                key={i.id}
                id={`ri-${i.id}`}
                className={`ri-rad${current === i.id ? ' her' : ''}`}
                aria-current={current === i.id || undefined}
              >
                <button type="button" className="ri-tekst" onClick={() => onShow(i.id)}>
                  <NivaMerke level={i.level} />
                  <span>{i.title}</span>
                </button>
                <button
                  type="button"
                  className="ikonknapp ri-opne"
                  aria-label={`Val for: ${i.title}`}
                  title="Nivå, frist og område"
                  aria-expanded={open === i.id}
                  onClick={() => setOpen(open === i.id ? null : i.id)}
                >
                  <Icon name="chev" small />
                </button>
                {open === i.id && (
                  <RapportPunkt
                    item={i}
                    areas={areas}
                    store={store}
                    onChoose={onChoose}
                    writing={writing.has(i.id)}
                    onDraft={() => onDraft(i.id)}
                    gone={goneOf(i.id).length > 0}
                    onBack={() => onReset(goneOf(i.id))}
                    onShow={() => onShow(i.id)}
                    onOut={() => onOut(i)}
                  />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="under ri-tom">
            Ingen funn er med. Legg til under, eller skriv eit eige punkt.
          </p>
        )}
        {!on('funn') && items.some((i) => i.level !== 'ok') && (
          <p className="under ri-tom">
            «Funn og kommentarar» er teken ut av rapporten, så teksten om funna står ikkje på arket.{' '}
            <button type="button" className="linkbtn" onClick={() => onPart('funn', true)}>
              Ta inn att
            </button>
          </p>
        )}
        <div className="ri-forslag">
          <span id="ri-lengd">Nye forslag til tekst</span>
          <span className="seg" role="group" aria-labelledby="ri-lengd">
            {(
              [
                ['kort', 'Korte'],
                ['lang', 'Utfyllande'],
              ] as const
            ).map(([v, name]) => (
              <button
                key={v}
                type="button"
                aria-pressed={tone === v}
                onClick={() => store.set('r:tone', v)}
              >
                {name}
              </button>
            ))}
          </span>
          <small>Gjeld nye forslag. Teksten som alt står, blir ikkje endra.</small>
          {empty.length > 0 && (
            <button type="button" className="btn sm" onClick={onDraftAll}>
              <Icon name="blyant" small />
              Skriv forslag der teksten manglar ({empty.length})
            </button>
          )}
        </div>
      </section>
      {out.length > 0 && (
        <section className="kort" aria-labelledby="ri-ute">
          <div className="ri-hovud">
            <h2 id="ri-ute" tabIndex={-1}>
              Ikkje med ({out.length})
            </h2>
          </div>
          <Ute rows={out} busy={busy} onAdd={onAdd} />
        </section>
      )}
      {quiet.length > 0 && (
        <details className="kort ri-meir">
          <summary>Tema og det som er i orden ({quiet.length})</summary>
          <Ute rows={quiet} busy={busy} onAdd={onAdd} />
        </details>
      )}
      <section className="kort" aria-labelledby="ri-delar">
        <div className="ri-hovud">
          <h2 id="ri-delar">Delar av rapporten</h2>
        </div>
        <ul className="ri-delar">
          {offered.map(([s, name, about]) => (
            <li key={s}>
              <label className="hake">
                <input
                  id={`seksjon-${s}`}
                  type="checkbox"
                  checked={on(s)}
                  onChange={(e) => onPart(s, e.target.checked)}
                />
                <span>
                  <b>{name}</b>
                  <small>
                    {!on(s) || filled.has(s)
                      ? about
                      : s === 'bra'
                        ? 'Tom enno. Legg til noko under «Tema og det som er i orden».'
                        : 'Ikkje noko å vise her enno.'}
                  </small>
                </span>
              </label>
              {on(s) && touched(s) && (
                <button
                  type="button"
                  className="ikonknapp"
                  aria-label={`${OPPHAV}: ${name}`}
                  title={`${OPPHAV} i «${name}»`}
                  onClick={() => onReset([`${s}/`])}
                >
                  <Icon name="oppdater" small />
                </button>
              )}
            </li>
          ))}
        </ul>
        {(dok.own.length > 0 || dok.gone.length > 0 || sure) && (
          <div className="ri-null">
            {sure ? (
              <>
                <p>
                  Alt du har skrive og flytta på arket, blir borte. Funna og kommentarane deira
                  står.
                </p>
                <button
                  type="button"
                  className="btn sm fare"
                  onClick={() => {
                    setSure(false);
                    onReset(['alt']);
                  }}
                >
                  Nullstill rapporten
                </button>
                <button type="button" className="btn sm" onClick={() => setSure(false)}>
                  Avbryt
                </button>
              </>
            ) : (
              <button type="button" className="linkbtn" onClick={() => setSure(true)}>
                Nullstill rapporten
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
