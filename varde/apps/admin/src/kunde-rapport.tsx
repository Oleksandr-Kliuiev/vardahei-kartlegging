// «Rapport» on the client page (2.24, Kundeinnsikt), as the concept draws it (`teiknRapport`): the builder
// on the left (sections with a tick, a card per highlight, «klar»), the live A4 sheet on the right. The
// server composes the sheet and keeps every field; the screen shows what is being typed at once. «Lagre
// som PDF» asks the server first (export: the gate, AuditLog) and prints only the sheet it returns; the
// exported report is marked as sent by hand (2.29). Levels in the portal's words (Eitt språk, 2.28).
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { Icon } from './icons.js';
import { goTo } from './nav.js';
import { shortDate } from './norsk.js';
import { longDate } from './overview.js';
import { ErrorMessage } from './queries.js';
import { RapportArk } from './rapport-ark.js';
import { StartNy } from './ny-rapport.js';
import { Tapt } from './rapport-tapt.js';
import { RapportTom } from './rapport-tom.js';
import { Historikk } from './rapport-historikk.js';
import { Klar } from './rapport-klar.js';
import { Konflikt, RapportKort } from './rapport-kort.js';
import { Rekkjefolgje } from './rapport-rekkjefolgje.js';
import { EPOST_KOPIERT, kunderapportTekst } from './epost.js';
import { copy } from './seminar-models.js';
import { Dialog } from './samtale-start.js';
import { type RapportLagring, useRapportLagring } from './rapport-lagring.js';
import {
  areaName,
  active,
  klar,
  sortAreas,
  type ReportItem,
  SECTIONS,
  type Section,
  type Sheet,
  type Shown,
  type Tone,
  useReport,
} from './rapport-models.js';
import { innsiktKey, NIVA_REKKJE } from './innsikt-models.js';
import { useToast } from './shell.js';
import { useSprak } from './sprak-val.js';
import './dashboard.css';
import './samtale.css';
import './innsikt.css';
import './kunde-rapport.css';

/** An item as this screen has it: the values being typed, and the state they give at once. */
export function shownOf(i: ReportItem, store: RapportLagring): Shown {
  const v = (f: string) => store.value(`i:${i.id}:${f}`);
  const text = (f: string) => store.text(`i:${i.id}:${f}`);
  const comment = text('comment');
  const edited = comment !== i.comment || text('title') !== i.title || text('action') !== i.action;
  const shown = !comment.trim()
    ? 'tom'
    : i.status === 'tom' || (edited && i.status === 'godkjend')
      ? 'utkast'
      : i.status;
  return {
    ...i,
    included: (v('included') ?? i.included) as boolean,
    area: (v('area') ?? i.area) as Shown['area'],
    due: v('due') as Shown['due'],
    level: (v('level') ?? i.level) as Shown['level'],
    title: text('title'),
    action: text('action'),
    comment,
    note: text('note'),
    // A comment typed here is the person's own, before the server has said so.
    from: comment !== i.comment ? 'eige' : i.from,
    shown,
  };
}

const byLevel = (a: Shown, b: Shown) => NIVA_REKKJE.indexOf(a.level) - NIVA_REKKJE.indexOf(b.level);

export function KundeRapport({
  client,
  innsikt,
  step,
  point,
}: {
  client: string;
  innsikt: string;
  step?: string | null;
  point?: string | null;
}) {
  const report = useReport(client);
  const store = useRapportLagring(report.data);
  const queries = useQueryClient();
  const toast = useToast();
  const sprak = useSprak();
  const [writing, setWriting] = useState<ReadonlySet<string>>(new Set());
  const [focus, setFocus] = useState<string | null>(null);
  const [pendingPdf, setPendingPdf] = useState<string | null>(null);
  const [printed, setPrinted] = useState<Sheet | null>(null);
  const [busy, setBusy] = useState(false);
  // «Merk som sendt» / «Angre» on its way.
  const [marking, setMarking] = useState(false);
  const [preview, setPreview] = useState(step === 'les');
  // The read-through mark as ticked, until the server's answer is read back.
  const [reading, setReading] = useState<boolean | null>(null);
  // That mark on its way to the server; true when it was saved.
  const ticking = useRef<Promise<boolean> | null>(null);
  // «Skriv på nytt» over a comment a person wrote asks first.
  const [over, setOver] = useState<Shown | null>(null);
  // A source link addresses the highlight, not the (possibly newly created)
  // report item. Wait for a fresh read and never steal focus on subsequent saves.
  const visited = useRef<string | null>(null);
  useEffect(() => {
    if (!point) {
      visited.current = null;
      return;
    }
    if (!report.data || report.isFetching || visited.current === point) return;
    visited.current = point;
    const item = report.data.items.find((i) => i.highlight === point);
    if (!item) {
      toast('Fann ikkje funnet i kunderapporten.');
      return;
    }
    const card = document.getElementById('bk-' + item.id);
    const section = shownOf(item, store).level === 'ok' ? 'bra' : 'funn';
    const field = card ?? document.getElementById('seksjon-' + section);
    if (!card) toast('Slå på denne delen av rapporten for å sjå funnet.');
    field?.focus({ preventScroll: true });
    field?.scrollIntoView?.({ block: card ? 'start' : 'center' });
    setFocus(item.id);
  }, [point, report.data, report.isFetching, store, toast]);
  const arrival = useRef<string | null>(null);
  useEffect(() => {
    if (
      point ||
      !report.data?.items.length ||
      (step !== 'les' && step !== 'sending') ||
      arrival.current === step
    )
      return;
    arrival.current = step;
    const target = document.querySelector<HTMLElement>(
      step === 'les' ? '#rapport-forhandsark .ark-ramme' : '.rapport-bygg .klar',
    );
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: step === 'les' ? 'start' : 'center' });
  }, [step, point, report.data]);
  // The sheet of an export is printed once: a later print of the page from the browser's own menu
  // finds nothing, so every PDF has passed the server's gate.
  useEffect(() => {
    const done = () => setPrinted(null);
    window.addEventListener('afterprint', done);
    return () => window.removeEventListener('afterprint', done);
  }, []);
  // The report and «Innsikt» (the tab's count, which highlight has a comment) read the same rows.
  const refresh = () => queries.invalidateQueries({ queryKey: innsiktKey(client) });
  store.onSaved = () => void refresh();
  if (!report.data)
    return (
      <>
        <ErrorMessage error={report.error} />
        {!report.error && <p role="status">Hentar rapporten …</p>}
      </>
    );
  const data = report.data;
  if (!data.items.length)
    return (
      <>
        <Tapt store={store} />
        <RapportTom client={client} report={data.report} funn={innsikt} />
        <Historikk client={client} report={data.report} pending={false} />
      </>
    );

  const items = data.items.map((i) => shownOf(i, store));
  const byId = new Map(items.map((i) => [i.id, i]));
  const sections = Object.fromEntries(
    SECTIONS.map(([s]) => [s, (store.value(`r:${s}`) ?? data.report.sections[s]) as boolean]),
  ) as Record<Section, boolean>;
  const tone = (store.value('r:tone') ?? data.report.tone) as Tone;
  const gate = klar(items, sections);
  // A change on its way takes the read-through mark away on the server; the screen shows it at once.
  const current = gate.ready && store.state.kind === 'saved' && !store.blocked;
  const read = (reading ?? !!data.report.read) && current;
  // Not while the report is read again in the background: a click then was lost, and the server checks
  // the version and the sheet each request was made for.
  const waiting = busy || marking || store.blocked || store.state.kind !== 'saved';
  const previousSent = current
    ? data.report.previous_sent_at
    : (data.report.sent?.at ?? data.report.previous_sent_at);
  const empty = active(items, sections).filter((h) => h.kind !== 'document' && h.shown === 'tom');
  const intro = store.text('r:intro');
  // Saved and not changed since: what is done here now is a new version of it, or belongs in the next one.
  const settled =
    current && data.report.exported
      ? { at: (data.report.sent ?? data.report.exported).at, sent: !!data.report.sent }
      : null;
  const startNy = (
    <StartNy
      client={client}
      number={data.report.number}
      settled={settled}
      saved={(data.report.history ?? []).some((v) => v.number === data.report.number)}
      before={() => store.flush()}
    />
  );

  async function switchView(showPreview: boolean) {
    if (showPreview) {
      if (!(await store.flush())) {
        toast('Endringane er ikkje lagra. Sjekk tilkoplinga og eventuelle felt i konflikt.');
        return;
      }
      await refresh();
    }
    flushSync(() => setPreview(showPreview));
    document.getElementById('rapport-visning')?.scrollIntoView?.({ block: 'start' });
  }

  function nextField() {
    const included = active(items, sections);
    const unfinished =
      included.find((i) => !i.comment.trim()) ?? included.find((i) => i.shown !== 'godkjend');
    const item = unfinished ?? items.find((i) => i.available);
    if (!item) return goTo(innsikt);
    const section = item.level === 'ok' ? 'bra' : 'funn';
    const target = unfinished
      ? `kom-${item.id}`
      : sections[section]
        ? `med-${item.id}`
        : `seksjon-${section}`;
    flushSync(() => setPreview(false));
    document.getElementById(target)?.focus();
  }

  async function run(ids: readonly string[], work: () => Promise<unknown>) {
    setWriting((w) => new Set([...w, ...ids]));
    try {
      if (!(await store.flush()))
        throw new Error('Ikkje lagra. Sjå gjennom felta før du går vidare.');
      await work();
      await refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Noko gjekk gale. Prøv igjen.');
    } finally {
      setWriting((w) => new Set([...w].filter((x) => !ids.includes(x))));
    }
  }
  const base = `/api/admin/clients/${client}/report`;
  const write = (h: Shown) =>
    run([h.id], () =>
      mutate(`${base}/items/${h.id}/draft`, 'POST', { expect: store.text(`i:${h.id}:comment`) }),
    );
  const draft = (h: Shown) => (h.comment.trim() && h.from === 'eige' ? setOver(h) : void write(h));
  // The title and the action line are approved with the comment, as this screen shows them.
  const approve = (h: Shown) =>
    run([], () =>
      mutate(`${base}/items/${h.id}/approve`, 'POST', {
        expect: store.text(`i:${h.id}:comment`),
        title: store.text(`i:${h.id}:title`),
        action: store.text(`i:${h.id}:action`),
      }),
    );
  const draftAll = () =>
    run(
      empty.map((h) => h.id),
      () => mutate(`${base}/draft`, 'POST'),
    );
  async function setRead(value: boolean) {
    // `seen`: the sheet this screen showed. The server sets the mark for that sheet and no newer one.
    const body = {
      field: 'read',
      value,
      expect: reading ?? !!data.report.read,
      ...(value ? { seen: data.report.mark } : {}),
    };
    setReading(value);
    // Ticked and unticked at once: the second waits for the first.
    const mine = Promise.resolve(ticking.current)
      .then(() => mutate(base, 'PUT', body))
      .then(
        () => true,
        (e: unknown) => {
          toast(e instanceof Error ? e.message : 'Noko gjekk gale. Prøv igjen.');
          return false;
        },
      );
    ticking.current = mine;
    await mine;
    await refresh();
    if (ticking.current !== mine) return;
    ticking.current = null;
    setReading(null);
  }
  // 409 before an export: the server says why, in its own words.
  async function markSent(sent: boolean) {
    if (!data.report.version || busy || marking) return;
    setMarking(true);
    try {
      await mutate(`${base}/sent`, 'PUT', {
        sent,
        seen: data.report.mark,
        version: data.report.version,
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Noko gjekk gale. Prøv igjen.');
    }
    await refresh();
    setMarking(false);
  }
  async function confirmPdf() {
    if (!pendingPdf || pendingPdf !== data.report.mark || !read) return;
    setBusy(true);
    try {
      await mutate(`${base}/export`, 'POST', { confirm: pendingPdf });
      setPendingPdf(null);
      await refresh();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Prøv igjen.');
    } finally {
      setBusy(false);
    }
  }
  async function pdf() {
    setBusy(true);
    try {
      // Clicked right after the tick: the server has to know about the tick before it makes the sheet.
      if (ticking.current && !(await ticking.current)) return;
      if (!(await store.flush()))
        throw new Error('Ikkje lagra. Sjå gjennom felta før du går vidare.');
      const out = await mutate<{ sheet: Sheet; mark: string }>(`${base}/export`, 'POST');
      // The printed sheet is the one the server returned, in the page before the dialog opens.
      flushSync(() => setPrinted(out.sheet));
      const before = document.title;
      document.title = `Rapport ${data.client.name}`;
      try {
        window.print();
      } finally {
        document.title = before;
      }
      setPendingPdf(out.mark);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Noko gjekk gale. Prøv igjen.');
    } finally {
      setBusy(false);
      void refresh();
    }
  }

  // Names of their own in use in this report, offered on every card.
  const areas = sortAreas(items.map((h) => h.area));
  const card = (h: Shown) => (
    <RapportKort
      key={h.id}
      h={h}
      areas={areas}
      store={store}
      writing={writing.has(h.id)}
      onDraft={() => draft(h)}
      onApprove={() => void approve(h)}
      onFocus={() => setFocus(h.id)}
    />
  );
  const funn = items.filter((h) => h.level !== 'ok');
  const bra = items.filter((h) => h.level === 'ok');
  const groups = sortAreas(funn.map((h) => h.area)).map(
    (a) => [a, funn.filter((h) => h.area === a).sort(byLevel)] as const,
  );
  // As the sheet lists them: in the report, with a due and an action line.
  const actions = funn.filter((h) => h.included && h.available && h.action.trim());
  const tiltak = sections.funn && sections.tiltak ? actions.length : 0;
  // The default set reads as a sentence; another set names its words.
  const own = sprak.ordsett !== 'handling';
  const under = (s: Section, text: string) =>
    s === 'tiltak'
      ? `${tiltak} tiltak, det som hastar mest først.${tiltak > 1 ? ' Du kan byte om på dei som hastar like mykje og er like alvorlege.' : ''}`
      : s === 'funn' && own
        ? `Det som er merkt «${sprak.ord('kritisk')}» eller «${sprak.ord('bor')}», samla per område.`
        : s === 'bra' && own
          ? `Det som er merkt «${sprak.ord('ok')}». Kunden skal sjå det òg.`
          : text;
  const none = <p className="muted">Ingen funn av denne typen er valde.</p>;

  return (
    <>
      <Tapt store={store} />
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
      <div className={`flate innsikt rapport-bygg${preview ? ' viser-ark' : ''}`}>
        <div
          className="rapport-visning seg"
          id="rapport-visning"
          role="group"
          aria-label="Vising av kunderapporten"
        >
          <button
            type="button"
            aria-pressed={!preview}
            aria-controls="rapport-redigering"
            onClick={() => void switchView(false)}
          >
            Rediger
          </button>
          <button
            type="button"
            aria-pressed={preview}
            aria-controls="rapport-forhandsark"
            onClick={() => void switchView(true)}
          >
            Førehandsvis
          </button>
        </div>
        <div className="s5 bygg">
          <section className="kort" id="rapport-redigering" aria-labelledby="rapport-innhald">
            <div className="kort-hovud">
              <h2 id="rapport-innhald">Innhald i rapporten</h2>
              <p>
                Hak av det som skal med. Kvar kommentar blir lesen og godkjend av deg før kunden ser
                han.
              </p>
            </div>
            <div className="kort-innhald">
              <div className="verktoy">
                <div className="lengd">
                  <span id="lengd-namn">Lengd på forslaga</span>
                  <div className="seg" role="group" aria-labelledby="lengd-namn">
                    {(
                      [
                        ['kort', 'Kort'],
                        ['lang', 'Utfyllande'],
                      ] as const
                    ).map(([v, word]) => (
                      <button
                        key={v}
                        type="button"
                        aria-pressed={tone === v}
                        onClick={() => store.set('r:tone', v)}
                      >
                        {word}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn sm ai"
                  disabled={!empty.length || store.blocked}
                  onClick={() => void draftAll()}
                >
                  <Icon name="gnist" small />
                  Skriv forslag til alle ({empty.length})
                </button>
              </div>
              <div>
                {actions.length > 0 && (
                  <p className="forklaring" role="status">
                    {tiltak
                      ? 'Slår du av «Funn og kommentarar» eller «Prioriterte tiltak», går tiltaka òg ut av rapporten.'
                      : `${actions.length} tiltak kjem ikkje med. Vel både «Funn og kommentarar» og «Prioriterte tiltak».`}
                  </p>
                )}
                <div className="sek">
                  <div className="sek-hovud">
                    <label htmlFor="rapport-intro">
                      <b>Innleiing</b>
                    </label>
                    <small id="rapport-intro-om">
                      Valfritt. Noko du vil seie til kunden, øvst på arket.
                    </small>
                  </div>
                  <textarea
                    id="rapport-intro"
                    className="input"
                    rows={2}
                    aria-describedby="rapport-intro-om"
                    aria-invalid={intro.length > 2000 || undefined}
                    value={intro}
                    onChange={(e) => store.set('r:intro', e.target.value)}
                  />
                  <Konflikt store={store} field="r:intro" />
                </div>
                {SECTIONS.filter(
                  ([s]) => (s !== 'endring' && s !== 'uvisst') || data.report.has[s],
                ).map(([s, name, text]) => (
                  <div key={s} className={`sek${sections[s] ? '' : ' av'}`}>
                    <div className="sek-hovud">
                      <label className="hake">
                        <input
                          id={`seksjon-${s}`}
                          type="checkbox"
                          checked={sections[s]}
                          onChange={(e) => store.set(`r:${s}`, e.target.checked)}
                        />
                        <b>{name}</b>
                      </label>
                      <small>{under(s, text)}</small>
                    </div>
                    {s === 'tiltak' && tiltak > 1 && (
                      <Rekkjefolgje
                        client={client}
                        items={actions}
                        busy={waiting}
                        onDone={refresh}
                        onError={(e) => toast(e.message)}
                      />
                    )}
                    {s === 'funn' &&
                      sections.funn &&
                      (groups.length
                        ? groups.map(([a, l]) => (
                            <div key={a} className="omr">
                              <h3 className="omr-tittel">{areaName(a)}</h3>
                              {l.map(card)}
                            </div>
                          ))
                        : none)}
                    {s === 'bra' && sections.bra && (bra.length ? bra.map(card) : none)}
                  </div>
                ))}
              </div>
            </div>
          </section>
          <div className="bk-lagring" role="status">
            {store.blocked ? (
              <>
                {store.state.kind === 'offline' ? (
                  'Utan nett. Prøver å lagre att automatisk.'
                ) : store.conflicts.size ? (
                  'Vel kva som skal stå i felta i konflikt.'
                ) : (
                  <>
                    Ikkje lagra. {store.state.kind === 'error' && store.state.message}{' '}
                    <button type="button" className="linkbtn" onClick={() => store.retryRejected()}>
                      Prøv igjen
                    </button>
                  </>
                )}
              </>
            ) : store.state.kind === 'saving' ? (
              'Lagrar …'
            ) : (
              'Lagra'
            )}
          </div>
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
          {previousSent && (
            <p className="muted">Ny versjon · Førre versjon send {shortDate(previousSent)}</p>
          )}
          <Klar
            gate={gate}
            read={read}
            busy={waiting}
            sending={{
              exported: current && !!data.report.exported && !!data.report.version,
              version: data.report.version ?? null,
              sent: current ? (data.report.sent ?? null) : null,
              busy: waiting,
              onSent: (v) => void markSent(v),
            }}
            onRead={(v) => void setRead(v)}
            onPdf={() => void pdf()}
            onText={() => copy(kunderapportTekst(data.sheet), toast, EPOST_KOPIERT)}
            onNext={nextField}
          />
          <Historikk
            client={client}
            report={data.report}
            pending={store.state.kind !== 'saved' || !!store.conflicts.size || report.isFetching}
          >
            {!settled && startNy}
          </Historikk>
        </div>
        <div className="s7 ark-kol" id="rapport-forhandsark">
          <div
            className="ark-ramme"
            tabIndex={0}
            role="region"
            aria-label="Førehandsvising av rapporten"
          >
            <div className="ark-topp">
              <span>Slik ser kunden rapporten</span>
              <span>Merka «Utkast» og «Kommentar manglar» kjem ikkje med i PDF-en</span>
            </div>
            <RapportArk sheet={data.sheet} shown={byId} intro={intro} focus={focus} />
          </div>
        </div>
      </div>
      {over && (
        <Dialog
          title="Skrive over kommentaren?"
          onClose={() => setOver(null)}
          onSubmit={(e) => {
            e.preventDefault();
            const h = over;
            setOver(null);
            void write(h);
          }}
          footer={
            <span className="sm-dlg-knappar">
              <button type="button" className="btn ghost" onClick={() => setOver(null)}>
                Behald teksten
              </button>
              <button className="btn primary">Skriv forslag</button>
            </span>
          }
        >
          <p className="muted">
            Kommentaren til «{over.title.trim() || over.title_default || 'funnet'}» er skriven eller
            endra for hand. Eit nytt forslag kjem i staden for han.
          </p>
        </Dialog>
      )}
      <div className="rapport-utskrift" aria-hidden="true">
        {printed && <RapportArk sheet={printed} />}
      </div>
    </>
  );
}
