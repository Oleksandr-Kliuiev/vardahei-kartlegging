// «Ord og vurdering» in Innstillingar (2.27, concept of 10.12): the words for how serious something is and
// what the client's documents show are one setting for the whole portal; points or words on the screens is
// each person's own and is chosen here or at the top of the screens.
import { type FormEvent, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useDraftGuard } from './nav.js';
import { mutate } from './api.js';
import { ErrorMessage } from './queries.js';
import { useToast } from './shell.js';
import {
  LEVEL_CLASS,
  LEVELS,
  ORDSETT,
  ORDSETT_NAMN,
  type Ordsett,
  sprakOf,
  type Visning,
  VISNING_NAMN,
  levelWord,
} from './sprak.js';
import { Merke, SPRAK_QUERY, useSprak, VurderingBrytar } from './sprak-val.js';

export function SprakInnstilling() {
  const s = useSprak();
  const queries = useQueryClient();
  const toast = useToast();
  const [ordsett, setOrdsett] = useState<Ordsett>(s.ordsett);
  const [kunde, setKunde] = useState<Visning>(s.kunde);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  // The saved setting arrives after the first paint (the cache may hold an older one).
  useEffect(() => {
    setOrdsett(s.ordsett);
    setKunde(s.kunde);
  }, [s.ordsett, s.kunde]);
  const changed = ordsett !== s.ordsett || kunde !== s.kunde;
  useDraftGuard(changed || busy);
  function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    mutate<unknown>('/api/admin/sprak', 'PUT', { ordsett, kunde })
      .then((next) => {
        queries.setQueryData(SPRAK_QUERY, sprakOf(next));
        toast('Lagra. Alle skjermane og dokumenta til kunden brukar dette no.');
      })
      .catch((err: unknown) => setError(err instanceof Error ? err : new Error('Noko gjekk gale.')))
      .finally(() => setBusy(false));
  }
  return (
    <form className="del inn-skjema" onSubmit={save} aria-labelledby="sprak-tittel">
      <h2 id="sprak-tittel">Ord og vurdering</h2>
      <p className="inn-hint">
        Gjeld heile Varde og alt som går til kundane. Ingen svar eller vurderingar blir endra: det
        er berre visninga som blir den same overalt.
      </p>
      <fieldset className="inn-gruppe" disabled={busy}>
        <legend>Ord for kor alvorleg noko er</legend>
        <div className="ordsett-val">
          {ORDSETT.map((o) => (
            <label key={o} className="ordsett-kort">
              <input
                type="radio"
                name="ordsett"
                value={o}
                checked={ordsett === o}
                onChange={() => setOrdsett(o)}
              />
              <span className="ordsett-namn">{ORDSETT_NAMN[o]}</span>
              <span className="ordsett-ord">
                {[...LEVELS].reverse().map((l) => (
                  <Merke key={l} cls={LEVEL_CLASS[l]}>
                    {levelWord(l, o)}
                  </Merke>
                ))}
              </span>
            </label>
          ))}
        </div>
        <p className="inn-hint">
          Ei moglegheit er ikkje ein risiko og får eige merke: «Moglegheit». Med tre ord blir gul og
          oransje sone same ord; «Farge» held på dei fire fargane i rundane.
        </p>
      </fieldset>
      <fieldset className="inn-gruppe" disabled={busy}>
        <legend>Dokument til kunden · for alle kundar</legend>
        <div className="seg sprak-seg" role="group" aria-label="Kunden får">
          {(['poeng', 'ord'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={kunde === v} onClick={() => setKunde(v)}>
              {VISNING_NAMN[v]}
            </button>
          ))}
        </div>
        <p className="inn-hint">
          {kunde === 'poeng'
            ? 'Rapportane viser poeng frå 0 til 100, der høgare er betre, i tillegg til ordet.'
            : 'Rapportane viser ordet og kor stor del av svara som har høg risiko, utan poeng.'}{' '}
          Gjeld same kva du sjølv ser på skjermen. Dokument som alt er sende, blir ikkje endra.
        </p>
      </fieldset>
      <ErrorMessage error={error} />
      <div className="knappar">
        <button type="submit" className="btn primary" disabled={busy || !changed}>
          Lagre ord og vurdering
        </button>
      </div>
      <fieldset className="inn-gruppe">
        <legend>Det du sjølv ser · berre for deg</legend>
        <VurderingBrytar />
        <p className="inn-hint">
          Valet ditt blir lagra med ein gong. Det same valet finn du oppe til høgre på sider med
          vurderingar. Ordet for nivået står alltid der: poenga kjem i tillegg.
        </p>
      </fieldset>
    </form>
  );
}
