// The pages of the admin by address (2.17, decision 1 of 17.10): five places for the work and two
// below, each round and client with its own page, so nothing asks for the round or the client again.
// Addresses from before 2.17 lead to their new place without a new history entry.
import { lazy, useCallback, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { IdagPage } from './idag-page.js';
import { replaceTo } from './nav.js';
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
  return lazy(async () => {
    try {
      return { default: await load() };
    } catch {
      return { default: Missing };
    }
  });
}

const FindingsPage = pageOnDemand(async () => (await import('./funn-page.js')).FindingsPage);
const KundarPage = pageOnDemand(async () => (await import('./kundar-page.js')).KundarPage);
const KundePage = pageOnDemand(async () => (await import('./kunde-page.js')).KundePage);
const RundarPage = pageOnDemand(async () => (await import('./rundar-page.js')).RundarPage);
const RundePage = pageOnDemand(async () => (await import('./runde-page.js')).RundePage);
const SamtalarPage = pageOnDemand(async () => (await import('./samtalar-page.js')).SamtalarPage);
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
const TiltakPage = pageOnDemand(async () => (await import('./tiltak-page.js')).TiltakPage);
const SjekklisterPage = pageOnDemand(
  async () => (await import('./sjekklister-page.js')).SjekklisterPage,
);
const VerkstadPage = pageOnDemand(async () => (await import('./verkstad-page.js')).VerkstadPage);
const SettingsPage = pageOnDemand(async () => (await import('./settings-page.js')).SettingsPage);
const VurderingPage = pageOnDemand(async () => (await import('./vurdering-page.js')).VurderingPage);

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

/** Where an address from before 2.17 leads now, when the new place is known without data. */
export function moved(path: string, search: string): string | null {
  const q = new URLSearchParams(search);
  const rule = q.get('rule');
  if (path === '/admin/findings')
    return `/admin/surveys/funn${rule ? `?rule=${encodeURIComponent(rule)}` : ''}`;
  // «Innsikt» and the findings of a seminar's client became «Funn» (2.34).
  const client = match(path, `/admin/clients/${ID}(/innsikt)?`);
  if (client && (client[2] || q.has('funn') || q.has('runde'))) {
    const round = q.get('runde');
    const rest = [round && `runde=${encodeURIComponent(round)}`, !client[2] && 'fokus=1'];
    return `/admin/clients/${client[1]}/funn${rest.some(Boolean) ? `?${rest.filter(Boolean).join('&')}` : ''}`;
  }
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
      ? `/admin/rounds/${round.id}/${kind}${rc && round.round_clients.some((c) => c.id === rc) ? `/${rc}` : ''}`
      : '/admin/rounds';
  }
  if (rounds.error) to = '/admin/rounds';
  return <Flytt to={to} />;
}

const INNSTILLINGAR_FANER = [
  ['/admin/settings', 'Innstillingar'],
  ['/admin/settings/sjekklister', 'Sjekklister'],
  ['/admin/settings/vurdering', 'Korleis vi vurderer'],
] as const;

const SKJEMA_FANER = [
  ['/admin/surveys', 'Skjema'],
  ['/admin/surveys/funn', 'Funn-reglar'],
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
  if (path === '/admin/surveys')
    return page(
      <>
        <Faner label="Skjema" items={SKJEMA_FANER} current={path} />
        <SurveysPage />
      </>,
    );
  if (path === '/admin/surveys/funn')
    return page(
      <>
        <Faner label="Skjema" items={SKJEMA_FANER} current={path} />
        <FindingsPage />
      </>,
      {
        title: 'Funn-reglar',
        intro:
          'Reglane bak funna under «Resultat» i kvar runde. Ei endring blir lagra som ein ny versjon, og du ser med ein gong kva ho gjer med tala i ein runde.',
      },
    );
  if (path === '/admin/surveys/papirkorg')
    return page(
      <>
        <Faner label="Skjema" items={SKJEMA_FANER} current="/admin/surveys" />
        <SurveysPage view="papirkorg" />
      </>,
      {
        title: 'Papirkorg',
        intro: 'Utkast du har sletta. Hent dei attende, eller slett dei for godt.',
      },
    );
  // The server and what the workshop keeps for a version know its id in small letters, whatever the address.
  const workshop = match(path, `/admin/surveys/${ID}`)?.[1]?.toLowerCase();
  if (workshop)
    return {
      element: <VerkstadPage key={workshop} id={workshop} />,
      heading: null,
      wide: true,
    };
  if (path === '/admin/rounds') return page(<RundarPage key={search} />);
  const round = match(path, `/admin/rounds/${ID}(?:/([a-z]+)(?:/${ID})?)?`);
  if (round)
    return page(
      <RundePage key={round[1]} id={round[1]!} tab={round[2]} rc={round[3]} search={search} />,
      null,
    );
  if (path === '/admin/clients') return page(<KundarPage />, null);
  if (path === '/admin/tiltak') return page(<TiltakPage />);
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
  // One seminar has its own heading and tab title, the topic, as a round and a client have.
  if (seminar) return page(<SeminarPage id={seminar[1]} />, seminar[1] ? null : undefined);
  // Samtalar (2.20): the rounds; one round has its own page with «Kundar», «Oversikt» and «Innstillingar»
  // (10.11, variant B), as a round in «Rundar» has. One conversation and its summary write their own
  // heading and fill the window (focus mode of the concept); the referat is in the normal frame.
  if (path === '/admin/samtalar') return page(<SamtalarPage />);
  if (path === '/admin/samtalar/oversikt')
    return page(<OversiktPage search={search} />, {
      title: 'Oversikt over alle samtalerunder',
      intro:
        'Berre fullførte samtalar, med mindre du tek med dei som pågår. Klikk på ei rute for å opne svaret.',
      doc: 'Oversikt · Samtalar',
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
  if (path === '/admin/settings/sjekklister')
    return page(
      <>
        <Faner label="Innstillingar" items={INNSTILLINGAR_FANER} current={path} />
        <SjekklisterPage />
      </>,
      {
        title: 'Sjekklister',
        intro:
          'Punkta ein teknisk gjennomgang kan starte med. Lag så mange lister du treng. Ein gjennomgang tek ein kopi, så det du endrar her, endrar ikkje dei som finst.',
        doc: 'Sjekklister · Innstillingar',
      },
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
  return page(
    <section className="del">
      <p>Vel ein del i menyen.</p>
    </section>,
    { title: 'Sida finst ikkje' },
  );
}
