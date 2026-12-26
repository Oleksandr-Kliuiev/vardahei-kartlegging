// Client report bank. Keep the selected file and the text only for the lifetime of this screen.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import type { Excerpt } from './document-passages.js';
import { DocumentReader } from './document-reader.js';
import { Icon } from './icons.js';
import { innsiktKey, NIVA_REKKJE, type useInsight } from './innsikt-models.js';
import { shortDate, talNorsk } from './norsk.js';
import { replaceTo } from './nav.js';
import { ErrorMessage } from './queries.js';
import { areaName, AREAS } from './rapport-models.js';
import { useSprak } from './sprak-val.js';
import './dokument.css';

interface DocumentInfo {
  id: string;
  name: string;
  size: number;
  format: 'docx' | 'pdf';
  created_at: string;
  _count: { highlights: number };
}
type Decision = { remove: DocumentInfo } | { doc: string; selection: Excerpt; excerpt: string };
const maximum = 20 * 1024 * 1024;
const fileSize = (size: number) =>
  size < 1024 * 1024 ? Math.ceil(size / 1024) + ' kB' : talNorsk(size / (1024 * 1024)) + ' MB';
const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Noko gjekk gale. Prøv igjen.';

export function KundeDokument({
  client,
  file,
  point,
  insight,
}: {
  client: string;
  file: string | null;
  point: string | null;
  insight: ReturnType<typeof useInsight>;
}) {
  const base = '/api/admin/clients/' + client + '/documents',
    path = '/admin/clients/' + client + '/dokument',
    report = '/admin/clients/' + client + '/rapport';
  const queries = useQueryClient();
  const bank = useQuery({
    queryKey: [...innsiktKey(client), 'documents'],
    queryFn: () => api<DocumentInfo[]>(base),
  });
  const [decision, ask] = useState<Decision | null>(null);
  const [status, announce] = useState('');
  const [focus, focusReader] = useState(false);
  const bankView = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const all = bank.data ?? [];
  // Resolve a return link within this client before fetching any text. A stale link
  // must never show (or audit a read of) an unrelated file.
  const highlights = insight.data?.highlights ?? [];
  const linked = point && highlights.find((h) => h.kind === 'document' && h.id === point);
  const current = point ? (linked ? linked.ref.document : null) : file;
  const selected = point || file ? all.find((d) => d.id === current) : all[0];
  const waiting = point && insight.isPending;
  const refresh = async () => {
    await Promise.all([
      queries.invalidateQueries({ queryKey: innsiktKey(client) }),
      queries.invalidateQueries({ queryKey: ['client-ties', client] }),
    ]);
  };
  function show(id: string) {
    replaceTo(path + '?fil=' + encodeURIComponent(id));
    announce('');
    focusReader(true);
  }
  useEffect(() => {
    if (focus && selected?.id === current && heading.current) {
      heading.current.focus();
      focusReader(false);
    }
  }, [focus, selected, current]);
  return (
    <div className="dok-bank" ref={bankView}>
      <section className="kort dok-topp" aria-labelledby="bank-title">
        <div>
          <h2 id="bank-title" tabIndex={-1}>
            <Icon name="mappe" />
            Rapportbank
          </h2>
          <p>
            Last opp PDF eller DOCX på opptil 20 MB. Varde kan lese inntil 10 skanna sider per PDF.
            Originalen og utdraga kjem ikkje med i kunderapporten, men blir med ved full utlevering
            av kundedata.
          </p>
        </div>
        <Upload
          base={base}
          onDone={async (doc) => {
            await refresh();
            if (!bankView.current) return;
            show(doc.id);
            announce('Dokumentet er lagt til.');
          }}
        />
      </section>
      <ErrorMessage error={bank.error} />
      <ErrorMessage error={insight.error} />
      {waiting && <p role="status">Hentar funnet …</p>}
      {!waiting && !bank.isPending && !bank.error && !selected && (point || file) && (
        <p role="status">Fann ikkje {point ? 'utdraget' : 'dokumentet'} hos denne kunden.</p>
      )}
      {bank.isPending && <p role="status">Hentar dokument …</p>}
      <div className="dok-status" role="status">
        {status}
      </div>
      {bank.data && !all.length && (
        <div className="kort dok-tom">
          <Icon name="dok" />
          <h3>Ingen dokument enno</h3>
          <p>Etter opplasting kan du merke tekst eller velje eit føreslått utdrag som funn.</p>
        </div>
      )}
      {all.length > 0 && (
        <div className="dok-spalter">
          <section className="kort dok-liste" aria-labelledby="dokument-heading">
            <h3 id="dokument-heading">Dokument ({all.length})</h3>
            <div>
              {all.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  aria-current={selected?.id === doc.id ? 'true' : undefined}
                  onClick={() => show(doc.id)}
                >
                  <b>{doc.name}</b>
                  <small>
                    {shortDate(doc.created_at)} · {fileSize(doc.size)} · {doc._count.highlights}{' '}
                    funn
                  </small>
                </button>
              ))}
            </div>
          </section>
          {selected && (
            <section className="kort dok-les" aria-labelledby="dok-heading">
              <div className="dok-rad">
                <h2 id="dok-heading" ref={heading} tabIndex={-1}>
                  {selected.name}
                </h2>
                <button
                  type="button"
                  className="btn ghost fare"
                  onClick={() => ask({ remove: selected })}
                >
                  <Icon name="slett" small />
                  Slett dokument
                </button>
              </div>
              <DocumentReader
                key={selected.id}
                url={base + '/' + selected.id}
                report={report}
                point={point}
                highlights={highlights}
                mark={(selection, excerpt) => ask({ doc: selected.id, selection, excerpt })}
              />
            </section>
          )}
        </div>
      )}
      {decision && (
        <Confirm
          decision={decision}
          base={base}
          close={() => ask(null)}
          done={async (note, id) => {
            await refresh();
            if (!bankView.current) return;
            ask(null);
            announce(note);
            if (id) replaceTo(path + '?punkt=' + encodeURIComponent(id));
            if ('remove' in decision) {
              replaceTo(path);
              document.getElementById('bank-title')?.focus();
            }
          }}
        />
      )}
    </div>
  );
}

function Upload({ base, onDone }: { base: string; onDone: (doc: DocumentInfo) => Promise<void> }) {
  const [file, choose] = useState<File | null>(null);
  const [busy, working] = useState(false);
  const [error, warn] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const [over, drag] = useState(false);
  function pick(next: File | null) {
    if (!next || busy) return;
    const issue =
      next.size > maximum
        ? 'Vel ei fil på høgst 20 MB.'
        : !next.size
          ? 'Fila er tom. Vel ei anna fil.'
          : '';
    warn(issue);
    choose(issue ? null : next);
  }
  async function upload(e: FormEvent) {
    e.preventDefault();
    if (!file || busy) return;
    working(true);
    warn('');
    try {
      const doc = await api<DocumentInfo>(base, {
        method: 'POST',
        // The name goes first in the body: it can hold a person's name, and headers are logged.
        body: new Blob([JSON.stringify({ name: file.name }) + '\n', file]),
        headers: { 'Content-Type': 'application/vnd.varde.document' },
      });
      choose(null);
      await onDone(doc);
    } catch (err) {
      warn(message(err));
    } finally {
      working(false);
    }
  }
  return (
    <form
      className="dok-last"
      aria-busy={busy}
      onSubmit={(e) => void upload(e)}
      data-over={over}
      onDragOver={(e) => {
        e.preventDefault();
        drag(true);
      }}
      onDragLeave={() => drag(false)}
      onDrop={(e) => {
        e.preventDefault();
        drag(false);
        if (busy) return;
        if (e.dataTransfer.files.length > 1) {
          choose(null);
          warn('Vel eitt dokument om gongen.');
          return;
        }
        pick(e.dataTransfer.files[0] ?? null);
      }}
    >
      <div className="dok-rad">
        <input
          type="file"
          hidden
          aria-label="Vel dokument"
          ref={input}
          accept=".pdf,.docx"
          onChange={(e) => {
            pick(e.target.files?.[0] ?? null);
            e.target.value = '';
          }}
        />
        <button
          ref={picker}
          className="btn"
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <Icon name="dok" small />
          {file ? 'Byt fil' : 'Vel dokument'}
        </button>
        <span className="dok-val" role="status">
          {busy
            ? 'Les dokumentet. Skanna sider kan ta eit par minutt.'
            : file
              ? file.name + ' · ' + fileSize(file.size)
              : 'eller slepp fila her'}
        </span>
        {file && (
          <button
            className="btn ghost"
            type="button"
            disabled={busy}
            onClick={() => {
              choose(null);
              warn('');
              picker.current?.focus();
            }}
          >
            Avbryt
          </button>
        )}
        {file && (
          <button className="btn primary" disabled={busy}>
            {busy ? 'Les dokumentet …' : 'Last opp'}
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

function Confirm({
  decision: d,
  base,
  close,
  done,
}: {
  decision: Decision;
  base: string;
  close: () => void;
  done: (note: string, id?: string) => Promise<void>;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [busy, working] = useState(false);
  const [error, warn] = useState('');
  const s = useSprak();
  useEffect(() => {
    const current = modal.current!;
    current.showModal();
    return () => current.close();
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    working(true);
    warn('');
    try {
      if ('remove' in d) {
        await mutate(
          base + '/' + d.remove.id + '?highlights=' + d.remove._count.highlights,
          'DELETE',
        );
        await done('Dokumentet er sletta.');
      } else {
        const fields = new FormData(e.currentTarget);
        const { created, id } = await mutate<{ created: boolean; id: string }>(
          base + '/' + d.doc + '/highlights',
          'POST',
          { ...d.selection, area: fields.get('area'), level: fields.get('level') },
        );
        await done(
          created ? 'Funnet er lagt til i kunderapporten.' : 'Utdraget er merkt frå før.',
          id,
        );
      }
    } catch (err) {
      warn(message(err));
      working(false);
    }
  }
  return (
    <dialog
      ref={modal}
      className="sm-dlg dok-dialog"
      aria-labelledby="dok-spm"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form onSubmit={(e) => void submit(e)}>
        {'remove' in d ? (
          <>
            <h2 id="dok-spm">Slette dokumentet?</h2>
            <p>
              «{d.remove.name}» og teksten i dokumentet blir sletta for godt. Ein rapport kunden alt
              har fått, blir ståande som han er.
            </p>
            {d.remove._count.highlights > 0 && (
              <p>
                {d.remove._count.highlights} funn med tilhøyrande kommentarar blir òg fjerna frå
                kunderapporten.
              </p>
            )}
          </>
        ) : (
          <>
            <h2 id="dok-spm">Lag funn</h2>
            <div className="dok-utdrag">
              <b>Utdrag · kjem ikkje med i rapporten</b>
              <blockquote>{d.excerpt}</blockquote>
            </div>
            <label>
              Område
              <select className="input" name="area" required defaultValue="">
                <option value="" disabled>
                  Vel område
                </option>
                {AREAS.map((a) => (
                  <option key={a} value={a}>
                    {areaName(a)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Nivå
              <select className="input" name="level" required defaultValue="">
                <option value="" disabled>
                  Vel nivå
                </option>
                {NIVA_REKKJE.map((l) => (
                  <option key={l} value={l}>
                    {s.ord(l)}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="sm-dlg-knappar">
          <button className="btn" type="button" onClick={close} disabled={busy}>
            Avbryt
          </button>
          <button className={'remove' in d ? 'btn fare' : 'btn primary'} disabled={busy}>
            {busy ? 'Lagrar …' : 'remove' in d ? 'Slett dokument' : 'Lag funn'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
