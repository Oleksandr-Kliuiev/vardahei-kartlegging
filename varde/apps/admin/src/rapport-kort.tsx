// One card of the report builder (2.24, the concept's `byggKort`): «med», the title, the state of the
// comment, the level, source and due, and the comment for the client with «Skriv forslag» / «Skriv på
// nytt» / «Godkjenn». The concept had area, due, title and action line ready-made; real sources do not,
// so every text that reaches the sheet is editable here too (area, level, due, «Tilrådd oppfølging»,
// and the title behind its pencil), and the note «Til oss» is a field of its own that never reaches
// the sheet. The level is said in the portal's words (Eitt språk, 2.28).
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './icons.js';
import { goTo } from './nav.js';
import { KJELDE, NIVA_REKKJE } from './innsikt-models.js';
import { NivaMerke, useSprak } from './sprak-val.js';
import { type Key, type RapportLagring } from './rapport-lagring.js';
import { AREAS, DUES, NAAR, OMR, type Shown, STATUS } from './rapport-models.js';

// Optional prompts share the actual client comment. There is only one draft, backup and approval.
const prompts = [
  'Kvifor er det viktig?',
  'Kven har ansvaret?',
  'Når skal det vere gjort?',
  'Korleis veit vi at det er gjort?',
];
function FollowUp({
  comment,
  interview,
  write,
}: {
  comment: string;
  /** The point comes from a conversation: the report never says who said it (08.12). */
  interview: boolean;
  write: (value: string) => void;
}) {
  const lines = comment.split('\n');
  return (
    <details className="bk-avtale">
      <summary>Avtale med kunden · valfritt</summary>
      <p className="forklaring">
        Det du fyller ut, blir ein del av kommentaren ovanfor. Skriv berre det de har avklart.
        {interview && ' Punktet kjem frå ein samtale: skriv ikkje kven som sa det.'}
      </p>
      {prompts.map((label) => {
        const prefix = label + ' ';
        const at = lines.findIndex((line) => line.startsWith(prefix));
        return (
          <label key={label}>
            {label}
            <input
              type="text"
              value={at < 0 ? '' : lines[at]!.slice(prefix.length)}
              onChange={(e) => {
                const text = e.currentTarget.value;
                const next = comment ? [...lines] : [];
                if (at < 0) next.push(prefix + text);
                else if (text) next[at] = prefix + text;
                else next.splice(at, 1);
                write(next.join('\n'));
              }}
            />
          </label>
        );
      })}
    </details>
  );
}

/** A textarea that grows with its text (the concept's `tilpass`). */
function Tekst(p: {
  id?: string;
  value: string;
  label: string;
  placeholder?: string;
  rows?: number;
  limit?: number;
  autoFocus?: boolean;
  onChange: (v: string) => void;
  onFocus?: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const counter = useId();
  useLayoutEffect(() => {
    const t = ref.current;
    if (!t) return;
    const fit = () => {
      t.style.height = 'auto';
      t.style.height = `${t.scrollHeight + 2}px`;
    };
    fit();
    // A narrower field wraps its text onto more lines (a window made smaller, a phone turned).
    if (typeof ResizeObserver === 'undefined') return;
    let width = t.clientWidth;
    const seen = new ResizeObserver(() => {
      if (t.clientWidth === width) return;
      width = t.clientWidth;
      fit();
    });
    seen.observe(t);
    return () => seen.disconnect();
  }, [p.value]);
  return (
    <>
      <textarea
        aria-invalid={p.value.length > (p.limit ?? 4000) || undefined}
        ref={ref}
        id={p.id}
        rows={p.rows ?? 3}
        aria-label={p.label}
        aria-describedby={counter}
        placeholder={p.placeholder}
        autoFocus={p.autoFocus}
        value={p.value}
        onChange={(e) => p.onChange(e.target.value)}
        onFocus={p.onFocus}
      />
      <small className="bk-lengd" id={counter}>
        {p.value.length} / {p.limit ?? 4000}
      </small>
    </>
  );
}

/** A text another screen changed while this one had it open (the words of «Samtalar»). */
export function Konflikt({ store, field }: { store: RapportLagring; field: Key }) {
  const error = store.rejected.get(field);
  if (error)
    return (
      <p role="alert" className="felt-feil">
        Ikkje lagra. {error}
      </p>
    );
  const c = store.conflicts.get(field);
  if (!c) return null;
  if (c.rejected)
    return (
      <div className="sm-konflikt" role="alert">
        <p>
          <b>Teksten er ikkje lagra.</b> {c.rejected} Du kan rette teksten her.
        </p>
        <button
          type="button"
          className="btn sm ghost"
          onClick={() => store.resolve(field, 'theirs')}
        >
          Bruk sist lagra tekst
        </button>
      </div>
    );
  return (
    <div className="sm-konflikt" role="alert">
      <p>
        <b>{c.by ?? 'Nokon'} har endra dette feltet på ein annan skjerm.</b> Der står no: «
        {typeof c.theirs === 'string' && c.theirs ? c.theirs : 'tomt felt'}». Teksten din står her
        til du har valt.
      </p>
      <div className="knappar">
        <button type="button" className="btn sm" onClick={() => store.resolve(field, 'mine')}>
          Behald mitt
        </button>
        <button
          type="button"
          className="btn sm ghost"
          onClick={() => store.resolve(field, 'theirs')}
        >
          Bruk deira
        </button>
      </div>
    </div>
  );
}

export function RapportKort({
  h,
  store,
  writing,
  onDraft,
  onApprove,
  onFocus,
}: {
  h: Shown;
  store: RapportLagring;
  writing: boolean;
  onDraft: () => void;
  onApprove: () => void;
  onFocus: () => void;
}) {
  const s = useSprak();
  const key = (f: string) => `i:${h.id}:${f}`;
  const med = h.included && h.available;
  const state = writing ? 'skriv' : h.shown;
  const [cls, word] = STATUS[state];
  const title = h.title.trim() || h.title_default || '';
  const base = `bk-${h.id}`;
  const [blocked, blockLink] = useState(false);
  const source =
    '/admin/clients/' + store.client + '/dokument?punkt=' + encodeURIComponent(h.highlight);
  async function openSource(link: HTMLAnchorElement) {
    const saved = await store.flush();
    if (!link.isConnected) return;
    if (saved) goTo(source);
    else blockLink(true);
  }
  const sourceLink = h.kind === 'document' && h.available && (
    <>
      <a
        className="dok-kjelde"
        href={source}
        onClick={(e) => {
          if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          void openSource(e.currentTarget);
        }}
      >
        <Icon name="dok" small /> Vis i dokumentet
      </a>
      {blocked &&
        (store.state.kind === 'offline' ||
          store.state.kind === 'error' ||
          store.conflicts.size > 0) && (
          <p role="alert" className="dok-vent">
            Endringane er ikkje lagra. Sjekk tilkoplinga og eventuelle felt i konflikt.
          </p>
        )}
    </>
  );
  // The title is the source's own until someone wants another: the field opens from the pencil.
  const [titling, setTitling] = useState(h.kind === 'document' && h.status === 'tom');
  const [titleFocus, setTitleFocus] = useState(false);
  return (
    <article className={`bk${med ? '' : ' av'}`} id={base} aria-label={title} tabIndex={-1}>
      <div className="bk-topp">
        <label className="hake">
          <input
            id={`med-${h.id}`}
            type="checkbox"
            checked={med}
            disabled={!h.available}
            onChange={(e) => store.set(key('included'), e.target.checked)}
          />
          <b>{title || 'Kjelda er ikkje tilgjengeleg lenger'}</b>
        </label>
        {med && (
          <button
            type="button"
            className="ikonknapp"
            aria-label={`Endre tittelen: ${title}`}
            aria-expanded={titling}
            title="Endre tittelen"
            onClick={() => {
              setTitleFocus(true);
              setTitling((v) => !v);
            }}
          >
            <Icon name="blyant" small />
          </button>
        )}
        {med ? (
          <span className={`chip ${cls}`}>
            {state === 'godkjend' ? (
              <Icon name="hake" small />
            ) : state !== 'tom' && h.from === 'mal' ? (
              <Icon name="gnist" small />
            ) : null}
            {word}
          </span>
        ) : (
          <span className="chip">
            {h.available ? 'Ikkje med' : 'Kjelda er ikkje tilgjengeleg lenger'}
          </span>
        )}
      </div>
      {!med && sourceLink}
      {med && (
        <>
          {titling && (
            <div className="bk-felt bk-tittel">
              <span>Tittel i rapporten</span>
              <Tekst
                limit={300}
                value={h.title}
                rows={1}
                autoFocus={titleFocus}
                label={`Tittel i rapporten: ${title}`}
                placeholder={h.title_default ?? ''}
                onChange={(v) => store.set(key('title'), v.replace(/\s*\n+\s*/g, ' '))}
                onFocus={onFocus}
              />
            </div>
          )}
          <Konflikt store={store} field={key('title')} />
          <div className="bk-meta">
            <NivaMerke level={h.level} />
            <span>{KJELDE[h.origin]}</span>
          </div>
          {h.stale && h.shown === 'utkast' && (
            <p className="bk-endra" role="note">
              Kjelda er endra sidan du godkjende. Les over og godkjenn på nytt.
            </p>
          )}
          <div className="bk-val">
            <label>
              <span>Område</span>
              <select
                value={h.area}
                onChange={(e) => store.set(key('area'), e.target.value)}
                aria-label={`Område: ${title}`}
              >
                {AREAS.map((a) => (
                  <option key={a} value={a}>
                    {OMR[a]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Nivå</span>
              <select
                value={h.level}
                onChange={(e) => store.set(key('level'), e.target.value)}
                aria-label={`Nivå: ${title}`}
              >
                {NIVA_REKKJE.map((n) => (
                  <option key={n} value={n}>
                    {s.ord(n)}
                  </option>
                ))}
              </select>
            </label>
            {h.level !== 'ok' && (
              <label>
                <span>Når</span>
                <select
                  value={h.due ?? ''}
                  onChange={(e) => store.set(key('due'), e.target.value || null)}
                  aria-label={`Når: ${title}`}
                >
                  <option value="">Ikkje sett</option>
                  {DUES.map((d) => (
                    <option key={d} value={d}>
                      {NAAR[d]}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {h.level !== 'ok' && (
            <>
              <div className="bk-felt">
                <label>
                  <span>Tilrådd oppfølging</span>
                  <input
                    type="text"
                    aria-invalid={h.action.length > 300 || undefined}
                    aria-describedby={`${base}-tiltak-lengd`}
                    value={h.action}
                    onChange={(e) => store.set(key('action'), e.target.value)}
                    onFocus={onFocus}
                  />
                </label>
                <small className="bk-lengd" id={`${base}-tiltak-lengd`}>
                  {h.action.length} / 300
                </small>
              </div>
              {!h.due && h.action.trim() && (
                <p className="muted">
                  Tiltaket står under «Utan frist» når prioriterte tiltak er med.
                </p>
              )}
              <Konflikt store={store} field={key('action')} />
            </>
          )}
          {h.excerpt && (
            <div className="dok-utdrag">
              <b>Utdrag · kjem ikkje med i rapporten</b>
              <blockquote>{h.excerpt}</blockquote>
              {sourceLink}
            </div>
          )}
          {writing ? (
            <div className="skriv" role="status">
              <span className="sr-only">Skriv eit forslag</span>
              <span className="skimmer" style={{ width: '94%' }} />
              <span className="skimmer" style={{ width: '80%' }} />
              <span className="skimmer" style={{ width: '88%' }} />
            </div>
          ) : (
            <Tekst
              id={`kom-${h.id}`}
              value={h.comment}
              label={`Kommentar til kunden: ${title}`}
              placeholder={
                h.kind === 'document'
                  ? 'Skriv med eigne ord kva kunden bør vite.'
                  : 'Skriv kommentaren til kunden, eller trykk «Skriv forslag».'
              }
              onChange={(v) => store.set(key('comment'), v)}
              onFocus={onFocus}
            />
          )}
          <Konflikt store={store} field={key('comment')} />
          {!writing && h.level !== 'ok' && (
            <FollowUp
              comment={h.comment}
              interview={h.kind === 'interview'}
              write={(v) => store.set(key('comment'), v)}
            />
          )}
          {!writing && (
            <div className="bk-handl">
              {h.kind !== 'document' && h.shown === 'tom' && (
                <button type="button" className="btn sm ai" onClick={onDraft}>
                  <Icon name="gnist" small />
                  Skriv forslag
                </button>
              )}
              {h.shown === 'utkast' && (
                <button
                  type="button"
                  className="btn sm primary"
                  disabled={store.blocked}
                  onClick={onApprove}
                >
                  <Icon name="hake" small />
                  Godkjenn
                </button>
              )}
              {h.kind !== 'document' && h.shown !== 'tom' && (
                <button type="button" className="btn sm" onClick={onDraft}>
                  <Icon name="gnist" small />
                  Skriv på nytt
                </button>
              )}
            </div>
          )}
          <div className="internt">
            <b>Til oss · kjem ikkje med i rapporten</b>
            <Tekst
              value={h.note}
              rows={1}
              label={`Til oss: ${title}`}
              onChange={(v) => store.set(key('note'), v)}
            />
          </div>
          <Konflikt store={store} field={key('note')} />
        </>
      )}
    </article>
  );
}
