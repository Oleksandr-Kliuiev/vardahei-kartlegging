// «Skjema» (2.16): the library of surveys by their titles, and «Nytt skjema» from a start for each
// kind (decisions 3, 5 and 6 of 17.10). A card opens the survey's draft when there is one, else its
// newest version; the workshop does the rest.
import { useEffect, useState, type FormEvent, type MouseEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import { Finn } from './rom-element.js';
import { NyttSkjema } from './nytt-skjema.js';
import { Icon } from './icons.js';
import { Seg } from './widgets.js';
import { useFormSlot } from './form-draft.js';
import { useListPosition, useListState } from './list-state.js';
import { follow, goTo, mayLeave, useDraftGuard } from './nav.js';
import { byNorsk, flatNorsk } from './norsk.js';
import { longDate } from './overview.js';
import { ErrorMessage, surveysQuery, trashQuery } from './queries.js';
import { useToast } from './shell.js';
import {
  AUDIENCE,
  type EditorVersion,
  type SurveySummary,
  type TrashedDraft,
} from './survey-models.js';
import { Etterlatne } from './verkstad-sletta.js';
import './bibliotek.css';
import './kundar.css';

const LANGS: Record<string, string> = { nn: 'Nynorsk', en: 'English', nb: 'Bokmål' };
const open = (e: MouseEvent<HTMLAnchorElement>, id: string) => {
  if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  goTo(`/admin/surveys/${id}`);
};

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

function Kort({ s, onCopy }: { s: SurveySummary; onCopy: () => void }) {
  const queries = useQueryClient();
  const toast = useToast();
  /** The draft the question is about. */
  const [asked, setAsking] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A draft published or deleted elsewhere takes the question with it, and the card is whole again. The
  // question does not come back with a draft started or restored later (15.12).
  const asking = !!s.draft && asked === s.draft.id;
  useEffect(() => {
    if (!asked || asking) return;
    setAsking(null);
    setError('');
  }, [asked, asking]);
  const newest = s.versions.find((v) => v.status === 'published');
  const target = s.draft?.id ?? s.versions[0]?.id;
  if (!target) return null;
  const rounds = s.rounds ?? 0;
  const only = s.versions.length === 1;
  const title = s.title ?? s.key;
  async function discard(id: string) {
    setBusy(true);
    setError('');
    try {
      // The server wants the hash of the saved draft, so nobody deletes one that was changed meanwhile.
      const v = await api<EditorVersion>(`/api/admin/surveys/versions/${id}`);
      await mutate(`/api/admin/surveys/versions/${id}`, 'DELETE', { content_hash: v.content_hash });
      // The card stays when published versions are left: as it was, without the question (15.12).
      setAsking(null);
      setBusy(false);
      void queries.invalidateQueries({ queryKey: ['surveys'] });
      toast(`«${title}» er flytta til papirkorga.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunne ikkje slette utkastet.');
      setBusy(false);
    }
  }
  return (
    <div className="bib-kortvegg">
      <a
        className={s.draft ? 'bib-kort har-utkast' : 'bib-kort'}
        // How many icon buttons sit in the corner, so the top line keeps clear of them (11.11).
        data-ikon={1 + (newest ? 1 : 0) + (s.draft ? 1 : 0)}
        href={`/admin/surveys/${target}`}
        onClick={(e) => open(e, target)}
      >
        <span className="bib-type bib-slag" data-slag={s.audience}>
          <Icon
            name={
              s.audience === 'interview'
                ? 'prat'
                : s.audience.startsWith('seminar')
                  ? 'folk'
                  : 'skjema'
            }
            small
          />
          {AUDIENCE[s.audience] ?? s.audience}
        </span>
        <span className="bib-namn">{title}</span>
        {/* A name given in Varde is not what respondents read: the card says so while they differ. */}
        {s.name && s.content_title && s.content_title !== s.name && (
          <span className="bib-tittel-kunde">Tittel i skjemaet: {s.content_title}</span>
        )}
        <span className="bib-meta">
          {s.question_count ?? 0} spørsmål ·{' '}
          {(s.languages ?? []).map((l) => LANGS[l] ?? l).join(', ')}
          {' · '}
          {rounds
            ? `Brukt i ${rounds} ${rounds === 1 ? 'runde' : 'rundar'}`
            : 'Ikkje brukt i rundar'}
        </span>
        {/* The published version is the one the clients answer, so it stays on the card while a
            draft is being written; the draft stands beside it with what is left. */}
        <span className="bib-status">
          {newest && (
            <>
              <span className="chip ok">Publisert v{newest.version_no}</span>
              {!s.draft && newest.published_at ? longDate(new Date(newest.published_at)) : ''}
            </>
          )}
          {s.draft && (
            <>
              <span className="chip warn">Utkast v{s.draft.version_no}</span>
              {s.draft.left ? `${s.draft.left} ting att før publisering` : 'Klar til publisering'}
            </>
          )}
        </span>
      </a>
      {!asking && !naming && s.audience === 'client_survey' && (
        <a
          className="bib-prove"
          href={`/r?preview=${encodeURIComponent(target)}`}
          target="_blank"
          rel="noopener"
        >
          <Icon name="start" small />
          Prøv skjema<span className="sr-only"> «{title}» i ny fane</span>
        </a>
      )}
      {!asking && !naming && (
        <div className="bib-kort-handlingar">
          <button
            type="button"
            className="ikonknapp"
            aria-label={`Endre namn på ${title}`}
            title="Endre namn"
            onClick={() => setNaming(true)}
          >
            <Icon name="blyant" small />
          </button>
          {newest && (
            <button
              type="button"
              className="ikonknapp"
              aria-label={`Lag ein kopi av ${title}`}
              title="Kopier skjemaet"
              onClick={onCopy}
            >
              <Icon name="kopi" small />
            </button>
          )}
          {s.draft && (
            <button
              type="button"
              className="ikonknapp"
              aria-label={`Slett utkastet til ${title}`}
              title="Slett utkastet"
              onClick={() => {
                setAsking(s.draft?.id ?? null);
                setError('');
              }}
            >
              <Icon name="slett" small />
            </button>
          )}
        </div>
      )}
      {naming && <EndreNamn s={s} title={title} onClose={() => setNaming(false)} />}
      {s.draft && asking && (
        <div className="bib-sporsmal" role="group" aria-label={`Stadfest sletting for ${title}`}>
          <p>
            {only
              ? 'Utkastet er den einaste versjonen, så heile skjemaet blir borte frå lista.'
              : `Utkastet v${s.draft.version_no} blir sletta. Publiserte versjonar og rundar blir ikkje rørt.`}{' '}
            Du finn det att i papirkorga.
          </p>
          {error && (
            <p role="alert" className="bib-feil">
              {error}
            </p>
          )}
          <div className="bib-sporsmal-knappar">
            <button
              type="button"
              className="btn sm fare"
              disabled={busy}
              onClick={() => void discard(s.draft!.id)}
            >
              <Icon name="slett" small />
              {only ? 'Slett skjemaet' : `Slett utkastet v${s.draft.version_no}`}
            </button>
            <button
              type="button"
              className="btn sm ghost"
              disabled={busy}
              onClick={() => {
                setAsking(null);
                setError('');
              }}
            >
              Avbryt
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * «Endre namn» (11.11): the survey's name in Varde, changed without a new version. The library, the round
 * pickers and «Samtalar» show it at once; respondents and clients keep the title of the published
 * version, which the form says. An empty field gives that title back.
 */
function EndreNamn({
  s,
  title,
  onClose,
}: {
  s: SurveySummary;
  title: string;
  onClose: () => void;
}) {
  const queries = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useDraftGuard(name !== title);
  const id = `bib-nytt-namn-${s.id}`;
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await mutate<{ name: string | null }>(`/api/admin/surveys/${s.id}/name`, 'PUT', {
        name: name.trim() === (s.content_title ?? '') ? '' : name,
      });
      void queries.invalidateQueries({ queryKey: ['surveys'] });
      void queries.invalidateQueries({ queryKey: ['samtalar'] });
      toast(`Skjemaet heiter no «${r.name ?? s.content_title ?? s.key}».`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kunne ikkje endre namnet.');
      setBusy(false);
    }
  }
  return (
    <form
      className="bib-namnskjema"
      aria-label={`Endre namn på ${title}`}
      noValidate
      onSubmit={(e) => void save(e)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !busy) {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <label htmlFor={id}>Namn i Varde</label>
      <input
        id={id}
        className="input"
        value={name}
        readOnly={busy}
        maxLength={120}
        autoFocus
        aria-describedby={`${id}-hint`}
        onChange={(e) => setName(e.target.value)}
      />
      <p id={`${id}-hint`}>
        Ingen ny versjon.{' '}
        {s.content_title
          ? `Dei som svarar, ser framleis «${s.content_title}».`
          : 'Dei som svarar, ser tittelen i skjemaet.'}
      </p>
      {error && (
        <p role="alert" className="bib-feil">
          {error}
        </p>
      )}
      <div className="bib-sporsmal-knappar">
        <button type="submit" className="btn sm primary" disabled={busy || !name.trim()}>
          Lagre namnet
        </button>
        <button type="button" className="btn sm" disabled={busy} onClick={onClose}>
          Avbryt
        </button>
      </div>
    </form>
  );
}
