// The A4 sheet of the action plan for the client (2.31): what the server composed, drawn as the client report
// is (kunde-rapport.css, `.kr-ark`). «Lagre som PDF» asks the server for the sheet once more, prints that and
// nothing else, and leaves a line in the journal. Varde sends nothing.
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { mutate } from './api.js';
import { Icon } from './icons.js';
import logo from './logo.png';
import { follow } from './nav.js';
import { ErrorMessage } from './queries.js';
import {
  type CheckCount,
  type PlanSheet,
  planUrl,
  PRIORITIES,
  PRIORITY,
  usePlanSheet,
} from './tiltak-models.js';
import './kunde-rapport.css';
import './tiltak.css';

const share = (c: CheckCount) => `${c.ok} av ${c.total}`;

export function PlanArk({ sheet: s }: { sheet: PlanSheet }) {
  return (
    <article className="kr-ark plan-ark" lang="nn" aria-label={s.title}>
      <div className="ark-hovud">
        <img src={logo} alt="Vardahei IT" width={100} height={20} />
      </div>
      <div>
        <h2>{s.title}</h2>
        <p className="a-meta">{s.meta}</p>
      </div>
      <p>{[s.intro, s.agreed, s.next].filter(Boolean).join(' ')}</p>
      {s.progress.total > 0 && (
        <div className="a-boksar">
          {PRIORITIES.filter((p) => s.progress.all[p] > 0).map((p) => (
            <div className="a-boks" key={p}>
              <span>{PRIORITY[p][1]} prioritet, står att</span>
              <b>{s.progress.left[p]}</b>
              <span>av {s.progress.all[p]} i planen</span>
            </div>
          ))}
          {s.checks && (
            <div className="a-boks">
              <span>Kontrollpunkt i orden</span>
              <b>{share(s.checks.now)}</b>
              <span>
                {s.checks.change.count
                  ? `Same punkt før og no: ${s.checks.change.before} → ${s.checks.change.now} av ${s.checks.change.count}`
                  : `${s.checks.now.ukjent} ikkje kontrollerte`}
              </span>
            </div>
          )}
        </div>
      )}
      {s.groups.map((g) => (
        <section key={g.key}>
          <h3>{g.title}</h3>
          <div className="a-tabell-boks">
            <table className="a-tabell plan-tabell">
              <thead>
                <tr>
                  <th scope="col">Prioritet</th>
                  <th scope="col">Tiltak</th>
                  <th scope="col">Ansvarleg</th>
                  <th scope="col">
                    {g.key === 'done' ? 'Gjennomført' : g.key === 'left' ? 'Frist' : 'Område'}
                  </th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map((r) => (
                  <tr key={r.id}>
                    <td data-kolonne="Prioritet">{r.priority_word}</td>
                    <td data-kolonne="Tiltak">
                      <b>{r.title}</b>
                      {r.reason && <span>Bakgrunn: {r.reason}</span>}
                      {r.detail && <span>{r.detail}</span>}
                      {r.outcome && g.key !== 'left' && (
                        <span>
                          {g.key === 'done' ? 'Resultat' : 'Grunngjeving'}: {r.outcome}
                        </span>
                      )}
                    </td>
                    <td data-kolonne="Ansvarleg">{r.who}</td>
                    <td
                      data-kolonne={
                        g.key === 'done' ? 'Gjennomført' : g.key === 'left' ? 'Frist' : 'Område'
                      }
                    >
                      {g.key === 'done' ? (
                        r.done
                      ) : g.key === 'left' ? (
                        <>
                          {r.due ?? 'Ikkje sett'}
                          <span>{r.overdue ? 'Over fristen' : r.status}</span>
                        </>
                      ) : (
                        r.area
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      <div className="a-fot">
        <span>{s.footer[0]}</span>
        <span>{s.footer[1]}</span>
      </div>
    </article>
  );
}

/** `/tiltaksplan?vis=ark`: the sheet as the client gets it, and the way to paper. */
export function PlanArkSide({ client, name }: { client: string; name: string }) {
  const query = usePlanSheet(client);
  const [fresh, setFresh] = useState<PlanSheet | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const sheet = fresh ?? query.data;
  // The title becomes the suggested name of the PDF, as for the client report.
  useEffect(() => {
    const before = document.title;
    document.title = `Tiltaksplan ${name}`;
    return () => {
      document.title = before;
    };
  }, [name]);
  const back = `/admin/clients/${client}/tiltaksplan`;
  async function print() {
    setBusy(true);
    setError(null);
    try {
      const now = await mutate<PlanSheet>(`${planUrl(client)}/print`, 'POST');
      flushSync(() => setFresh(now));
      window.print();
    } catch (e) {
      setError(e as Error);
    } finally {
      setFresh(null);
      setBusy(false);
      void query.refetch();
    }
  }
  return (
    <div className="plan-side">
      <div className="plan-verktoy">
        <a className="btn" href={back} onClick={(e) => follow(e, back)}>
          <Icon name="tilbake" small />
          Tilbake til planen
        </a>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !sheet?.progress.total}
          onClick={() => void print()}
        >
          <Icon name="ned" small />
          Lagre som PDF
        </button>
        <p className="under">
          Notata «Til oss» er ikkje med. Varde sender ingenting: lagre PDF-en og send han til
          kunden.
        </p>
      </div>
      <ErrorMessage error={error ?? query.error} />
      {sheet ? <PlanArk sheet={sheet} /> : !query.error && <p role="status">Hentar arket …</p>}
    </div>
  );
}
