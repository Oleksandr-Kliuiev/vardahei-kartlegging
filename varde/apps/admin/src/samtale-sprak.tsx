// Eitt språk (2.28) in Samtalar, the concept of 10.12 (docs/varde/design/eitt-sprak, `samtale()`): a
// rating is said with the portal's set of words (Ivaretatt → ok, Forbetringspotensial → bor, Manglar →
// kritisk; «Ikkje aktuelt» stays), on a mark with its colour, and a score is the person's choice: points
// «54 av 100» or words «6 av 23 punkt: må følgjast opp». Only the words change, never a rating.
import { LEVEL_CLASS, RATING_LEVEL } from './sprak.js';
import { Merke, useSprak } from './sprak-val.js';
import { type Counts, type Rating } from './samtale-models.js';
import { KRITISK_SOM, lita, ratedOf, ratingWord } from './samtale-tal.js';

/** The person's points or words and the words of the portal for the ratings of a conversation. */
export function useVurdering() {
  const s = useSprak();
  return {
    poeng: s.poeng,
    ordsett: s.ordsett,
    /** «Må følgjast opp», «Ikkje aktuelt», «Ikkje vurdert». */
    word: (r: Rating | null) => ratingWord(r, s.ordsett),
    /** «som må følgjast opp», «som er raud», «som manglar». */
    kritiskSom: KRITISK_SOM[s.ordsett],
  };
}

/** A rating on the scale as a tinted pill with its word, as the groups of the concept's summary. */
export function RatingMerke({ rating }: { rating: 'ivaretatt' | 'forbetring' | 'manglar' }) {
  const v = useVurdering();
  return <Merke cls={LEVEL_CLASS[RATING_LEVEL[rating]]}>{v.word(rating)}</Merke>;
}

/** The score of a conversation (or of many) in the person's choice: «54 av 100», or «6 av 23 punkt: må
 * følgjast opp» with the count in bold. Nothing before anything is rated on the scale. */
export function SamtaleTal({ counts, score }: { counts: Counts; score: number | null }) {
  const v = useVurdering();
  if (v.poeng)
    return score === null ? null : (
      <>
        <b className="tnum">{score}</b> av 100
      </>
    );
  const n = ratedOf(counts);
  if (!n) return null;
  return (
    <>
      <b className="tnum">{counts.manglar}</b> av {n} punkt: {lita(v.word('manglar'))}
    </>
  );
}
