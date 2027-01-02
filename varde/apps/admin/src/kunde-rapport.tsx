// «Rapport» on the client page (2.24, Kundeinnsikt; an editor since 2.43): the report on its sheet, written in as a
// document, and beside it every finding, the parts of the report and what is worth a look. The server writes what
// nobody has touched, keeps what somebody has, and decides what is printed: «Lagre som PDF» asks it for the sheet that
// was read through, and prints that. The exported report is marked as sent by hand (2.29).
import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { Editor } from '@tiptap/core';
import type { DocNode } from '@varde/schema/report-doc';
import { mutate } from './api.js';
import { EPOST_KOPIERT, kunderapportTekst } from './epost.js';
import { type FindingRow, setInReport, useFindings } from './funnliste-models.js';
import { innsiktKey } from './innsikt-models.js';
import { shortDate } from './norsk.js';
import { StartNy } from './ny-rapport.js';
import { longDate } from './overview.js';
import { ErrorMessage } from './queries.js';
import { type Dokument, useDok } from './rapport-dok-lagring.js';
import { bileteKlare, RapportDokument } from './rapport-dokument.js';
import { Historikk } from './rapport-historikk.js';
import { RapportMal } from './rapport-mal.js';
import { RapportInnhald, uteAv } from './rapport-innhald.js';
import { Klar } from './rapport-klar.js';
import { Lagra } from './rapport-mengd.js';
import { type Key, useRapportLagring } from './rapport-lagring.js';
import {
  rapportKey,
  type Report,
  type ReportItem,
  SECTIONS,
  sjekk,
  useReport,
} from './rapport-models.js';
import { peik, Redaktor, visBlokk, visPunkt } from './rapport-redaktor.js';
import { Tapt } from './rapport-tapt.js';
import { RapportTom } from './rapport-tom.js';
import { copy } from './seminar-models.js';
import { useSprak } from './sprak-val.js';
import { useToast } from './shell.js';
import { Seg } from './widgets.js';
import './dashboard.css';
import './samtale.css';
import './innsikt.css';
import './rapport-dokument.css';
import './kunde-rapport.css';

const said = (e: unknown) => (e instanceof Error ? e.message : 'Noko gjekk gale. Prøv igjen.');
const NOT_SAVED = 'Endringane er ikkje lagra. Sjekk tilkoplinga, og prøv igjen.';

export function KundeRapport({
  client,
  innsikt,
  step,
  point,
}: {
  client: string;
  innsikt: string;
  step?: string | null;
  /** The highlight to show, when the page is opened from its source. */
  point?: string | null;
}) {
  const report = useReport(client);
  const store = useRapportLagring(report.data);
  const dok = useDok(client, report.data);
  const found = useFindings(client);
  const { ord } = useSprak();
  const queries = useQueryClient();
  const toast = useToast();
  const editor = useRef<Editor | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<ReadonlySet<string>>(new Set());
  const [writing, setWriting] = useState<ReadonlySet<string>>(new Set());
  /** On a narrow screen one of the two is shown. */
  const [view, setView] = useState<'ark' | 'innhald'>(step === 'sending' ? 'innhald' : 'ark');
  /** The finding the cursor stands in on the sheet. */
  const [current, setCurrent] = useState<string | null>(null);
  const [pendingPdf, setPendingPdf] = useState<string | null>(null);
  const [printed, setPrinted] = useState<DocNode | null>(null);
  const [busy, setBusy] = useState(false);
  /** A point of one's own is on its way: pressed again, or a space typed too early, makes no second one. */
  const [making, setMaking] = useState(false);
  /** The tick as it was set, until the server's answer is read back; and that tick on its way. */
  const [reading, setReading] = useState<boolean | null>(null);
  const ticking = useRef<Promise<boolean> | null>(null);
  const { data } = report;

  // The report and «Funn» (the tab's count, what is in it) read the same rows.
  const refresh = () => queries.invalidateQueries({ queryKey: innsiktKey(client) });
  store.onSaved = () => void refresh();
  dok.onSaved = () => {
    byter.current = false;
    void refresh();
  };
  // Deleted on the sheet, a finding goes with its measure: said, for on a phone nothing else shows it.
  /** One notice with a way back at a time. «Angre» is of the last step: it goes as soon as somebody writes on. */
  const notice = useRef<{ away: () => void; undo: boolean; items: readonly string[] } | null>(null);
  const tell = (
    text: string,
    label: string,
    run: () => void,
    { undo = false, items = [] }: { undo?: boolean; items?: readonly string[] } = {},
  ) => {
    notice.current?.away();
    notice.current = { away: toast(text, { label, run }), undo, items };
  };
  const onEdit = () => {
    if (!notice.current?.undo) return;
    notice.current.away();
    notice.current = null;
  };
  dok.onTaken = (ids) => gone(data?.items.filter((i) => ids.includes(i.id)) ?? []);
  /** A template puts the parts in and out by itself: it says so once, and not part by part. */
  const byter = useRef(false);
  dok.onParts = (parts) => {
    if (byter.current) return;
    const names = SECTIONS.filter(([s]) => parts.includes(s)).map(([, name]) => `«${name}»`);
    const text =
      names.length > 2 ? `${names.length} delar er tekne` : `${names.join(' og ')} er teken`;
    tell(`${text} ut av rapporten.`, 'Ta inn att', () => {
      dok.asked();
      for (const s of parts) store.set(`r:${s}`, true);
    });
  };
  function gone(items: readonly ReportItem[]) {
    if (!items.length) return;
    const text =
      items.length === 1
        ? `«${items[0]!.title}» er teke ut av rapporten, med tiltaket.`
        : `${items.length} funn er tekne ut av rapporten, med tiltaka.`;
    const back = () => {
      dok.asked();
      for (const i of items) store.set(`i:${i.id}:included`, true);
    };
    tell(text, 'Ta inn att', back, { items: items.map((i) => i.id) });
  }
  /** Back again, by the button or by «Angre»: there is nothing to say any more. */
  useEffect(() => {
    const now = notice.current;
    const inn = (id: string) => data?.items.some((i) => i.id === id && i.included);
    if (!now?.items.length || !now.items.every(inn)) return;
    now.away();
    notice.current = null;
  }, [data]);
  /** The sheet of an export is printed once: a later print from the browser's own menu prints the page as it is. */
  useEffect(() => {
    const done = () => setPrinted(null);
    window.addEventListener('afterprint', done);
    return () => window.removeEventListener('afterprint', done);
  }, []);
  /** How much of the window the way out takes: what scrolls beside the sheet ends above it. */
  const fot = useCallback((el: HTMLElement | null) => {
    if (!el || typeof ResizeObserver === 'undefined') return;
    const seen = new ResizeObserver(() =>
      document.documentElement.style.setProperty('--fot', `${el.offsetHeight}px`),
    );
    seen.observe(el);
    return () => {
      seen.disconnect();
      document.documentElement.style.removeProperty('--fot');
    };
  }, []);
  const visited = useRef<string | null>(null);
  // The sheet is drawn once its store has the answer: before that there is nothing to show the finding on.
  const loaded = !!data && !!dok.facts;
  useEffect(() => {
    if (!loaded || report.isFetching) return;
    const arrival = point ?? step ?? null;
    if (!arrival || visited.current === arrival) return;
    visited.current = arrival;
    if (point) {
      const item = data?.items.find((i) => i.highlight === point);
      if (!item || !editor.current || !visPunkt(editor.current, item.id))
        toast('Fann ikkje punktet i rapporten.');
      return;
    }
    const target = document.querySelector<HTMLElement>(
      step === 'sending' ? '.rapport-bygg .klar' : '.ark-plass',
    );
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: step === 'sending' ? 'center' : 'start' });
  }, [loaded, report.isFetching, point, step, data, toast]);

  if (!data || !dok.facts)
    return (
      <>
        <ErrorMessage error={report.error} />
        {!report.error && <p role="status">Hentar rapporten …</p>}
      </>
    );
  const base = `/api/admin/clients/${client}/report`;
  const saved = store.state.kind === 'saved' && dok.state.kind === 'saved' && !dok.unsent;
  const read = (reading ?? !!data.report.read) && saved;
  const waiting = busy || !saved;
  const settled =
    saved && data.report.exported
      ? { at: (data.report.sent ?? data.report.exported).at, sent: !!data.report.sent }
      : null;
  const previousSent = saved
    ? data.report.previous_sent_at
    : (data.report.sent?.at ?? data.report.previous_sent_at);

  /** Everything that is typed is on the server. The editor first: a finding may be deleted in it. */
  const flush = async () => (await dok.flush()) && (await store.flush());
  /** One thing after the other, with what is typed saved first and what it changed read after. */
  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    try {
      if (!(await flush())) throw new Error(NOT_SAVED);
      await work();
    } catch (e) {
      toast(said(e));
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  const latest = () => queries.getQueryData<Report>(rapportKey(client)) ?? data;

  /** What the page has just read is on the sheet at once, not after the next time it is drawn. */
  const taken = async () => {
    await refresh();
    const now = latest();
    dok.sync(now.document, now.report);
  };
  const add = (row: FindingRow) => {
    setAdding((s) => new Set(s).add(row.key));
    void run(async () => {
      const before = new Set(
        latest()
          .items.filter((i) => i.included)
          .map((i) => i.id),
      );
      dok.asked();
      await setInReport(client, row, true);
      await taken();
      const item = latest().items.find((i) => i.included && !before.has(i.id));
      if (!item || !editor.current) return;
      // It is shown where it stands; on a narrow screen, where the sheet is away, it is said.
      if (editor.current.view.dom.offsetParent) peik(editor.current, item.id);
      else toast(`«${item.title}» er med i rapporten.`, { label: 'Vis', run: () => show(item.id) });
    }).finally(() => setAdding((s) => new Set([...s].filter((k) => k !== row.key))));
  };
  /** What stands in the text first: a part that goes, goes with the last word somebody wrote in it. */
  const written = (work: () => void) => (dok.unsent ? void dok.flush().then(work) : work());
  const out = (item: ReportItem) => {
    setOpen(null);
    written(() => {
      dok.asked();
      store.set(`i:${item.id}:included`, false);
    });
    gone([item]);
  };
  const show = (item: string, title = false) => {
    flushSync(() => setView('ark'));
    if (!editor.current || !visPunkt(editor.current, item, title))
      toast('Punktet står ikkje på arket.');
  };
  const more = (item: string) => {
    setOpen(item);
    flushSync(() => setView('innhald'));
    const row = document.getElementById(`ri-${item}`);
    row?.scrollIntoView?.({ block: 'nearest' });
    row?.querySelector<HTMLElement>('select')?.focus({ preventScroll: true });
  };
  /** A field of a finding: it changes the sheet, so «Angre» takes it back. */
  const choose = (key: Key, value: string | null) => {
    dok.asked();
    store.set(key, value);
  };
  const tiltak = (item: string, text: string) => {
    choose(`i:${item}:action`, text);
    tell('Tiltaket står under «Prioriterte tiltak».', 'Vis', () => {
      if (editor.current) peik(editor.current, item, 'rad');
    });
  };
  const accept = (keys: string[]) =>
    void run(async () => {
      const from = dok.facts!.hash;
      await mutate(`${base}/document/accept`, 'POST', { keys, from });
    });
  const own = () => {
    setMaking(true);
    void run(async () => {
      dok.asked();
      const made = await mutate<{ item: string }>(`${base}/items`, 'POST', {
        title: 'Nytt punkt',
        // Made beside a finding, it is of the same area.
        area: latest().items.find((i) => i.id === current)?.area,
      });
      await taken();
      show(made.item, true);
    }).finally(() => setMaking(false));
  };
  const undo = () => void editor.current?.chain().focus().undo().run();
  /** What was written goes, and is a step away: nobody has to be asked first. */
  const original = () => tell('Den opphavlege teksten er henta.', 'Angre', undo, { undo: true });
  /** A suggestion where nothing is written; else the finding as Varde writes it. */
  const draft = (id: string) => {
    setWriting((s) => new Set(s).add(id));
    void run(async () => {
      const expect = latest().items.find((i) => i.id === id)?.comment ?? '';
      const whole = !!expect.trim();
      dok.asked();
      await mutate(`${base}/items/${id}/draft`, 'POST', { expect, whole });
      await taken();
      if (whole) original();
    }).finally(() => setWriting((s) => new Set([...s].filter((k) => k !== id))));
  };
  const reset = (keys: string[]) => {
    const panel = store.unsent;
    void run(async () => {
      // Our own choice in the panel has changed the sheet: that is no other screen.
      if (panel) await taken();
      const from = dok.facts!.hash;
      dok.asked();
      await mutate<Dokument>(`${base}/document/reset`, 'POST', { keys, from });
      await taken();
      original();
    });
  };

  async function mark(value: boolean) {
    try {
      if (!(await flush())) throw new Error(NOT_SAVED);
      // The mark holds for the sheet as it is now, with the last word in it.
      await refresh();
      const now = latest().report;
      if (!!now.read !== value)
        await mutate(base, 'PUT', {
          field: 'read',
          value,
          expect: !!now.read,
          ...(value ? { seen: now.mark } : {}),
        });
      return true;
    } catch (e) {
      toast(said(e));
      return false;
    } finally {
      await refresh();
    }
  }
  /** Ticked and unticked at once: the second waits for the first. */
  async function setRead(value: boolean) {
    setReading(value);
    const mine = Promise.resolve(ticking.current).then(() => mark(value));
    ticking.current = mine;
    await mine;
    if (ticking.current !== mine) return;
    ticking.current = null;
    setReading(null);
  }
  const markSent = (sent: boolean) =>
    run(() =>
      mutate(`${base}/sent`, 'PUT', {
        sent,
        seen: data.report.mark,
        version: data.report.version,
      }),
    );
  const confirmPdf = () =>
    run(async () => {
      await mutate(`${base}/export`, 'POST', { confirm: pendingPdf });
      setPendingPdf(null);
    });
  const pdf = () =>
    run(async () => {
      // Pressed right after the tick: the server has to know of the tick before it gives the sheet.
      if (ticking.current && !(await ticking.current)) return;
      const sheet = await mutate<{ sheet: { doc: DocNode }; mark: string }>(
        `${base}/export`,
        'POST',
      );
      // The printed sheet is the one the server returned, with its pictures, before the dialog opens.
      flushSync(() => setPrinted(sheet.sheet.doc));
      await bileteKlare(document.querySelector('.rapport-utskrift')!);
      const before = document.title;
      document.title = `Rapport ${data.client.name}`;
      try {
        window.print();
      } finally {
        document.title = before;
      }
      setPendingPdf(sheet.mark);
    });

  const notes = sjekk(data.items, ord);
  const urgent = uteAv(found.data?.rows).filter((x) => x.level === 'kritisk').length;
  const look =
    notes.length + [urgent, dok.facts.moved.length, dok.facts.news].filter(Boolean).length;
  const startNy = (
    <StartNy
      client={client}
      number={data.report.number}
      settled={settled}
      saved={(data.report.history ?? []).some((v) => v.number === data.report.number)}
      before={flush}
    />
  );
  const state = dok.state.kind !== 'saved' ? dok.state : store.state;
  return (
    <>
      <Tapt stores={[{ lost: store.lost, seen: () => store.seen() }, dok]} />
      {settled && (
        <div className="rapport-ferdig">
          <p>
            <b>
              Rapporten {settled.sent ? 'vart send' : 'vart lagra som PDF'}{' '}
              {longDate(new Date(settled.at))}.
            </b>{' '}
            Endrar du noko her, blir det ein ny versjon av han.
          </p>
          {startNy}
        </div>
      )}
      {!data.items.length && <RapportTom client={client} report={data.report} funn={innsikt} />}
      <div className={`rapport-bygg vis-${view}`}>
        <div className="rapport-visning">
          <Seg
            label="Vising av kunderapporten"
            value={view}
            onChange={setView}
            options={[
              ['ark', 'Rapporten'],
              ['innhald', look ? `Innhald og sending · ${look}` : 'Innhald og sending'],
            ]}
          />
          <Lagra state={state} />
        </div>
        <div className="rapport-ark-kol" id="rapport-ark">
          <Redaktor
            // A new report is a new sheet, with nothing to undo back into.
            key={data.report.number}
            client={client}
            store={dok}
            editorRef={editor}
            val={{
              items: data.items,
              store,
              onMeir: more,
              onOriginal: draft,
              onChoose: choose,
              onTiltak: tiltak,
            }}
            state={state}
            onItem={setCurrent}
            onEdit={onEdit}
            onPunkt={own}
            onReset={reset}
            onError={toast}
            mal={
              <RapportMal
                client={client}
                name={data.client.name}
                editor={editor}
                before={flush}
                onUsed={(name) => {
                  byter.current = true;
                  tell(`Rapporten følgjer malen «${name}».`, 'Angre', undo, { undo: true });
                }}
              />
            }
          >
            {/* Read out only when something is wrong: a save follows every pause in the writing. */}
            <div role="status" className="ark-feil">
              {state.kind === 'offline' && (
                <p>Utan nett. Teksten er trygg her, og blir lagra når nettet er tilbake.</p>
              )}
              {state.kind === 'error' && (
                <p>
                  Ikkje lagra. {state.message}{' '}
                  <button type="button" className="linkbtn" onClick={() => void flush()}>
                    Prøv igjen
                  </button>
                </p>
              )}
            </div>
          </Redaktor>
        </div>
        <div className="rapport-side-kol" id="rapport-innhald">
          <div className="rapport-rull">
            <RapportInnhald
              client={client}
              report={data}
              dok={dok.facts}
              store={store}
              notes={notes}
              urgent={urgent}
              open={open}
              current={current}
              setOpen={setOpen}
              busy={adding}
              making={making}
              writing={writing}
              onAdd={add}
              onOut={out}
              onPart={(s, on) =>
                written(() => {
                  dok.asked();
                  store.set(`r:${s}`, on);
                })
              }
              onShow={show}
              onShowBlock={(key) => {
                flushSync(() => setView('ark'));
                if (editor.current) visBlokk(editor.current, key);
              }}
              onTiltak={(item) => {
                flushSync(() => setOpen(item));
                document.getElementById(`rp-${item}-tiltak`)?.focus();
              }}
              onDraft={draft}
              onDraftAll={() => void run(() => mutate(`${base}/draft`, 'POST'))}
              onOwn={own}
              onReset={reset}
              onAccept={accept}
              onChoose={choose}
              onRefresh={() => void run(() => mutate(`${base}/document/refresh`, 'POST'))}
            />
            <Historikk client={client} report={data.report} pending={!saved || report.isFetching}>
              {!settled && data.items.length > 0 && startNy}
            </Historikk>
          </div>
          <div className="rapport-fot" ref={fot}>
            {pendingPdf && (
              <div className="bk-pdf" role="status">
                {pendingPdf === data.report.mark && read ? (
                  <>
                    <p>Utskriftsvindauget er opna. Fekk du lagra denne versjonen?</p>
                    <button
                      type="button"
                      className="btn primary"
                      disabled={busy}
                      onClick={() => void confirmPdf()}
                    >
                      Eg har lagra PDF-en
                    </button>
                  </>
                ) : (
                  <p>Rapporten er endra. Les gjennom og lagre på nytt.</p>
                )}
                <button type="button" className="btn" onClick={() => setPendingPdf(null)}>
                  Avbryt
                </button>
              </div>
            )}
            <Klar
              notes={look}
              read={read}
              busy={waiting}
              sending={{
                exported: saved && !!data.report.exported && !!data.report.version,
                version: data.report.version ?? null,
                sent: saved ? (data.report.sent ?? null) : null,
                previous: previousSent ? shortDate(previousSent) : null,
                onSent: (v) => void markSent(v),
              }}
              onRead={(v) => void setRead(v)}
              onPdf={() => void pdf()}
              onText={() =>
                copy(kunderapportTekst({ doc: dok.doc ?? data.document.doc }), toast, EPOST_KOPIERT)
              }
            />
          </div>
        </div>
      </div>
      <div className="rapport-utskrift" aria-hidden="true">
        {printed && <RapportDokument client={client} doc={printed} />}
      </div>
    </>
  );
}
