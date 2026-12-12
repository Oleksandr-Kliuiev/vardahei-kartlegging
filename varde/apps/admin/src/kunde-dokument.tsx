// Client report bank. Keep the selected file and the text only for the lifetime of this screen.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, mutate } from './api.js';
import { readerKey } from './document-keys.js';
import { Icon } from './icons.js';
import { innsiktKey, NIVA_REKKJE } from './innsikt-models.js';
import { shortDate, talNorsk } from './norsk.js';
import { follow } from './nav.js';
import { ErrorMessage } from './queries.js';
import { AREAS, OMR } from './rapport-models.js';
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
interface Excerpt {
  start: number;
  end: number;
}
interface ReadDocument extends DocumentInfo {
  text: string;
  suggestions: Excerpt[];
}
type Decision = { remove: DocumentInfo } | { doc: string; selection: Excerpt; excerpt: string };
const maximum = 20 * 1024 * 1024;
const fileSize = (size: number) =>
  size < 1024 * 1024 ? Math.ceil(size / 1024) + ' kB' : talNorsk(size / (1024 * 1024)) + ' MB';
const message = (error: unknown) =>
  error instanceof Error ? error.message : 'Noko gjekk gale. Prøv igjen.';

export function KundeDokument({ client }: { client: string }) {
  const base = '/api/admin/clients/' + client + '/documents',
    report = '/admin/clients/' + client + '/rapport';
  const queries = useQueryClient();
  const bank = useQuery({
    queryKey: [...innsiktKey(client), 'documents'],
    queryFn: () => api<DocumentInfo[]>(base),
  });
  const [current, open] = useState<string | null>(null);
  const [decision, ask] = useState<Decision | null>(null);
  const [status, announce] = useState('');
  const [focus, focusReader] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const all = bank.data ?? [];
  const selected = all.find((d) => d.id === current) ?? all[0];
  const refresh = async () => {
    await Promise.all([
      queries.invalidateQueries({ queryKey: innsiktKey(client) }),
      queries.invalidateQueries({ queryKey: ['client-ties', client] }),
    ]);
  };
  function show(id: string) {
    open(id);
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
    <div className="dok-bank">
      <section className="kort dok-topp" aria-labelledby="bank-title">
        <div>
          <h2 id="bank-title" tabIndex={-1}>
            <Icon name="mappe" />
            Rapportbank
          </h2>
          <p>
            Last opp PDF eller DOCX med tekst, opptil 20 MB. Originalen og utdraga er berre synlege
            for oss.
          </p>
        </div>
        <Upload
          base={base}
          onDone={async (doc) => {
            await refresh();
            show(doc.id);
            announce('Dokumentet er lagt til.');
          }}
        />
      </section>
      <ErrorMessage error={bank.error} />
      {bank.isPending && <p role="status">Hentar dokument …</p>}
      <div className="dok-status" role="status">
        {status}
      </div>
      {bank.data && !all.length && (
        <div className="kort dok-tom">
          <Icon name="dok" />
          <h3>Ingen dokument enno</h3>
          <p>
            Etter opplasting kan du merke tekst eller velje eit føreslått utdrag som høgdepunkt.
          </p>
        </div>
      )}
      {selected && (
        <div className="dok-spalter">
          <section className="kort dok-liste" aria-labelledby="dokument-heading">
            <h3 id="dokument-heading">Dokument ({all.length})</h3>
            <div>
              {all.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  aria-current={selected.id === doc.id ? 'true' : undefined}
                  onClick={() => show(doc.id)}
                >
                  <b>{doc.name}</b>
                  <small>
                    {shortDate(doc.created_at)} · {fileSize(doc.size)} · {doc._count.highlights}{' '}
                    høgdepunkt
                  </small>
                </button>
              ))}
            </div>
          </section>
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
            <Reader key={selected.id} url={base + '/' + selected.id} report={report} ask={ask} />
          </section>
        </div>
      )}
      {decision && (
        <Confirm
          decision={decision}
          base={base}
          close={() => ask(null)}
          done={async (note) => {
            await refresh();
            ask(null);
            announce(note);
            if ('remove' in decision) document.getElementById('bank-title')?.focus();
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
        body: file,
        headers: {
          'Content-Type': 'application/vnd.varde.document',
          'X-Varde-Name': encodeURIComponent(file.name),
        },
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
          className="btn"
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <Icon name="dok" small />
          {file ? 'Byt fil' : 'Vel dokument'}
        </button>
        <span className="dok-val" role="status">
          {file ? file.name + ' · ' + fileSize(file.size) : 'eller slepp fila her'}
        </span>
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

function Reader({ url, report, ask }: { url: string; report: string; ask: (d: Decision) => void }) {
  const query = useQuery({
    queryKey: ['document-text', url],
    queryFn: ({ signal }) => api<ReadDocument>(url, { signal }),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
  const [range, select] = useState<Excerpt>({ start: 0, end: 0 });
  const [limit, more] = useState(4);
  const input = useRef<HTMLTextAreaElement>(null);
  const doc = query.data;
  // Selection handles on touchscreens also dispatch selectionchange without a key or mouse event.
  useEffect(() => {
    const node = input.current;
    if (!node) return;
    node.setSelectionRange(0, 0);
    const update = () => select({ start: node.selectionStart, end: node.selectionEnd });
    node.addEventListener('selectionchange', update);
    return () => node.removeEventListener('selectionchange', update);
  }, [doc]);
  if (!doc)
    return query.error ? (
      <>
        <ErrorMessage error={query.error} />
        <button className="btn" onClick={() => void query.refetch()}>
          Prøv igjen
        </button>
      </>
    ) : (
      <p role="status">Hentar teksten …</p>
    );
  const snippet = (s: Excerpt) => doc.text.slice(s.start, s.end);
  const count = range.end - range.start;
  const marked = (s: Excerpt) => ask({ doc: doc.id, selection: s, excerpt: snippet(s) });
  return (
    <>
      {doc.suggestions.length > 0 && (
        <div className="dok-forslag">
          <h3>Føreslegne utdrag ({doc.suggestions.length})</h3>
          {doc.suggestions.slice(0, limit).map((s) => (
            <button key={s.start} type="button" onClick={() => marked(s)}>
              <span>{snippet(s)}</span>
              <Icon name="pluss" small />
            </button>
          ))}
          {doc.suggestions.length > 4 && (
            <button
              className="btn ghost"
              type="button"
              onClick={() => more(limit === 4 ? doc.suggestions.length : 4)}
            >
              {limit === 4 ? 'Vis alle utdraga' : 'Vis færre'}
            </button>
          )}
        </div>
      )}
      <label htmlFor="dok-tekst">Merk eit eige utdrag</label>
      <textarea
        ref={input}
        id="dok-tekst"
        onKeyDown={readerKey}
        className="input"
        readOnly
        spellCheck={false}
        rows={10}
        value={doc.text}
        aria-describedby="dok-omfang"
        onSelect={(e) =>
          select({ start: e.currentTarget.selectionStart, end: e.currentTarget.selectionEnd })
        }
      />
      <div className="dok-rad">
        <span id="dok-omfang" role="status">
          {count > 2500 ? 'Vel eit kortare utdrag.' : count + ' av 2 500 teikn'}
        </span>
        <button
          type="button"
          className="btn primary"
          disabled={!count || count > 2500 || !snippet(range).trim()}
          onClick={() => marked(range)}
        >
          Lag høgdepunkt
        </button>
      </div>
      <a className="btn" href={report} onClick={(e) => follow(e, report)}>
        <Icon name="dok" small />
        Opne kunderapporten
      </a>
    </>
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
  done: (note: string) => Promise<void>;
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
        const { created } = await mutate<{ created: boolean }>(
          base + '/' + d.doc + '/highlights',
          'POST',
          { ...d.selection, area: fields.get('area'), level: fields.get('level') },
        );
        await done(
          created ? 'Høgdepunktet er lagt til i kunderapporten.' : 'Utdraget er merkt frå før.',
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
            <p>«{d.remove.name}» og teksten i dokumentet blir sletta for godt.</p>
            {d.remove._count.highlights > 0 && (
              <p>
                {d.remove._count.highlights} høgdepunkt med tilhøyrande kommentarar blir òg fjerna
                frå kunderapporten.
              </p>
            )}
          </>
        ) : (
          <>
            <h2 id="dok-spm">Lag høgdepunkt</h2>
            <div className="dok-utdrag">
              <b>Utdrag · berre for oss</b>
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
                    {OMR[a]}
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
            {busy ? 'Lagrar …' : 'remove' in d ? 'Slett dokument' : 'Lag høgdepunkt'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
