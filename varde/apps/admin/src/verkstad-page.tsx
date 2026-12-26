// The survey workshop «Skjemaverkstaden» (2.15, concept 17.10): the trail of the survey on the left,
// the chosen question in the middle, the phone on the chosen question on the right. Drafts save
// themselves; published versions are read-only with a way to a new draft.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import type { Question } from '../../../packages/schema/src/template/question.js';
import { ApiError, api, mutate } from './api.js';
import { goTo } from './nav.js';
import { WorkshopPhone, BackToTrail, focusEditor } from './phone-preview.js';
import { useSurveys } from './queries.js';
import { useToast } from './shell.js';
import type { EditorVersion, SurveySummary } from './survey-models.js';
import { LANG_NAME, type Issue } from './verkstad-felt.js';
import { useHistory } from './verkstad-historikk.js';
import { savesOf, useOwner } from './verkstad-lagring.js';
import {
  frozenChanges,
  lockedBase,
  frozenGone,
  issueNode,
  markFrozen,
  missingIn,
  moveBy,
  revertFrozen,
  setSectionText,
  setSectionTitle,
  type Lang,
} from './verkstad-model.js';
import { NODE, sectionOfKey, sectionsOf, nodeOfOwner } from './verkstad-stader.js';
import { Invitasjon, Leiardel, OmSkjemaet, Seksjon, Velkomen } from './verkstad-nodar.js';
import { Raad } from './verkstad-raad.js';
import { useStruktur } from './verkstad-struktur.js';
import {
  givesPoints,
  inOrder,
  onlyWords,
  renumbered,
  withPoints,
  withQuestion,
} from './verkstad-endre.js';
import { Publiser } from './verkstad-publiser.js';
import { useSpelling } from './verkstad-merke.js';
import { lastNode, useHaldFram, useStanding } from './hald-fram.js';
import { Bank } from './verkstad-bank.js';
import { Meir, notesQuery, openNotes } from './verkstad-meir.js';
import { Omsetjing, type Filter } from './verkstad-omsetjing.js';
import { useMerknader } from './verkstad-merknader.js';
import { useOmskrive } from './verkstad-omskrive.js';
import { diffQuestions, withText } from './verkstad-tekst.js';
import { Versjonar } from './verkstad-versjonar.js';
import { useHere, useNextDraft } from './verkstad-neste.js';
import { useModal } from './widgets.js';
import { emptyTexts } from '../../../packages/schema/src/template/respondent-texts.js';
import { Meldingar, Topp } from './verkstad-topp.js';
import { Sporsmal } from './verkstad-sporsmal.js';
import { Sti } from './verkstad-sti.js';
import { Uopna } from './verkstad-sletta.js';
import { useUnsaved } from './verkstad-ulagra.js';
import { expressionWords } from './verkstad-vilkar.js';
import './verkstad.css';
import './verkstad-bygg.css';

const nodeOf = nodeOfOwner;

export function VerkstadPage({ id }: { id: string }) {
  const mine = useOwner(id); // From now on no earlier visit saves this version while it is being read.
  // The workshop starts from what the server has now (never a cached copy), after any save of this
  // version that is still on its way.
  const version = useQuery({
    queryKey: ['surveys', 'version', id],
    queryFn: async () => {
      await savesOf(id);
      return api<EditorVersion>(`/api/admin/surveys/versions/${id}`);
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const list = useSurveys();
  const error = version.isFetchedAfterMount ? version.error : null;
  const gone = error instanceof ApiError && error.status === 404;
  // A version deleted since the last visit is not opened from the copy of that visit, and without an answer
  // from the server it is not opened at all: the copy can be older than what the server has (15.12). Deleted
  // while it is open, it stays on the screen with what has been written in it, and the save says so.
  const opened = useRef('');
  if (version.data && version.isFetchedAfterMount && !version.error) opened.current = id;
  if (!version.data || opened.current !== id || !list.data)
    return <Uopna id={id} error={error ?? list.error} gone={gone} />;
  return <Verkstad key={version.data.id} initial={version.data} surveys={list.data} mine={mine} />;
}

function Verkstad({
  initial,
  surveys,
  mine,
}: {
  initial: EditorVersion;
  surveys: SurveySummary[];
  mine: () => boolean;
}) {
  const queries = useQueryClient();
  const toast = useToast();
  const template = surveys.find((s) => s.id === initial.template_id);
  const versions = template?.versions ?? [];
  const baseRef = versions.find(
    (v) => v.status === 'published' && v.version_no < initial.version_no,
  );
  const base = useQuery({
    queryKey: ['surveys', 'version', baseRef?.id],
    queryFn: () => api<EditorVersion>(`/api/admin/surveys/versions/${baseRef!.id}`),
    enabled: !!baseRef,
  });
  const [saved, setSaved] = useState(initial);
  const history = useHistory<TemplateContent>(initial.content);
  const content = history.present;
  const readOnly = saved.status !== 'draft';
  const languages = content.required_languages as Lang[];
  const [lang, setLang] = useState<Lang>('nn');
  const [sel, setSel] = useStanding(
    () => lastNode(initial.id, content) ?? content.questions[0]?.id ?? NODE.intro,
    content,
  );
  useHaldFram(saved.id, content.intro.title.nn || content.key, sel);
  const [ask, setAsk] = useState(0);
  const [unlocked, setUnlocked] = useState<ReadonlySet<string>>(new Set());
  const [pointed, setPointed] = useState<ReadonlySet<string>>(new Set());
  const [issues, setIssues] = useState<Issue[]>([]);
  // One side panel at a time: publishing or the versions; «Omsetjing» replaces the three panes.
  const [panel, showPanel] = useState<'publiser' | 'versjonar' | 'bank' | null>(null);
  const [bankAt, setBankAt] = useState<number | 'leader'>(0);
  // Open notes per trail node (2.18): a mark on the trail, the notes at the question.
  const notes = useQuery(notesQuery(initial.id));
  const [view, setView] = useState<'verkstad' | 'omsetjing'>('verkstad');
  const [only, setOnly] = useState<Filter>('alle');
  const [phone, setPhone] = useState(false);
  const [busy, setBusy] = useState(false);
  // A panel stays while a step from it is on its way: what was written meanwhile, publishing wiped (15.12).
  const setPanel = (next: typeof panel) => {
    if (next || !busy) showPanel(next);
  };
  const [error, setError] = useState('');
  const opener = useRef<HTMLElement | null>(null);
  const keep = useCallback(
    (v: EditorVersion) => {
      setSaved(v);
      queries.setQueryData(['surveys', 'version', v.id], v);
    },
    [queries],
  );
  const { save, backup, notices, overtaken } = useUnsaved({
    initial,
    saved,
    history,
    onSaved: keep,
    mine,
    say: toast,
  });

  useEffect(() => {
    document.title = `${content.intro.title.nn || content.key} – Skjema – Varde`;
  }, [content.intro.title.nn]);
  // The side panels are modal: the rest of the page is inert, and focus goes back when they close.
  useModal(panel !== null, opener, '.vk > :not(.vk-skuff, .vk-slor)');
  // The shared validator; issues that block a save come back marked as blocking.
  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(() => {
      api<{ issues: Issue[] }>('/api/admin/surveys/validate', {
        method: 'POST',
        body: JSON.stringify(content),
        signal: abort.signal,
      })
        .then((r) => !abort.signal.aborted && setIssues(r.issues))
        .catch(() => undefined);
    }, 300);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [content]);

  const baseContent = base.data?.content ?? null;
  const locked = useMemo(() => lockedBase(base.data), [base.data]);
  const frozen = useMemo(() => frozenChanges(locked, content), [locked, content]);
  const gone = useMemo(() => frozenGone(baseContent, content), [baseContent, content]);
  const { marks, spelling, mark, forget } = useSpelling(initial.id, frozen);
  // Texts a respondent would meet empty (2.16): the shared validator lets them pass, publishing does not.
  const empty = useMemo(() => emptyTexts(content), [content]);
  const { dead, halves, problems, untranslated } = useMerknader({
    version: saved.id,
    content,
    lang,
    readOnly,
    issues,
    empty,
    frozen,
    spelling,
  });
  const pendingFrozen = frozen.filter((f) => !f.semantic && !spelling[f.id]).length;
  const languagesLeft = languages.filter(
    (l) => missingIn(content, l).length || save.dirty() || !saved.translation_acceptance[l],
  ).length;
  const left = issues.length + empty.length + pendingFrozen + languagesLeft;
  const blocking = issues.find((i) => i.blocking);

  // Every question id this visit has seen, with the published base: new ids never reuse them.
  const seen = useRef(new Set<string>());
  useEffect(() => {
    for (const x of content.questions) seen.current.add(x.id);
  }, [content]);
  const used = () => [
    ...seen.current,
    ...(baseContent?.questions.map((x) => x.id) ?? []),
    ...(initial.used_ids ?? []),
  ];
  const change = (fn: (c: TemplateContent) => TemplateContent, key = '') => {
    if (!readOnly) history.change(fn, key);
  };
  // Stable writers for the translation view, so typing in one row redraws only that row.
  const changing = useRef(change);
  changing.current = change;
  const onText = useCallback(
    (key: string, l: Lang, value: string) =>
      changing.current((c) => withText(c, key, l, value), `tekst:${key}:${l}`),
    [],
  );
  const onGotoText = useCallback((owner: string) => {
    setView('verkstad');
    setSel(nodeOf(owner));
    setAsk((n) => n + 1);
  }, []);
  const setQuestion = (q: Question, key = '') => change((c) => withQuestion(c, q), key);
  const select = (key: string) => {
    setSel(key);
    setAsk((n) => n + 1);
    focusEditor();
  };
  const structure = useStruktur({
    content,
    change,
    selected: sel,
    setSelected: setSel,
    select,
    languages,
    used,
    readOnly,
    say: toast,
  });

  const now = useRef(content);
  now.current = content;
  const omskrive = useOmskrive({
    content: now,
    lang,
    languages,
    change: (fn) => change(fn),
    say: toast,
  });

  const here = useHere();
  /** A step on the saved draft. Somebody else can have been first: then the page shows what there is now. */
  const step = async (failed: string, work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work().catch(async (e: unknown) => {
        // What the server has instead can be a save from here whose answer was lost: then the step goes again.
        if (!(e instanceof ApiError && e.status === 409 && (await save.settle()))) throw e;
        await work();
      });
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      const elsewhere = status === 409 ? await overtaken().catch(() => '') : '';
      const said = e instanceof Error ? e.message : failed;
      setError(elsewhere || (status === 404 ? 'Utkastet er sletta ein annan stad.' : said));
    } finally {
      setBusy(false);
    }
  };
  const path = `/api/admin/surveys/versions/${saved.id}`;
  const accept = (l: Lang) =>
    step('Kunne ikkje godkjenne.', async () => {
      const current = await save.flush();
      if (!current) throw new Error('Utkastet må vere lagra før du godkjenner.');
      const { content_hash } = current;
      await mutate(`${path}/accept`, 'POST', { content_hash, lang: l });
      const next = await api<EditorVersion>(path);
      // Saved by somebody else right after: with that the approval is gone, and their text is not on this page.
      if (next.content_hash !== content_hash)
        throw new ApiError(409, 'Utkastet er endra ein annan stad.');
      keep(next);
      toast(
        l === 'nn'
          ? 'Korrekturen på nynorsk er merkt som gjort.'
          : `Teksten på ${LANG_NAME[l]} er godkjend.`,
      );
    });
  const publish = () =>
    step('Kunne ikkje publisere.', async () => {
      // Afterwards the version is locked, and kept work could only go to a new draft.
      if (backup)
        throw new Error('Vel først om du vil hente inn dei ulagra endringane, øvst på sida.');
      const current = await save.flush();
      if (!current) throw new Error('Utkastet må vere lagra før du publiserer.');
      // Only what was chosen: an unchosen change is refused by the server as well.
      const changes = Object.fromEntries<string>([
        ...frozen
          .filter((f) => f.semantic || spelling[f.id])
          .map((f) => [f.id, f.semantic ? 'semantic' : 'orthographic'] as const),
        // Taken out in the workshop, and named in the panel above the button.
        ...gone.map((q) => [q.id, 'removed'] as const),
      ]);
      const { content_hash } = current;
      await mutate(`${path}/publish`, 'POST', {
        content_hash,
        confirmed: true,
        frozen_changes: changes,
      });
      // It is published whether or not the server answers the next question.
      const published_at = new Date().toISOString();
      const next = await api<EditorVersion>(path).catch((): EditorVersion => ({
        ...current,
        status: 'published',
        published_at,
      }));
      keep(next);
      history.reset(next.content);
      void queries.invalidateQueries({ queryKey: ['surveys'] });
      void queries.invalidateQueries({ queryKey: ['rounds'] });
      forget();
    });
  const discard = () =>
    step('Kunne ikkje slette utkastet.', async () => {
      // What cannot be saved does not keep the draft from being deleted: it stays in the tab.
      const { content_hash } = (await save.flush()) ?? save.known();
      const done = await mutate<{ survey_removed: boolean }>(path, 'DELETE', {
        content_hash,
      }).catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      });
      forget();
      void queries.invalidateQueries({ queryKey: ['surveys'] });
      toast(
        !done
          ? 'Utkastet var alt sletta ein annan stad.'
          : done.survey_removed
            ? 'Skjemaet er flytta til papirkorga.'
            : `Utkastet v${saved.version_no} er flytta til papirkorga.`,
      );
      const last = versions
        .filter((v) => v.status === 'published' && v.id !== saved.id)
        .sort((a, b) => b.version_no - a.version_no)[0];
      if (here())
        goTo(
          !done || done.survey_removed || !last ? '/admin/surveys' : `/admin/surveys/${last.id}`,
        );
    });
  const nextDraft = useNextDraft({ saved, survey: template, here, setBusy, say: toast });

  // ⌘Z / ⇧⌘Z everywhere in the workshop; Alt+↑/↓ moves the chosen question when no field has focus.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (phone && e.key !== 'Escape') return;
      const target = e.target instanceof Element ? e.target : null;
      const field = target?.closest('input, textarea, select');
      if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'z' &&
        !target?.classList.contains('vk-json')
      ) {
        if (readOnly || busy) return;
        e.preventDefault();
        if (e.shiftKey) history.redo();
        else history.undo();
      } else if (
        e.altKey &&
        (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        !field &&
        !readOnly &&
        !busy
      ) {
        if (!content.questions.some((q) => q.id === sel)) return;
        e.preventDefault();
        change((c) => moveBy(c, sel, e.key === 'ArrowUp' ? -1 : 1));
      } else if (e.key === 'Escape') {
        if (panel) setPanel(null);
        else if (phone) setPhone(false);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  const q = content.questions.find((x) => x.id === sel);
  const section = sectionOfKey(sel);
  const spot =
    q?.id ??
    (sel === NODE.leader
      ? ':leiar'
      : sel === NODE.end
        ? ':slutt'
        : section !== null
          ? (sectionsOf(content)[section]?.questions[0]?.id ?? ':intro')
          : ':intro');
  const onHere = useCallback((at: string) => {
    if (at === ':intro')
      setSel((s) =>
        ([NODE.intro, NODE.settings, NODE.invitation] as string[]).includes(s) ? s : NODE.intro,
      );
    else if (at === ':leiar') setSel(NODE.leader);
    else if (at === ':slutt') setSel(NODE.end);
    // A press in the phone just after its question was deleted here: the phone does not know yet.
    else if (now.current.questions.some((x) => x.id === at)) setSel(at);
  }, []);
  const baseLabel = baseRef ? `v${baseRef.version_no}` : 'førre versjon';
  const nodeProps = {
    content,
    lang,
    readOnly,
    issues: issues.filter((i) => issueNode(content, i.path) === sel),
    onChange: (c: TemplateContent) => change(() => c, `node:${sel}`),
  };
  const editor = q ? (
    <Sporsmal
      key={q.id}
      versionId={saved.id}
      content={content}
      q={q}
      lang={lang}
      languages={languages}
      readOnly={readOnly}
      issues={issues.filter((i) => issueNode(content, i.path) === q.id)}
      frozen={frozen.find((f) => f.id === q.id)}
      // Wording that is changed already stays open: the draft is taken up again another day.
      unlocked={unlocked.has(q.id) || frozen.some((f) => f.id === q.id)}
      mark={frozen.find((f) => f.id === q.id)?.semantic ? 'semantic' : spelling[q.id]}
      markStale={!!marks[q.id] && !spelling[q.id]}
      baseLabel={baseLabel}
      // A plain question stays plain: the column is there where somebody has given points, or asked to.
      scored={!!content.score_scale && (givesPoints(q) || pointed.has(q.id))}
      dead={dead}
      onScore={() => {
        setPointed(new Set([...pointed, q.id]));
        change((c) => withPoints(c, true));
      }}
      onChange={(next) => setQuestion(next, onlyWords(q, next) ? `q:${q.id}` : '')}
      onLang={setLang}
      onUnlock={() => setUnlocked(new Set([...unlocked, q.id]))}
      onMark={(kind) => markQuestion(q.id, kind)}
      onRevert={() => locked && change((c) => revertFrozen(c, locked, q.id))}
      onDelete={() => structure.remove(q)}
      onDuplicate={() => structure.duplicate([q.id])}
      onMove={(to) => structure.move(q.id, { in: to })}
      onSplit={() => structure.split(q.id)}
      onSettings={() => select(NODE.settings)}
      more={<Meir versionId={saved.id} hash={saved.content_hash} content={content} q={q} />}
    />
  ) : sel === NODE.settings ? (
    <OmSkjemaet
      {...nodeProps}
      versionId={saved.id}
      versionLabel={`${readOnly ? 'Publisert' : 'Utkast'} v${saved.version_no}`}
      // Nobody outside the draft knows its questions by their numbers yet: no version is published, no note written.
      onRenumber={
        readOnly || baseRef || notes.data?.length || inOrder(content)
          ? undefined
          : () => {
              seen.current.clear();
              change(renumbered);
              toast('Spørsmåla er nummererte i den rekkjefølgja dei står.');
            }
      }
    />
  ) : sel === NODE.intro ? (
    <Velkomen {...nodeProps} languages={languages} />
  ) : sel === NODE.invitation ? (
    <Invitasjon {...nodeProps} />
  ) : sel === NODE.leader ? (
    <Leiardel
      {...nodeProps}
      onAddRole={() => structure.addRole()}
      onRole={(id) => structure.setRole(id)}
      onGoto={select}
    />
  ) : sel === NODE.end ? (
    <Raad {...nodeProps} version={saved.id} languages={languages} dead={dead} />
  ) : section !== null ? (
    <Seksjon
      {...nodeProps}
      index={section}
      onMove={(dir) => structure.moveSection(section, section + dir)}
      onDuplicate={() =>
        structure.duplicate(sectionsOf(content)[section]!.questions.map((x) => x.id))
      }
      onDelete={() => structure.removeSection(section)}
      onTitle={(l, v) => change((c) => setSectionTitle(c, section, l, v), `seksjon:${section}`)}
      onText={(t) => change((c) => setSectionText(c, section, t), `seksjontekst:${section}`)}
    />
  ) : null;
  function markQuestion(id: string, kind: 'orthographic' | 'semantic') {
    if (!locked) return;
    change((c) => markFrozen(c, locked, id, kind, saved.version_no));
    mark(
      id,
      kind,
      content.questions.find((x) => x.id === id),
    );
  }
  const openPanel = (which: 'publiser' | 'versjonar') => {
    opener.current = document.activeElement as HTMLElement | null;
    setPanel(which);
  };

  return (
    <div className={`vk${phone ? ' med-telefon' : ''}`}>
      <Topp
        title={content.intro.title.nn || content.key}
        saved={saved}
        readOnly={readOnly}
        base={base.data ?? null}
        save={save.state}
        onRetry={() => void save.flush()}
        onFix={blocking ? () => select(issueNode(content, blocking.path)) : undefined}
        history={history}
        lang={lang}
        languages={languages}
        missing={(l) => missingIn(content, l).length}
        onLang={setLang}
        onMissing={() => {
          setOnly('manglar');
          setView('omsetjing');
        }}
        phone={phone}
        onPhone={() => setPhone(!phone)}
        busy={busy}
        draftNo={nextDraft.known?.version_no ?? null}
        nextNo={nextDraft.no}
        left={left}
        onNewDraft={() => void nextDraft.open()}
        onPanel={() => openPanel('publiser')}
        view={view}
        onView={(to) => {
          setOnly('alle');
          setView(to);
        }}
        onVersions={() => openPanel('versjonar')}
      />
      <Meldingar
        saved={saved}
        readOnly={readOnly}
        {...notices}
        nextNo={nextDraft.no}
        busy={busy}
        onCarry={() => void nextDraft.open()}
      />
      {view === 'omsetjing' ? (
        <Omsetjing
          content={content}
          saved={saved}
          languages={languages}
          readOnly={readOnly}
          onText={onText}
          onGoto={onGotoText}
          start={only}
          key={only}
        />
      ) : (
        <div className="vk-flate">
          <div className="vk-rute vk-sti-rute">
            <Sti
              content={content}
              base={baseContent}
              selected={sel}
              lang={lang}
              readOnly={readOnly}
              problems={problems}
              untranslated={untranslated}
              changedFrozen={new Set(frozen.map((f) => f.id))}
              onSelect={select}
              structure={structure}
              onBank={(where) => {
                setBankAt(where);
                opener.current = document.activeElement as HTMLElement | null;
                setPanel('bank');
              }}
              notes={openNotes(notes.data)}
            />
          </div>
          <section
            className="vk-rute vk-redigering-flate"
            tabIndex={-1}
            aria-label="Redigering"
            {...omskrive}
          >
            <BackToTrail />
            {editor}
          </section>
          <WorkshopPhone
            open={phone}
            setOpen={setPhone}
            id={saved.id}
            content={content}
            at={spot}
            ask={ask}
            {...(q?.visible_if !== undefined
              ? { note: expressionWords(content, q.visible_if) }
              : {})}
            onHere={onHere}
          />
        </div>
      )}
      {panel && <div className="vk-slor" onClick={() => setPanel(null)} />}
      {panel === 'publiser' && (
        <Publiser
          saved={saved}
          content={content}
          dirty={save.dirty()}
          issues={issues}
          empty={empty}
          frozen={frozen}
          gone={gone}
          dead={dead}
          halves={halves}
          marks={spelling}
          diff={diffQuestions(baseContent, content)}
          baseLabel={baseLabel}
          languages={languages}
          busy={busy}
          error={error}
          onGoto={(key) => {
            setPanel(null);
            setView('verkstad');
            select(key);
          }}
          onLang={() => {
            setPanel(null);
            setOnly('manglar');
            setView('omsetjing');
          }}
          onTranslations={() => {
            setPanel(null);
            setOnly('endra');
            setView('omsetjing');
          }}
          onMark={markQuestion}
          onAccept={(l) => void accept(l)}
          onPublish={() => void publish()}
          onlyVersion={versions.every((v) => v.id === saved.id)}
          onDiscard={() => void discard()}
          onRound={() => {
            // The new version must be in the list it is chosen from: read the published versions
            // (a round of «Rundar») or the guides (a round of conversations) again.
            if (saved.content.audience === 'interview') {
              void queries.invalidateQueries({ queryKey: ['samtalar', 'guides'] });
              goTo(`/admin/rounds?slag=samtalar&ny=${saved.id}`);
              return;
            }
            void queries.invalidateQueries({ queryKey: ['rounds', 'versions'] });
            goTo(`/admin/rounds?ny=${saved.id}`);
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'bank' && (
        <Bank
          content={content}
          languages={languages}
          onPick={(picked) => {
            setPanel(null);
            structure.addAll(bankAt, picked);
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === 'versjonar' && (
        <Versjonar
          versions={versions}
          current={saved.id}
          hasDraft={nextDraft.known !== undefined || saved.status === 'draft'}
          busy={busy}
          onOpen={(id) => goTo(`/admin/surveys/${id}`)}
          onDraftFrom={(id) => void nextDraft.open(id)}
          onClose={() => setPanel(null)}
        />
      )}
    </div>
  );
}
