// What is done with a whole round (2.36), at the top of its page: one client more, opening for answers, the end of it,
// and the reports when it is over.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { useArbeid } from './arbeid.js';
import { Icon } from './icons.js';
import { type Client, type Round, unsentReports } from './models.js';
import { goTo, useDraftGuard } from './nav.js';
import { daysTo, isDone, todayValue } from './overview.js';
import { Panel } from './panel.js';
import { ErrorMessage, useAction, useClients } from './queries.js';
import { canOpen } from './runde-tabell.js';
import { RundeTopp } from './runde-topp.js';
import { Dialog } from './samtale-start.js';
import { useToast } from './shell.js';
import { HoldButton } from './widgets.js';
import './arbeid.css';
import './kundar.css';

export const ROUND_STATUS: Record<string, [string, string]> = {
  draft: ['Ikkje opna', 'chip'],
  open: ['Open', 'chip accent'],
  closed: ['Avslutta', 'chip'],
  archived: ['Arkivert', 'chip'],
};
/** The heading with what is done with the whole round. */
export function RundeHovud({
  round,
  facts,
}: {
  round: Round;
  facts: Parameters<typeof RundeTopp>[0]['facts'];
}) {
  const clients = useClients();
  const { open } = useArbeid();
  const queries = useQueryClient();
  const action = useAction();
  const toast = useToast();
  const [asked, ask] = useState<'legg-til' | 'avslutt' | null>(null);
  const [status, chip] = ROUND_STATUS[round.status] ?? ['Avslutta', 'chip'];
  const done = isDone(round);
  const going = round.round_clients.filter((c) => c.status === 'open').length;
  const ready = round.round_clients.filter(canOpen);
  // As on «I dag»: what was not sent to a client who has left is not for anybody to send.
  const left = new Set((clients.data ?? []).flatMap((c) => (c.archived_at ? [c.id] : [])));
  const waiting = unsentReports(round).filter((rc) => !left.has(rc.client_id));
  const free = (clients.data ?? []).filter(
    (c) => !c.archived_at && !round.round_clients.some((rc) => rc.client_id === c.id),
  );
  const empty = round.status === 'draft' && round.round_clients.length === 0;
  const openAll = () =>
    action.mutate(
      async () => {
        for (const rc of ready) await mutate(`/api/admin/round-clients/${rc.id}/open`);
      },
      {
        onSuccess: () => toast(`${ready.length} kundar er opne for svar.`),
        // Some of them may be open by now.
        onError: () => void queries.invalidateQueries({ queryKey: ['rounds'] }),
      },
    );
  return (
    <>
      <RundeTopp
        round={round}
        facts={facts}
        url={`/api/admin/rounds/${round.id}`}
        hint="Kunden ser namnet i rapporten. Skjema, lenkjer og svar blir ikkje rørte."
        chips={
          ['draft', 'archived'].includes(round.status) && <span className={chip}>{status}</span>
        }
        more={
          round.template_version_id || empty
            ? () => (
                <>
                  {round.template_version_id && (
                    <a
                      className="btn"
                      target="_blank"
                      rel="noopener"
                      href={`/r?preview=${encodeURIComponent(round.template_version_id)}`}
                    >
                      <Icon name="start" small />
                      Prøv skjema<span className="sr-only"> i ny fane</span>
                    </a>
                  )}
                  {empty && (
                    <HoldButton
                      className="fare"
                      label="Slett runden"
                      hint="Hald inne knappen i over eitt sekund. Runden er tom og blir borte."
                      disabled={action.isPending}
                      onConfirm={() =>
                        action.mutate(async () => {
                          await mutate(`/api/admin/rounds/${round.id}`, 'DELETE');
                          goTo('/admin/rounds');
                        })
                      }
                    />
                  )}
                </>
              )
            : undefined
        }
      >
        {!done && (
          <button
            type="button"
            className={empty ? 'btn primary' : 'btn'}
            disabled={!clients.data}
            onClick={() => ask('legg-til')}
          >
            <Icon name="pluss" small />
            Legg til kunde
          </button>
        )}
        {ready.length > 1 && (
          <button
            type="button"
            className="btn primary"
            disabled={action.isPending}
            onClick={openAll}
          >
            Opne for alle {ready.length}
          </button>
        )}
        {round.status === 'open' && (
          <button
            type="button"
            // Nobody can answer any more: to end it is what is left to do.
            className={going || ready.length ? 'btn' : 'btn primary'}
            onClick={() => ask('avslutt')}
          >
            Avslutt runden
          </button>
        )}
        {waiting[0] && (
          <button
            type="button"
            className="btn primary"
            onClick={(e) =>
              open({ type: 'report', round: round.id, rc: waiting[0]!.id }, e.currentTarget)
            }
          >
            {waiting.length === 1 ? 'Les og send rapporten' : 'Les og send rapportane'}
          </button>
        )}
      </RundeTopp>
      <ErrorMessage error={action.error ?? clients.error} />
      {asked === 'legg-til' && (
        <LeggTilKunde round={round} clients={free} onClose={() => ask(null)} />
      )}
      {asked === 'avslutt' && round.status === 'open' && (
        <Avslutt round={round} onClose={() => ask(null)} />
      )}
    </>
  );
}

/** One client more, with its deadline. Nobody can answer before it is opened. */
function LeggTilKunde({
  round,
  clients,
  onClose,
}: {
  round: Round;
  clients: Client[];
  onClose: () => void;
}) {
  const action = useAction();
  const toast = useToast();
  const [client, setClient] = useState('');
  const [deadline, setDeadline] = useState('');
  const release = useDraftGuard(!!client || !!deadline);
  const late = !!deadline && (daysTo(deadline) ?? 0) < 0;
  return (
    <Panel
      title="Legg til kunde i runden"
      busy={action.isPending}
      onClose={onClose}
      footer={
        <>
          <button
            type="submit"
            form="runde-legg-til"
            className="btn primary"
            disabled={action.isPending || !client || !deadline || late}
          >
            Legg til kunden
          </button>
          <ErrorMessage error={action.error} />
        </>
      }
    >
      {clients.length === 0 ? (
        <p>Alle kundane er alt med i runden.</p>
      ) : (
        <form
          id="runde-legg-til"
          className="runde-legg-til"
          onSubmit={(e) => {
            e.preventDefault();
            action.mutate(
              () =>
                mutate(`/api/admin/rounds/${round.id}/clients`, 'POST', {
                  client_id: client,
                  deadline,
                }),
              {
                onSuccess: () => {
                  release();
                  const name = clients.find((c) => c.id === client)?.name ?? 'Kunden';
                  toast(`${name} er med i runden. Opne for svar når de er klare.`);
                  onClose();
                },
              },
            );
          }}
        >
          <label className="arb-felt">
            <span>Kunde</span>
            <select
              className="input"
              required
              value={client}
              onChange={(e) => setClient(e.target.value)}
            >
              <option value="">Vel kunde</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="arb-felt">
            <span>Frist for svar</span>
            <input
              className="input"
              type="date"
              required
              min={todayValue()}
              value={deadline}
              aria-invalid={late || undefined}
              aria-describedby={late ? 'runde-frist-feil' : undefined}
              onChange={(e) => setDeadline(e.target.value)}
            />
            {late && (
              <small className="felt-feil" id="runde-frist-feil">
                Vel i dag eller seinare.
              </small>
            )}
          </label>
          <p className="under">Kunden kan ikkje svare før du opnar for svar.</p>
        </form>
      )}
    </Panel>
  );
}

/** The end of the whole round: it cannot be opened again, so the press has to be held. */
function Avslutt({ round, onClose }: { round: Round; onClose: () => void }) {
  const action = useAction();
  const toast = useToast();
  const n = (s: string) => round.round_clients.filter((c) => c.status === s).length;
  return (
    <Dialog
      title={`Avslutt «${round.name}»?`}
      busy={action.isPending}
      onClose={onClose}
      onSubmit={(e) => e.preventDefault()}
      footer={
        <div className="sm-dlg-knappar">
          <button type="button" className="btn" disabled={action.isPending} onClick={onClose}>
            Avbryt
          </button>
          <HoldButton
            className="fare"
            label="Avslutt runden"
            hint="Hald inne knappen i over eitt sekund for å avslutte runden. Lenkjene sluttar då å verke."
            disabled={action.isPending}
            onConfirm={() =>
              action.mutate(() => mutate(`/api/admin/rounds/${round.id}/close`), {
                onSuccess: () => {
                  toast('Runden er avslutta.');
                  onClose();
                },
              })
            }
          />
        </div>
      }
    >
      <p className="sm-dlg-tekst">
        {n('open') > 0 &&
          `${n('open')} ${n('open') === 1 ? 'kunde er open' : 'kundar er opne'} for svar. `}
        {n('draft') > 0 && `${n('draft')} er ikkje opna. `}Alle lenkjene sluttar å verke, også for
        dei som ikkje har svart. Resultata blir publiserte, og rapportane kan lesast og sendast. Du
        kan ikkje opne runden att.
      </p>
      <ErrorMessage error={action.error} />
    </Dialog>
  );
}
