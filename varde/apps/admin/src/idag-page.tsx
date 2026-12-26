// «I dag» (2.17; the portal concept of 23.12): how much is past its day, what waits by how soon — each thing with
// the button that does it (2.35) — or what is planned; the open rounds, and the place to continue in the workshop.
import { lazy, Suspense } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { lastPlace, placeName, sidan } from './hald-fram.js';
import { byTime } from './idag-saker.js';
import { Landskap } from './landskap.js';
import { replaceTo, useTitle } from './nav.js';
import { OpneRundar } from './opne-rundar.js';
import { DAYS, longDate } from './overview.js';
import type { SurveySummary } from './survey-models.js';
import { TingRad } from './ting-rad.js';
import { useWork } from './ventar.js';
import { Seg } from './widgets.js';
import './idag.css';

// The other view, with its form for planning: fetched when it is asked for, not with the first page.
const KvaKjem = lazy(async () => ({ default: (await import('./kva-kjem.js')).KvaKjem }));

/** Only a version that still exists: one in the trash (or removed for good) is not offered. */
function HaldFram({ surveys }: { surveys: SurveySummary[] }) {
  const s = lastPlace();
  if (!s || !surveys.some((t) => t.versions.some((v) => v.id === s.id))) return null;
  return (
    <section className="idag-gruppe" aria-labelledby="idag-hald">
      <h2 id="idag-hald">Hald fram</h2>
      <div className="kort ting-kort">
        <TingRad
          t={{
            key: 'hald',
            to: `/admin/surveys/${s.id}`,
            nar: 2,
            icon: 'skjema',
            title: s.title || 'Skjemaet du arbeidde med',
            text: `Du var på ${placeName(s.node)} ${sidan(s.at)}.`,
            act: { word: 'Hald fram', to: `/admin/surveys/${s.id}` },
          }}
        />
      </div>
    </section>
  );
}

const today = (d = new Date()) => {
  const day = DAYS[d.getDay()]!;
  return `${day[0]!.toUpperCase()}${day.slice(1)} ${longDate(d)}`;
};

export function IdagPage({ search = '' }: { search?: string }) {
  useTitle('I dag');
  const work = useWork();
  const { loaded, failed } = work;
  const name = useQueryClient().getQueryData<{ name: string | null }>(['session'])?.name;
  const view = new URLSearchParams(search).get('vis') === 'kjem' ? 'kjem' : 'ventar';
  const groups = byTime(work.all());
  const count = (nar: number) => groups.find((g) => g.nar === nar)?.rows.length ?? 0;
  const total = count(0) + count(1) + count(2);
  // The button of the first line is the one to press: one on the page, not one in each group.
  const first = groups[0]?.rows[0]?.key;
  // What is known is not all until every source has answered: no «alt er gjort» before that.
  const title = count(0)
    ? `${count(0)} ting er over tida`
    : !loaded
      ? 'I dag'
      : total
        ? 'Ingenting er over tida'
        : 'Alt er gjort for i dag';
  const text = failed.length
    ? 'Vi fekk ikkje henta heile lista.'
    : !loaded
      ? 'Hentar det som ventar …'
      : total
        ? `${count(1)} dei neste sju dagane, ${count(2)} når det passar`
        : 'Fristar, utkast og rapportar dukkar opp her.';
  return (
    <>
      <Landskap framme={loaded && !failed.length && total === 0}>
        <p>
          {today()}
          {name && <span className="landskap-namn">, {name.split(/\s+/)[0]}</span>}
        </p>
        <h1>
          {title !== 'I dag' && <span className="sr-only">I dag: </span>}
          {title}
        </h1>
        <p>{text}</p>
      </Landskap>
      {failed.length > 0 && (
        <div role="alert" className="idag-feil">
          Lista kan vere ufullstendig. {failed[0]?.error?.message}{' '}
          <button type="button" className="linkbtn" onClick={work.retry}>
            Prøv igjen
          </button>
        </div>
      )}
      <div className="idag-vis">
        <Seg
          label="Vising"
          value={view}
          options={[
            ['ventar', loaded ? `Ventar på deg ${total}` : 'Ventar på deg'],
            ['kjem', 'Kva som kjem'],
          ]}
          onChange={(v) => replaceTo(v === 'kjem' ? '/admin?vis=kjem' : '/admin')}
        />
      </div>
      <div className="idag">
        <div className="idag-ventar">
          {view === 'kjem' ? (
            <Suspense fallback={<p role="status">Hentar det som er planlagt …</p>}>
              <KvaKjem />
            </Suspense>
          ) : (
            groups.map((g) => (
              <section key={g.name} className="idag-gruppe" aria-labelledby={`nar-${g.nar}`}>
                <h2 id={`nar-${g.nar}`} className={g.nar === 0 ? 'sein' : undefined}>
                  {g.name} <span className="tal">{g.rows.length}</span>
                </h2>
                <ul className="kort ting-kort">
                  {g.rows.map((t) => (
                    <li key={t.key}>
                      <TingRad t={t} first={t.key === first} />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
          {view === 'ventar' && loaded && total === 0 && (
            <p className="kort tom">
              Ingenting ventar. Det neste som er planlagt, står under «Kva som kjem».
            </p>
          )}
        </div>
        <aside className="idag-side" aria-label="Opne rundar og skjema">
          {work.openKnown && <OpneRundar rounds={work.open} progress={work.progress} />}
          <HaldFram surveys={work.surveys} />
        </aside>
      </div>
    </>
  );
}
