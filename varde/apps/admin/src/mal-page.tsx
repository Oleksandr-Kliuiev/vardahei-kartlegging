// One template of Vardahei's own is changed here (2.46): its name, when it suits, and the document with its places.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Editor } from '@tiptap/core';
import { mutate } from './api.js';
import { Icon } from './icons.js';
import { MalArk } from './mal-ark.js';
import { EKSEMPEL } from './mal-eksempel.js';
import { follow, useTitle } from './nav.js';
import { gaTil, lysNo } from './presentasjon-blokk.js';
import { LysRedaktor } from './presentasjon-redaktor.js';
import { Vising } from './presentasjon-vis.js';
import { ErrorMessage } from './queries.js';
import { Lagra } from './rapport-mengd.js';
import { useToast } from './shell.js';
import { StudioLagring, studioStore, type Versjon } from './studio-lagring.js';
import { lagDokument, type Mal, malarKey, malUrl, useMalar } from './studio-models.js';
import './presentasjon.css';
import './mal.css';

const TIL = '/admin/surveys/malar';
const versjon = (m: Mal): Versjon => ({ title: m.name, doc: m.doc, stamp: m.updated_at! });

export function MalPage({ id }: { id: string }) {
  const read = useMalar();
  // As it was when it was opened: what is saved here comes back in the list, and is no news.
  const [mal, setMal] = useState<Mal | null>(null);
  const found = read.data?.templates.find((t) => t.id === id && !t.standard);
  if (!mal && found && !read.isFetching) setMal(found);
  useTitle(`${mal?.name ?? 'Mal'} · Rapportmalar`);
  if (mal) return <Arbeid mal={mal} />;
  return (
    <div className="rom-topp">
      <a className="rom-tilbake" href={TIL} onClick={(e) => follow(e, TIL)}>
        <Icon name="tilbake" small />
        Rapportmalar
      </a>
      <ErrorMessage error={read.error} />
      {!read.error && (
        <p role="status">
          {read.data && !read.isFetching ? 'Malen finst ikkje.' : 'Hentar malen …'}
        </p>
      )}
    </div>
  );
}

function Arbeid({ mal }: { mal: Mal }) {
  const queries = useQueryClient();
  const toast = useToast();
  const editor = useRef<Editor | null>(null);
  const [about, setAbout] = useState(mal.about);
  const told = useRef(mal.about);
  const words = useRef(about);
  const [store] = useState(() =>
    studioStore(
      `mal:${mal.id}`,
      () =>
        new StudioLagring(`mal:${mal.id}`, versjon(mal), async ({ title, doc }, version) => {
          const say = words.current;
          const made = await mutate<Mal>(malUrl(mal.id), 'PUT', {
            version,
            ...(title ? { name: title } : {}),
            ...(doc ? { doc } : {}),
            ...(say === told.current ? {} : { about: say }),
          });
          told.current = say;
          return versjon(made);
        }),
    ),
  );
  useSyncExternalStore(store.subscribe, () => store.version);
  const [show, setShow] = useState<number | null>(null);
  useLayoutEffect(() => {
    words.current = about;
  });
  // The library and the choosers read the list: it is fetched anew when this page is left.
  useEffect(
    () => () => void store.flush().then(() => queries.invalidateQueries({ queryKey: malarKey })),
    [store, queries],
  );
  const saveAbout = async () => {
    if (about === told.current) return;
    try {
      await store.touch({ about });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Noko gjekk gale. Prøv igjen.');
    }
  };
  const { title } = store.local;
  const { state } = store;
  return (
    <div className="pres">
      <header className="pres-topp">
        <a className="rom-tilbake" href={TIL} onClick={(e) => follow(e, TIL)}>
          <Icon name="tilbake" small />
          Rapportmalar
        </a>
        <input
          className="pres-tittel"
          type="text"
          aria-label="Namn på malen"
          maxLength={120}
          value={title}
          onChange={(e) => store.edit({ title: e.target.value })}
          onBlur={() => {
            if (!title.trim()) store.edit({ title: mal.name });
          }}
        />
        <div className="pres-gjer">
          <Lagra state={state} />
          {mal.kind === 'presentasjon' && (
            <button
              type="button"
              className="btn"
              onClick={() => setShow(editor.current ? lysNo(editor.current.state).index : 0)}
            >
              <Icon name="fullskjerm" small />
              Vis med eksempel
            </button>
          )}
        </div>
      </header>
      <div className="pres-om">
        <label htmlFor="mal-om">Når passar han?</label>
        <input
          id="mal-om"
          type="text"
          maxLength={300}
          value={about}
          onChange={(e) => setAbout(e.target.value)}
          onBlur={() => void saveAbout()}
        />
      </div>
      {(state.kind === 'offline' || state.kind === 'error') && (
        <p role="status" className="pres-full">
          <Icon name="varsel" small />
          <span>
            {state.kind === 'offline'
              ? 'Utan nett. Malen er trygg her, og blir lagra når nettet er tilbake.'
              : `Ikkje lagra. ${state.message}`}
          </span>
          {state.kind === 'error' && (
            <button type="button" className="btn sm" onClick={() => void store.flush()}>
              Prøv igjen
            </button>
          )}
        </p>
      )}
      {mal.kind === 'presentasjon' ? (
        <LysRedaktor
          client={null}
          store={store}
          material={EKSEMPEL}
          editorRef={editor}
          onError={toast}
        />
      ) : (
        <MalArk store={store} material={EKSEMPEL} />
      )}
      {show !== null && (
        <Vising
          client=""
          doc={lagDokument({ kind: mal.kind, doc: store.local.doc }, EKSEMPEL).doc}
          start={show}
          onClose={() => {
            setShow(null);
            const now = editor.current;
            if (now) now.view.dispatch(gaTil(now.state, lysNo(now.state).index));
          }}
        />
      )}
    </div>
  );
}
