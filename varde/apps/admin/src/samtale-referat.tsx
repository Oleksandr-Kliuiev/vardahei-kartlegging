// The referat of one conversation for the client (2.21, concept): two A4 sheets in Nynorsk. The first
// says who took part, how it was rated, the overall impression, what to look at with the conclusions,
// what is in place and what was agreed; the second every question with what they told, the rating and
// the conclusion. Never a note: the API does not give them. While not finished it is a draft.
// Printing follows the client report (5.1, report.css): only the sheets, always light, one per page;
// the browser saves the PDF and Vardahei sends it. Varde sends nothing: «Merk som sendt» records that it
// went (2.29), on the screen only. A rating is said in the portal's set of words (Eitt språk), the one
// the client gets whatever the person sees; the referat has the counts, never points.
import { useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { mutate } from './api.js';
import { Icon } from './icons.js';
import logo from './logo.png';
import { follow, leavePresentation } from './nav.js';
import { longDate } from './overview.js';
import { ErrorMessage } from './queries.js';
import { peopleText, RATING, type Rating, type Referat, useReferat } from './samtale-models.js';
import { ReferatTiltak } from './samtale-tiltak-oversikt.js';
import { levelWord, type Ordsett, RATING_LEVEL } from './sprak.js';
import { useSprak } from './sprak-val.js';
import './report.css';
import './samtale.css';
import './samtale-referat.css';

/** The referat with its mark «Sendt» (2.29: `referat_sent_at` of GET …/referat). */
type SentReferat = Referat & { referat_sent_at?: string | null };

const MONTHS = [
  'januar',
  'februar',
  'mars',
  'april',
  'mai',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'desember',
];
/** 2026-11-25 → «25. november 2026»: a document keeps its year, and the day never breaks over lines. */
export const fullDate = (iso: string | null) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${Number(m[3])}.\u00a0${MONTHS[Number(m[2]) - 1]}\u00a0${m[1]}` : '';
};

/** « · » between the parts of a line: a line may break after the dot, never before it. */
const DOT = '\u00a0· ';

/** A rating on paper: its glyph in a disc, the word of the portal's set beside it. */
const Pm = ({ r }: { r: Rating }) => (
  <span className={`sm-pm sm-pm-${RATING[r].cls}`} aria-hidden="true">
    {RATING[r].glyph}
  </span>
);
/** «Ikkje aktuelt» has no level and keeps its word. */
const word = (r: Rating, ordsett: Ordsett) =>
  r === 'ikkje_aktuelt' ? RATING[r].word : levelWord(RATING_LEVEL[r], ordsett);
const Vurdering = ({ r, ordsett }: { r: Rating | null; ordsett: Ordsett }) =>
  r ? (
    <span className="sm-ark-v">
      <Pm r={r} />
      {word(r, ordsett)}
    </span>
  ) : (
    <>–</>
  );

function Topp({
  kicker,
  title,
  meta,
  small,
}: {
  kicker: string;
  title: string;
  meta?: string;
  small?: boolean;
}) {
  return (
    <header className="sm-ark-topp">
      <div>
        <p className="sm-ark-kicker">{kicker}</p>
        <h2 className={small ? 'sm-ark-liten' : undefined}>{title}</h2>
        {meta && <p className="sm-ark-meta">{meta}</p>}
      </div>
      <img className="sm-ark-logo" src={logo} alt="Vardahei IT" />
    </header>
  );
}

export function Ark({ r, ordsett }: { r: Referat; ordsett: Ordsett }) {
  const draft = r.status !== 'done' && (
    <strong className="sm-ark-utkast">Utkast · Samtalen er ikkje fullført</strong>
  );
  const missing = r.questions.filter((x) => !x.rating).length;
  const fix = [
    ...r.questions.filter((q) => q.rating === 'manglar'),
    ...r.questions.filter((q) => q.rating === 'forbetring'),
  ];
  const ok = r.questions.filter((q) => q.rating === 'ivaretatt');
  // A question nobody has come to is no row of dashes: it is named under the table. A column nobody has written in is
  // left out (2.42).
  const has = (q: Referat['questions'][number]) => !!q.action.trim() || !!q.catalog?.length;
  const told = r.questions.filter((q) => q.rating || q.answer.trim() || has(q));
  const left = r.questions.filter((q) => !told.includes(q));
  const answers = told.some((q) => q.answer.trim());
  const actions = told.some(has);
  const ours = r.interviewers.join(' og ');
  const meta = [fullDate(r.held_on), peopleText(r.interviewees), ours && `frå Vardahei IT: ${ours}`]
    .filter(Boolean)
    .join(DOT);
  return (
    <div className="sm-ark-rad" lang="nn">
      <article className="sm-ark" aria-label="Side 1 av referatet">
        {draft}
        <Topp kicker="Samtale om IT-tryggleik" title={r.client.name} meta={meta} />
        <p className="sm-ark-meta">
          {r.questions.length - missing} av {r.questions.length} spørsmål er vurderte.
          {missing > 0 && ` ${missing} er ikkje vurderte enno.`}
        </p>
        <p className="sm-ark-fordeling">
          {(['ivaretatt', 'forbetring', 'manglar'] as const).map((k) => (
            <span key={k}>
              <Pm r={k} />
              {word(k, ordsett)}: {r.counts[k]}
            </span>
          ))}
          {r.counts.ikkje_aktuelt > 0 && (
            <span>
              <Pm r="ikkje_aktuelt" />
              Ikkje aktuelt: {r.counts.ikkje_aktuelt}
            </span>
          )}
        </p>
        {r.summary.trim() && (
          <section className="sm-ark-del">
            <h3>Samla inntrykk</h3>
            <p className="sm-ark-tekst">{r.summary}</p>
          </section>
        )}
        <section className="sm-ark-del">
          <h3>Dette bør de sjå på</h3>
          {fix.length ? (
            <div
              className="tabell-wrap sm-ark-rull"
              tabIndex={0}
              role="region"
              aria-label="Dette bør de sjå på"
            >
              <table className="sm-ark-tabell sm-ark-fix">
                <thead>
                  <tr>
                    <th>Nr</th>
                    <th>Spørsmål</th>
                    <th>Vurdering</th>
                    {fix.some(has) && <th>Tiltak</th>}
                  </tr>
                </thead>
                <tbody>
                  {fix.map((q) => (
                    <tr key={q.id}>
                      <td data-kolonne="Nr">{q.no}</td>
                      <td data-kolonne="Spørsmål">{q.short}</td>
                      <td data-kolonne="Vurdering">
                        <Vurdering r={q.rating} ordsett={ordsett} />
                      </td>
                      {fix.some(has) && (
                        <td className="sm-ark-tekst" data-kolonne="Tiltak">
                          <ReferatTiltak action={q.action} catalog={q.catalog} />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>
              Ingen punkt er vurderte som «{word('manglar', ordsett)}» eller «
              {word('forbetring', ordsett)}».
            </p>
          )}
        </section>
        <section className="sm-ark-del">
          <h3>Dette er på plass</h3>
          <p>{ok.map((q) => q.short).join(' · ') || '–'}</p>
        </section>
        {r.agreed.trim() && (
          <section className="sm-ark-del">
            <h3>Avtalt vidare</h3>
            <p className="sm-ark-tekst">{r.agreed}</p>
          </section>
        )}
        {r.contact && (
          <p>
            Spørsmål om referatet? <b>{r.contact.name}</b>
            {`${DOT}${r.contact.phone}${DOT}${r.contact.email}`}
          </p>
        )}
        <footer className="sm-ark-fot">
          <span>Vardahei IT</span>
          <span className="sm-ark-side">Side 1 av 2</span>
        </footer>
      </article>
      <article className="sm-ark" aria-label="Side 2 av referatet">
        {draft}
        <Topp kicker="Alle spørsmål" title="Kva de fortalde, og vurderinga vår" small />
        <div
          className="tabell-wrap sm-ark-rull"
          tabIndex={0}
          role="region"
          aria-label="Alle spørsmål"
        >
          <table className="sm-ark-tabell sm-ark-full">
            <thead>
              <tr>
                <th>Nr</th>
                <th>Spørsmål</th>
                {answers && <th>Kva de fortalde</th>}
                <th>Vurdering</th>
                {actions && <th>Tiltak</th>}
              </tr>
            </thead>
            <tbody>
              {told.map((q) => (
                <tr key={q.id}>
                  <td data-kolonne="Nr">{q.no}</td>
                  <td data-kolonne="Spørsmål">{q.short}</td>
                  {answers && (
                    <td className="sm-ark-tekst" data-kolonne="Kva de fortalde">
                      {q.answer}
                    </td>
                  )}
                  <td data-kolonne="Vurdering">
                    <Vurdering r={q.rating} ordsett={ordsett} />
                  </td>
                  {actions && (
                    <td className="sm-ark-tekst" data-kolonne="Tiltak">
                      <ReferatTiltak action={q.action} catalog={q.catalog} />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {left.length > 0 && (
          <section className="sm-ark-del">
            <h3>Ikkje gått gjennom enno ({left.length})</h3>
            <p>{left.map((q) => q.short).join(DOT)}</p>
          </section>
        )}
        <footer className="sm-ark-fot">
          <span>Eigne notat frå Vardahei er ikkje med.</span>
          <span className="sm-ark-side">Side 2 av 2</span>
        </footer>
      </article>
    </div>
  );
}

/** «Merk som sendt» and «Angre» for a finished conversation: Varde sends nothing, it records that the
 * referat went to the client by hand (2.29). On the screen only, never on paper. */
function ReferatSendt({ r }: { r: SentReferat }) {
  const queries = useQueryClient();
  const mark = useMutation({
    mutationFn: (sent: boolean) =>
      mutate<{ referat_sent_at: string | null }>(
        `/api/admin/interviews/${r.id}/referat-sent`,
        'PUT',
        {
          sent,
        },
      ),
    onSuccess: (out) => {
      // The referat is read once per visit (each read is in AuditLog): the mark is put in, not read again.
      queries.setQueryData<SentReferat>(['samtalar', 'referat', r.id], (old) =>
        old ? { ...old, referat_sent_at: out.referat_sent_at } : old,
      );
      void queries.invalidateQueries({ queryKey: ['samtalar', 'client', r.client.id] });
    },
  });
  const at = r.referat_sent_at ?? null;
  if (r.status !== 'done' && !at) return null;
  // One button in both states, so the focus stays on it when the mark changes.
  return (
    <>
      <div className={`sm-melding ${at ? 'sm-ok' : 'sm-info'} sm-sendt`}>
        <span aria-live="polite">
          <Icon name={at ? 'hake' : 'info'} small />
          {at
            ? `Sendt ${longDate(new Date(at))}`
            : 'Ikkje sendt. Når kunden har fått referatet, merkar du det her.'}
        </span>
        <button
          type="button"
          className="btn"
          aria-label={at ? 'Angre at referatet er sendt' : undefined}
          onClick={() => {
            if (!mark.isPending) mark.mutate(!at);
          }}
        >
          {at ? 'Angre' : 'Merk som sendt'}
        </button>
      </div>
      <ErrorMessage error={mark.error} />
    </>
  );
}

export function ReferatPage({ id }: { id: string }) {
  const q = useReferat(id);
  const r: SentReferat | undefined = q.data;
  const { ordsett } = useSprak();
  // The title becomes the suggested name of the PDF, as for the client report.
  useEffect(() => {
    if (!r) return;
    const before = document.title;
    document.title = `Referat ${r.client.name} ${r.held_on ?? ''}`.trim();
    return () => {
      document.title = before;
    };
  }, [r]);
  const clientView = new URLSearchParams(window.location.search).get('vis') === 'kunde';
  const back = `/admin/samtalar/${id}/oppsummering${clientView ? '?vis=kunde' : ''}`;
  // A point to look at with neither a written action nor one from the catalogue says nothing of what to do.
  const bare = (r?.questions ?? []).filter(
    (x) =>
      (x.rating === 'manglar' || x.rating === 'forbetring') &&
      !x.action.trim() &&
      !x.catalog?.length,
  ).length;
  return (
    <div className="sm-referat">
      <div className="rom-topp">
        {clientView && (
          <button type="button" className="btn" onClick={() => leavePresentation(id)}>
            Avslutt kundevising
          </button>
        )}
        <a className="rom-tilbake" href={back} onClick={(e) => follow(e, back)}>
          <Icon name="tilbake" small />
          Oppsummering
        </a>
        <div className="sidetittel">
          <div>
            <h1>Referat</h1>
            <p>
              {r
                ? [r.client.name, r.round.name, fullDate(r.held_on)].filter(Boolean).join(DOT)
                : !q.error && 'Hentar referatet …'}
            </p>
          </div>
          <button type="button" className="btn" disabled={!r} onClick={() => window.print()}>
            <Icon name="ned" small />
            Skriv ut eller lagre som PDF
          </button>
        </div>
      </div>
      <ErrorMessage error={q.error} />
      {!clientView && r && <ReferatSendt r={r} />}
      {r && r.status !== 'done' && (
        <div className="sm-melding sm-info sm-utkast" role="note">
          <span>
            <Icon name="info" small />
            Utkast: samtalen er ikkje fullført enno. Eigne notat kjem aldri med i referatet.
          </span>
        </div>
      )}
      {!clientView && bare > 0 && (
        <div className="sm-melding sm-varsel" role="note">
          <Icon name="varsel" small />
          <p>
            <b>{bare === 1 ? 'Eitt punkt' : `${bare} punkt`} har ikkje tiltak.</b> Kunden ser då
            ikkje kva vi tilrår.{' '}
            <a href={back} onClick={(e) => follow(e, back)}>
              Skriv tiltak
            </a>{' '}
            i oppsummeringa før du sender det.
          </p>
        </div>
      )}
      {r && <Ark r={r} ordsett={ordsett} />}
    </div>
  );
}
