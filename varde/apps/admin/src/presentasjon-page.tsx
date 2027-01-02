// The page of one presentation (2.47): its name, the slides, and the ways out of it — the big screen, a PDF, a template
// for the next client. The numbers are those of the day they were fetched; newer ones are told of and taken in when
// somebody asks for them.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { Node } from '@tiptap/pm/model';
import { canonical } from '@varde/schema/report-doc';
import { friskOpp, gamleTal } from '@varde/schema/report-mal';
import { api, mutate } from './api.js';
import { Icon } from './icons.js';
import { innsiktKey } from './innsikt-models.js';
import { MalLagre } from './mal-lagre.js';
import { Meny } from './meny.js';
import { follow, goTo, useTitle } from './nav.js';
import { gaTil, lysNo } from './presentasjon-blokk.js';
import { LysRedaktor } from './presentasjon-redaktor.js';
import { skrivUt, Vising } from './presentasjon-vis.js';
import { ErrorMessage } from './queries.js';
import { lapp } from './rapport-lapp.js';
import { Lagra } from './rapport-mengd.js';
import { useToast } from './shell.js';
import { StudioLagring, studioStore, type Versjon } from './studio-lagring.js';
import { decksUrl, type Presentasjon, useMaterial } from './studio-models.js';
import './presentasjon.css';

type Svar = Presentasjon & { client: { id: string; name: string } };
const versjon = (d: Presentasjon): Versjon => ({ title: d.title, doc: d.doc, stamp: d.rev });

export function PresentasjonPage({ client, id }: { client: string; id: string }) {
  const key = [...innsiktKey(client), 'presentasjon', id];
  const read = useQuery({ queryKey: key, queryFn: () => api<Svar>(decksUrl(client, id)) });
  useTitle(read.data ? `${read.data.title} · ${read.data.client.name}` : 'Presentasjon');
  const back = `/admin/clients/${client}/til-kunden`;
  if (!read.data)
    return (
      <div className="rom-topp">
        <a className="rom-tilbake" href={back} onClick={(e) => follow(e, back)}>
          <Icon name="tilbake" small />
          Til kunden
        </a>
        <ErrorMessage error={read.error} />
        {!read.error && <p role="status">Hentar presentasjonen …</p>}
      </div>
    );
  return <Arbeid key={id} data={read.data} back={back} />;
}

function Arbeid({ data, back }: { data: Svar; back: string }) {
  const client = data.client.id;
  const url = decksUrl(client, data.id);
  const queries = useQueryClient();
  const toast = useToast();
  const editor = useRef<Editor | null>(null);
  const [store] = useState(() =>
    studioStore(
      `${client}:${data.id}`,
      () =>
        new StudioLagring(
          `${client}:${data.id}`,
          versjon(data),
          async (change, rev) =>
            versjon(await mutate<Presentasjon>(url, 'PUT', { rev, ...change })),
          (body) => {
            const there = (body as { deck?: Presentasjon } | null)?.deck;
            return there ? versjon(there) : null;
          },
        ),
    ),
  );
  useSyncExternalStore(store.subscribe, () => store.version);
  const material = useMaterial(client);
  const [show, setShow] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  useLayoutEffect(() => {
    store.onConflict = (n) =>
      toast(
        n === 1
          ? 'Eitt lysbilete er endra på ein annan skjerm òg. Det du har her, står.'
          : `${n} lysbilete er endra på ein annan skjerm òg. Det du har her, står.`,
      );
  }, [store, toast]);
  useEffect(() => store.sync(versjon(data)), [store, data]);
  const { title, doc } = store.local;
  const old = useMemo(
    () => !!material.data && gamleTal(doc, material.data.grafar),
    [doc, material.data],
  );

  const renew = async () => {
    setBusy(true);
    try {
      // What the report says now, not when this page was opened.
      const { data: now, error } = await material.refetch();
      if (!now || !editor.current) throw error ?? new Error('Prøv igjen.');
      const { state, view, schema } = editor.current;
      const next = friskOpp(store.local.doc, now);
      if (canonical(next) === canonical(store.local.doc))
        return void toast('Alt er alt som i rapporten.');
      const tr = lapp(state, Node.fromJSON(schema, next), true);
      if (!tr) return;
      view.dispatch(closeHistory(tr).setMeta('lapp', false));
      toast('Tala og tekstane frå rapporten er henta på nytt.', {
        label: 'Angre',
        run: () => void editor.current?.chain().focus().undo().run(),
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Noko gjekk gale. Prøv igjen.');
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    const was = { ...store.local };
    try {
      await mutate(url, 'DELETE');
    } catch (e) {
      return void toast(e instanceof Error ? e.message : 'Noko gjekk gale. Prøv igjen.');
    }
    await queries.invalidateQueries({ queryKey: innsiktKey(client) });
    goTo(back);
    toast(`«${was.title}» er sletta.`, {
      label: 'Angre',
      run: () =>
        void mutate<Presentasjon>(decksUrl(client), 'POST', was)
          .then((made) => goTo(`/admin/clients/${client}/presentasjon/${made.id}`))
          .catch((e: unknown) => toast(e instanceof Error ? e.message : 'Prøv igjen.')),
    });
  };
  const { state } = store;
  return (
    <div className="pres">
      <header className="pres-topp">
        <a className="rom-tilbake" href={back} onClick={(e) => follow(e, back)}>
          <Icon name="tilbake" small />
          {data.client.name}
        </a>
        <input
          className="pres-tittel"
          type="text"
          aria-label="Namn på presentasjonen"
          maxLength={160}
          value={title}
          onChange={(e) => store.edit({ title: e.target.value })}
          onBlur={() => {
            if (!title.trim()) store.edit({ title: data.title });
          }}
        />
        <div className="pres-gjer">
          <Lagra state={state} />
          <button
            type="button"
            className="btn"
            onClick={() => void skrivUt(client, doc, `${title} ${data.client.name}`)}
          >
            <Icon name="ned" small />
            Lagre som PDF
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => setShow(editor.current ? lysNo(editor.current.state).index : 0)}
          >
            <Icon name="fullskjerm" small />
            Vis
          </button>
          <Meny label="Meir om presentasjonen">
            {(close) => (
              <>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    close();
                    void renew();
                  }}
                >
                  <Icon name="oppdater" small />
                  Hent nytt frå rapporten
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    close();
                    setSaving(true);
                  }}
                >
                  <Icon name="mal" small />
                  Lagre som mal …
                </button>
                <button
                  type="button"
                  className="btn fare"
                  onClick={() => {
                    close();
                    void remove();
                  }}
                >
                  <Icon name="slett" small />
                  Slett presentasjonen
                </button>
              </>
            )}
          </Meny>
        </div>
      </header>
      {(state.kind === 'offline' || state.kind === 'error') && (
        <p role="status" className="pres-full">
          <Icon name="varsel" small />
          <span>
            {state.kind === 'offline'
              ? 'Utan nett. Lysbileta er trygge her, og blir lagra når nettet er tilbake.'
              : `Ikkje lagra. ${state.message}`}
          </span>
          {state.kind === 'error' && (
            <button type="button" className="btn sm" onClick={() => void store.flush()}>
              Prøv igjen
            </button>
          )}
        </p>
      )}
      {old && (
        <p className="pres-nye">
          <Icon name="oppdater" small />
          <span>Det finst nyare tal til grafane.</span>
          <button type="button" className="btn sm" disabled={busy} onClick={() => void renew()}>
            Hent nye tal
          </button>
        </p>
      )}
      <LysRedaktor
        client={client}
        store={store}
        material={material.data}
        editorRef={editor}
        onError={toast}
      />
      {saving && (
        <MalLagre
          doc={doc}
          kind="presentasjon"
          name={data.client.name}
          onClose={() => setSaving(false)}
          onDone={(mal) => {
            setSaving(false);
            toast(`Malen «${mal.name}» er lagra.`, {
              label: 'Sjå malane',
              run: () => goTo('/admin/surveys/malar'),
            });
          }}
        />
      )}
      {show !== null && (
        <Vising
          client={client}
          doc={doc}
          start={show}
          onClose={(at) => {
            setShow(null);
            const now = editor.current;
            if (now) now.view.dispatch(gaTil(now.state, at));
          }}
        />
      )}
    </div>
  );
}
