// The A4 pages of the client report (5.1): only what the API gives from released aggregate
// cells and saved aggregate findings. Hidden numbers stay «–»; zones always carry their word.
// Page 1 is the summary (as the Vardestien mockup), page 2 the questions one by one.
// Eitt språk (2.29): the words of the portal's set and the numbers the portal gives the client
// («Kunden får»: points 0–100, or the word and the share with high risk), never the person's own choice.
import logo from './logo.png';
import {
  type ClientReport,
  type ReportLang,
  type ReportTexts,
  TEXTS,
  changeText,
  dayText,
  hasReportResults,
  percent,
  periodText,
  poengChange,
  poengOf,
  reportMarkWord,
  reportZoneWord,
} from './report-texts.js';
import { findingMark, markClass, type Sprak, zoneClass } from './sprak.js';

/** What the client gets: the portal's set of words and points or not («Kunden får»). */
export type ReportSprak = Pick<Sprak, 'ordsett' | 'kunde'>;

function Zone({ level, s, lang }: { level: number | null; s: ReportSprak; lang: ReportLang }) {
  if (level === null) return <span className="rapport-sone">–</span>;
  return (
    <span className={`rapport-sone ${zoneClass(level, s.ordsett)}`}>
      <i aria-hidden="true" />
      {reportZoneWord(level, s.ordsett, lang)}
    </span>
  );
}
/** «Sone» with the four colours of «Farge», else «Samla vurdering». */
const zoneLabel = (t: ReportTexts, s: ReportSprak) => (s.ordsett === 'farge' ? t.zone : t.overall);

const Fjell = () => (
  <svg className="rapport-fjell" viewBox="0 0 400 40" preserveAspectRatio="none" aria-hidden="true">
    <path
      className="bak"
      d="M0,40 L0,26 L60,14 L110,24 L170,6 L230,20 L290,10 L350,22 L400,14 L400,40Z"
    />
    <path
      className="fram"
      d="M0,40 L0,32 L80,24 L140,30 L200,18 L270,28 L330,20 L400,26 L400,40Z"
    />
  </svg>
);

function Comparison({
  c,
  lang,
  s,
}: {
  c: NonNullable<ClientReport['comparison']>;
  lang: ReportLang;
  s: ReportSprak;
}) {
  const t = TEXTS[lang];
  const count = (n: number | null) => (n === null ? '–' : String(n));
  return (
    <section className="rapport-del">
      <h2>{t.compare(c.round.name)}</h2>
      <table className="rapport-tabell kort-tabell">
        <thead>
          <tr>
            <td />
            <th scope="col">{t.before}</th>
            <th scope="col">{t.now}</th>
            <th scope="col">{t.change}</th>
          </tr>
        </thead>
        <tbody>
          {s.kunde === 'poeng' && (
            <tr>
              <th scope="row">{t.poeng}</th>
              <td data-kolonne={t.before}>{poengOf(c.before.mean)}</td>
              <td data-kolonne={t.now}>{poengOf(c.now.mean)}</td>
              <td data-kolonne={t.change}>
                {poengChange(c.before.mean, c.now.mean, c.change.mean, lang)}
              </td>
            </tr>
          )}
          <tr>
            <th scope="row">{t.critical}</th>
            <td data-kolonne={t.before}>{percent(c.before.critical, lang)}</td>
            <td data-kolonne={t.now}>{percent(c.now.critical, lang)}</td>
            <td data-kolonne={t.change}>{changeText(c.change.critical, lang, true)}</td>
          </tr>
          <tr>
            <th scope="row">{zoneLabel(t, s)}</th>
            <td data-kolonne={t.before}>
              <Zone level={c.before.zone} s={s} lang={lang} />
            </td>
            <td data-kolonne={t.now}>
              <Zone level={c.now.zone} s={s} lang={lang} />
            </td>
            <td data-kolonne={t.change} />
          </tr>
        </tbody>
      </table>
      <p className="rapport-merk">
        {t.caveat[c.degree](count(c.before.respondents), count(c.now.respondents))}
      </p>
    </section>
  );
}

function Questions({ report, t, s }: { report: ClientReport; t: ReportTexts; s: ReportSprak }) {
  const lang = report.lang;
  const previous = report.questions.some((q) => q.before !== null);
  const poeng = s.kunde === 'poeng';
  return (
    <section className="rapport-del">
      <h2>{t.questions}</h2>
      <table className="rapport-tabell">
        <thead>
          <tr>
            <th scope="col">{t.question}</th>
            <th scope="col">{zoneLabel(t, s)}</th>
            {poeng && <th scope="col">{t.poeng}</th>}
            <th scope="col">{t.critical}</th>
            {previous && <th scope="col">{t.previous}</th>}
          </tr>
        </thead>
        <tbody>
          {report.questions.map((q) => (
            <tr key={q.id}>
              <th scope="row">{q.label}</th>
              <td data-kolonne={zoneLabel(t, s)}>
                <Zone level={q.zone} s={s} lang={lang} />
              </td>
              {poeng && <td data-kolonne={t.poeng}>{poengOf(q.mean)}</td>}
              <td data-kolonne={t.critical}>{percent(q.critical, lang)}</td>
              {previous && (
                <td data-kolonne={t.previous}>
                  {poeng ? poengOf(q.before?.mean) : percent(q.before?.critical, lang)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="rapport-merk">{t.dash}</p>
    </section>
  );
}

function ContactBlock({ report, t }: { report: ClientReport; t: ReportTexts }) {
  const c = report.contact;
  const hours = c.hours[report.lang] ?? c.hours.nn;
  return (
    <section className="rapport-del rapport-kontakt">
      <h2>{t.contact}</h2>
      <p>{t.contactLead}</p>
      <p>
        <b>{c.name}</b> · {c.phone} · {c.email}
        {hours ? ` · ${hours}` : ''}
      </p>
    </section>
  );
}

export function ReportSheet({ report, sprak: s }: { report: ClientReport; sprak: ReportSprak }) {
  const lang = report.lang;
  const t = TEXTS[lang];
  const kicker =
    report.template === 'tryggleik' || report.template === 'ki'
      ? t.kicker[report.template]
      : t.kicker.other;
  const zone = report.zone;
  const zoneId = zone?.zone == null ? 'ingen' : zoneClass(zone.zone, s.ordsett);
  const hasResults = hasReportResults(report);
  const detail = hasResults && report.questions.length > 0;
  return (
    <div className="rapport-ark" lang={lang}>
      <article className="rapport-side" aria-label={`${kicker} ${report.client.name}`}>
        <header className="rapport-topp">
          <img className="rapport-logo" src={logo} alt="Vardahei IT" />
          <span>
            {t.made} {dayText(report.generated, lang)}
          </span>
        </header>
        <div className="rapport-tittel">
          <p className="rapport-kicker">{kicker}</p>
          <h1>{report.client.name}</h1>
          <p>
            {report.round.name} · {periodText(report.round.opened, report.round.closed, lang)}
          </p>
        </div>
        {hasResults && (
          <div className="rapport-tal">
            {zone && (
              <>
                <div className={`rapport-boks sone-${zoneId}`}>
                  <span>{zoneLabel(t, s)}</span>
                  <b>
                    <Zone level={zone.zone} s={s} lang={lang} />
                  </b>
                </div>
                {s.kunde === 'poeng' && (
                  <div className="rapport-boks">
                    <span>{t.poeng}</span>
                    <b>{poengOf(zone.mean)}</b>
                    {zone.mean !== null && <small>{t.of100}</small>}
                  </div>
                )}
                <div className="rapport-boks">
                  <span>{t.critical}</span>
                  <b>{percent(zone.critical, lang)}</b>
                </div>
              </>
            )}
            <div className="rapport-boks">
              <span>{t.respondents}</span>
              <b>{report.respondents ?? '–'}</b>
            </div>
          </div>
        )}
        {!hasResults ? (
          <section className="rapport-del">
            <h2>{t.insufficient[report.template === 'tryggleik' ? 'tryggleik' : 'other']}</h2>
            <p>{t.insufficient.next}</p>
          </section>
        ) : (
          <>
            {zone?.mean != null && <p className="rapport-merk">{t.scale[s.kunde]}</p>}
            <section className="rapport-del">
              <h2>{report.template === 'tryggleik' ? t.findings.tryggleik : t.findings.other}</h2>
              {report.findings.length ? (
                <ol className="rapport-funn">
                  {report.findings.map((f) => {
                    const m = findingMark(f);
                    return (
                      <li key={f.key} lang={f.lang}>
                        <b>{f.tal}</b> {f.text}{' '}
                        <span className={`rapport-niva ${markClass(m)}`} lang={lang}>
                          {reportMarkWord(m, s.ordsett, lang)}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p>{t.noFindings}</p>
              )}
            </section>
            {report.findings.length > 0 && (
              <section className="rapport-del">
                <h2>{t.suggest}</h2>
                <ol className="rapport-forslag">
                  {report.findings.map((f) => (
                    <li key={f.key} lang={f.lang}>
                      {f.action}
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {report.comparison && <Comparison c={report.comparison} lang={lang} s={s} />}
          </>
        )}
        <section className="rapport-del rapport-metode">
          <h2>{t.method}</h2>
          <p>{hasResults ? t.methodText : t.tooFew}</p>
        </section>
        <ContactBlock report={report} t={t} />
        <Fjell />
      </article>
      {detail && (
        <article className="rapport-side" aria-label={`${t.questions}, ${report.client.name}`}>
          <header className="rapport-topp">
            <img className="rapport-logo" src={logo} alt="" />
            <span>
              {report.client.name} · {report.round.name}
            </span>
          </header>
          <Questions report={report} t={t} s={s} />
          <Fjell />
        </article>
      )}
    </div>
  );
}
