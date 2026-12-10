// The A4 sheet of «Rapport» (2.24, the concept's `teiknArk`): what the server composed, drawn as the
// concept draws it. On screen the texts being typed show at once (`shown`); a block in focus is marked.
// The printed sheet (`print`) is the one the export returned: approved items only, no draft marks.
// Eitt språk (2.29): the words and the round's number are the server's, in the portal's setting.
import { useEffect, useRef } from 'react';
import logo from './logo.png';
import type { Sheet, SheetBlock, Shown } from './rapport-models.js';

function Blokk({ b, shown, focus }: { b: SheetBlock; shown: Shown | undefined; focus: boolean }) {
  const title = shown?.title.trim() || b.title;
  const comment = shown ? shown.comment : (b.comment ?? '');
  const draft = shown ? shown.shown !== 'godkjend' : b.draft;
  return (
    <div className={`a-funn${focus ? ' vis' : ''}`} id={`a-${b.item}`}>
      <p className="a-ft">
        <span className={`a-prikk ${b.level}`} aria-hidden="true" />
        <b>{title}</b>
      </p>
      <p className="a-kjelde">{b.source}</p>
      <p className="a-kom">
        {!comment.trim() ? (
          <span className="a-mangel">Kommentar manglar</span>
        ) : (
          <>
            {draft && <span className="a-utkast">Utkast</span>}
            {comment}
          </>
        )}
      </p>
    </div>
  );
}

export function RapportArk({
  sheet,
  shown,
  focus = null,
}: {
  sheet: Sheet;
  shown?: ReadonlyMap<string, Shown>;
  focus?: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // «Når du står i ein kommentar, viser arket same punktet»: the frame scrolls to it when it scrolls.
  useEffect(() => {
    const frame = ref.current?.closest<HTMLElement>('.ark-ramme');
    const target = focus ? document.getElementById(`a-${focus}`) : null;
    if (!frame || !target || frame.scrollHeight <= frame.clientHeight + 4) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    frame.scrollTo?.({
      top: Math.max(0, target.offsetTop - 80),
      behavior: still ? 'auto' : 'smooth',
    });
  }, [focus]);
  const block = (b: SheetBlock) => (
    <Blokk key={b.item} b={b} shown={shown?.get(b.item)} focus={focus === b.item} />
  );
  return (
    <div className="kr-ark" ref={ref}>
      <div className="ark-hovud">
        <img src={logo} alt="Vardahei IT" width={100} height={20} />
      </div>
      <div>
        <h2>{sheet.title}</h2>
        <p className="a-meta">{sheet.meta}</p>
      </div>
      {sheet.samandrag !== null && (
        <div>
          <h3>Samandrag</h3>
          <p>{sheet.samandrag}</p>
        </div>
      )}
      {sheet.tal && (
        <div className="a-boksar">
          {/* A round without a zone (no scored questions) or without a released count has no tile:
              a tile that only says «–» tells the client nothing. */}
          {sheet.tal.zone !== null && (
            <div className="a-boks">
              <span>{sheet.tal.zone_label}</span>
              <b>{sheet.tal.zone_word}</b>
              {sheet.tal.zone_note && <span>{sheet.tal.zone_note}</span>}
            </div>
          )}
          {sheet.tal.respondents !== null && (
            <div className="a-boks">
              <span>Svar frå tilsette</span>
              <b>{sheet.tal.respondents}</b>
            </div>
          )}
          <div className="a-boks">
            <span>Punkt å følgje opp</span>
            <b>{sheet.tal.follow}</b>
          </div>
        </div>
      )}
      {sheet.tiltak && (
        <div>
          <h3>Prioriterte tiltak</h3>
          <div className="a-tabell-boks">
            <table className="a-tabell">
              <thead>
                <tr>
                  <th scope="col">Når</th>
                  <th scope="col">Område</th>
                  <th scope="col">Tilrådd oppfølging</th>
                </tr>
              </thead>
              <tbody>
                {sheet.tiltak.map((t) => (
                  <tr key={t.item}>
                    <td>{t.due}</td>
                    <td>{t.area}</td>
                    <td>{shown?.get(t.item)?.action.trim() || t.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {sheet.funn && (
        <div>
          <h3>Funn og kommentarar</h3>
          {sheet.funn.map((g) => (
            <section key={g.area} className="a-omr" aria-label={g.title}>
              <h4>{g.title}</h4>
              {g.blocks.map(block)}
            </section>
          ))}
        </div>
      )}
      {sheet.bra && (
        <div>
          <h3>Dette fungerer bra</h3>
          {sheet.bra.map(block)}
        </div>
      )}
      {sheet.grunnlag !== null && (
        <div>
          <h3>Grunnlaget for rapporten</h3>
          <p>{sheet.grunnlag}</p>
        </div>
      )}
      <div className="a-fot">
        <span>{sheet.footer[0]}</span>
        <span>{sheet.footer[1]}</span>
      </div>
    </div>
  );
}
