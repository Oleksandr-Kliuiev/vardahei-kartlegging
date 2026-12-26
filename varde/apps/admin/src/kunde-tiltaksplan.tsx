// «Tiltaksplan» on the client page (2.31; one list since 23.12, the portal concept): how far the plan is on one line,
// what is ready to go into it, and the measures with who, when and how far. The figures and what was agreed with the
// client are folded under the list. A status that has to say something (done, accepted, taken out) opens the measure;
// the others are saved as they are chosen.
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
import { Avtale, Framgang, Klare, Rad, Tala } from './tiltaksplan-delar.js';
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
  async function act(key: string, work: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      await work();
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
  const groups = (
    [
      ['Står att', list.filter((a) => waits(a.status))],
      ['Gjennomført', list.filter((a) => a.status === 'done')],
      ['Akseptert risiko', list.filter((a) => a.status === 'accepted')],
      ['Teke ut av planen', list.filter((a) => a.status === 'dropped')],
    ] as [string, PlanAction[]][]
  ).filter(([, rows]) => rows.length > 0);
  const ark = `/admin/clients/${client}/tiltaksplan?vis=ark`;
  const count = (f: Filter) => plan.actions.filter(FILTER[f]).length;
  const choice = plan.actions.length > 1 && (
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
  );
  return (
    <div className="tiltaksplan">
      <div className="plan-topp">
        <Framgang plan={plan} />
        <div className="handlingar">
          <button type="button" className="btn" onClick={() => setForm({})}>
            <Icon name="pluss" small />
            Nytt tiltak
          </button>
          {plan.progress.total > 0 && (
            <a className="btn" href={ark} onClick={(e) => follow(e, ark)}>
              <Icon name="dok" small />
              Ark til kunden
            </a>
          )}
        </div>
      </div>
      <ErrorMessage error={error} />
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
      {(plan.actions.length > 0 || !plan.candidates.length) && (
        <section className="plan-tiltak" aria-label={`Tiltak (${plan.actions.length})`}>
          {!plan.actions.length && (
            <div className="kort tomt">
              <Icon name="tiltak" />
              <h2>Ingen tiltak enno</h2>
              <p>
                Dei kjem frå «Funn» og frå ferdige tekniske gjennomgangar, eller du skriv dei sjølv.
              </p>
            </div>
          )}
          {plan.actions.length > 0 && !groups.length && (
            <>
              <div className="plan-hovud">
                <h2>Ingen tiltak</h2>
                {choice}
              </div>
              <p className="kort tom">Ingen tiltak passar til dette valet.</p>
            </>
          )}
          {groups.map(([title, rows], i) => (
            <section key={title} aria-label={title}>
              <div className="plan-hovud">
                <h2>
                  {title} <span className="tal">{rows.length}</span>
                </h2>
                {i === 0 && choice}
              </div>
              <ul className="kort plan-liste">
                {rows.map((a) => (
                  <Rad
                    key={a.id}
                    a={a}
                    busy={busy === a.id}
                    onStatus={(s) => setStatus(a, s)}
                    onEdit={() => setForm({ action: a })}
                  />
                ))}
              </ul>
            </section>
          ))}
        </section>
      )}
      <div>
        {plan.progress.total > 0 && <Tala plan={plan} />}
        <Avtale plan={plan} client={client} refresh={refresh} />
      </div>
      {form && (
        <TiltakSkjema
          client={client}
          areas={plan.actions.map((a) => a.area)}
          action={form.action}
          status={form.status}
          onClose={() => setForm(null)}
          onSaved={(said) => {
            // The dialog stands until the list is new: a status chosen right after a save named the version
            // from before it, and was refused as somebody else's change.
            void refresh().then(() => {
              setForm(null);
              if (said) toast(said);
            });
          }}
        />
      )}
    </div>
  );
}
