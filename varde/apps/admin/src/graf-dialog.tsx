// A chart is made and changed here (2.45): where its numbers come from, how it is drawn, and its words; beside it the
// chart as it will be. «Frå Varde» follows the findings and the numbers of the client; «Eigne tal» is a small sheet
// that takes a piece of Excel.
import { type ClipboardEvent, useState } from 'react';
import {
  fargeAv,
  type Graf,
  GRAF_FARGAR,
  GRAF_KJELDER,
  GRAF_MAKS,
  GRAF_PASSAR,
  type Grafar,
  type GrafFarge,
  type GrafForm,
  type GrafKjelde,
  grafTom,
} from '@varde/schema/report-graf';
import { Icon, type IconName } from './icons.js';
import {
  feilI,
  fraGraf,
  lesTal,
  limInn,
  nyRad,
  nySerie,
  setCelle,
  type Tabell,
  tilGraf,
  tomTabell,
  utanRad,
  utanSerie,
} from './graf-tabell.js';
import { GrafVising } from './graf-vising.js';
import { Nedtrekk } from './nedtrekk.js';
import { Dialog } from './samtale-start.js';
import { Seg } from './widgets.js';
import './samtale.css';
import './graf-dialog.css';

export const FORMER: Record<GrafForm, readonly [name: string, icon: IconName]> = {
  soyle: ['Liggjande søyler', 'g_soyle'],
  kolonne: ['Ståande søyler', 'g_kolonne'],
  stabla: ['Stabla søyler', 'g_stabla'],
  linje: ['Linje', 'g_linje'],
  ring: ['Ring', 'g_ring'],
  maalar: ['Målar', 'g_maalar'],
};
const KJELDER: Record<GrafKjelde, readonly [name: string, about: string]> = {
  niva: ['Funna etter nivå', 'Kor mange som må følgjast opp, bør rettast eller er i orden'],
  omrade: ['Funn per område', 'Kvar funna ligg, og kor alvorlege dei er'],
  frist: ['Tiltak etter frist', 'Kor mange tiltak som bør gjerast når'],
  kontroll: ['Kontrollpunkt', 'I orden, avvik og ikkje kontrollert, per område'],
  tema: ['Svara tema for tema', 'Frå den siste kartlegginga blant dei tilsette'],
  utvikling: ['Utvikling over tid', 'Samla resultat frå runde til runde'],
  samla: ['Samla resultat', 'Eitt tal frå den siste kartlegginga'],
  plan: ['Status i tiltaksplanen', 'Gjennomført, i arbeid og ikkje starta'],
};
const FARGE_NAMN: Record<GrafFarge, string> = {
  blaa: 'Blå',
  oransje: 'Oransje',
  gron: 'Grøn',
  lyng: 'Lyng',
  gul: 'Gul',
  raud: 'Raud',
  graa: 'Grå',
};
const TOM: Graf = {
  ...{ form: 'soyle', kjelde: null, tittel: '', merknad: '', eining: '', maks: null },
  ...{ serier: [], fargar: [], rader: [] },
};

function Farge({
  label,
  value,
  onChange,
}: {
  label: string;
  value: GrafFarge;
  onChange: (f: GrafFarge) => void;
}) {
  return (
    <Nedtrekk
      label={label}
      className="gd-farge"
      outside
      knapp={<span className={`gd-prikk g-${value}`} />}
    >
      {(close) => (
        <div className="gd-palett">
          {GRAF_FARGAR.map((f) => (
            <button
              key={f}
              type="button"
              aria-label={FARGE_NAMN[f]}
              title={FARGE_NAMN[f]}
              aria-pressed={f === value}
              onClick={() => {
                onChange(f);
                close();
              }}
            >
              <span className={`gd-prikk g-${f}`} />
            </button>
          ))}
        </div>
      )}
    </Nedtrekk>
  );
}

function Talark({
  tabell,
  graf,
  onChange,
  onFarge,
}: {
  tabell: Tabell;
  graf: Graf;
  onChange: (t: Tabell) => void;
  /** Of a series, or of a row where each row has its own. */
  onFarge: (i: number, f: GrafFarge) => void;
}) {
  const many = tabell.serier.length > 1;
  const each = !many && (graf.form === 'ring' || graf.fargar.length > 1);
  const paste = (i: number, k: number) => (e: ClipboardEvent<HTMLInputElement>) => {
    const next = limInn(tabell, i, k, e.clipboardData.getData('text/plain'));
    if (!next) return;
    e.preventDefault();
    onChange(next);
  };
  const name = (i: number) => tabell.rader[i]?.[0]?.trim() || `rad ${i + 1}`;
  return (
    <div className="gd-ark">
      <div className="gd-rull" data-serier={tabell.serier.length}>
        <table>
          <thead>
            <tr>
              <th scope="col">Namn</th>
              {tabell.serier.map((s, k) => (
                <th key={k} scope="col">
                  <span className="gd-serie">
                    {many && (
                      <Farge
                        label={`Farge på serie ${k + 1}`}
                        value={fargeAv(graf, 0, k)}
                        onChange={(f) => onFarge(k, f)}
                      />
                    )}
                    <input
                      type="text"
                      aria-label={many ? `Namn på serie ${k + 1}` : 'Kva tala er'}
                      placeholder={many ? `Serie ${k + 1}` : 'Tal'}
                      maxLength={GRAF_MAKS.namn}
                      value={s}
                      onChange={(e) =>
                        onChange({
                          ...tabell,
                          serier: tabell.serier.map((x, n) => (n === k ? e.target.value : x)),
                        })
                      }
                    />
                    {many && (
                      <button
                        type="button"
                        className="ikonknapp"
                        aria-label={`Slett serie ${k + 1}`}
                        onClick={() => onChange(utanSerie(tabell, k))}
                      >
                        <Icon name="lukk" small />
                      </button>
                    )}
                  </span>
                </th>
              ))}
              <th>
                <span className="sr-only">Slett</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {tabell.rader.map((r, i) => (
              <tr key={i}>
                {r.map((c, k) => (
                  <td key={k}>
                    <span className="gd-celle">
                      {k === 0 && each && (
                        <Farge
                          label={`Farge på ${name(i)}`}
                          value={fargeAv(graf, i)}
                          onChange={(f) => onFarge(i, f)}
                        />
                      )}
                      <input
                        type="text"
                        inputMode={k ? 'decimal' : 'text'}
                        className={k ? 'gd-tal' : undefined}
                        aria-label={
                          k
                            ? `${name(i)}: ${tabell.serier[k - 1]?.trim() || 'tal'}`
                            : `Namn på rad ${i + 1}`
                        }
                        aria-invalid={k > 0 && lesTal(c) === undefined ? true : undefined}
                        maxLength={k ? 24 : GRAF_MAKS.namn}
                        value={c}
                        onPaste={paste(i, k)}
                        onChange={(e) => onChange(setCelle(tabell, i, k, e.target.value))}
                      />
                    </span>
                  </td>
                ))}
                <td>
                  <button
                    type="button"
                    className="ikonknapp"
                    aria-label={`Slett ${name(i)}`}
                    disabled={tabell.rader.length < 2}
                    onClick={() => onChange(utanRad(tabell, i))}
                  >
                    <Icon name="lukk" small />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="gd-meir">
        <button
          type="button"
          className="btn sm"
          disabled={tabell.rader.length >= GRAF_MAKS.rader}
          onClick={() => onChange(nyRad(tabell))}
        >
          <Icon name="pluss" small />
          Rad
        </button>
        <button
          type="button"
          className="btn sm"
          disabled={
            tabell.serier.length >= GRAF_MAKS.serier || ['ring', 'maalar'].includes(graf.form)
          }
          onClick={() => onChange(nySerie(tabell))}
        >
          <Icon name="pluss" small />
          Serie
        </button>
        <span className="under">Du kan lime inn rett frå Excel.</span>
      </div>
    </div>
  );
}

const SKALA = [
  ['', 'Etter tala'],
  ['100', '0–100'],
  ['10', '0–10'],
  ['5', '0–5'],
] as const;

export function GrafDialog({
  graf,
  grafar,
  eksempel = false,
  onSave,
  onClose,
}: {
  /** The chart that is changed; null: a new one. */
  graf: Graf | null;
  /** The numbers of the portal; undefined while they are fetched. */
  grafar: Grafar | undefined;
  /** In a template: the numbers are an example, and a source without any is no hindrance. */
  eksempel?: boolean;
  onSave: (g: Graf) => void;
  onClose: () => void;
}) {
  const there = GRAF_KJELDER.filter((k) => grafar?.[k]);
  const [fra, setFra] = useState<'varde' | 'eigne'>(graf && !graf.kjelde ? 'eigne' : 'varde');
  const [vald, setVald] = useState<Graf>(graf ?? TOM);
  const [tabell, setTabell] = useState<Tabell>(() =>
    graf && !graf.kjelde && graf.rader.length ? fraGraf(graf.serier, graf.rader) : tomTabell(),
  );
  const [eigen, setEigen] = useState<Graf>(graf && !graf.kjelde ? graf : TOM);
  const kjelde = vald.kjelde ?? there[0] ?? null;

  const fraVarde = (): Graf => {
    const d = kjelde && grafar?.[kjelde];
    if (!d) return { ...vald, kjelde };
    // Of a source that has just been chosen, everything is as Varde draws it; then it is what is written here.
    if (!vald.kjelde) return { ...d, kjelde };
    const { form, tittel, merknad } = vald;
    return {
      ...d,
      kjelde,
      form: GRAF_PASSAR[kjelde].includes(form) ? form : d.form,
      tittel,
      merknad,
    };
  };
  const now: Graf = fra === 'varde' ? fraVarde() : { ...eigen, ...tilGraf(tabell) };
  const set = (part: Partial<Graf>) =>
    fra === 'varde' ? setVald({ ...now, ...part }) : setEigen({ ...eigen, ...part });
  const wrong = fra === 'eigne' && feilI(tabell);
  const empty = grafTom(now);
  const former: readonly GrafForm[] =
    fra === 'varde'
      ? kjelde
        ? GRAF_PASSAR[kjelde]
        : []
      : tabell.serier.length > 1
        ? ['soyle', 'kolonne', 'stabla', 'linje']
        : ['soyle', 'kolonne', 'linje', 'ring', 'maalar'];
  const several = tabell.serier.length > 1;
  const color = (i: number, f: GrafFarge) => {
    const n = several ? tabell.serier.length : Math.max(now.rader.length, i + 1);
    const fargar = Array.from({ length: n }, (_, k) =>
      k === i ? f : several ? fargeAv(now, 0, k) : fargeAv(now, k),
    );
    setEigen({ ...eigen, fargar });
  };
  const save = () => {
    if (wrong || (empty && !(eksempel && now.kjelde))) return;
    onSave({ ...now, tittel: now.tittel.trim(), merknad: now.merknad.trim() });
  };
  return (
    <Dialog
      wide
      title={graf ? 'Endre grafen' : 'Ny graf'}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        // The window stands in the page of the editor, and its form is no part of that page.
        e.stopPropagation();
        save();
      }}
      footer={
        <span className="sm-dlg-knappar">
          <button type="button" className="btn ghost" onClick={onClose}>
            Avbryt
          </button>
          <button className="btn primary" disabled={wrong || (empty && !(eksempel && now.kjelde))}>
            {graf ? 'Lagre grafen' : 'Set inn grafen'}
          </button>
        </span>
      }
    >
      <div className="gd">
        <div className="gd-val">
          <Seg
            label="Kvar tala kjem frå"
            value={fra}
            onChange={setFra}
            options={[
              ['varde', 'Frå Varde'],
              ['eigne', 'Eigne tal'],
            ]}
          />
          {fra === 'varde' ? (
            <fieldset className="gd-kjelder">
              <legend className="sr-only">Kva grafen viser</legend>
              {!grafar && <p role="status">Hentar tala …</p>}
              {grafar &&
                GRAF_KJELDER.map((k) => {
                  const [name, about] = KJELDER[k];
                  const has = !!grafar[k];
                  return (
                    <label key={k} className={has ? undefined : 'utan'}>
                      <input
                        type="radio"
                        name="graf-kjelde"
                        checked={kjelde === k}
                        disabled={!has}
                        onChange={() => setVald({ ...grafar[k]!, kjelde: k })}
                      />
                      <span>
                        <b>{name}</b>
                        <small>{has ? about : 'Ingen tal enno'}</small>
                      </span>
                    </label>
                  );
                })}
            </fieldset>
          ) : (
            <Talark tabell={tabell} graf={now} onChange={setTabell} onFarge={color} />
          )}
          {wrong && (
            <p role="alert" className="felt-feil">
              Nokre felt har anna enn tal.
            </p>
          )}
        </div>
        <div className="gd-side">
          <div className="gd-former" role="group" aria-label="Type graf">
            {former.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={now.form === f}
                aria-label={FORMER[f][0]}
                title={FORMER[f][0]}
                onClick={() => set({ form: f })}
              >
                <Icon name={FORMER[f][1]} />
              </button>
            ))}
          </div>
          <div className="gd-vis">
            {empty ? (
              <p className="under">
                {fra === 'varde'
                  ? grafar && !there.length
                    ? 'Varde har ingen tal om denne kunden enno. Skriv inn eigne tal i staden.'
                    : 'Vel kva grafen skal vise.'
                  : 'Skriv inn tal, så ser du grafen her.'}
              </p>
            ) : (
              <GrafVising graf={now} />
            )}
          </div>
          <div className="gd-felt">
            <label>
              Tittel
              <input
                type="text"
                maxLength={GRAF_MAKS.tittel}
                value={now.tittel}
                onChange={(e) => set({ tittel: e.target.value })}
              />
            </label>
            <label>
              Forklaring under tittelen
              <input
                type="text"
                maxLength={GRAF_MAKS.tittel}
                value={now.merknad}
                onChange={(e) => set({ merknad: e.target.value })}
              />
            </label>
            {fra === 'eigne' && (
              <>
                <label className="gd-kort">
                  Eining
                  <input
                    type="text"
                    maxLength={GRAF_MAKS.eining}
                    placeholder="%, kr, timar"
                    value={now.eining}
                    onChange={(e) => set({ eining: e.target.value })}
                  />
                </label>
                {now.form !== 'ring' && (
                  <label className="gd-kort">
                    Skala
                    <select
                      value={now.maks === null ? '' : String(now.maks)}
                      onChange={(e) =>
                        set({ maks: e.target.value ? Number(e.target.value) : null })
                      }
                    >
                      {SKALA.map(([v, name]) => (
                        <option key={v} value={v}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {!several && now.form !== 'ring' && eigen.fargar.length < 2 && (
                  <span className="gd-kort gd-ein">
                    Farge
                    <Farge
                      label="Farge på grafen"
                      value={fargeAv(now, 0)}
                      onChange={(f) => setEigen({ ...eigen, fargar: [f] })}
                    />
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
