// Oversikt (Vardestien): key numbers that roll to new values, and one trail per client with a dot per
// answer; new answers add dots as they arrive over SSE. Only aggregates from the progress API (ADR-021).
// No head count and no share of it (01.12): the clients seldom know how many they are, so the answers
// that come are the whole, and a «12 av 20» or a percentage would be a number Varde cannot stand for.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { animate, ease, reduced, stagger } from '@varde/ui/motion';
import type { Cell, Progress, Round } from './models.js';
import { Icon } from './icons.js';
import { rollTo } from './widgets.js';

const DAYS = ['sundag', 'måndag', 'tysdag', 'onsdag', 'torsdag', 'fredag', 'laurdag'];
const MONTHS = [
  'januar',
  'februar',
  'mars',
  'april',
  'mai',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'desember',
];
/** «15. oktober», with the year when it is not this year. */
export const longDate = (d: Date) =>
  `${d.getDate()}. ${MONTHS[d.getMonth()]}${d.getFullYear() === new Date().getFullYear() ? '' : ` ${d.getFullYear()}`}`;
/** The day of an answer as the API gives it («2026-10-14…»): «i dag», «14. oktober»; «–» without one. */
export const dayText = (day: string | null | undefined) => {
  if (!day) return '–';
  if (day.slice(0, 10) === new Date().toISOString().slice(0, 10)) return 'i dag';
  const [y = 0, m = 1, d = 1] = day.slice(0, 10).split('-').map(Number);
  return longDate(new Date(y, m - 1, d));
};
const greeting = (h: number) =>
  h < 10 ? 'God morgon' : h < 13 ? 'God dag' : h < 18 ? 'God ettermiddag' : 'God kveld';
const visible = (c: Cell) => (c.suppressed ? null : c.value);
/** Today as the value of a date field («2026-12-09»), the earliest day a deadline can be set to. */
export const todayValue = (now = new Date()) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
/** Calendar days from today to a deadline (0 on the day, negative after it); null without one. */
export const daysTo = (deadline: string | null, now = Date.now()) => {
  if (deadline === null) return null;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Math.round(
    (new Date(`${deadline.slice(0, 10)}T00:00:00`).getTime() - today.getTime()) / 86_400_000,
  );
};

/** Today's date and a greeting with the first name, then what the page has to say. */
export function Ingress({ name, text }: { name: string | null; text: string }) {
  const now = new Date(),
    first = name?.split(/\s+/)[0];
  const day = DAYS[now.getDay()]!;
  return (
    <p className="ingress">
      <span className="eyebrow">
        {day[0]!.toUpperCase() + day.slice(1)} {longDate(now)}
      </span>
      <br />
      {greeting(now.getHours())}
      {first ? `, ${first}` : ''}. {text}
    </p>
  );
}

/** A number that rolls from its previous value; the first one stands at once (`rollTo`). Screen
 * readers get the end value (aria-live on the card). */
function Rolling({ value }: { value: number | null }) {
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (el.current) rollTo(el.current, value, { duration: 900 });
  }, [value]);
  return <span ref={el} />;
}

/** Closed or archived: nobody answers any more, so nothing on the page is live. */
export const isDone = (round: Pick<Round, 'status'>) =>
  round.status === 'closed' || round.status === 'archived';

export function Kpis({
  clients,
  loading = false,
  round,
}: {
  clients: Progress[];
  /** The numbers are on their way: «–», not a zero that is not true. */
  loading?: boolean;
  /** A closed round says when it closed where an open one counts who answers now (09.12). */
  round?: Pick<Round, 'status' | 'closed_at'>;
}) {
  const done = !!round && isDone(round);
  const total = loading ? null : clients.reduce((s, c) => s + c.responses_total, 0);
  const withAnswers = loading ? null : clients.filter((c) => c.responses_total > 0).length;
  const active = clients.map((c) => visible(c.in_progress)).filter((v): v is number => v !== null);
  const last = clients
    .map((c) => c.last_response_day)
    .filter((d): d is string => d !== null)
    .sort()
    .at(-1);
  const lastText = dayText(last);
  return (
    <div className="flate kpi" aria-live="polite">
      <div className="kort s3 talkort">
        <span className="etikett">
          <Icon name="hake" small />
          Svar i runden
        </span>
        <span className="stort">
          <Rolling value={total} />
        </span>
        <span className="under">Dei felles spørsmåla, alle kundar</span>
      </div>
      <div className="kort s3 talkort">
        <span className="etikett">
          <Icon name="graf" small />
          Kundar med svar
        </span>
        <span className="stort">
          <Rolling value={withAnswers} /> {!loading && <small>av {clients.length}</small>}
        </span>
        <span className="under">Kundar i runden med minst eitt svar</span>
      </div>
      {done ? (
        <div className="kort s3 talkort">
          <span className="etikett">
            <Icon name="flagg" small />
            Avslutta
          </span>
          <span className="stort">{round.closed_at ? dayText(round.closed_at) : '–'}</span>
          <span className="under">Runden tek ikkje imot fleire svar</span>
        </div>
      ) : (
        <div className="kort s3 talkort">
          <span className="etikett">
            <span className="live-dot" aria-hidden="true" />
            Svarar no
          </span>
          <span className="stort">
            <Rolling value={active.length ? active.reduce((a, b) => a + b, 0) : null} />
          </span>
          <span className="under">Aktive økter siste 15 min. Under 3 blir ikkje viste</span>
        </div>
      )}
      <div className="kort s3 talkort">
        <span className="etikett">
          <Icon name="info" small />
          Siste svar
        </span>
        <span className="stort">{lastText}</span>
        <span className="under">Siste dag med innsendt svar</span>
      </div>
    </div>
  );
}

/** Dots rising to the right: one per answer, or per a few answers when the leader has many. */
const MAX_DOTS = 50;
const dotPos = (i: number, n: number): [number, number] => {
  // A single dot is the whole trail: the leader with one answer stands at the top.
  const x = n === 1 ? 98 : 2 + (96 * i) / (n - 1);
  return [x, 25 - 14 * (x / 100) + Math.sin(i * 1.3) * 1.1];
};
function MiniHiker() {
  return (
    <svg viewBox="-6 -25 14 26" width="13" height="24" aria-hidden="true">
      <line
        x1="0"
        y1="-8.5"
        x2="-1.6"
        y2="0"
        stroke="var(--ink-strong)"
        strokeWidth="2.2"
        strokeLinecap="round"
        opacity=".7"
      />
      <rect x="-4.6" y="-16.6" width="3.6" height="6.4" rx="1.4" fill="var(--sekk)" />
      <line
        x1="0"
        y1="-8.5"
        x2=".8"
        y2="-15.5"
        stroke="var(--accent)"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <line
        x1="0"
        y1="-8.5"
        x2="1.8"
        y2="0"
        stroke="var(--ink-strong)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <line
        x1="4.6"
        y1="-13.5"
        x2="5.6"
        y2="0"
        stroke="var(--stein)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <circle cx="1.4" cy="-19" r="2.6" fill="var(--hud)" />
      <path d="M-1.3,-19.4 A2.75,2.75 0 0 1 4.1,-19.4 Z" fill="var(--lue)" />
      <circle cx="1.4" cy="-22.4" r="1" fill="var(--lue)" />
    </svg>
  );
}

/** The trail of the round (01.12, after the head count went): the client with the most answers
 * stands at the top and the others as far as their answers reach beside it. Those who answer are
 * the whole, so a round of one client has its hiker at the top from the first answer. */
const trailScale = (top: number) => Math.min(top, MAX_DOTS);
function TrailRow({
  name,
  p,
  deadline,
  top,
  done,
}: {
  name: string;
  p: Progress;
  deadline: string | null;
  top: number;
  /** The round is closed: nobody is answering and no deadline is left to wait for. */
  done: boolean;
}) {
  const n = trailScale(top),
    on = top > 0 ? Math.round((p.responses_total * n) / top) : 0;
  const row = useRef<HTMLDivElement>(null),
    before = useRef<number | null>(null),
    // The length of the trail at the last render: dots added since then wait for the others to glide
    // to their new places (the scale grew with the leader) and then come in, instead of landing on them.
    length = useRef<number | null>(null);
  const grown = length.current;
  useEffect(() => {
    length.current = n;
  }, [n]);
  // New answers since the last update: the dots pop and the row flashes once.
  useLayoutEffect(() => {
    const was = before.current;
    before.current = on;
    if (was === null || on <= was || reduced() || !row.current) return;
    const dots = [...row.current.querySelectorAll('.p.on')].slice(was);
    void stagger(dots, [{ transform: 'scale(2.4)' }, { transform: 'none' }], {
      duration: 700,
      step: 60,
      easing: ease.sprett,
      fill: 'none',
    });
    void animate(
      row.current,
      [
        { background: 'color-mix(in oklab, var(--accent) 16%, transparent)' },
        { background: 'transparent' },
      ],
      { duration: 1400, fill: 'none' },
    );
  }, [on]);
  const [hx, hy] = on === 0 ? dotPos(0, 2) : dotPos(on - 1, n);
  const active = visible(p.in_progress),
    left = daysTo(deadline);
  return (
    <div
      className="spor-rad"
      ref={row}
      role="group"
      aria-label={`${name}: ${p.responses_total} svar`}
    >
      <div className="spor-namn">{name}</div>
      <div className="spor-felt" aria-hidden="true">
        <svg className="spor-line" viewBox="0 0 100 34" preserveAspectRatio="none">
          <path d="M2,25 L98,11.6" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="spor-prikkar">
          {Array.from({ length: n }, (_, i) => {
            const [x, y] = dotPos(i, n);
            return (
              <span
                key={i}
                className={`${i < on ? 'p on' : 'p'}${grown !== null && i >= grown ? ' ny' : ''}`}
                style={{ left: `${x.toFixed(2)}%`, top: `${y.toFixed(1)}px` }}
              />
            );
          })}
        </div>
        <span
          className="mini-gaar"
          style={{ left: `${hx.toFixed(2)}%`, top: `${(hy - 22).toFixed(1)}px` }}
        >
          <MiniHiker />
        </span>
      </div>
      <div className="spor-tal">
        <b>{p.responses_total} svar</b>
        <small>Siste: {dayText(p.last_response_day)}</small>
      </div>
      {!done && (
        <>
          <div className={active === null ? 'aktive skjult' : 'aktive'}>
            {active === null ? (
              <span title="Færre enn tre blir ikkje viste">–</span>
            ) : (
              <>
                <span className="live-dot" aria-hidden="true" />
                {active} no
              </>
            )}
          </div>
          <div className={left !== null && left <= 10 ? 'frist snart' : 'frist'}>
            {left === null
              ? 'Inga frist'
              : left < 0
                ? 'Frist gått ut'
                : left <= 10
                  ? `Om ${left} ${left === 1 ? 'dag' : 'dagar'}`
                  : longDate(new Date(deadline!))}
          </div>
        </>
      )}
    </div>
  );
}

export function ClientTrails({ round, clients }: { round: Round; clients: Progress[] }) {
  const top = Math.max(0, ...clients.map((c) => c.responses_total));
  const many = top > MAX_DOTS;
  const done = isDone(round);
  return (
    <section className={done ? 'kort s12 stigen ferdig' : 'kort s12 stigen'}>
      <div className="kort-hovud">
        <h2>Stigen per kunde</h2>
        <p>
          {many ? 'Kvar prikk står for fleire svar.' : 'Éin prikk per svar.'} Kunden med flest svar
          står på toppen, dei andre så langt svara deira rekk.
        </p>
      </div>
      <div className="kort-innhald">
        <div className="fjellbord-hovud" aria-hidden="true">
          <span>Kunde</span>
          <span>Svar</span>
          <span />
          {!done && (
            <>
              <span>Aktive</span>
              <span>Frist</span>
            </>
          )}
        </div>
        <div className="fjellbord">
          {round.round_clients.map((rc) => {
            const p = clients.find((c) => c.round_client_id === rc.id);
            return p ? (
              <TrailRow
                key={rc.id}
                name={rc.client.name}
                p={p}
                deadline={rc.deadline}
                top={top}
                done={done}
              />
            ) : null;
          })}
        </div>
        <p className="forklaring">
          {done
            ? 'Runden er avslutta. Svara per person ligg under «Resultat» og blir logga når nokon opnar dei.'
            : 'Aktive økter (folk som svarar akkurat no) under 3 blir ikkje viste («–»). Svara per person ligg under «Resultat» og blir logga når nokon opnar dei. Varde har inga liste over kven som skal svare, og veit difor ikkje kven som manglar: be leiaren hos kunden minne på undersøkinga (fana «Utsending»: Påminning).'}
        </p>
      </div>
    </section>
  );
}
