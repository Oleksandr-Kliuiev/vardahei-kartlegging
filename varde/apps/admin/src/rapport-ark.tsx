// The A4 sheet of «Rapport» (2.24, the concept's `teiknArk`): what the server composed, drawn as the
// concept draws it. On screen the texts being typed show at once (`shown`); a block in focus is marked.
// The printed sheet (`print`) is the one the export returned: approved items only, no draft marks.
// Eitt språk (2.29): the words and the round's number are the server's, in the portal's setting.
import { useEffect, useRef } from 'react';
import { reduced } from '@varde/ui/motion';
import logo from './logo.png';
import type { Sheet, SheetBlock, Shown } from './rapport-models.js';
import { Linjer, Sidan } from './rapport-sidan.js';

const plain = (t: string) =>
  t
    .trim()
    .replace(/[.\s]+$/, '')
    .toLowerCase();

function Blokk({
  b,
  shown,
  focus,
  said,
}: {
  b: SheetBlock;
  shown: Shown | undefined;
  focus: boolean;
  /** Its line under «Prioriterte tiltak»: a comment that says the same is not said once more. */
  said: string | undefined;
}) {
  const title = shown?.title.trim() || b.title;
  const comment = shown ? shown.comment : (b.comment ?? '');
  const draft = shown ? shown.shown !== 'godkjend' : b.draft;
  const twice = !!said && !draft && plain(comment) === plain(said);
  return (
    <div className={`a-funn${focus ? ' vis' : ''}`} id={`a-${b.item}`}>
      <p className="a-ft">
        <span className={`a-prikk ${b.level}`} aria-hidden="true" />
        <b>{title}</b>
      </p>
      <p className="a-kjelde">{b.source}</p>
      {!twice && (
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
      )}
    </div>
  );
}

export function RapportArk({
  sheet,
  shown,
  intro,
  focus = null,
}: {
  sheet: Sheet;
  /** The introduction as it is being typed. */
  intro?: string;
  shown?: ReadonlyMap<string, Shown>;
  focus?: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // «Når du står i ein kommentar, viser arket same punktet»: the frame scrolls to it when it scrolls.
  useEffect(() => {
    const frame = ref.current?.closest<HTMLElement>('.ark-ramme');
    const target = focus ? document.getElementById(`a-${focus}`) : null;
    if (!frame || !target || frame.scrollHeight <= frame.clientHeight + 4) return;
    const still = reduced();
    frame.scrollTo?.({
      top: Math.max(0, target.offsetTop - 80),
      behavior: still ? 'auto' : 'smooth',
    });
  }, [focus]);
  const line = (item: string) => {
    const action = sheet.tiltak?.find((t) => t.item === item)?.action;
    return action && (shown?.get(item)?.action.trim() || action);
  };
  const block = (b: SheetBlock) => (
    <Blokk
      key={b.item}
      b={b}
      shown={shown?.get(b.item)}
      focus={focus === b.item}
      said={line(b.item)}
    />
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
      {(intro ?? sheet.intro)?.trim() && (
        <p className="a-intro">{(intro ?? sheet.intro)!.trim()}</p>
      )}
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
      {sheet.kontroll && (
        <div>
          <h3>Dette kontrollerte vi</h3>
          <div className="a-tabell-boks">
            <table className="a-tabell a-kontroll">
              <thead>
                <tr>
                  <th scope="col">Område</th>
                  <th scope="col">I orden</th>
                  <th scope="col">Avvik</th>
                  <th scope="col">Ikkje kontrollert</th>
                </tr>
              </thead>
              <tbody>
                {sheet.kontroll.map((k) => (
                  <tr key={k.area}>
                    <td>{k.area}</td>
                    <td data-kolonne="I orden">{k.ok}</td>
                    <td data-kolonne="Avvik">{k.avvik}</td>
                    <td data-kolonne="Ikkje kontrollert">{k.ukjent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {sheet.endring && <Sidan e={sheet.endring} />}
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
      {(sheet.bra || sheet.orden) && (
        <div>
          <h3>Dette fungerer bra</h3>
          {sheet.bra?.map(block)}
          {sheet.orden && <Linjer list={sheet.orden} />}
        </div>
      )}
      {sheet.uvisst && (
        <div>
          <h3>Ikkje kontrollert og opne spørsmål</h3>
          <Linjer list={sheet.uvisst} />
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
