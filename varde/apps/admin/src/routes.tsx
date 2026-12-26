// The pages of the admin by address (2.17; seven places since 2.36): five for the work and two below, each round and
// client with its own page, so nothing asks for the round or the client again. Every address there has been leads to
// where its page is now, without a new history entry.
import { lazy, useCallback, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { IdagPage } from './idag-page.js';
import { Icon } from './icons.js';
import { Landskap } from './landskap.js';
import { follow, replaceTo, useTitle } from './nav.js';
import { PERSONVERN, PersonvernPage, personvernTab } from './personvern-page.js';
import { useRounds } from './queries.js';
import { sectionOf } from './shell.js';
import { Faner } from './widgets.js';

// Keep I dag and navigation available if a later download fails: no connection for a moment, or a new
// release that took its files. The page comes with a reload, which also brings the styles and the new
// release, but only when Varde answers: the browser's own error page would take the rest away. It comes by
// itself when the connection is back, or when the person opens the page again (14.12: the failure stayed).
export function pageOnDemand<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  let seen = false;
  function Missing() {
    const [down, setDown] = useState(false);
    const again = useCallback(async () => {
      const answers = await fetch('/health', { cache: 'no-store' }).then(
        () => true,
        () => false,
      );
      if (answers) window.location.reload();
      else setDown(true);
    }, []);
    useEffect(() => {
      const retry = () => void again();
      // Met again on a later visit. A new failure waits for the person, so this never goes in circles.
      if (seen) retry();
      window.addEventListener('online', retry);
      return () => {
        window.removeEventListener('online', retry);
        setTimeout(() => (seen = true)); // Not between the two runs of StrictMode.
      };
    }, [again]);
    return (
      <section className="kort del" role="alert">
        <p>
          {down
            ? 'Får framleis ikkje kontakt med Varde. Sida kjem når nettet er tilbake.'
            : 'Vi fekk ikkje lasta inn sida. Sjekk sambandet og prøv igjen.'}
        </p>
        <button type="button" className="btn" onClick={() => void again()}>
          Prøv igjen
        </button>
      </section>
    );
  }
  let ready: ComponentType<Props> | undefined;
  const fetched = async () => (ready = await load());
  const Later = lazy(async () => {
    try {
      return { default: await fetched() };
    } catch {
      return { default: Missing };
    }
  });
  // A page that is here already is shown at once: React holds a fallback for 300 ms once it has been shown, also
  // for a file that came long before. The choice stands for as long as the page does.
  function OnDemand(props: Props) {
    const [Page] = useState<ComponentType<Props>>(() => ready ?? Later);
    return <Page {...props} />;
  }
  return Object.assign(OnDemand, { load: fetched });
}
/** The pointer is on a link: the file of its page is on the way before the press, so the page is there at once. */
export function warm(href: string) {
  const { pathname, search } = new URL(href, window.location.href);
  const to = moved(pathname, search)?.split('?')[0] ?? pathname;
  const page = AHEAD.find(([pattern]) => pattern.test(to))?.[1];
  // Not there now (no connection): the page itself says so when it is opened.
  void page?.load().catch(() => undefined);
}

const FindingsPage = pageOnDemand(async () => (await import('./funn-page.js')).FindingsPage);
const KundarPage = pageOnDemand(async () => (await import('./kundar-page.js')).KundarPage);
const KundePage = pageOnDemand(async () => (await import('./kunde-page.js')).KundePage);
const RundarPage = pageOnDemand(async () => (await import('./rundar-page.js')).RundarPage);
const RundePage = pageOnDemand(async () => (await import('./runde-page.js')).RundePage);
const OppsummeringPage = pageOnDemand(
  async () => (await import('./samtale-oppsummering.js')).OppsummeringPage,
);
const OversiktPage = pageOnDemand(async () => (await import('./samtale-oversikt.js')).OversiktPage);
const SamtalePage = pageOnDemand(async () => (await import('./samtale-page.js')).SamtalePage);
const ReferatPage = pageOnDemand(async () => (await import('./samtale-referat.js')).ReferatPage);
const SamtaleRundePage = pageOnDemand(
  async () => (await import('./samtale-runde-page.js')).SamtaleRundePage,
);
const SeminarPage = pageOnDemand(async () => (await import('./seminar-page.js')).SeminarPage);
const SurveysPage = pageOnDemand(async () => (await import('./surveys-page.js')).SurveysPage);
const SjekklisterPage = pageOnDemand(
  async () => (await import('./sjekklister-page.js')).SjekklisterPage,
);
const VerkstadPage = pageOnDemand(async () => (await import('./verkstad-page.js')).VerkstadPage);
const SettingsPage = pageOnDemand(async () => (await import('./settings-page.js')).SettingsPage);
const VurderingPage = pageOnDemand(async () => (await import('./vurdering-page.js')).VurderingPage);

const AHEAD: readonly (readonly [RegExp, { load: () => Promise<unknown> }])[] = [
  [/^\/admin\/clients$/, KundarPage],
  [/^\/admin\/clients\/./, KundePage],
  [/^\/admin\/rounds$/, RundarPage],
  [/^\/admin\/rounds\/./, RundePage],
  [/^\/admin\/samtalar\/runde\//, SamtaleRundePage],
  [/^\/admin\/seminars/, SeminarPage],
  [/^\/admin\/surveys(\/guidar)?$/, SurveysPage],
  [/^\/admin\/surveys\/sjekklister$/, SjekklisterPage],
  [/^\/admin\/surveys\/funn$/, FindingsPage],
  [/^\/admin\/surveys\/[0-9a-f-]{36}$/i, VerkstadPage],
  [/^\/admin\/settings$/, SettingsPage],
];

export interface Page {
  element: ReactNode;
  /** The shell writes this heading; the page of one round, client or survey writes its own.
   * `doc` names the view in the tab title when one heading has several views. */
  heading: { title: string; intro?: string | undefined; doc?: string } | null;
  /** The workshop: wider than the reading width of other pages. */
  wide?: boolean;
  /** A conversation at the table and its summary (2.20): the whole window, without the menu and the
   * top line; the page's own bar leads back. */
  focus?: boolean;
}

const ID = '([0-9a-f-]{36})';
const match = (path: string, pattern: string) => new RegExp(`^${pattern}$`, 'i').exec(path);

/** An address with these questions; those without an answer are left out. */
function ask(path: string, questions: Record<string, string | null | undefined>) {
  const q = new URLSearchParams(
    Object.entries(questions).filter((e): e is [string, string] => typeof e[1] === 'string'),
  ).toString();
  return path + (q && `?${q}`);
}

/** Where an earlier address leads now, when the new place is known without data. */
export function moved(path: string, search: string): string | null {
  const q = new URLSearchParams(search);
  if (path === '/admin/findings') return ask('/admin/surveys/funn', { rule: q.get('rule') });
  // Until 2.36: «Samtalar» and «Tiltak» had places of their own, check lists were a setting, and a guide for
  // conversations was one of the surveys.
  if (path === '/admin/tiltak') return ask('/admin', { vis: 'kjem', ny: q.get('ny') });
  if (path === '/admin/settings/sjekklister') return '/admin/surveys/sjekklister';
  if (path === '/admin/surveys' && q.get('ny') === 'interview') return '/admin/surveys/guidar?ny=1';
  const ended = match(path, `/admin/samtalar/runde/${ID}/innstillingar`);
  if (ended) return `/admin/samtalar/runde/${ended[1]}/kundar`;
  // The tabs of a round until 2.36. The client they were about is marked, and its text is in the panel.
  const tab = match(path, `/admin/rounds/${ID}/(framdrift|utsending|rapportar)`);
  if (tab) {
    const kunde = q.get('kunde');
    return ask(`/admin/rounds/${tab[1]}/kundar`, {
      vald: kunde ?? q.get('vald'),
      gjer:
        tab[2] !== 'utsending' || !kunde || q.get('oppgave') === 'opne'
          ? null
          : q.get('tekst') === 'invitasjon' || q.get('oppgave') === 'invitasjon'
            ? 'invitasjon'
            : 'paminning',
      vis: tab[2] === 'framdrift' ? 'framdrift' : null,
    });
  }
  // «Innsikt» and the findings of a seminar's client became «Funn» (2.34).
  const client = match(path, `/admin/clients/${ID}(/innsikt)?`);
  if (client && (client[2] || q.has('funn') || q.has('runde')))
    return ask(`/admin/clients/${client[1]}/funn`, {
      runde: q.get('runde') || null,
      fokus: client[2] ? null : '1',
    });
  if (path === '/admin/export') return '/admin/personvern/eksport';
  if (path === '/admin/deletion') return '/admin/personvern/sletting';
  const round = q.get('round');
  if (path === '/admin/dashboard' && round && /^[0-9a-f-]{36}$/i.test(round))
    return `/admin/rounds/${round}/resultat`;
  // «Samtalar» chose its round with ?runde= until 10.11; a round has its own page now.
  const runde = q.get('runde');
  if (runde && /^[0-9a-f-]{36}$/i.test(runde)) {
    if (path === '/admin/samtalar') return `/admin/samtalar/runde/${runde}`;
    if (path === '/admin/samtalar/oversikt')
      return `/admin/samtalar/runde/${runde}/oversikt${q.get('pagaande') === '1' ? '?pagaande=1' : ''}`;
  }
  if (path === '/admin/samtalar')
    return ask('/admin/rounds', { slag: 'samtalar', ny: q.get('ny'), kundar: q.get('kundar') });
  return null;
}

/** Swaps the address once the place is known; until then the page says where it goes. */
function Flytt({ to }: { to: string | null }) {
  useEffect(() => {
    if (to) replaceTo(to);
  }, [to]);
  return (
    <section className="del">
      <p role="status">Opnar den nye staden for sida …</p>
    </section>
  );
}

/** «Dashbord» and «Rapportar» lived outside the rounds; they now open on the round they show. */
function FlyttRunde({ kind, rc }: { kind: 'resultat' | 'rapportar'; rc?: string | undefined }) {
  const rounds = useRounds();
  const list = rounds.data;
  let to: string | null = null;
  if (list) {
    const round =
      kind === 'resultat'
        ? (list.find((r) => r.has_data) ?? list.find((r) => r.status === 'open') ?? list[0])
        : rc
          ? list.find((r) => r.round_clients.some((c) => c.id === rc))
          : list.find(
              (r) =>
                ['closed', 'archived'].includes(r.status) &&
                r.round_clients.some((c) => c.released),
            );
    to = round
      ? `/admin/rounds/${round.id}/${kind === 'rapportar' && !rc ? 'kundar' : kind}${rc && round.round_clients.some((c) => c.id === rc) ? `/${rc}` : ''}`
      : '/admin/rounds';
  }
  if (rounds.error) to = '/admin/rounds';
  return <Flytt to={to} />;
}

const INNSTILLINGAR_FANER = [
  ['/admin/settings', 'Innstillingar'],
  ['/admin/settings/vurdering', 'Korleis vi vurderer'],
] as const;

/** The page of an address, or a pointer to where it moved. */
export function resolve(path: string, search: string): Page {
  const section = sectionOf(path);
  const heading = section
    ? { title: section.title ?? section.label, intro: section.intro }
    : { title: 'Sida finst ikkje' };
  const page = (element: ReactNode, own?: Page['heading']): Page => ({
    element,
    heading: own === undefined ? heading : own,
  });
  const to = moved(path, search);
  if (to) return page(<Flytt to={to} />, { title: 'Flyttar …' });
  if (path === '/admin/dashboard')
    return page(<FlyttRunde kind="resultat" />, { title: 'Flyttar …' });
  const report = match(path, `/admin/reports(?:/${ID})?`);
  if (report) return page(<FlyttRunde kind="rapportar" rc={report[1]} />, { title: 'Flyttar …' });
  if (path === '/admin') return page(<IdagPage search={search} />, null);
  // «Skjema og lister» (2.36): each part writes the heading they share, with its own button beside it.
  if (path === '/admin/surveys') return page(<SurveysPage key="skjema" />, null);
  if (path === '/admin/surveys/guidar')
    return page(<SurveysPage key="guidar" view="guidar" />, null);
  if (path === '/admin/surveys/papirkorg')
    return page(<SurveysPage key="papirkorg" view="papirkorg" />, null);
  if (path === '/admin/surveys/sjekklister') return page(<SjekklisterPage />, null);
  if (path === '/admin/surveys/funn') return page(<FindingsPage />, null);
  // The server and what the workshop keeps for a version know its id in small letters, whatever the address.
  const workshop = match(path, `/admin/surveys/${ID}`)?.[1]?.toLowerCase();
  if (workshop)
    return {
      element: <VerkstadPage key={workshop} id={workshop} />,
      heading: null,
      wide: true,
    };
  if (path === '/admin/rounds') {
    // Another kind of round is another list on the same page; a new round asked for is a page of its own.
    const own = new URLSearchParams(search);
    own.delete('slag');
    return page(<RundarPage key={own.toString()} search={search} />, null);
  }
  const round = match(path, `/admin/rounds/${ID}(?:/([a-z]+)(?:/${ID})?)?`);
  if (round)
    return page(
      <RundePage key={round[1]} id={round[1]!} tab={round[2]} rc={round[3]} search={search} />,
      null,
    );
  if (path === '/admin/clients') return page(<KundarPage />, null);
  // Deep links to the client's overview, findings, conversations, reviews, report, plan and documents.
  const client = match(
    path,
    `/admin/clients/${ID}(?:/(funn|samtalar|teknisk|dokument|rapport|tiltaksplan|til-kunden))?`,
  );
  if (client)
    return page(
      <KundePage key={client[1]} id={client[1]!} tab={client[2]} search={search} />,
      null,
    );
  const seminar = match(path, `/admin/seminars(?:/${ID})?`);
  if (seminar) return page(<SeminarPage id={seminar[1]} />, null);
  // Conversations (2.20) are a kind of round (2.36): one round has its own page with «Kundar» and «Resultat», as a
  // round of surveys has. One conversation and its summary write their own heading and fill the window (focus mode
  // of the concept); the referat is in the normal frame.
  if (path === '/admin/samtalar/oversikt')
    return page(<OversiktPage search={search} />, {
      title: 'Oversikt over alle samtalane',
      intro:
        'Berre fullførte samtalar, med mindre du tek med dei som pågår. Klikk på ei rute for å opne svaret.',
      doc: 'Oversikt over samtalane',
    });
  const samtaleRunde = match(path, `/admin/samtalar/runde/${ID}(?:/([a-z]+))?`);
  if (samtaleRunde)
    return page(
      <SamtaleRundePage
        key={samtaleRunde[1]}
        id={samtaleRunde[1]!}
        tab={samtaleRunde[2]}
        search={search}
      />,
      null,
    );
  const referat = match(path, `/admin/samtalar/${ID}/referat`);
  if (referat) return page(<ReferatPage key={referat[1]} id={referat[1]!} />, null);
  const samtale = match(path, `/admin/samtalar/${ID}(/oppsummering)?`);
  if (samtale)
    return {
      element: samtale[2] ? (
        <OppsummeringPage key={samtale[1]} id={samtale[1]!} />
      ) : (
        <SamtalePage key={samtale[1]} id={samtale[1]!} search={search} />
      ),
      heading: null,
      wide: true,
      focus: true,
    };
  const personvern = match(path, '/admin/personvern(?:/([a-z]+))?');
  if (personvern) {
    const tab = personvernTab(personvern[1]);
    const label = PERSONVERN.find(([k]) => k === tab)![1];
    return page(<PersonvernPage tab={tab} />, { ...heading, doc: `${label} · Personvern` });
  }
  if (path === '/admin/settings')
    return page(
      <>
        <Faner label="Innstillingar" items={INNSTILLINGAR_FANER} current={path} />
        <SettingsPage />
      </>,
    );
  if (path === '/admin/settings/vurdering')
    return page(
      <>
        <Faner label="Innstillingar" items={INNSTILLINGAR_FANER} current={path} />
        <VurderingPage />
      </>,
      {
        title: 'Korleis vi vurderer',
        intro:
          'Kva poenga, sonene og funna byggjer på. Alt her kjem frå det Varde reknar med, så sida er alltid oppdatert.',
        doc: 'Korleis vi vurderer · Innstillingar',
      },
    );
  return page(<Borte />, null);
}
/** No page has this address: what may have happened, and the way on. */
function Borte() {
  useTitle('Sida finst ikkje');
  return (
    <>
      <Landskap>
        <h1>Sida finst ikkje</h1>
        <p>Adressa er feil, eller det ho viste er sletta.</p>
      </Landskap>
      <a className="btn primary" href="/admin" onClick={(e) => follow(e, '/admin')}>
        <Icon name="heim" small />
        Til «I dag»
      </a>
    </>
  );
}
