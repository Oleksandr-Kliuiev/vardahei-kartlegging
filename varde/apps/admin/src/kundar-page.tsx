// «Kundar» (2.17, 2.35): who needs somebody, and a new client. A client opens its own page; its name and tags
// change there.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ClientForm } from './clients-form.js';
import { Finn } from './rom-element.js';
import { Icon } from './icons.js';
import { LeggTilFleire } from './kundar-bolk.js';
import {
  ArkivListe,
  kundeLinjer,
  KundeTabell,
  useStanding,
  type Vis,
  VIS,
} from './kunde-tabell.js';
import { tagsOf } from './merkelappar.js';
import { flatNorsk } from './norsk.js';
import type { Round } from './models.js';
import { useFormSlot } from './form-draft.js';
import { useListPosition, useListState } from './list-state.js';
import { goTo, mayLeave, useAskedFor, useTitle } from './nav.js';
import { ErrorMessage, useClients } from './queries.js';
import { useWork } from './ventar.js';
import { Seg } from './widgets.js';
import './bibliotek.css';
import './kundar.css';

/** The rounds of a client, newest first (the API lists rounds by creation, newest first). */
export const roundsOf = (rounds: Round[] | undefined, client: string) =>
  (rounds ?? []).filter((r) => r.round_clients.some((rc) => rc.client_id === client));

/** Nobody on the list is good news, and said as that. */
const NONE: Record<Vis, string> = {
  alle: 'Ingen kundar enno.',
  treng: 'Ingen kundar treng deg no.',
  sein: 'Ingenting er over tida hos nokon kunde.',
  raud: 'Alle alvorlege funn har eit tiltak.',
};

export function KundarPage() {
  useTitle('Kundar');
  const clients = useClients();
  const work = useWork();
  const standing = useStanding();
  const queries = useQueryClient();
  const [making, setMaking] = useState<'ein' | 'fleire' | null>(null);
  useAskedFor(() => setMaking((now) => now ?? 'ein'));
  const slot = useFormSlot('client'),
    batch = useFormSlot('batch');
  useListPosition(!!clients.data);
  const [find, setFind] = useListState('client-search', '');
  const [askedTag, setTag] = useListState<string | null>('tag', null);
  const [askedArkiv, setArkiv] = useListState('archived', false);
  const [vis, setVis] = useListState<Vis>('client-needs', 'alle');
  const everyone = clients.data ?? [];
  const arkiverte = everyone.filter((c) => c.archived_at !== null).length;
  // Archived clients (wave B) are kept, but out of the way: they show only when asked for. What the list
  // was filtered by may be gone when one comes back to it: the last archived client, the last with a tag.
  const arkiv = askedArkiv && arkiverte > 0;
  const all = everyone.filter((c) => (c.archived_at !== null) === arkiv);
  const tags = tagsOf(all);
  const tag = askedTag !== null && tags.includes(askedTag) ? askedTag : null;
  const words = flatNorsk(find.trim());
  // What the eye should land on: the clients that match the search and the chosen tag.
  const found = kundeLinjer(
    all.filter((c) => (tag === null || c.tags.includes(tag)) && flatNorsk(c.name).includes(words)),
    work,
    Array.isArray(standing.data) ? standing.data : undefined,
  );
  // An archived client needs nothing: the archive is a plain list.
  const need = arkiv ? 'alle' : vis;
  const list = found.filter(VIS[need][1]);
  const filtered = words !== '' || tag !== null || need !== 'alle';
  // The order says who comes first, so the list waits for it instead of moving under the hand.
  const ready = !!clients.data && (arkiv || (work.settled && (need !== 'raud' || !!standing.data)));
  return (
    <>
      <div className="sidetittel kundar-topp">
        <h1>Kundar</h1>
        {making === null && (
          <div className="bib-topp-handlingar">
            <button type="button" className="btn" onClick={() => setMaking('fleire')}>
              <Icon name="pluss" small />
              {batch.has() ? 'Hald fram med kundelista' : 'Legg til fleire'}
            </button>
            <button type="button" className="btn primary" onClick={() => setMaking('ein')}>
              <Icon name="pluss" small />
              {slot.has() ? 'Hald fram med kunden' : 'Ny kunde'}
            </button>
          </div>
        )}
      </div>
      {making === 'ein' && (
        <section className="del rom-ny smal" aria-labelledby="ny-kunde">
          <h2 id="ny-kunde">Ny kunde</h2>
          <ClientForm
            onSaved={(c) => {
              void queries
                .invalidateQueries({ queryKey: ['rounds'] })
                .then(() => goTo(`/admin/clients/${c.id}`));
            }}
          />
          <button
            type="button"
            className="btn"
            onClick={() => {
              if (mayLeave()) {
                slot.discard();
                setMaking(null);
              }
            }}
          >
            Avbryt
          </button>
        </section>
      )}
      {making === 'fleire' && <LeggTilFleire known={everyone} onClose={() => setMaking(null)} />}
      <ErrorMessage error={clients.error} />
      {(work.failed.length > 0 || standing.isError) && (
        <p role="alert">
          Lista kan vere ufullstendig. {(work.failed[0]?.error ?? standing.error)?.message}{' '}
          <button
            type="button"
            className="linkbtn"
            onClick={() => {
              work.retry();
              if (standing.isError) void standing.refetch();
            }}
          >
            Prøv igjen
          </button>
        </p>
      )}
      {everyone.length > 0 && (
        <div className="kundar-verktoy">
          {!arkiv && (
            <Seg
              label="Vis kundar"
              value={need}
              onChange={setVis}
              options={(Object.keys(VIS) as Vis[]).map((v) => {
                const known = v === 'raud' ? !!standing.data : ready;
                const n = known ? ` ${found.filter(VIS[v][1]).length}` : '';
                return [v, `${VIS[v][0]}${n}`] as const;
              })}
            />
          )}
          {(all.length > 1 || arkiverte > 0 || find !== '') && (
            <Finn>
              <input
                className="input kundar-sok"
                type="search"
                placeholder="Finn kunde"
                aria-label="Finn kunde"
                value={find}
                onChange={(e) => setFind(e.target.value)}
              />
            </Finn>
          )}
          {tags.length > 0 && (
            <div className="seg kval-merke" role="group" aria-label="Merkelappar">
              <button type="button" aria-pressed={tag === null} onClick={() => setTag(null)}>
                Alle
              </button>
              {tags.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={tag === t}
                  onClick={() => setTag(tag === t ? null : t)}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
          {arkiverte > 0 && (
            <button
              type="button"
              className="linkbtn"
              onClick={() => {
                setArkiv(!arkiv);
                setTag(null);
              }}
            >
              {arkiv ? 'Vis aktive kundar' : `Arkiverte (${arkiverte})`}
            </button>
          )}
        </div>
      )}
      <p className={filtered ? 'bib-tal' : 'sr-only'} role="status">
        {!ready
          ? 'Hentar kundar …'
          : filtered
            ? `${list.length} av ${all.length} ${all.length === 1 ? 'kunde' : 'kundar'}`
            : `${all.length} ${all.length === 1 ? 'kunde' : 'kundar'}`}
      </p>
      <section aria-label={arkiv ? 'Arkiverte kundar' : 'Alle kundar'}>
        <h2 className="sr-only">
          {arkiv ? 'Arkiverte kundar' : filtered ? 'Søkjeresultat' : 'Alle kundar'}
        </h2>
        {!ready && !clients.error && !standing.isError && <p>Hentar kundane …</p>}
        {ready && list.length === 0 && (
          <p className="kort tom">
            {all.length === 0
              ? arkiv
                ? 'Ingen arkiverte kundar.'
                : 'Ingen kundar enno. Legg til den første med «Ny kunde».'
              : need !== 'alle' && !words && tag === null
                ? NONE[need]
                : 'Ingen kundar passar. Prøv eit anna ord, eller vel «Alle».'}
          </p>
        )}
        {ready &&
          list.length > 0 &&
          (arkiv ? (
            <ArkivListe clients={list.map((l) => l.client)} />
          ) : (
            <KundeTabell rows={list} known={!!standing.data} />
          ))}
      </section>
    </>
  );
}
