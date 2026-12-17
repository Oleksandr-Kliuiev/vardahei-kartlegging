// «Innsikt» on the client page (2.23, Kundeinnsikt): the numbers of the latest closed round the client
// got its result from, and the latest finished conversation, as facts the admin marks as «Høgdepunkt».
// Everything comes from GET /insight; a hidden group or theme arrives without numbers and stays so.
// Eitt språk (2.28): the portal's words for levels, zones and ratings, «Moglegheit» for an opportunity,
// and points (higher is better) or the share of answers with high risk, as the person chose.
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { follow } from './nav.js';
import { Icon } from './icons.js';
import { mutate } from './api.js';
import { rapportStore } from './rapport-lagring.js';
import { listText } from './norsk.js';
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
import { scoreOf } from './samtale-models.js';
import { type FindingMark, markClass, markWord, poeng, RATING_LEVEL, riskText } from './sprak.js';
import { Merke, NivaMerke, useSprak } from './sprak-val.js';
import { useToast } from './shell.js';
import './dashboard.css';
import './samtale.css';
import './innsikt.css';
import { Korleis } from './widgets.js';

type Mark = (m: Markable) => Toggle;
type Sprak = ReturnType<typeof useSprak>;
const keyOf = (kind: string, source: string) => `${kind}|${source}`;
const day = (s: string | null | undefined) =>
  s ? s.slice(0, 10).split('-').reverse().join('.') : null;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function KundeInnsikt({ client }: { client: string }) {
  const insight = useInsight(client);
  const sprak = useSprak();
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
    if (!next && !(await rapportStore(client).flush())) {
      toast('Lagre endringane i kunderapporten først.');
      return;
    }
    if (!next && (current?.has_comment || current?.edits) && !sure) {
      setAsking(current);
      return;
    }
    setGoing((g) => new Map(g).set(key, next));
    try {
      if (next && m) await markHighlight(client, m);
      else if (!next && current)
        await unmarkHighlight(client, current.id, sure ? current.edits?.version : undefined);
      await queries.invalidateQueries({ queryKey: innsiktKey(client) });
    } catch (error) {
      void queries.invalidateQueries({ queryKey: innsiktKey(client) });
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
    <div className={`flate innsikt ordsett-${sprak.ordsett}`}>
      <Fliser data={data} s={sprak} />
      <div className="s8 innsikt-kol">
        <Rundar data={data} mark={mark} s={sprak} />
        <Samtalar data={data} mark={mark} s={sprak} />
        <section className="kort" aria-labelledby="innsikt-dok">
          <div className="kort-hovud">
            <h2 id="innsikt-dok">
              <Icon name="mappe" />
              Dokument ({data.documents ?? 0})
            </h2>
            <a
              className="btn sm"
              href={`/admin/clients/${client}/dokument`}
              onClick={(e) => follow(e, e.currentTarget.pathname)}
            >
              Opne rapportbanken
            </a>
          </div>
        </section>
      </div>
      <div className="s4 innsikt-side">
        <Valt
          highlights={data.highlights}
          sources={{
            runde: [data.round?.name, day(data.round?.closed)].filter(Boolean).join(' · '),
            samtale: [data.interview?.round, day(data.interview?.held_on)]
              .filter(Boolean)
              .join(' · '),
            dok: '',
          }}
          shown={shown}
          opportunities={
            new Set(
              (data.round?.findings ?? [])
                .filter((f) => f.severity === 'opportunity')
                .map((f) => keyOf('finding', f.source)),
            )
          }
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
              {asking.edits?.included && (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() =>
                    void (async () => {
                      const item = asking.edits?.item;
                      if (!item) return;
                      setAsking(null);
                      try {
                        await mutate(`/api/admin/clients/${client}/report/items/${item}`, 'PUT', {
                          field: 'included',
                          value: false,
                          expect: true,
                        });
                        await queries.invalidateQueries({ queryKey: innsiktKey(client) });
                        toast('Punktet er teke ut. Du kan ta det med att i kunderapporten.');
                      } catch {
                        toast('Kunne ikkje endre rapporten. Prøv igjen.');
                      }
                    })()
                  }
                >
                  Ta ut av rapporten
                </button>
              )}
              <button className="btn fare">Slett for godt</button>
            </span>
          }
        >
          <p className="muted">
            «{asking.title ?? 'Høgdepunktet'}» har {asking.edits?.fields ?? 'ein kommentar'}. Du kan
            halde punktet utanfor rapporten og ta vare på teksten. Slettar du det, blir alle
            endringane borte.
          </p>
        </Dialog>
      )}
    </div>
  );
}

/** The three tiles: the zone and its change, the answers, and the latest conversation. */
function Fliser({ data, s }: { data: Insight; s: Sprak }) {
  const r = data.round,
    t = data.interview;
  const zone = r?.zone.zone ?? null;
  return (
    <>
      <section className="kort s4 talkort">
        <span className="etikett">
          {s.ordsett === 'farge' ? 'Sone i siste runde' : 'Samla vurdering i siste runde'}
        </span>
        {r && zone !== null ? (
          <>
            <span className="stort innsikt-sone">
              <span className={`prikk ${s.soneKlasse(zone)}`} aria-hidden="true" />
              {s.sone(zone)}
            </span>
            <span className="under">{roundLine(r, s)}</span>
          </>
        ) : (
          <>
            <span className="stort">–</span>
            <span className="under">
              {r ? 'Runden har inga samla vurdering' : 'Ingen avslutta runde enno'}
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
          <SamtaleTal counts={t.counts} s={s} />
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

/** «54 av 100 poeng · opp frå 43 i «Vår 2026»», or without points «37 % av svara har høg risiko ·
 * betre enn i «Vår 2026»». Points: higher is better, so the mean going down is points going up. */
function roundLine(r: InsightRound, s: Sprak) {
  const c = r.change;
  const same = c !== null && poeng(c.before) === poeng(c.now);
  if (s.poeng) {
    const now = r.zone.mean === null ? '–' : `${poeng(r.zone.mean)} av 100 poeng`;
    if (!c) return now;
    const before = poeng(c.before);
    return same
      ? `${now} · same som i «${c.round}»`
      : `${now} · ${poeng(c.now) > before ? 'opp' : 'ned'} frå ${before} i «${c.round}»`;
  }
  const now = riskText(r.zone.critical);
  if (!c) return now;
  return `${now} · ${same ? 'same som' : c.now < c.before ? 'betre enn' : 'verre enn'} i «${c.round}»`;
}

/** The latest conversation: points, or how many of the rated points the most urgent word has, and the
 * counts of the other words of the set (as «Samtalar» on «Oversikt»). */
function SamtaleTal({ counts: c, s }: { counts: InsightTalk['counts']; s: Sprak }) {
  const rated = c.ivaretatt + c.forbetring + c.manglar;
  const score = scoreOf(c);
  const word = (level: 'kritisk' | 'bor' | 'ok') => lower(s.ord(level));
  return s.poeng ? (
    <>
      <span className="stort">
        {score ?? '–'} {score !== null && <small>av 100</small>}
      </span>
      <span className="under">
        {c.manglar} {word('kritisk')} · {c.forbetring} {word('bor')} · {c.ivaretatt} {word('ok')}
      </span>
    </>
  ) : (
    <>
      <span className="stort">
        {c.manglar}{' '}
        <small>
          av {rated} punkt: {word('kritisk')}
        </small>
      </span>
      <span className="under">
        {c.forbetring} {word('bor')} · {c.ivaretatt} {word('ok')}
      </span>
    </>
  );
}

/** Why there are no numbers yet, or why the numbers shown are not of the newest round. */
function pendingText(p: NonNullable<Insight['round_pending']>) {
  return p.open
    ? `«${p.name}» er open. Tala kjem når runden er avslutta og resultatet publisert.`
    : `«${p.name}» er avslutta, men resultatet er ikkje publisert for kunden enno.`;
}

/** What the numbers of a round mean, in the mode the person chose (the concept's `forklaring`). */
const forklaring = (s: Sprak) =>
  s.poeng
    ? 'Høgare er betre: 100 poeng betyr at alt er i orden.'
    : 'Ordet seier kvar kunden står, andelen seier kor mykje som har høg risiko.';

function Rundar({ data, mark, s }: { data: Insight; mark: Mark; s: Sprak }) {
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
        <p>
          Samla tal frå publiserte resultat. Grupper under {k} personar blir aldri viste.
          {r && ` ${forklaring(s)}`} <Korleis del="tal" />
        </p>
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
                      critical={t.critical}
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
                    merke={<FunnMerkeAv finding={f} s={s} />}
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

/** A finding's mark: its level in the portal's words, or «Moglegheit» for an opportunity. The level the
 * server gives is already the level («kritisk», «bor»), so the mark is made here, not from raw grades. */
function FunnMerkeAv({ finding: f, s }: { finding: InsightFinding; s: Sprak }) {
  const m: FindingMark = f.severity === 'opportunity' ? 'mog' : f.level;
  return <Merke cls={markClass(m)}>{markWord(m, s.ordsett)}</Merke>;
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

/** A part of the bar in words: a rating in the portal's words; «Ikkje aktuelt» and unrated as they are. */
function partWord(part: (typeof LEGEND)[number][0], s: Sprak) {
  if (part === 'none') return 'Ikkje vurdert';
  if (part === 'ikkje_aktuelt') return 'Ikkje aktuelt';
  return s.ord(RATING_LEVEL[part]);
}

function Samtalar({ data, mark, s }: { data: Insight; mark: Mark; s: Sprak }) {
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
                  {partWord(r, s)} {t.counts[r]}
                </span>
              ))}
            </div>
            {t.questions.length ? (
              <ul className="hp-liste">
                {/* The mark is the rating in the portal's words: no second line repeats it. */}
                {[...t.questions].sort(byLevel).map((q) => (
                  <Rad
                    key={q.id}
                    merke={<NivaMerke level={RATING_LEVEL[q.rating]} />}
                    title={q.text}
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
