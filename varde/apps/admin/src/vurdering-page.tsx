// «Korleis vi vurderer» under Innstillingar (17.12): what the points, the zones and the findings rest on,
// read from what Varde counts with — the published points of each answer, the limits of the zone
// definition, the finding rules and k — so the page says the same as the screens and follows a change.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from './api.js';
import type { Family, RuleSummary } from './funn-models.js';
import { follow } from './nav.js';
import { shortDate } from './norsk.js';
import { ErrorMessage } from './queries.js';
import { LEVEL_CLASS, levelOfZone, type MarkClass, zoneWord } from './sprak.js';
import { Merke, useSprak } from './sprak-val.js';
import {
  byQuestion,
  grenser,
  regelGrense,
  snittTekst,
  verstePersonSnitt,
  type Vurdering,
  type VurderingSurvey,
} from './vurdering-tal.js';
import { Seg } from './widgets.js';
import './bibliotek.css';
import './vurdering.css';

const FARGE = ['gron', 'gul', 'oransje', 'raud'] as const satisfies readonly MarkClass[];
const FAMILIES: readonly string[] = ['tryggleik', 'ki'] satisfies readonly Family[];

/** An address inside the admin as a link that stays in the page. */
function Lenkje({ to, children }: { to: string; children: string }) {
  return (
    <a className="tekstlenkje" href={to} onClick={(e) => follow(e, to)}>
      {children}
    </a>
  );
}

export function VurderingPage() {
  const q = useQuery({
    queryKey: ['vurdering'],
    queryFn: () => api<Vurdering>('/api/admin/vurdering'),
  });
  const [valt, setValt] = useState<string | null>(null);
  const surveys = q.data?.surveys ?? [];
  const survey = surveys.find((s) => s.key === valt) ?? surveys[0];
  // A link from «Samla vurdering», Funn or Innsikt opens on its part once the page is there.
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!q.data || !id) return;
    const target = document.getElementById(id);
    target?.scrollIntoView?.({ block: 'start' });
    target?.focus({ preventScroll: true });
  }, [q.data]);
  if (!q.data)
    return (
      <section className="del">
        <ErrorMessage error={q.error} />
        {!q.error && <p role="status">Hentar vurderingsgrunnlaget …</p>}
      </section>
    );
  return (
    <div className="vurdering">
      {surveys.length > 4 ? (
        <select
          className="input"
          aria-label="Skjema"
          value={survey?.key ?? ''}
          onChange={(e) => setValt(e.target.value)}
        >
          {surveys.map((s) => (
            <option key={s.key} value={s.key}>
              {s.name}
            </option>
          ))}
        </select>
      ) : surveys.length > 1 ? (
        <Seg
          label="Skjema"
          value={survey?.key ?? ''}
          options={surveys.map((s) => [s.key, s.name] as const)}
          onChange={setValt}
        />
      ) : null}
      {!survey ? (
        <section className="del">
          <p>Ingen publiserte skjema gir poeng enno.</p>
        </section>
      ) : (
        <>
          <p className="vu-kjelde">
            Frå «{survey.name}», versjon {survey.version_no}
            {survey.published_at && `, publisert ${shortDate(survey.published_at)}`}. Tala gjeld nye
            rundar med denne versjonen. Avslutta rundar beheld utrekninga dei fekk då tala vart
            publiserte.
          </p>
          {survey.zone ? (
            <>
              <Poeng survey={survey} />
              <Tal />
            </>
          ) : (
            <p>Denne versjonen har inga utrekning av samla poeng eller sone.</p>
          )}
          {survey.zone && <Grenser survey={survey} zone={survey.zone} />}
          {FAMILIES.includes(survey.key) && <Funn family={survey.key as Family} survey={survey} />}
        </>
      )}
      <Anonymitet k={q.data.k} adminK={q.data.admin_k} />
      <Endre />
    </div>
  );
}

function Poeng({ survey }: { survey: VurderingSurvey }) {
  return (
    <section className="del" aria-labelledby="poeng">
      <h2 id="poeng" tabIndex={-1}>
        Poeng for kvart svar
      </h2>
      <p className="inn-hint">
        Desse spørsmåla tel i snittet. Risiko 0 er trygt og 3 er høg risiko. Vi tel berre svar med
        poeng.
      </p>
      <div className="tabell-wrap" tabIndex={0} role="region" aria-label="Risiko for kvart svar">
        <table className="vu-tabell">
          <thead>
            <tr>
              <th scope="col">Spørsmål</th>
              <th scope="col">Svar og risiko</th>
            </tr>
          </thead>
          <tbody>
            {survey.scored.map((q) => (
              <tr key={q.id}>
                <th scope="row">
                  <span className="vu-id">{q.id}</span> {q.label}
                </th>
                <td>
                  <ul className="vu-svar">
                    {[...q.options]
                      .sort((a, b) => a.score - b.score)
                      .map((o) => (
                        <li key={o.id}>
                          <Merke cls={FARGE[o.score] ?? 'ingen'}>
                            {o.label} <b>{o.score}</b>
                          </Merke>
                        </li>
                      ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {survey.unscored.length > 0 && (
        <p className="inn-hint">
          Gir ikkje poeng:{' '}
          {survey.unscored.map((q) => (q.label ? `${q.id} ${q.label}` : q.id)).join(', ')}.
          {survey.leader_questions > 0 &&
            ` Leiardelen (${survey.leader_questions} spørsmål) gir heller ikkje poeng, berre funn.`}
        </p>
      )}
    </section>
  );
}

function Tal() {
  return (
    <section className="del" aria-labelledby="tal">
      <h2 id="tal" tabIndex={-1}>
        Frå svar til tal
      </h2>
      <dl className="vu-dl">
        <dt>Snitt</dt>
        <dd>Gjennomsnittet av risikoen i alle svar som tel, frå 0 til 3.</dd>
        <dt>Poeng</dt>
        <dd>
          100 × (1 − snitt / 3), avrunda. 100 poeng betyr at alt er i orden, og høgare er betre.
        </dd>
        <dt>Svar med høg risiko</dt>
        <dd>Kor stor del av svara som har risiko 2 eller 3, altså oransje eller raud.</dd>
        <dt>Sone og ord</dt>
        <dd>Snittet målt mot grensene under. Det er dette ordet du ser ved kvart tal.</dd>
      </dl>
    </section>
  );
}

function Grenser({
  survey,
  zone,
}: {
  survey: VurderingSurvey;
  zone: NonNullable<VurderingSurvey['zone']>;
}) {
  const s = useSprak();
  const group = grenser(zone.aggregate);
  const person = grenser(zone.person);
  const verst = verstePersonSnitt(survey.scored);
  const fireOrd = s.ordsett === 'farge';
  return (
    <section className="del" aria-labelledby="grenser">
      <h2 id="grenser" tabIndex={-1}>
        Grenser for sonene
      </h2>
      <p className="inn-hint">
        Poeng frå 0 til 100, med snittet frå 0 til 3 under. For ein tilsett er grensene litt mildare
        enn for spørsmål og bedrift. Snittet før avrunding avgjer sona.
        {zone.aggregate.bounds[0] === 0.5 &&
          zone.aggregate.compare === '>' &&
          ' For ei gruppe gir både 0,5 og 0,5125 i snitt 83 poeng. Det første snittet gir grøn sone og det andre gul.'}
      </p>
      <div className="tabell-wrap" tabIndex={0} role="region" aria-label="Grenser for sonene">
        <table className="vu-tabell vu-grenser">
          <thead>
            <tr>
              <th scope="col">Sone</th>
              {!fireOrd && <th scope="col">Ordet du ser</th>}
              <th scope="col">Spørsmål, gruppe og bedrift</th>
              <th scope="col">Tilsett</th>
            </tr>
          </thead>
          <tbody>
            {FARGE.map((cls, z) => (
              <tr key={cls}>
                <th scope="row">
                  <Merke cls={cls}>{zoneWord(z, 'farge')}</Merke>
                </th>
                {!fireOrd && (
                  <td data-namn="Ordet du ser">
                    <Merke cls={LEVEL_CLASS[levelOfZone(z)]}>{s.sone(z)}</Merke>
                  </td>
                )}
                <td data-namn="Spørsmål, gruppe og bedrift">
                  {group[z]!.poeng} <span className="vu-snitt">snitt {group[z]!.snitt}</span>
                </td>
                <td data-namn="Tilsett">
                  {person[z]!.poeng} <span className="vu-snitt">snitt {person[z]!.snitt}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {verst !== null && verst < zone.person.bounds[2] && (
        <p className="inn-hint">
          Med svar på alle {survey.scored.length} spørsmåla er det høgaste moglege snittet{' '}
          {snittTekst(verst)} ({Math.round(100 * (1 - verst / 3))} poeng). Spørsmål utan svar tel
          ikkje.
          {survey.scored.some((q) => q.options.some((o) => o.score >= zone.person.bounds[2])) &&
            ' Ein tilsett som berre svarar på eitt spørsmål med risiko 3, kan difor hamne i raud sone.'}
        </p>
      )}
      {!fireOrd && (
        <p className="inn-hint">
          Med tre ord blir gul og oransje sone same ord. Orda vel de på fana «Innstillingar».
        </p>
      )}
    </section>
  );
}

function Funn({ family, survey }: { family: Family; survey: VurderingSurvey }) {
  const rules = useQuery({
    queryKey: ['vurdering-reglar', family],
    queryFn: () =>
      Promise.all(
        (['aggregate', 'leader'] as const).map((c) =>
          api<RuleSummary[]>(`/api/admin/finding-rules?family=${family}&channel=${c}`),
        ),
      ).then((lists) => lists.flat()),
  });
  const labels = new Map(
    survey.scored.flatMap((q) => q.options.map((o) => [`${q.id}:${o.id}`, o.label] as const)),
  );
  const svar = (r: RuleSummary) => {
    const q = r.questions[0]?.id;
    if (r.rule.channel !== 'aggregate' || !q) return '';
    return r.rule.options.map((o) => labels.get(`${q}:${o}`) ?? o).join(', ');
  };
  const list = rules.data ?? [];
  const sorted = [...list].sort((a, b) => byQuestion(a.questions, b.questions));
  const tilsette = sorted.filter((r) => r.rule.channel === 'aggregate');
  const leiar = sorted.filter((r) => r.rule.channel === 'leader');
  return (
    <section className="del" aria-labelledby="funn">
      <h2 id="funn" tabIndex={-1}>
        Når blir noko eit funn
      </h2>
      <ul className="vu-prinsipp">
        <li>
          <b>Svar frå tilsette:</b> eit funn krev fleire personar, sjølv om delen er stor. Éin
          person er ein person, ikkje eit mønster.
        </li>
        <li>
          <b>Svar frå leiaren:</b> eitt svar er nok, for det er leiaren som veit korleis bedrifta
          gjer det.
        </li>
      </ul>
      <ErrorMessage error={rules.error} />
      {rules.isPending && <p role="status">Hentar reglane …</p>}
      {list.length > 0 && (
        <div className="tabell-wrap" tabIndex={0} role="region" aria-label="Funn-reglar">
          <table className="vu-tabell vu-reglar">
            <thead>
              <tr>
                <th scope="col">Spørsmål</th>
                <th scope="col">Funnet</th>
                <th scope="col">Svar som tel</th>
                <th scope="col">Grense</th>
              </tr>
            </thead>
            {[
              ['Tilsette', tilsette],
              ['Leiaren', leiar],
            ].map(([namn, rader]) => (
              <tbody key={namn as string}>
                <tr className="vu-gruppe">
                  <th scope="colgroup" colSpan={4}>
                    {namn as string}
                  </th>
                </tr>
                {(rader as RuleSummary[]).map((r) => (
                  <tr key={r.key}>
                    <th scope="row" className="vu-id">
                      {r.questions.map((x) => x.id).join(' × ') || '–'}
                    </th>
                    <td data-namn="Funnet">… {r.rule.text.nn}</td>
                    <td data-namn="Svar som tel" data-tom={svar(r) ? undefined : ''}>
                      {svar(r) || '–'}
                    </td>
                    <td data-namn="Grense">{regelGrense(r.rule)}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
      <p className="inn-hint">
        Reglane, grensene og tiltaka endrar du under{' '}
        <Lenkje to="/admin/surveys/funn">Funn og tiltak</Lenkje>.
      </p>
    </section>
  );
}

function Anonymitet({ k, adminK }: { k: number; adminK: number }) {
  return (
    <section className="del" aria-labelledby="anonymitet">
      <h2 id="anonymitet" tabIndex={-1}>
        Kven ser kva
      </h2>
      <ul className="vu-prinsipp">
        <li>I publiserte resultat og rapportar blir grupper med færre enn {k} svar aldri viste.</li>
        <li>
          Medan ein runde er open, ser de i Vardahei tala{' '}
          {adminK <= 1 ? 'frå første svar' : `når ei gruppe har ${adminK} svar`}.
        </li>
        <li>Sona til kvar tilsett ser berre Vardahei, aldri kunden.</li>
      </ul>
    </section>
  );
}

function Endre() {
  return (
    <section className="del" aria-labelledby="endre">
      <h2 id="endre" tabIndex={-1}>
        Kven kan endre dette
      </h2>
      <ul className="vu-prinsipp">
        <li>
          <b>Poeng for svar:</b> i ein ny versjon av skjemaet under{' '}
          <Lenkje to="/admin/surveys">Skjema</Lenkje>. Gamle rundar held på poenga dei vart rekna
          med.
        </li>
        <li>
          <b>Grenser for sonene:</b> blir berre endra etter avgjerd frå Asbjørn, som laga modellen.
        </li>
        <li>
          <b>Funn:</b> under <Lenkje to="/admin/surveys/funn">Funn og tiltak</Lenkje>. Kvar endring
          blir ein ny versjon.
        </li>
      </ul>
    </section>
  );
}
