// What is chosen about a finding in the report (2.43): how serious it is, when, under which area; the words Varde has
// for it, and the note to Vardahei. What the client reads is written on the sheet, not here.
import { useState } from 'react';
import { Icon } from './icons.js';
import { NIVA_REKKJE } from './innsikt-models.js';
import { goTo } from './nav.js';
import { OmradeVal } from './omrade-val.js';
import { OPPHAV } from './rapport-mengd.js';
import { type RapportLagring } from './rapport-lagring.js';
import { DUES, NAAR, type ReportItem } from './rapport-models.js';
import { useSprak } from './sprak-val.js';
import './dokument.css';

export function RapportPunkt({
  item,
  areas,
  store,
  onChoose,
  writing,
  onDraft,
  gone,
  onShow,
  onOut,
  onBack,
}: {
  item: ReportItem;
  areas: readonly string[];
  store: RapportLagring;
  onChoose: (key: string, value: string | null) => void;
  writing: boolean;
  onDraft: () => void;
  /** Something the server writes of it has been deleted on the sheet. */
  gone: boolean;
  onShow: () => void;
  onOut: () => void;
  onBack: () => void;
}) {
  const s = useSprak();
  const key = (f: string) => `i:${item.id}:${f}`;
  const value = (f: 'level' | 'due' | 'area') => (store.value(key(f)) ?? item[f]) as string | null;
  const base = `rp-${item.id}`;
  const level = value('level');
  // The measure is written on the sheet once there is one; the first words of it are written here.
  const [missing] = useState(!item.action.trim());
  const rejected = store.rejected.get(key('action')) ?? store.rejected.get(key('note'));
  const source = `/admin/clients/${store.client}/dokument?punkt=${encodeURIComponent(item.highlight)}`;
  return (
    <div className="ri-val">
      <div className="ri-knappar">
        <button type="button" className="btn sm fare" onClick={onOut}>
          Ta ut av rapporten
        </button>
        <button type="button" className="btn sm" onClick={onShow}>
          Vis på arket
        </button>
        {gone && (
          <button type="button" className="btn sm" onClick={onBack}>
            Set inn att det som er sletta
          </button>
        )}
        {item.kind !== 'document' && item.kind !== 'manual' && (
          <button type="button" className="btn sm" disabled={writing} onClick={onDraft}>
            <Icon name={item.comment.trim() ? 'oppdater' : 'blyant'} small />
            {writing ? 'Hentar …' : item.comment.trim() ? OPPHAV : 'Skriv forslag til tekst'}
          </button>
        )}
      </div>
      <div className="ri-felt">
        <div className="ri-ein">
          <label htmlFor={`${base}-niva`}>Nivå</label>
          <select
            id={`${base}-niva`}
            value={level ?? ''}
            onChange={(e) => onChoose(key('level'), e.target.value)}
          >
            {NIVA_REKKJE.map((n) => (
              <option key={n} value={n}>
                {s.ord(n)}
              </option>
            ))}
          </select>
        </div>
        {level !== 'ok' && (
          <div className="ri-ein">
            <label htmlFor={`${base}-naar`}>Når</label>
            <select
              id={`${base}-naar`}
              value={value('due') ?? ''}
              onChange={(e) => onChoose(key('due'), e.target.value || null)}
            >
              <option value="">Utan frist</option>
              {DUES.map((d) => (
                <option key={d} value={d}>
                  {NAAR[d]}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="ri-ein">
          <label htmlFor={`${base}-omrade`}>Område</label>
          <OmradeVal
            id={`${base}-omrade`}
            value={value('area') ?? 'anna'}
            known={areas}
            onChange={(area) => onChoose(key('area'), area)}
          />
        </div>
        {missing && level !== 'ok' && (
          <div className="ri-ein">
            <label htmlFor={`${base}-tiltak`}>Tiltak</label>
            <input
              id={`${base}-tiltak`}
              type="text"
              maxLength={300}
              placeholder="Kva bør gjerast?"
              value={store.text(key('action'))}
              onChange={(e) => store.set(key('action'), e.target.value)}
            />
          </div>
        )}
        <div className="ri-ein">
          <label htmlFor={`${base}-notat`}>Til oss · kjem aldri med i rapporten</label>
          <textarea
            id={`${base}-notat`}
            rows={2}
            maxLength={4000}
            value={store.text(key('note'))}
            onChange={(e) => store.set(key('note'), e.target.value)}
          />
        </div>
      </div>
      {rejected && (
        <p role="alert" className="felt-feil">
          Ikkje lagra. {rejected}
        </p>
      )}
      {item.kind === 'interview' && (
        <p className="under">Punktet kjem frå ein samtale: skriv ikkje kven som sa det.</p>
      )}
      {item.excerpt && (
        <div className="dok-utdrag">
          <b>Utdrag · kjem ikkje med i rapporten</b>
          <blockquote>{item.excerpt}</blockquote>
          <a
            className="dok-kjelde"
            href={source}
            onClick={(e) => {
              if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              void store.flush().then((ok) => ok && goTo(source));
            }}
          >
            <Icon name="dok" small /> Vis i dokumentet
          </a>
        </div>
      )}
    </div>
  );
}
