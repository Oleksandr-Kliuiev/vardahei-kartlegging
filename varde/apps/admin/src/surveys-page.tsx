// «Skjema» (2.16): the library of surveys by their titles, and «Nytt skjema» from a start for each
// kind (decisions 3, 5 and 6 of 17.10). A card opens the survey's draft when there is one, else its
// newest version; the workshop does the rest.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { Kort } from './bibliotek-kort.js';
import { Finn } from './rom-element.js';
import { NyttSkjema } from './nytt-skjema.js';
import { Icon } from './icons.js';
import { Seg } from './widgets.js';
import { useFormSlot } from './form-draft.js';
import { useListPosition, useListState } from './list-state.js';
import { follow, goTo, mayLeave } from './nav.js';
import { byNorsk, flatNorsk } from './norsk.js';
import { longDate } from './overview.js';
import { ErrorMessage, surveysQuery, trashQuery } from './queries.js';
import { useToast } from './shell.js';
import { AUDIENCE, type SurveySummary, type TrashedDraft } from './survey-models.js';
import { Etterlatne } from './verkstad-sletta.js';
import './bibliotek.css';
import './kundar.css';

export function SurveysPage({ view = 'skjema' }: { view?: 'skjema' | 'papirkorg' }) {
  // Asked anew at every visit: nothing tells an open page that somebody else has made, deleted or emptied a
  // survey, and what the tab keeps of a survey that is gone is shown by the list (15.12).
  const surveys = useQuery({ ...surveysQuery, refetchOnMount: 'always' });
  const trash = useQuery({ ...trashQuery, refetchOnMount: 'always' });
  const [interview, setInterview] = useState(
    () =>
      view === 'skjema' && new URLSearchParams(window.location.search).get('ny') === 'interview',
  );
  const slot = useFormSlot('survey');
  useListPosition(!!surveys.data);
  const [making, setMaking] = useState(interview);
  const [copyOf, setCopyOf] = useState<string | null>(null);
  const [find, setFind] = useListState('survey-search', '');
  const [phase, setPhase] = useListState<'all' | 'draft' | 'published'>('phase', 'all');
  const words = flatNorsk(find.trim());
  const all = [...(surveys.data ?? [])].sort((a, b) => byNorsk(a.title ?? a.key, b.title ?? b.key));
  // The search looks at what is on the card: the name and the kind of survey.
  const matching = all.filter(
    (s) =>
      flatNorsk(s.title ?? s.key).includes(words) ||
      flatNorsk(AUDIENCE[s.audience] ?? s.audience).includes(words),
  );
  const published = (s: SurveySummary) => s.versions.some((v) => v.status === 'published');
  const list = matching.filter(
    (s) => phase === 'all' || (phase === 'draft' ? s.draft : published(s)),
  );
  const trashed = trash.data ?? [];
  return (
    <>
      <div className="bib-topp">
        <p className="bib-tal" role="status">
          {view === 'papirkorg'
            ? trash.data
              ? `${trashed.length} sletta utkast`
              : 'Hentar papirkorga …'
            : !surveys.data
              ? 'Hentar skjema …'
              : words || phase !== 'all'
                ? `${list.length} av ${all.length} skjema`
                : `${all.length} skjema`}
        </p>
        <div className="bib-topp-handlingar">
          {view === 'papirkorg' ? (
            <button type="button" className="btn" onClick={() => goTo('/admin/surveys')}>
              Tilbake til skjema
            </button>
          ) : (
            <>
              <a
                className="btn ghost"
                href="/admin/surveys/funn#tiltakskatalog"
                onClick={(e) => follow(e, e.currentTarget.href)}
              >
                Tiltakskatalog
              </a>
              {/* The trash has its own address and stays reachable when it is empty (wave C). */}
              <button
                type="button"
                className="btn ghost"
                onClick={() => goTo('/admin/surveys/papirkorg')}
              >
                <Icon name="slett" small />
                Papirkorg{trashed.length > 0 ? ` (${trashed.length})` : ''}
              </button>
              {!making && (
                <button type="button" className="btn primary" onClick={() => setMaking(true)}>
                  <Icon name="pluss" small />
                  {slot.has() ? 'Hald fram med skjemaet' : 'Nytt skjema'}
                </button>
              )}
            </>
          )}
        </div>
      </div>
      {view === 'skjema' && (all.length > 1 || !!words || phase !== 'all') && (
        <div className="kundar-verktoy">
          <Finn>
            <input
              className="input kundar-sok"
              type="search"
              placeholder="Finn skjema"
              aria-label="Finn skjema"
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
          </Finn>
          <Seg
            label="Skjemastatus"
            value={phase}
            options={[
              ['all', `Alle ${matching.length}`],
              ['draft', `Med utkast ${matching.filter((s) => s.draft).length}`],
              ['published', `Publiserte ${matching.filter(published).length}`],
            ]}
            onChange={setPhase}
          />
        </div>
      )}
      {view === 'skjema' && making && (
        <NyttSkjema
          key={copyOf ?? 'new'}
          interview={interview}
          // The copy source is every survey, not only the ones the search box leaves standing.
          surveys={all}
          {...(copyOf === null ? {} : { copyFrom: copyOf })}
          onClose={() => {
            if (interview) {
              setInterview(false);
              const url = new URL(window.location.href);
              url.searchParams.delete('ny');
              window.history.replaceState(window.history.state, '', url);
            }
            setMaking(false);
            setCopyOf(null);
          }}
        />
      )}
      <ErrorMessage error={view === 'papirkorg' ? trash.error : surveys.error} />
      {surveys.data && trash.data && (
        <Etterlatne surveys={[...all.map((s) => s.id), ...trashed.map((t) => t.template_id)]} />
      )}
      {view === 'skjema' ? (
        <ul className="bib-rutenett">
          {surveys.data && list.length === 0 && (
            <li className="bib-tom">
              {all.length === 0
                ? 'Ingen skjema enno. Lag det første med «Nytt skjema».'
                : 'Ingen skjema passar. Prøv eit anna ord eller vel «Alle».'}
            </li>
          )}
          {list.map((s) => (
            <li key={s.id}>
              <Kort
                s={s}
                onCopy={() => {
                  if (making && !mayLeave('skjema')) return;
                  setCopyOf(s.id);
                  setMaking(true);
                }}
              />
            </li>
          ))}
        </ul>
      ) : (
        <Papirkorg items={trashed} loaded={!!trash.data} />
      )}
    </>
  );
}

function Papirkorg({ items, loaded }: { items: TrashedDraft[]; loaded: boolean }) {
  if (loaded && !items.length)
    return (
      <p className="bib-tom">
        Papirkorga er tom. Utkast du slettar, ligg her til du hentar dei attende eller slettar dei
        for godt.
      </p>
    );
  return (
    <ul className="bib-korg">
      {items.map((t) => (
        <li key={t.id}>
          <KorgRad t={t} />
        </li>
      ))}
    </ul>
  );
}

function KorgRad({ t }: { t: TrashedDraft }) {
  const queries = useQueryClient();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setError('');
    try {
      await work();
      void queries.invalidateQueries({ queryKey: ['surveys'] });
      toast(done);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Noko gjekk gale. Prøv igjen.');
      setBusy(false);
    }
  }
  return (
    <div className="bib-korg-rad">
      <div className="bib-korg-tekst">
        <span className="bib-type">{AUDIENCE[t.audience] ?? t.audience}</span>
        <span className="bib-namn">{t.title}</span>
        <span className="bib-meta">
          <span className="chip warn">Utkast v{t.version_no}</span> {t.question_count} spørsmål ·
          sletta {longDate(new Date(t.deleted_at))}
          {t.deleted_by ? ` av ${t.deleted_by}` : ''}
        </span>
      </div>
      <div className="bib-korg-handling">
        {asking ? (
          <>
            <button
              type="button"
              className="btn sm fare"
              disabled={busy}
              onClick={() =>
                void run(
                  () => mutate(`/api/admin/surveys/trash/${t.id}`, 'DELETE'),
                  `«${t.title}» er sletta for godt.`,
                )
              }
            >
              <Icon name="slett" small />
              Slett for godt
            </button>
            <button
              type="button"
              className="btn sm ghost"
              disabled={busy}
              onClick={() => setAsking(false)}
            >
              Avbryt
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn sm"
              disabled={busy || !t.can_restore}
              onClick={() =>
                void run(
                  () => mutate(`/api/admin/surveys/versions/${t.id}/restore`),
                  `«${t.title}» er henta attende.`,
                )
              }
            >
              <Icon name="angre" small />
              Hent attende
            </button>
            <button
              type="button"
              className="btn sm ghost fare"
              disabled={busy}
              onClick={() => setAsking(true)}
            >
              <Icon name="slett" small />
              Slett for godt
            </button>
          </>
        )}
      </div>
      {asking && (
        <p className="bib-korg-sporsmal" role="status">
          Slette for godt? Utkastet blir borte for alltid.
        </p>
      )}
      {!t.can_restore && !asking && (
        <p className="bib-korg-note">
          Skjemaet har alt eit anna utkast. Slett eller publiser det for å hente dette attende.
        </p>
      )}
      {error && (
        <p role="alert" className="bib-korg-feil">
          {error}
        </p>
      )}
    </div>
  );
}
