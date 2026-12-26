// One line of what waits: on «I dag» for every client, on a client's «Status» for that one.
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

export function TingRad({ t }: { t: Ting }) {
  const body = (
    <>
      <span className={t.nar === 0 ? 'ting-ikon sein' : 'ting-ikon'} aria-hidden="true">
        <Icon name={t.icon} small />
      </span>
      <span className="ting-tekst">
        <b>
          {t.who && (
            <>
              {t.who} <span className="ting-skilje">·</span>{' '}
            </>
          )}
          {t.title}
        </b>
        <small>{t.text}</small>
      </span>
      {t.to && (
        <span className="ting-gaa" aria-hidden="true">
          <Icon name="chev" small />
        </span>
      )}
    </>
  );
  return t.to ? (
    <a
      className="ting"
      href={t.to}
      onClick={(e) => {
        follow(e, t.to!);
        goDown(t.to!);
      }}
    >
      {body}
    </a>
  ) : (
    <div className="ting">{body}</div>
  );
}
