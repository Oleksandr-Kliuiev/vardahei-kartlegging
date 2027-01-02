// «Søk eller gjer noko» (⌘K; 2.36, the portal concept of 23.12): what waits, with its button, and everything that
// has a page or can be made. What waits is the same list as «I dag», so a reminder can be sent from any page.
import { useEffect, useRef, useState } from 'react';
import { animate, ease } from '@varde/ui/motion';
import { useArbeid } from './arbeid.js';
import type { Act } from './idag-saker.js';
import { Icon, type IconName } from './icons.js';
import { flatNorsk } from './norsk.js';
import { clientOf, SLAG, type Slag } from './nytt.js';
import { useClients, useRounds, useSurveys } from './queries.js';
import { useInterviewRounds } from './samtale-models.js';
import { SECTIONS } from './shell.js';
import { useWork } from './ventar.js';
import { holdFocus } from './widgets.js';

type Does = { to: string } | { key: string; own: Exclude<Act, { to: string }> } | { make: Slag };
interface Hit {
  id: string;
  label: string;
  /** At the end of the line: what kind of thing it is, or what an action is about. */
  hint: string;
  icon: IconName;
  does: Does;
  /** Found by these words too: old names, and what an action is about. */
  words?: string;
}
const place = (label: string, hint: string, to: string, icon: IconName, words = ''): Hit => ({
  id: to,
  label,
  hint,
  icon,
  does: { to },
  words,
});
/** Views inside the places. Those that had a place of their own in the menu are found by that name. */
const VIEWS: Hit[] = [
  place('Kva som kjem', 'I dag', '/admin?vis=kjem', 'kalender', 'tiltak opplegg planlagt'),
  place('Samtalar', 'Rundar', '/admin/rounds?slag=samtalar', 'prat', 'samtalerundar'),
  place('Oversikt over samtalar', 'Rundar', '/admin/samtalar/oversikt', 'graf'),
  place('Samtaleguidar', 'Skjema og lister', '/admin/surveys/guidar', 'prat'),
  place('Sjekklister', 'Skjema og lister', '/admin/surveys/sjekklister', 'teknisk'),
  place('Rapportmalar', 'Skjema og lister', '/admin/surveys/malar', 'mal'),
  place(
    'Funn og tiltak',
    'Skjema og lister',
    '/admin/surveys/funn',
    'lyspare',
    'funn-reglar reglar',
  ),
  place(
    'Tiltakskatalog',
    'Skjema og lister',
    '/admin/surveys/funn#tiltakskatalog',
    'tiltak',
    'råd',
  ),
  place('Papirkorg', 'Skjema og lister', '/admin/surveys/papirkorg', 'slett', 'sletta utkast'),
  place('Eksport', 'Personvern', '/admin/personvern/eksport', 'ned'),
  place('Sletting', 'Personvern', '/admin/personvern/sletting', 'slett'),
  place('Kontaktar', 'Personvern', '/admin/personvern/kontaktar', 'folk'),
  place('Logg', 'Personvern', '/admin/personvern/logg', 'dok'),
  place(
    'Korleis vi vurderer',
    'Innstillingar',
    '/admin/settings/vurdering',
    'info',
    'poeng soner grenser',
  ),
];
/** Shown before anything is written: as many as can be read at a glance. */
const FIRST = 8;
const MOST = 20;

/** How well a line fits what is written: it starts with it, a word of it does, or it only holds it. A name that is
 * written opens what has the name, before what can be done with it: Enter must do nothing nobody asked for. */
export function fit(label: string, terms: readonly string[]) {
  const text = flatNorsk(label);
  if (text.startsWith(terms.join(' '))) return 0;
  const words = text.split(/[^\p{L}\p{N}]+/u);
  return terms.every((t) => words.some((w) => w.startsWith(t))) ? 1 : 2;
}

interface Props {
  path: string;
  /** What waits is found when it is asked for, and not shown before. */
  quiet?: boolean;
  onClose: () => void;
  go: (to: string) => void;
  /** Something to make that belongs to one client: which one is asked next. */
  onMake: (slag: Slag) => void;
}
export function Palette({ open, ...props }: Props & { open: boolean }) {
  return open ? <Sok {...props} /> : null;
}

function Sok({ path, quiet, onClose, go, onMake }: Props) {
  const [q, setQ] = useState('');
  /** The line Enter takes, by what it is. Before anything is written there is none; a line that is gone takes
   * nothing with it: Enter does what was seen and asked for, or nothing. */
  const [chosen, choose] = useState<string | null>(null);
  /** Enter came before the names did: it opens what is found when they are here. */
  const [eager, setEager] = useState(false);
  const { act } = useArbeid();
  const work = useWork(true);
  const talks = useInterviewRounds();
  const clients = useClients(),
    rounds = useRounds(),
    surveys = useSurveys();
  const box = useRef<HTMLDivElement>(null),
    input = useRef<HTMLInputElement>(null),
    list = useRef<HTMLUListElement>(null);
  const [opener] = useState(() => document.activeElement);
  const inSight = () =>
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView?.({ block: 'nearest' });
  useEffect(() => {
    const back = holdFocus(box.current!, opener, '.palett-bakgrunn');
    input.current?.focus();
    void animate(
      box.current,
      [
        { opacity: 0, transform: 'translateX(-50%) scale(.97) translateY(-6px)' },
        { opacity: 1, transform: 'translateX(-50%)' },
      ],
      { duration: 380, easing: ease.fjor, fill: 'none' },
      // The arrows may have been used while the box was opening, when it had another size.
    ).then(() => void inSight());
    return back;
  }, [opener]);
  const terms = flatNorsk(q).trim().split(/\s+/).filter(Boolean);
  const everyone = clients.data ?? [];
  const active = everyone.filter((c) => !c.archived_at);
  const here = active.find((c) => c.id === clientOf(path));
  const wantReport = terms.some((word) => word.startsWith('rapport'));
  // Not before the names: a client that is written must not find only what can be done with it.
  const acts = (clients.isPending ? [] : work.all()).flatMap((t): Hit[] =>
    t.act
      ? [
          {
            id: `gjer:${t.key}`,
            label: `${t.act.word}: ${t.who || t.title}`,
            hint: t.who ? t.title : t.text,
            icon: t.icon,
            does: 'to' in t.act ? { to: t.act.to } : { key: t.key, own: t.act },
            words: `${t.title} ${t.text}`,
          },
        ]
      : [],
  );
  const pages: Hit[] = [
    ...SECTIONS.map((s) => place(s.label, 'Side', s.url, s.icon)),
    ...VIEWS,
    ...SLAG.map((s) => ({
      id: `lag:${s.label}`,
      label: s.ny,
      // Some are for no client, also on the page of one.
      hint: here && s.to(here.id) !== s.to(null) ? here.name : 'Lag',
      icon: s.icon,
      does: { make: s },
      words: s.words ?? '',
    })),
  ];
  const named: Hit[] = [
    ...everyone.map((c) => place(c.name, 'Kunde', `/admin/clients/${c.id}`, 'bygg')),
    ...acts,
    ...active.map((c) =>
      place(`Funn hos ${c.name}`, 'Kunde', `/admin/clients/${c.id}/funn`, 'lyspare'),
    ),
    ...(rounds.data ?? []).map((r) => place(r.name, 'Runde', `/admin/rounds/${r.id}`, 'flagg')),
    ...(Array.isArray(talks.data) ? talks.data : []).map((r) =>
      place(r.name, 'Samtalar', `/admin/samtalar/runde/${r.id}`, 'prat'),
    ),
    // A survey opens where it is worked on: the draft when there is one, else the newest version.
    ...(surveys.data ?? []).flatMap((s) => {
      const target = s.draft?.id ?? s.versions[0]?.id;
      return target
        ? [
            place(
              s.title ?? s.key,
              s.audience === 'interview' ? 'Samtaleguide' : 'Skjema',
              `/admin/surveys/${target}`,
              'skjema',
            ),
          ]
        : [];
    }),
    ...pages,
    ...(wantReport ? (rounds.data ?? []) : [])
      .filter((r) => r.status === 'closed' || r.status === 'archived')
      .map((r) => ({
        ...place(`Rapportane frå «${r.name}»`, 'Runde', `/admin/rounds/${r.id}/kundar`, 'dok'),
        words: 'rapport frå runden',
      })),
    ...(wantReport ? everyone : active).map((c) =>
      place(
        `Samla kunderapport · ${c.name}`,
        'Til kunden',
        `/admin/clients/${c.id}/rapport`,
        'dok',
        'rapportar',
      ),
    ),
  ];
  const found = named
    .filter((h) => {
      const text = flatNorsk(`${h.label} ${h.words ?? ''}`);
      return terms.every((term) => text.includes(term));
    })
    .map((h) => ({ h, at: fit(h.label, terms) }))
    .sort((a, b) => a.at - b.at)
    .map(({ h }) => h);
  const hits = terms.length
    ? found.slice(0, MOST)
    : [...(quiet ? [] : acts), ...pages].slice(0, FIRST);
  const more = terms.length ? found.length - hits.length : 0;
  const first = terms.length > 0 ? (hits[0]?.id ?? null) : null;
  const sel = hits.findIndex((h) => h.id === (chosen ?? first));
  // The first line of what is found is the one, until somebody moves; those that come in later do not take over.
  useEffect(() => choose((now) => now ?? first), [q, first]);
  useEffect(() => {
    if (sel >= 0) void inSight();
  }, [sel, hits.length]);
  const move = (to: number) => choose(hits[Math.min(Math.max(to, 0), hits.length - 1)]?.id ?? null);
  const pick = (h: Hit | undefined) => {
    if (!h) return;
    onClose();
    const { does } = h;
    if ('to' in does) return go(does.to);
    // The search gives the page back first; what opens now takes it over from there.
    requestAnimationFrame(() => {
      if ('make' in does) {
        const to = does.make.to(here?.id ?? null);
        if (to) go(to);
        else onMake(does.make);
      } else act(does.key, does.own, opener ?? document.body);
    });
  };
  useEffect(() => {
    if (!eager || clients.isPending) return;
    setEager(false);
    const h = hits[sel];
    if (h && 'to' in h.does) pick(h);
  }, [eager, clients.isPending]);
  return (
    <>
      <div className="palett-bakgrunn" onClick={onClose} />
      <div
        className="palett"
        role="dialog"
        aria-modal="true"
        aria-label="Søk eller gjer noko"
        ref={box}
      >
        <div className="palett-sok">
          <Icon name="sok" />
          <input
            ref={input}
            type="text"
            value={q}
            placeholder="Prøv «påminning» eller eit namn"
            aria-label="Søk"
            aria-controls="palett-liste"
            aria-activedescendant={hits[sel] && `palett-${sel}`}
            autoComplete="off"
            onChange={(e) => {
              setQ(e.target.value);
              choose(null);
              setEager(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') move(sel + 1);
              else if (e.key === 'ArrowUp') move(sel - 1);
              else if (e.key === 'Enter') {
                if (hits[sel]) pick(hits[sel]);
                else if (terms.length && clients.isPending) setEager(true);
              } else if (e.key === 'Escape') onClose();
              else return;
              e.preventDefault();
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <ul className="palett-liste" id="palett-liste" role="listbox" aria-label="Treff" ref={list}>
          {hits.map((h, i) => (
            <li
              key={h.id}
              id={`palett-${i}`}
              role="option"
              aria-selected={i === sel}
              // Not when the list scrolls under a pointer that is still.
              onMouseMove={(e) => (e.movementX || e.movementY) && choose(h.id)}
              onClick={() => pick(h)}
            >
              <Icon name={h.icon} small />
              <span>{h.label}</span>
              <small>{h.hint}</small>
            </li>
          ))}
        </ul>
        {(hits.length === 0 || more > 0) && (
          <p className="palett-tom" role="status">
            {more > 0
              ? `${more} treff til. Skriv meir for å finne dei.`
              : clients.isPending
                ? 'Hentar …'
                : 'Ingen treff. Prøv namnet på ein kunde, ein runde eller eit skjema.'}
          </p>
        )}
      </div>
    </>
  );
}
