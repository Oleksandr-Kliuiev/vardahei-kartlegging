import type { MouseEvent, ReactNode } from 'react';
import type { Dashboard, QuestionView, Finding, Bucket } from './dashboard-models.js';
import { numberText, percent, zoneIds } from './dashboard-models.js';
import { Fold } from './fold.js';
import { poengText, riskText } from './sprak.js';
import { FunnMerke, SoneMerke, useSprak } from './sprak-val.js';

/** A zone as the word of the portal's set on a tinted pill (Eitt språk, 10.12). */
export function Zone({ zone }: { zone: number | null }) {
  return <SoneMerke zone={zone} />;
}
/** Open the rule editor inside the admin (History API), or in a new tab with a modifier key. */
function openRule(e: MouseEvent<HTMLAnchorElement>) {
  if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  window.history.pushState(null, '', e.currentTarget.getAttribute('href'));
  window.dispatchEvent(new PopStateEvent('popstate'));
}
/** The level of a finding: the set's word for a risk (high or medium), «Moglegheit» for an opportunity. */
export function Niva({ finding: f }: { finding: Pick<Finding, 'level' | 'severity'> }) {
  return <FunnMerke finding={f} />;
}
/** `follow` adds a line under each finding (the follow-up on the client page, 2.17). */
export function Findings({
  findings,
  follow,
}: {
  findings: Finding[];
  follow?: (f: Finding) => ReactNode;
}) {
  return findings.length ? (
    <ul className="funn">
      {findings.map((f) => (
        <li key={f.key}>
          <Niva finding={f} />
          <div>
            <b>{f.tal}</b> {f.text}
          </div>
          <div className="tiltak">
            <b>Forslag: </b>
            {f.action}
          </div>
          {f.version !== undefined && (f.latest_version ?? f.version) > f.version && (
            <a
              className="nyare-regel"
              href={`/admin/surveys/funn?rule=${encodeURIComponent(f.key)}`}
              onClick={openRule}
            >
              Regelen har ein nyare versjon
            </a>
          )}
          {follow?.(f)}
        </li>
      ))}
    </ul>
  ) : (
    <p className="under">Ingen tydelege funn i dette utvalet.</p>
  );
}
function Ring({
  buckets,
  n,
  critical,
  label,
}: {
  buckets: Bucket[];
  n: number | null;
  critical: number | null;
  label: string;
}) {
  let offset = 0;
  const circumference = 2 * Math.PI * 46;
  return (
    <svg viewBox="0 0 120 120" role="img" aria-label={`${label}: ${riskText(critical)}`}>
      <circle cx="60" cy="60" r="46" fill="none" stroke="var(--bar-track)" strokeWidth="18" />
      {buckets
        .slice()
        .sort((a, b) => (a.score ?? 0) - (b.score ?? 0))
        .map((b) => {
          if (b.cell.suppressed || !n || !b.cell.numerator) return null;
          const length = (circumference * b.cell.numerator) / n,
            start = offset;
          offset += length;
          return (
            <circle
              key={b.id}
              cx="60"
              cy="60"
              r="46"
              fill="none"
              stroke={`var(--s-${zoneIds[b.score ?? 0]})`}
              strokeWidth="18"
              strokeDasharray={`${Math.max(0, length - 1.5)} ${circumference}`}
              strokeDashoffset={-start}
              transform="rotate(-90 60 60)"
            >
              <title>
                {b.label}: {b.cell.numerator} av {n}
              </title>
            </circle>
          );
        })}
      <text x="60" y="58" textAnchor="middle" className="midt">
        {percent(critical)}
      </text>
      <text x="60" y="73" textAnchor="middle" className="midt-under">
        høg risiko
      </text>
    </svg>
  );
}
export function KeyQuestions({ questions }: { questions: Dashboard['key_questions'] }) {
  const s = useSprak();
  return (
    <Fold title="Nøkkelspørsmåla">
      <p className="under">
        Fargane viser risikoen i kvart svar: oransje og raudt er høg risiko. Talet i midten er delen
        av svara med høg risiko.
      </p>
      <div className="kaker">
        {questions.map((q) => (
          <article className="kake" key={q.id}>
            <h3 title={q.label}>{q.short_label}</h3>
            <Ring
              label={q.short_label}
              buckets={q.series[0]?.buckets ?? []}
              n={q.series[0]?.n ?? null}
              critical={q.critical}
            />
            <ul>
              {q.series[0]?.buckets.map((b) => (
                <li key={b.id}>
                  <i
                    style={{ background: `var(--s-${zoneIds[b.score ?? 0]})` }}
                    aria-hidden="true"
                  />
                  {b.label}
                  <span>
                    {b.cell.suppressed
                      ? '–'
                      : `${b.cell.numerator} · ${percent(b.cell.numerator / b.cell.denominator)}`}
                  </span>
                </li>
              ))}
            </ul>
            <p className="kake-sone">
              <SoneMerke zone={q.zone} />
              <span>
                {s.poeng && q.mean !== null && `${poengText(q.mean)} av 100 · `}
                {q.n ?? '–'} svar
              </span>
            </p>
          </article>
        ))}
      </div>
    </Fold>
  );
}
export function QuestionBlock({
  question,
  leaders = false,
}: {
  question: QuestionView;
  leaders?: boolean;
}) {
  return (
    <article className="skjemablokk">
      <h3>{question.label}</h3>
      {question.series.map((s) => (
        <div key={s.key}>
          {question.type === 'scale' && <h4>{s.label}</h4>}
          <p className="under">{s.n === null ? '–' : `${s.n} ${leaders ? 'leiarar' : 'svar'}`}</p>
          {s.nps !== null && (
            <p>
              <b className="stor">{s.nps}</b> NPS · snitt {numberText(s.mean, 1)}
            </p>
          )}
          {s.buckets.map((b) => (
            <div className="distribution" key={b.id}>
              <span>{b.label}</span>
              <div className="spor">
                <span
                  style={{
                    width:
                      b.cell.suppressed || !b.cell.denominator
                        ? '0'
                        : `${(100 * b.cell.numerator) / b.cell.denominator}%`,
                  }}
                />
              </div>
              <span>
                {b.cell.suppressed
                  ? '–'
                  : leaders
                    ? `${b.cell.numerator} av ${b.cell.denominator} leiarar`
                    : `${b.cell.numerator} · ${percent(b.cell.numerator / b.cell.denominator)}`}
              </span>
            </div>
          ))}
          {question.type === 'scale' && <p>Snitt {numberText(s.mean, 1)}</p>}
        </div>
      ))}
    </article>
  );
}
export function CommonQuestions({ data }: { data: Dashboard }) {
  const tasks = data.ki?.tasks ?? [];
  return (
    <Fold title="Fordeling per spørsmål" closed>
      <p className="under">Spørsmål for spørsmål, i same rekkjefølgje som i skjemaet.</p>
      {data.ki && (
        <>
          <h3>Kor ofte dei brukar KI, i jobben og privat</h3>
          <div className="rutenett">
            {data.questions
              .filter((q) => ['K7', 'K8'].includes(q.id))
              .map((q) => (
                <QuestionBlock key={q.id} question={q} />
              ))}
          </div>
          <h3>Rutineoppgåvene som tek mest tid</h3>
          <p>Timane er eit anslag: kor ofte dei gjer oppgåva × kor lang tid ho tek.</p>
          <div
            className="tabell-wrap"
            tabIndex={0}
            role="region"
            aria-label="Rutineoppgåvene som tek mest tid"
          >
            <table>
              <thead>
                <tr>
                  <th>Oppgåve</th>
                  <th>Tyngst for</th>
                  <th>Timar/veke, samla</th>
                  <th>Kryssa av totalt</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((t) => (
                  <tr key={t.id}>
                    <th scope="row">{t.label}</th>
                    <td>{t.cell.suppressed ? '–' : `${t.cell.n} personar`}</td>
                    <td>
                      {t.cell.suppressed || !t.cell.denominator
                        ? '–'
                        : `≈ ${numberText(t.cell.numerator, t.cell.numerator < 10 ? 1 : 0)}`}
                    </td>
                    <td>{t.total && !t.total.suppressed ? t.total.numerator : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <div className="rutenett">
        {data.questions
          .filter((q) => !data.ki || !['K7', 'K8'].includes(q.id))
          .map((q) => (
            <QuestionBlock key={q.id} question={q} />
          ))}
      </div>
    </Fold>
  );
}
