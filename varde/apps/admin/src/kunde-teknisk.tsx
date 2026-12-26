// «Teknisk» on the client page (2.30): the technical reviews of the client, one open at a time — the control
// points, the findings with priority and advice, and what is in order or could not be checked. A review is
// a draft until it is marked done; then it is locked, its findings can go into the client report and its
// advice into the action plan, and it is opened again to be changed.
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { Icon } from './icons.js';
import { innsiktKey } from './innsikt-models.js';
import { follow, mayLeave, replaceTo } from './nav.js';
import { ErrorMessage } from './queries.js';
import { useToast } from './shell.js';
import { Kontrollpunkt } from './teknisk-punkt.js';
import { Rader, Tekstar } from './teknisk-rader.js';
import {
  FunnSkjema,
  GjennomgangSkjema,
  type NewFinding,
  type ReadResult,
} from './teknisk-skjema.js';
import {
  type CheckState,
  type FindingRow,
  planDay,
  plural,
  PRIORITIES,
  PRIORITY,
  type ReviewHead,
  type Reworded,
  techUrl,
  useReview,
  useReviews,
} from './tiltak-models.js';
import { HoldButton } from './widgets.js';
import './samtale.css';
import './tiltak.css';

/** What came out of a report, and what a human should look at first. */
function readText(r: ReadResult) {
  if (!r.findings && !r.steps)
    return 'Fann ingen tabell med funn i rapporten. Skriv funna inn her, eller vel ein annan rapport.';
  const got = [
    r.findings && plural(r.findings, 'funn', 'funn'),
    r.steps && plural(r.steps, 'tilrådd steg', 'tilrådde steg'),
  ]
    .filter(Boolean)
    .join(' og ');
  return `Henta ${got} frå rapporten. Les gjennom før du merkar gjennomgangen som ferdig.${
    r.unsure
      ? ` ${plural(r.unsure, 'rad', 'rader')} var ${r.unsure === 1 ? 'uklar' : 'uklare'}: sjekk prioritet og tilråding.`
      : ''
  }`;
}

export function KundeTeknisk({ client, asked }: { client: string; asked: string | null }) {
  const reviews = useReviews(client);
  const queries = useQueryClient();
  const [making, setMaking] = useState(false);
  const [read, setRead] = useState<{ id: string; text: string } | null>(null);
  const list = reviews.data ?? [];
  const chosen = list.find((r) => r.id === asked) ?? list[0];
  const path = `/admin/clients/${client}/teknisk`;
  const show = (id: string) => replaceTo(`${path}?gjennomgang=${id}`);
  return (
    <div className="teknisk">
      <section className="kort tp-topp" aria-labelledby="tg-tittel">
        <div>
          <h2 id="tg-tittel" tabIndex={-1}>
            <Icon name="teknisk" />
            Teknisk gjennomgang
          </h2>
          <p>
            Det de såg på hos kunden, stort eller lite. Funna kan gå vidare til kunderapporten og
            tiltaksplanen når gjennomgangen er ferdig.
          </p>
        </div>
        <button type="button" className="btn primary" onClick={() => setMaking(true)}>
          <Icon name="pluss" small />
          Ny gjennomgang
        </button>
      </section>
      <ErrorMessage error={reviews.error} />
      {reviews.isPending && <p role="status">Hentar gjennomgangane …</p>}
      {reviews.data && !list.length && (
        <div className="kort tp-tom">
          <Icon name="teknisk" />
          <h3>Ingen teknisk gjennomgang enno</h3>
          <p>
            Har du alt skrive ein rapport? Last han opp under «Dokument», så kan Varde hente funna
            derifrå.
          </p>
          <a
            className="btn"
            href={`/admin/clients/${client}/dokument`}
            onClick={(e) => follow(e, `/admin/clients/${client}/dokument`)}
          >
            Opne dokument
          </a>
        </div>
      )}
      {list.length > 1 && (
        <nav className="tg-val" aria-label="Tekniske gjennomgangar">
          {list.map((r) => (
            <a
              key={r.id}
              href={`${path}?gjennomgang=${r.id}`}
              aria-current={r.id === chosen?.id ? 'page' : undefined}
              onClick={(e) => {
                if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                if (mayLeave()) show(r.id);
              }}
            >
              <b>{r.name}</b>
              <small>
                {planDay(r.held_on) || 'Utan dato'} · {r.status === 'done' ? 'Ferdig' : 'Utkast'}
              </small>
            </a>
          ))}
        </nav>
      )}
      {read && read.id === chosen?.id && (
        <p className="tg-melding" role="status">
          <Icon name="info" small />
          {read.text}
        </p>
      )}
      {chosen && (
        <Gjennomgang
          key={chosen.id}
          client={client}
          head={chosen}
          onGone={() => {
            replaceTo(path);
            document.getElementById('tg-tittel')?.focus();
          }}
        />
      )}
      {making && (
        <GjennomgangSkjema
          client={client}
          before={list}
          onClose={() => setMaking(false)}
          onSaved={(id, result) => {
            void queries.invalidateQueries({ queryKey: innsiktKey(client) }).then(() => {
              setMaking(false);
              setRead(result && { id, text: readText(result) });
              show(id);
            });
          }}
        />
      )}
    </div>
  );
}

function Gjennomgang({
  client,
  head,
  onGone,
}: {
  client: string;
  head: ReviewHead;
  onGone: () => void;
}) {
  const query = useReview(client, head.id);
  const queries = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState<{ row?: FindingRow; start?: NewFinding } | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  // Answers on their way: what was pressed shows at once, over what the server says of the others.
  const [ahead, setAhead] = useState<Record<string, CheckState | null>>({});
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const version = useRef('');
  const waiting = useRef(0);
  const r = query.data;
  // The newest version known: the server's, or that of the last save here.
  if (r && r.version > version.current) version.current = r.version;
  if (!r)
    return query.error ? <ErrorMessage error={query.error} /> : <p role="status">Hentar funna …</p>;
  const url = `${techUrl(client)}/${r.id}`;
  const locked = r.status === 'done';
  const refresh = () => queries.invalidateQueries({ queryKey: innsiktKey(client) });

  /** One save after the other; done, reopen and delete name the version the last one gave. */
  function save(fields: object) {
    const work = line.current.then(async () => {
      const out = await mutate<{ version: string }>(url, 'PUT', fields);
      version.current = out.version;
    });
    line.current = work.catch(() => undefined);
    return work;
  }
  function setPoint(key: string, state: CheckState | null) {
    setAhead((old) => ({ ...old, [key]: state }));
    setError(null);
    waiting.current += 1;
    // Only the point that was pressed: what another screen answers meanwhile stays.
    save({ points: { [key]: state } })
      .catch((e: unknown) => setError(e as Error))
      .finally(() => {
        waiting.current -= 1;
        if (!waiting.current) void refresh().then(() => !waiting.current && setAhead({}));
      });
  }
  async function act(work: () => Promise<unknown>, said?: string) {
    setBusy(true);
    setError(null);
    try {
      await line.current;
      await work();
      await refresh();
      if (said) toast(said);
    } catch (e) {
      setError(e as Error);
      void refresh();
    } finally {
      setBusy(false);
    }
  }
  const points = r.points.map((p) => (p.id in ahead ? { ...p, state: ahead[p.id] ?? null } : p));
  const sorted = (kind: FindingRow['kind']) =>
    r.rows
      .filter((f) => f.kind === kind)
      .sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority));
  const funn = sorted('funn'),
    steg = sorted('steg');
  const marked = funn.filter((f) => f.highlight).length;
  const plan = `/admin/clients/${client}/tiltaksplan`;
  const toPlan = r.rows.filter((f) => f.advice && !f.in_plan).length;
  const rows = {
    locked,
    busy,
    onEdit: (row: FindingRow) => setForm({ row }),
    onRemove: (row: FindingRow) =>
      void act(() => mutate(`${url}/findings/${row.id}`, 'DELETE'), 'Sletta.'),
  };
  return (
    <>
      <section className="kort tg-hovud" aria-labelledby="tg-namnet">
        <div className="kort-hovud">
          <div>
            <h2 id="tg-namnet">{r.name}</h2>
            <p>
              {[
                planDay(r.held_on) || 'Utan dato',
                r.document && `Henta frå «${r.document.name}»`,
                r.done && `Ferdig, merkt av ${r.done.by}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          <span className={locked ? 'chip ok' : 'chip warn'}>{locked ? 'Ferdig' : 'Utkast'}</span>
        </div>
        <div className="kort-innhald">
          <dl className="tg-tal">
            {PRIORITIES.map((p) => (
              <div key={p}>
                <dt>
                  <span className={`tp-prikk ${p}`} aria-hidden="true" />
                  {PRIORITY[p][1]} prioritet
                </dt>
                <dd>{r.findings[p]}</dd>
              </div>
            ))}
            {r.checks.total > 0 && (
              <div>
                <dt>Kontrollpunkt i orden</dt>
                <dd>
                  {r.checks.ok} <small>av {r.checks.total}</small>
                </dd>
              </div>
            )}
          </dl>
          {locked ? (
            <div className="handlingar">
              {funn.length > 0 && marked < funn.length && (
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy}
                  onClick={() =>
                    void act(
                      () => mutate(`${url}/highlights`, 'POST'),
                      'Funna er med i kunderapporten.',
                    )
                  }
                >
                  <Icon name="dok" small />
                  {marked
                    ? `Ta med ${funn.length - marked} til i rapporten`
                    : 'Ta med alle i rapporten'}
                </button>
              )}
              {toPlan > 0 && (
                <a
                  className={marked === funn.length ? 'btn primary' : 'btn'}
                  href={plan}
                  onClick={(e) => follow(e, plan)}
                >
                  <Icon name="tiltak" small />
                  Legg tiltaka i planen
                </a>
              )}
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() =>
                  void act(() => mutate(`${url}/reopen`, 'POST', { version: version.current }))
                }
              >
                Opne att
              </button>
            </div>
          ) : (
            <div className="handlingar">
              <button
                type="button"
                className="btn primary"
                disabled={busy}
                onClick={() => {
                  if (!mayLeave('tekstar') || !mayLeave('punkt')) return;
                  void act(
                    () => mutate(`${url}/done`, 'POST', { version: version.current }),
                    'Gjennomgangen er ferdig.',
                  );
                }}
              >
                <Icon name="hake" small />
                Merk som ferdig
              </button>
              <button type="button" className="btn" onClick={() => setEditing(true)}>
                Endre namn og dato
              </button>
            </div>
          )}
          <ErrorMessage error={error} />
        </div>
      </section>
      <Kontrollpunkt
        review={r}
        points={points}
        locked={locked}
        onSet={setPoint}
        onList={async (content, expect) => {
          await line.current;
          const out = await mutate<{ version: string; reworded?: Reworded[] }>(
            `${url}/list`,
            'PUT',
            {
              content,
              expect,
            },
          );
          version.current = out.version;
          await refresh();
          return out.reworded ?? [];
        }}
        onFinding={(start) => setForm({ start })}
      />
      <section className="kort" aria-labelledby="tg-funn">
        <div className="kort-hovud">
          <h2 id="tg-funn">Funn ({funn.length})</h2>
          {!locked && (
            <button
              type="button"
              className="btn sm"
              onClick={() => setForm({ start: { kind: 'funn' } })}
            >
              <Icon name="pluss" small />
              Nytt funn
            </button>
          )}
        </div>
        <div className="kort-innhald">
          {funn.length ? <Rader list={funn} {...rows} /> : <p className="tom">Ingen funn enno.</p>}
        </div>
      </section>
      {(steg.length > 0 || !locked) && (
        <section className="kort" aria-labelledby="tg-steg">
          <div className="kort-hovud">
            <h2 id="tg-steg">Tilrådde steg utan eige funn ({steg.length})</h2>
            {!locked && (
              <button
                type="button"
                className="btn sm"
                onClick={() => setForm({ start: { kind: 'steg', area: 'backup' } })}
              >
                <Icon name="pluss" small />
                Nytt steg
              </button>
            )}
          </div>
          <div className="kort-innhald">
            {steg.length ? (
              <Rader list={steg} {...rows} />
            ) : (
              <p className="tom">Til dømes rutinar, opplæring og beredskap.</p>
            )}
          </div>
        </section>
      )}
      <Tekstar key={r.id} review={r} locked={locked} save={save} refresh={refresh} />
      <details className="tg-slett">
        <summary>Slett gjennomgangen</summary>
        <p className="under">
          Funna og utkasta deira i kunderapporten blir borte. Tiltak som alt er i planen, blir
          verande.
        </p>
        <HoldButton
          label="Hald for å slette"
          hint="Hald knappen inne i eitt sekund."
          className="fare"
          disabled={busy}
          onConfirm={() =>
            void act(async () => {
              await mutate(`${url}?version=${encodeURIComponent(version.current)}`, 'DELETE');
              onGone();
            }, 'Gjennomgangen er sletta.')
          }
        />
      </details>
      {editing && (
        <GjennomgangSkjema
          client={client}
          review={r}
          onClose={() => setEditing(false)}
          onSaved={() => {
            void refresh().then(() => setEditing(false));
          }}
        />
      )}
      {form && (
        <FunnSkjema
          client={client}
          review={r.id}
          areas={r.rows.map((f) => f.area)}
          row={form.row}
          start={form.start}
          onClose={() => setForm(null)}
          onSaved={() => {
            // The dialog stands until the row is new: the next change names the version this one gave.
            void refresh().then(() => setForm(null));
          }}
        />
      )}
    </>
  );
}
