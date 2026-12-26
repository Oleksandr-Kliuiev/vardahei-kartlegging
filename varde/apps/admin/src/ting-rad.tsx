// One line of what waits: on «I dag» for every client, on a client's «Status» for that one. The line leads to
// the page it belongs to; the button does it from here (2.35).
import { useArbeid, warmPanel } from './arbeid.js';
import { Icon } from './icons.js';
import type { Ting } from './idag-saker.js';
import { follow } from './nav.js';
import './idag.css';

/** A line can lead to a place on the page it stands on; the router moves the address, not the page. */
const goDown = (to: string) => {
  const id = to.split('#')[1];
  if (id)
    requestAnimationFrame(() =>
      document.getElementById(id)?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }),
    );
};

export function TingRad({ t, first = false }: { t: Ting; first?: boolean }) {
  const { act, busy } = useArbeid();
  const body = (
    <>
      <b>
        {t.who && (
          <>
            {t.who} <span className="ting-skilje">·</span>{' '}
          </>
        )}
        {t.title}
      </b>
      <small>{t.text}</small>
    </>
  );
  const btn = {
    className: first ? 'btn primary' : 'btn',
    'aria-label': t.act && `${t.act.word}: ${[t.who, t.title].filter(Boolean).join(', ')}`,
  };
  const own = t.act;
  return (
    <div className="ting">
      <span className={t.nar === 0 ? 'ting-ikon sein' : 'ting-ikon'} aria-hidden="true">
        <Icon name={t.icon} small />
      </span>
      {t.to ? (
        <a
          className="ting-tekst"
          href={t.to}
          onClick={(e) => {
            follow(e, t.to!);
            goDown(t.to!);
          }}
        >
          {body}
        </a>
      ) : (
        <span className="ting-tekst">{body}</span>
      )}
      {own &&
        ('to' in own ? (
          <a {...btn} href={own.to} onClick={(e) => follow(e, own.to)}>
            {own.word}
          </a>
        ) : (
          <button
            {...btn}
            type="button"
            aria-busy={busy === t.key || undefined}
            onPointerEnter={warmPanel}
            onClick={(e) => act(t.key, own, e.currentTarget)}
          >
            {own.word}
          </button>
        ))}
    </div>
  );
}
