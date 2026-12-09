// «Innsikt» on the client page (2.23, Kundeinnsikt): the numbers of the latest closed round the client
// got its result from, and the latest finished conversation, as facts the admin marks as «Høgdepunkt».
// Everything comes from GET /insight; a hidden group or theme arrives without numbers and stays so.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { zoneIds, zoneNames, numberText } from './dashboard-models.js';
import { Icon } from './icons.js';
import {
  dayText,
  type Highlight,
  type Insight,
  type InsightFinding,
  type InsightRound,
  type InsightTalk,
  innsiktKey,
  kWord,
  type Markable,
  markHighlight,
  NIVA_REKKJE,
  shortDay,
  unmarkHighlight,
  useInsight,
} from './innsikt-models.js';
import { Rad, SkjultRad, TemaRad, type Toggle, Valt } from './innsikt-rader.js';
import { Dialog } from './samtale-start.js';
import { ErrorMessage } from './queries.js';
import { Fordeling } from './samtale-felt.js';
import { RATING } from './samtale-models.js';
import { useToast } from './shell.js';
import './dashboard.css';
import './samtale.css';
import './innsikt.css';

type Mark = (m: Markable) => Toggle;
const keyOf = (kind: string, source: string) => `${kind}|${source}`;

/** «Tilsette, dagleg leiar og økonomiansvarleg»: a list in words. */
const listText = (items: readonly string[]) =>
  items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} og ${items.at(-1)}`;

export function KundeInnsikt({ client }: { client: string }) {
  const insight = useInsight(client);
  const queries = useQueryClient();
  const toast = useToast();
  // The state a fact is going to while its request runs, so the button answers at once.
  const [going, setGoing] = useState<ReadonlyMap<string, boolean>>(new Map());
  // A highlight with a comment in «Rapport» asks before it goes (2.24): the comment goes with it.
  const [asking, setAsking] = useState<Highlight | null>(null);
  if (!insight.data)
    return (
      <>
        <ErrorMessage error={insight.error} />
        {!insight.error && <p role="status">Hentar innsikt …</p>}
      </>
    );
  const data = insight.data;
  const stored = new Map(data.highlights.map((h) => [keyOf(h.kind, h.source), h]));

  async function run(
    key: string,
    next: boolean,
    m: Markable | null,
    current: Highlight | undefined,
    sure = false,
  ) {
    if (!next && current?.has_comment && !sure) {
      setAsking(current);
      return;
    }
    setGoing((g) => new Map(g).set(key, next));
    try {
      if (next && m) await markHighlight(client, m);
      else if (!next && current) await unmarkHighlight(client, current.id);
      await queries.invalidateQueries({ queryKey: innsiktKey(client) });
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Høgdepunktet vart ikkje lagra.');
    } finally {
      setGoing((g) => {
        const rest = new Map(g);
        rest.delete(key);
        return rest;
      });
    }
  }
  const mark: Mark = (m) => {
    const key = keyOf(m.kind, m.source);
    const current = stored.get(key);
    const wanted = going.get(key);
    const on = wanted ?? !!current;
    return {
      on,
      busy: wanted !== undefined,
      onToggle: () => void run(key, !on, m, current),
    };
  };
  const shown = new Set<string>([
    ...(data.round?.themes ?? []).map((t) => keyOf('theme', t.source)),
    ...(data.round?.findings ?? []).map((f) => keyOf('finding', f.source)),
    ...(data.interview?.questions ?? []).map((q) => keyOf('interview', q.source)),
  ]);
  return (
    <div className="flate innsikt">
      <Fliser data={data} />
      <div className="s8 innsikt-kol">
        <Rundar data={data} mark={mark} />
        <Samtalar data={data} mark={mark} />
      </div>
      <div className="s4 innsikt-side">
        <Valt
          highlights={data.highlights}
          shown={shown}
          onRemove={(h) => void run(keyOf(h.kind, h.source), false, null, h)}
          rapport={`/admin/clients/${client}/rapport`}
        />
      </div>
      {asking && (
        <Dialog
          title="Ta bort høgdepunktet frå rapporten?"
          onClose={() => setAsking(null)}
          onSubmit={(e) => {
            e.preventDefault();
            const h = asking;
            setAsking(null);
            void run(keyOf(h.kind, h.source), false, null, h, true);
          }}
          footer={
            <span className="sm-dlg-knappar">
              <button type="button" className="btn ghost" onClick={() => setAsking(null)}>
                Behald
              </button>
              <button className="btn fare">Ta bort</button>
            </span>
          }
        >
          <p className="muted">
            «{asking.title ?? 'Høgdepunktet'}» har ein kommentar i rapporten. Kommentaren og notatet
            til oss blir borte saman med høgdepunktet.
          </p>
        </Dialog>
      )}
    </div>
  );
}

/** The three tiles: the zone and its change, the answers, and the latest conversation. */
function Fliser({ data }: { data: Insight }) {
  const r = data.round,
    t = data.interview;
  const zone = r?.zone.zone ?? null;
  return (
    <>
      <section className="kort s4 talkort">
        <span className="etikett">Sone i siste runde</span>
        {r && zone !== null ? (
          <>
            <span className="stort innsikt-sone">
              <span className={`prikk ${zoneIds[zone] ?? 'gul'}`} aria-hidden="true" />
              {zoneNames[zone]}
            </span>
            <span className="under">
              Risikoscore {numberText(r.zone.mean)}
              {r.change && ` · ${changeText(r.change)}`}
            </span>
          </>
        ) : (
          <>
            <span className="stort">–</span>
            <span className="under">
              {r ? 'Runden har inga samla sone' : 'Ingen avslutta runde enno'}
            </span>
          </>
        )}
      </section>
      <section className="kort s4 talkort">
        <span className="etikett">Svar i runden</span>
        <span className="stort">
          {r?.respondents ?? '–'} {r?.respondents != null && <small>svar</small>}
        </span>
        <span className="under">
          {!r
            ? 'Ingen avslutta runde enno'
            : r.hidden_groups.length
              ? `${listText(r.hidden_groups.map((g) => g.label))} er ikkje viste: færre enn ${kWord(data.k)} svar`
              : r.name}
        </span>
      </section>
      <section className="kort s4 talkort">
        <span className="etikett">
          {t?.held_on ? `Samtale ${dayText(t.held_on, false)}` : 'Samtale'}
        </span>
        {t ? (
          <>
            <span className="stort">
              {t.counts.manglar} <small>manglar</small>
            </span>
            <span className="under">
              {t.counts.forbetring} forbetringspotensial · {t.counts.ivaretatt} ivaretatt
            </span>
          </>
        ) : (
          <>
            <span className="stort">–</span>
            <span className="under">Ingen fullført samtale enno</span>
          </>
        )}
      </section>
    </>
  );
}

function changeText(c: NonNullable<InsightRound['change']>) {
  const before = numberText(c.before);
  if (before === numberText(c.now)) return `same som i «${c.round}»`;
  return `${c.now < c.before ? 'ned' : 'opp'} frå ${before} i «${c.round}»`;
}

/** Why there are no numbers yet, or why the numbers shown are not of the newest round. */
function pendingText(p: NonNullable<Insight['round_pending']>) {
  return p.open
    ? `«${p.name}» er open. Tala kjem når runden er avslutta og resultatet publisert.`
    : `«${p.name}» er avslutta, men resultatet er ikkje publisert for kunden enno.`;
}

function Rundar({ data, mark }: { data: Insight; mark: Mark }) {
  const r = data.round;
  const k = kWord(data.k);
  const hiddenThemes = r?.themes.filter((t) => t.hidden) ?? [];
  return (
    <section className="kort" aria-labelledby="innsikt-rundar">
      <div className="kort-hovud">
        <h2 id="innsikt-rundar">
          <Icon name="graf" />
          Rundar
        </h2>
        {r && (
          <span className="chip">
            {r.name}
            {r.closed && ` · avslutta ${shortDay(r.closed)}`}
          </span>
        )}
        <p>Samla tal frå publiserte resultat. Grupper under {k} personar blir aldri viste.</p>
      </div>
      <div className="kort-innhald">
        {data.round_pending && <p className="innsikt-merknad">{pendingText(data.round_pending)}</p>}
        {!r ? (
          !data.round_pending && (
            <p className="muted">Kunden har ikkje vore med i ei avslutta runde enno.</p>
          )
        ) : (
          <>
            <h3 className="mellomtittel">Tema</h3>
            {r.themes.length ? (
              <ul className="hp-liste">
                {r.themes
                  .filter((t) => !t.hidden)
                  .map((t) => (
                    <TemaRad
                      key={t.id}
                      label={t.label}
                      zone={t.zone}
                      mean={t.mean}
                      toggle={mark({
                        kind: 'theme',
                        ref: { round: r.id, theme: t.id },
                        source: t.source,
                        title: t.label,
                      })}
                    />
                  ))}
                {/* One line for what privacy keeps back, however many: a wall of hidden rows would
                    push the facts that can be marked off the screen. */}
                {hiddenThemes.length === 1 && (
                  <SkjultRad
                    title={hiddenThemes[0]!.label}
                    reason={`Færre enn ${k} svar på dette temaet`}
                  />
                )}
                {hiddenThemes.length > 1 && (
                  <SkjultRad
                    title={`${hiddenThemes.length} tema`}
                    reason={`Færre enn ${k} svar på kvart av dei`}
                  />
                )}
              </ul>
            ) : (
              <p className="muted">Runden har ingen tema med risikoscore.</p>
            )}
            <h3 className="mellomtittel">Funn frå svara</h3>
            {r.findings.length || r.hidden_groups.length ? (
              <ul className="hp-liste">
                {r.findings.map((f) => (
                  <Rad
                    key={f.id}
                    level={f.level}
                    title={`${f.tal} ${f.text}`}
                    fact={findingFact(f)}
                    toggle={mark({
                      kind: 'finding',
                      ref: { finding: f.id },
                      source: f.source,
                      title: `${f.tal} ${f.text}`,
                    })}
                  />
                ))}
                {r.hidden_groups.map((g) => (
                  <SkjultRad
                    key={g.id}
                    title={`Svar frå gruppa «${g.label}»`}
                    reason={`Færre enn ${k} svar i gruppa`}
                  />
                ))}
              </ul>
            ) : (
              <p className="muted">Ingen funn i dette resultatet.</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** «43 % av svara · funn-regel F12», as the concept writes the line under a finding. A rule whose key
 * is a name in code («routine_hours») is called «funn-regel» alone: its key says nothing on the screen. */
function findingFact(f: InsightFinding) {
  const code = (f.key.split('.').at(-1) ?? f.key).toUpperCase();
  const rule = /^[A-Z]{1,2}\d/.test(code) ? `funn-regel ${code}` : 'funn-regel';
  return f.share === null ? rule : `${Math.round(f.share * 100)} % av svara · ${rule}`;
}

const byLevel = <T extends { level: (typeof NIVA_REKKJE)[number] }>(a: T, b: T) =>
  NIVA_REKKJE.indexOf(a.level) - NIVA_REKKJE.indexOf(b.level);

const LEGEND = [
  ['ivaretatt', 'iv'],
  ['forbetring', 'fb'],
  ['manglar', 'mg'],
  ['ikkje_aktuelt', 'na'],
  ['none', 'ingen'],
] as const;

function Samtalar({ data, mark }: { data: Insight; mark: Mark }) {
  const t = data.interview;
  return (
    <section className="kort" aria-labelledby="innsikt-samtalar">
      <div className="kort-hovud">
        <h2 id="innsikt-samtalar">
          <Icon name="prat" />
          Samtalar
        </h2>
        {t?.held_on && <span className="chip">{dayText(t.held_on)}</span>}
        {t && <p>{talkLine(t)}</p>}
      </div>
      <div className="kort-innhald">
        {!t ? (
          <p className="muted">
            {data.interview_pending
              ? `Samtalen i «${data.interview_pending.name}» er ikkje fullført enno.`
              : 'Ingen fullført samtale med kunden enno.'}
          </p>
        ) : (
          <>
            <Fordeling counts={t.counts} label="Fordeling av vurderingane" />
            <div className="innsikt-forklaring">
              {LEGEND.filter(([r]) => t.counts[r] > 0).map(([r, cls]) => (
                <span key={r}>
                  <i className={`sm-${cls}`} aria-hidden="true" />
                  {r === 'none' ? 'Ikkje vurdert' : RATING[r].word} {t.counts[r]}
                </span>
              ))}
            </div>
            {t.questions.length ? (
              <ul className="hp-liste">
                {[...t.questions].sort(byLevel).map((q) => (
                  <Rad
                    key={q.id}
                    level={q.level}
                    title={q.text}
                    fact={`Vurdering: ${RATING[q.rating].word}`}
                    toggle={mark({
                      kind: 'interview',
                      ref: { interview: t.id, question: q.id },
                      source: q.source,
                      title: q.text,
                    })}
                  />
                ))}
              </ul>
            ) : (
              <p className="muted">Ingen spørsmål i samtalen har ei vurdering.</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function talkLine(t: InsightTalk) {
  const who = listText(t.roles);
  return [who, `guiden «${t.guide}»`, `${t.question_count} spørsmål`].filter(Boolean).join(' · ');
}
