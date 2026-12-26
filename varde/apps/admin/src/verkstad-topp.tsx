// The workshop's header (2.15): where you are, the version and its base, the save state, undo, the
// language you write in, and the way to publishing; below it the messages that need a decision.
import { klokke as clock } from './norsk.js';
import { Icon } from './icons.js';
import { useToast } from './shell.js';
import { Seg } from './widgets.js';
import { goTo } from './nav.js';
import { IN_LANG, LANG_NAME } from './verkstad-felt.js';
import type { Backup, SaveState } from './verkstad-lagring.js';
import type { Lang } from './verkstad-model.js';
import type { EditorVersion } from './survey-models.js';
import { longDate } from './overview.js';
import { Sletta } from './verkstad-sletta.js';

export function Lagrestatus({
  state,
  onRetry,
  onFix,
}: {
  state: SaveState;
  onRetry: () => void;
  /** Goes to the first thing that stops the save, when the shared validator knows it. */
  onFix?: (() => void) | undefined;
}) {
  return (
    <span className={`vk-lagring ${state.kind}`} role="status">
      <span className="vk-lagring-prikk" aria-hidden="true" />
      {state.kind === 'saved' ? (
        state.at ? (
          `Lagra kl. ${clock(state.at)}`
        ) : (
          'Alt er lagra'
        )
      ) : state.kind === 'waiting' || state.kind === 'saving' ? (
        'Lagrar …'
      ) : state.kind === 'blocked' ? (
        onFix ? (
          <>
            Ikkje lagra ·{' '}
            <button type="button" className="linkbtn" onClick={onFix}>
              Vis kva som manglar
            </button>
          </>
        ) : (
          'Ikkje lagra: rett feilen som er merkt'
        )
      ) : state.kind === 'conflict' ? (
        'Ikkje lagra'
      ) : (
        <>
          Ikkje lagra ·{' '}
          <button type="button" className="linkbtn" onClick={onRetry}>
            Prøv igjen
          </button>
        </>
      )}
    </span>
  );
}

/**
 * «Del førehandsvising» (2.18): the link to the phone view of this version, to read it through with
 * a colleague. It opens only for people signed in to Varde (access for others is Oleksandr's call).
 */
function DelForhand({ id }: { id: string }) {
  const toast = useToast();
  const copy = async () => {
    const link = `${window.location.origin}/r?preview=${id}`;
    try {
      await navigator.clipboard.writeText(link);
      toast('Lenkja er kopiert. Ho opnar berre for dei som er logga inn i Varde.');
    } catch {
      window.prompt('Kopier lenkja:', link);
    }
  };
  return (
    <button type="button" className="btn sm ghost" onClick={() => void copy()}>
      <Icon name="kopi" small />
      Del førehandsvising
    </button>
  );
}

export function Topp(p: {
  title: string;
  saved: EditorVersion;
  readOnly: boolean;
  base: EditorVersion | null;
  save: SaveState;
  onRetry: () => void;
  onFix?: (() => void) | undefined;
  history: { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void };
  lang: Lang;
  languages: readonly Lang[];
  missing: (lang: Lang) => number;
  onLang: (lang: Lang) => void;
  /** Opens «Omsetjing» with only what is missing. */
  onMissing: () => void;
  phone: boolean;
  onPhone: () => void;
  busy: boolean;
  draftNo: number | null;
  nextNo: number;
  left: number;
  onNewDraft: () => void;
  onPanel: () => void;
  view: 'verkstad' | 'omsetjing';
  onView: (view: 'verkstad' | 'omsetjing') => void;
  onVersions: () => void;
}) {
  // Guides for conversations stand in a list of their own (2.36).
  const guide = p.saved.content.audience === 'interview';
  const list = guide ? '/admin/surveys/guidar' : '/admin/surveys';
  return (
    <header className="vk-topp">
      <div className="vk-tittel">
        <a
          href={list}
          className="vk-smule"
          onClick={(e) => {
            if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            goTo(list);
          }}
        >
          {guide ? 'Samtaleguidar' : 'Skjema'}
        </a>
        <span aria-hidden="true">/</span>
        <h1>{p.title}</h1>
        <button
          type="button"
          className={`${p.readOnly ? 'chip ok' : 'chip accent'} vk-chipknapp`}
          title="Sjå versjonane"
          onClick={p.onVersions}
        >
          {p.readOnly ? `Publisert v${p.saved.version_no}` : `Utkast v${p.saved.version_no}`}
          <Icon name="chev" small />
          <span className="sr-only">: sjå versjonane</span>
        </button>
        {p.base && !p.readOnly && (
          <span className="vk-dempa vk-base">
            Bygd på v{p.base.version_no}
            {p.base.published_at ? `, publisert ${longDate(new Date(p.base.published_at))}` : ''}
          </span>
        )}
      </div>
      <div className="vk-handlingar">
        {!p.readOnly && <Lagrestatus state={p.save} onRetry={p.onRetry} onFix={p.onFix} />}
        {!p.readOnly && (
          <>
            <button
              type="button"
              className="iconbtn"
              aria-label="Angre (⌘Z)"
              title="Angre (⌘Z)"
              disabled={!p.history.canUndo}
              onClick={p.history.undo}
            >
              <Icon name="angre" small />
            </button>
            <button
              type="button"
              className="iconbtn"
              aria-label="Gjer om (⇧⌘Z)"
              title="Gjer om (⇧⌘Z)"
              disabled={!p.history.canRedo}
              onClick={p.history.redo}
            >
              <Icon name="gjerom" small />
            </button>
          </>
        )}
        {p.languages.length > 1 && (
          <Seg
            label="Språk du skriv på"
            value={p.lang}
            options={p.languages.map((l) => [l, LANG_NAME[l]] as const)}
            onChange={p.onLang}
          />
        )}
        {p.languages
          .filter((l) => l !== 'nn' && p.missing(l) > 0)
          .map((l) => (
            <button
              key={l}
              type="button"
              className="chip warn vk-chipknapp"
              title={`Skriv det som manglar på ${IN_LANG[l]}`}
              onClick={() => p.onMissing()}
            >
              {LANG_NAME[l]}: {p.missing(l)} manglar
            </button>
          ))}
        {p.languages.length > 1 && (
          <button
            type="button"
            className="btn sm ghost"
            aria-pressed={p.view === 'omsetjing'}
            onClick={() => p.onView(p.view === 'omsetjing' ? 'verkstad' : 'omsetjing')}
          >
            <Icon name="sprak" small />
            {p.view === 'omsetjing' ? 'Tilbake til skjemaet' : 'Omsetjing'}
          </button>
        )}
        {/* A conversation guide (2.20) is never answered on a phone: no preview, no phone. */}
        {p.saved.content.audience !== 'interview' && (
          <>
            <DelForhand id={p.saved.id} />
            <button
              type="button"
              className="btn sm ghost vk-telefonknapp"
              disabled={p.view === 'omsetjing'}
              aria-haspopup="dialog"
              aria-pressed={p.phone}
              onClick={p.onPhone}
            >
              <Icon name="telefon" small />
              Telefon
            </button>
          </>
        )}
        {p.readOnly ? (
          <button type="button" className="btn sm primary" disabled={p.busy} onClick={p.onNewDraft}>
            <Icon name="pluss" small />
            {p.draftNo !== null ? `Opne utkastet v${p.draftNo}` : `Lag utkast v${p.nextNo}`}
          </button>
        ) : (
          <button type="button" className="btn sm primary" onClick={p.onPanel}>
            Gjer klar til publisering
            {p.left ? (
              <span className="vk-tal-merke" aria-label={`${p.left} ting att`}>
                {p.left}
              </span>
            ) : (
              <Icon name="hake" small />
            )}
          </button>
        )}
      </div>
    </header>
  );
}

export function Meldingar(p: {
  saved: EditorVersion;
  readOnly: boolean;
  backup: { at: string } | undefined;
  /** There is older kept work too; it is offered after this one. */
  earlier: boolean;
  /** The draft was saved again after the kept work was written. */
  backupOutdated: boolean;
  onRestore: () => void;
  onDiscard: () => void;
  /** The draft that takes kept work from a published version, and the way to it. */
  nextNo: number;
  onCarry: () => void;
  busy: boolean;
  /** Nothing is saved before the person has signed in in another tab. */
  stopped: string;
  /** The draft has been deleted elsewhere: all that is written here. */
  deleted: (() => readonly Backup[]) | undefined;
  /** The draft has been saved elsewhere. What is here: work of this page, kept work that was brought in, or
   * nothing that is not saved. */
  conflict: 'here' | 'kept' | 'none' | null;
  confirmReload: boolean;
  onReload: () => void;
  onOverwrite: () => void;
}) {
  return (
    <>
      {p.readOnly && (
        <p className="vk-melding">
          <Icon name="las" small />
          <span>
            v{p.saved.version_no} er publisert og låst. Rundar som brukar han, endrar seg ikkje.
          </span>
        </p>
      )}
      {p.backup && (
        <div className="vk-melding vk-varsel" role="status">
          <Icon name="info" small />
          <span>
            Det finst ulagra endringar frå {longDate(new Date(p.backup.at))} kl.{' '}
            {clock(new Date(p.backup.at))} i denne fana.
            {p.readOnly
              ? ' Dei kom ikkje med då versjonen blei publisert.'
              : p.backupOutdated &&
                ' Utkastet er lagra på nytt sidan då; du får velje før noko blir skrive over.'}
            {p.earlier && ' Det finst ei eldre utgåve òg. Ho kjem fram når du har valt.'}
          </span>
          {p.readOnly ? (
            <button type="button" className="btn sm" disabled={p.busy} onClick={p.onCarry}>
              Ta dei med til utkast v{p.nextNo}
            </button>
          ) : (
            <button type="button" className="btn sm" onClick={p.onRestore}>
              Hent dei inn
            </button>
          )}
          <button type="button" className="btn sm ghost" onClick={p.onDiscard}>
            Forkast
          </button>
        </div>
      )}
      {p.stopped && (
        <div className="vk-melding vk-feilmelding" role="alert">
          <Icon name="varsel" small />
          <span>{p.stopped}</span>
        </div>
      )}
      {p.deleted && (
        <Sletta
          id={p.saved.id}
          survey={p.saved.template_id}
          lead="Utkastet er sletta ein annan stad, så det siste du skreiv her, er ikkje lagra."
          work={p.deleted}
          urgent
          leave
        />
      )}
      {p.conflict && (
        <div className="vk-melding vk-feilmelding" role="alert">
          <Icon name="varsel" small />
          <span>
            {p.conflict === 'kept'
              ? 'Utkastet er lagra på nytt etter at dette blei skrive. Det du henta inn, er ikkje lagra enno: vel kva som skal gjelde.'
              : 'Utkastet er endra ein annan stad sidan du opna det.'}
            {p.conflict === 'here' &&
              ' Endringane dine her er ikkje lagra, men dei er ikkje borte.'}
          </span>
          <button type="button" className="btn sm" onClick={p.onReload}>
            {p.confirmReload
              ? 'Klikk igjen: endringane dine her blir borte'
              : 'Hent det lagra utkastet'}
          </button>
          {p.conflict !== 'none' && (
            <button type="button" className="btn sm ghost" onClick={p.onOverwrite}>
              Lagre mine over
            </button>
          )}
        </div>
      )}
    </>
  );
}
