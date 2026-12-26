// «Tiltaksplan» on the client page (2.31): how far the plan is, what can be taken into it from the technical
// review and the client report, and the measures with who, when and how far. A status that has to say
// something (done, accepted, taken out) opens the measure; the others are saved as they are chosen.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { Icon } from './icons.js';
import { innsiktKey } from './innsikt-models.js';
import { follow, useAskedFor } from './nav.js';
import { ErrorMessage } from './queries.js';
import { useToast } from './shell.js';
import {
  type PlanAction,
  type PlanStatus,
  planUrl,
  plural,
  usePlan,
  waits,
} from './tiltak-models.js';
import { Avtale, Klare, Rad, Status } from './tiltaksplan-delar.js';
import { TiltakSkjema } from './tiltaksplan-skjema.js';
import { Seg } from './widgets.js';
import './samtale.css';
import './tiltak.css';

type Filter = 'alle' | 'sein' | 'oss' | 'kunde';
const FILTER: Record<Filter, (a: PlanAction) => boolean> = {
  alle: () => true,
  sein: (a) => a.overdue,
  oss: (a) => a.party === 'vardahei',
  kunde: (a) => a.party === 'kunde',
};

export function KundeTiltaksplan({ client }: { client: string }) {
  const query = usePlan(client);
  const queries = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState<{ action?: PlanAction; status?: PlanStatus } | null>(null);
  const [filter, setFilter] = useState<Filter>('alle');
  useAskedFor(() => setForm({}));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const refresh = () => queries.invalidateQueries({ queryKey: innsiktKey(client) });
  const plan = query.data;
  if (!plan)
    return query.error ? (
      <ErrorMessage error={query.error} />
    ) : (
      <p role="status">Hentar tiltaksplanen …</p>
    );
  async function act(key: string, work: () => Promise<unknown>, said?: string) {
    setBusy(key);
    setError(null);
    try {
      await work();
      if (said) toast(said);
    } catch (e) {
      setError(e as Error);
    } finally {
      await refresh();
      setBusy(null);
    }
  }
  const setStatus = (a: PlanAction, status: PlanStatus) => {
    if (waits(status))
      void act(a.id, () =>
        mutate(`${planUrl(client)}/actions/${a.id}`, 'PUT', { version: a.version, status }),
      );
    else setForm({ action: a, status });
  };
  const list = plan.actions.filter(FILTER[filter]);
  const groups: [string, PlanAction[]][] = [
    ['Står att', list.filter((a) => waits(a.status))],
    ['Gjennomført', list.filter((a) => a.status === 'done')],
    ['Akseptert risiko', list.filter((a) => a.status === 'accepted')],
    ['Teke ut av planen', list.filter((a) => a.status === 'dropped')],
  ];
  const ark = `/admin/clients/${client}/tiltaksplan?vis=ark`;
  const count = (f: Filter) => plan.actions.filter(FILTER[f]).length;
  return (
    <div className="tiltaksplan">
      <section className="kort tp-topp" aria-labelledby="tp-tittel">
        <div>
          <h2 id="tp-tittel">
            <Icon name="tiltak" />
            Tiltaksplan
          </h2>
          <p>
            Kva som skal gjerast, av kven og når. Planen lever vidare etter at rapporten er send,
            til alt er gjort eller risikoen er akseptert.
          </p>
        </div>
        <div className="handlingar">
          <button type="button" className="btn" onClick={() => setForm({})}>
            <Icon name="pluss" small />
            Nytt tiltak
          </button>
          {plan.progress.total > 0 && (
            <a className="btn primary" href={ark} onClick={(e) => follow(e, ark)}>
              <Icon name="dok" small />
              Ark til kunden
            </a>
          )}
        </div>
      </section>
      {plan.candidates.length > 0 && (
        <Klare
          key={plan.candidates.map((c) => c.id).join()}
          plan={plan}
          busy={busy === 'fyll'}
          onFill={(body) =>
            void act('fyll', async () => {
              const { added } = await mutate<{ added: number }>(
                `${planUrl(client)}/fill`,
                'POST',
                body,
              );
              toast(`${plural(added, 'tiltak', 'tiltak')} lagt til i planen.`);
            })
          }
        />
      )}
      <div className="flate">
        <Status plan={plan} />
        <Avtale plan={plan} client={client} refresh={refresh} />
      </div>
      <ErrorMessage error={error} />
      <section className="kort" aria-labelledby="tp-liste">
        <div className="kort-hovud">
          <h2 id="tp-liste">Tiltak ({plan.actions.length})</h2>
          {plan.actions.length > 0 && (
            <Seg
              label="Vis tiltak"
              value={filter}
              options={[
                ['alle', 'Alle'],
                ['sein', `Over fristen ${count('sein')}`],
                ['oss', 'Vardahei IT'],
                ['kunde', 'Kunden'],
              ]}
              onChange={setFilter}
            />
          )}
        </div>
        <div className="kort-innhald">
          {!plan.actions.length && (
            <p className="tom">
              Ingen tiltak enno. Dei kjem frå ferdige tekniske gjennomgangar og godkjende punkt i
              kunderapporten, eller du skriv dei sjølv.
            </p>
          )}
          {plan.actions.length > 0 && !list.length && (
            <p className="tom">Ingen tiltak passar til dette valet.</p>
          )}
          {groups.map(([title, rows]) =>
            rows.length ? (
              <section key={title} className="tp-gruppe" aria-label={title}>
                <h3>
                  {title} <span className="tnum">({rows.length})</span>
                </h3>
                <ul className="tp-liste">
                  {rows.map((a) => (
                    <Rad
                      key={a.id}
                      a={a}
                      busy={busy === a.id}
                      onStatus={(s) => setStatus(a, s)}
                      onEdit={() => setForm({ action: a })}
                      onRemove={() =>
                        void act(
                          a.id,
                          () =>
                            mutate(
                              `${planUrl(client)}/actions/${a.id}?version=${encodeURIComponent(a.version)}`,
                              'DELETE',
                            ),
                          'Tiltaket er sletta.',
                        )
                      }
                    />
                  ))}
                </ul>
              </section>
            ) : null,
          )}
        </div>
      </section>
      {form && (
        <TiltakSkjema
          client={client}
          areas={plan.actions.map((a) => a.area)}
          action={form.action}
          status={form.status}
          onClose={() => setForm(null)}
          onSaved={() => {
            // The dialog stands until the list is new: a status chosen right after a save named the version
            // from before it, and was refused as somebody else's change.
            void refresh().then(() => setForm(null));
          }}
        />
      )}
    </div>
  );
}
