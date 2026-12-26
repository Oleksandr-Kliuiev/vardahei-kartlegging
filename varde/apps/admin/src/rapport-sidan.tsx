// The parts of the sheet that only some reports have (2.41, 2.42): the measures by when they are due, what became of
// the report before, the lines a technical review gives, and what comes next. The server composed all of it.
import type { Sheet, Shown } from './rapport-models.js';

const TURN = { betre: 'ark-betre', svakare: 'ark-svakare', likt: 'ark-likt' } as const;

/** What to do, under when: each once, with what it is for. */
export function Tiltak({
  sheet,
  shown,
}: {
  sheet: Sheet;
  shown: ReadonlyMap<string, Shown> | undefined;
}) {
  if (!sheet.tiltak) return null;
  const titles = new Map(
    (sheet.funn ?? []).flatMap((g) => g.blocks.map((b) => [b.item, b.title] as const)),
  );
  const dues = [...new Set(sheet.tiltak.map((t) => t.due))];
  return (
    <div>
      <h3>Prioriterte tiltak</h3>
      <div className="a-tabell-boks">
        <table className="a-tabell a-gjer">
          <colgroup>
            <col />
            <col className="a-kol-omr" />
          </colgroup>
          <thead className="sr-only">
            <tr>
              <th scope="col">Tilrådd oppfølging</th>
              <th scope="col">Område</th>
            </tr>
          </thead>
          {dues.map((due) => (
            <tbody key={due}>
              <tr className="a-gruppe">
                <th scope="rowgroup" colSpan={2}>
                  {due}
                </th>
              </tr>
              {sheet
                .tiltak!.filter((t) => t.due === due)
                .map((t) => (
                  <tr key={t.item}>
                    <td>
                      {shown?.get(t.item)?.action.trim() || t.action}
                      <span>{shown?.get(t.item)?.title.trim() || titles.get(t.item)}</span>
                    </td>
                    <td>{t.area}</td>
                  </tr>
                ))}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}

type Endring = NonNullable<Sheet['endring']>;
type Punkt = Endring['points'][number];
const PARTS: readonly [string, readonly Punkt['became'][]][] = [
  ['Betre eller retta', ['retta', 'betre']],
  ['Står att', ['att']],
  ['Ikkje sikkert', ['uvisst']],
  ['Ikkje målt på nytt', ['ukjent']],
];

/** Nothing to add to the heading it stands under: the point takes the whole row. */
const bare = (p: Punkt) => p.became !== 'retta' && !p.turn && !p.now;

/** What stands to the right of a point: how it is now, and the word when it is more than its group's. */
function No({ p }: { p: Punkt }) {
  const word =
    p.became === 'retta' || p.turn ? (
      <b className={p.turn === 'svakare' ? TURN.svakare : TURN.betre}>{p.word}</b>
    ) : null;
  return (
    <>
      {word}
      {word && p.now && ' · '}
      {p.now}
    </>
  );
}

export function Sidan({ e }: { e: Endring }) {
  const where = [...new Set(e.points.flatMap((p) => (p.where ? [p.where] : [])))];
  const about = [
    where.length ? `Tala for no er frå ${where.map((w) => `«${w}»`).join(' og ')}.` : '',
    e.note ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className="a-sidan">
      <h3>Sidan førre rapport</h3>
      <p>{e.line}</p>
      <div className="a-tabell-boks">
        <table className="a-tabell a-gjer a-no">
          <colgroup>
            <col />
            <col className="a-kol-no" />
          </colgroup>
          <thead className="sr-only">
            <tr>
              <th scope="col">Førre rapport</th>
              <th scope="col">No</th>
            </tr>
          </thead>
          {e.rows.length > 0 && (
            <tbody>
              <tr className="a-gruppe">
                <th scope="rowgroup" colSpan={2}>
                  Målt på nytt
                </th>
              </tr>
              {e.rows.map((r) => (
                <tr key={r.key}>
                  <td>
                    {r.what}
                    <span>
                      {r.before_when}: {r.before}
                    </span>
                  </td>
                  <td>
                    <b className={TURN[r.turn]}>{r.word}</b> · {r.now}
                    <span>{r.now_when}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          )}
          {PARTS.map(([title, states]) => {
            const list = e.points.filter((p) => states.includes(p.became));
            return list.length ? (
              <tbody key={title}>
                <tr className="a-gruppe">
                  <th scope="rowgroup" colSpan={2}>
                    {title} ({list.length})
                  </th>
                </tr>
                {list.map((p, i) => (
                  <tr key={`${i}-${p.title}`}>
                    <td colSpan={bare(p) ? 2 : 1}>{p.title}</td>
                    {!bare(p) && (
                      <td>
                        <No p={p} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            ) : null;
          })}
        </table>
      </div>
      {about && <p className="a-merknad">{about}</p>}
    </div>
  );
}

export const Linjer = ({ list }: { list: readonly string[] }) => (
  <ul className="a-linjer">
    {list.map((l) => (
      <li key={l}>{l}</li>
    ))}
  </ul>
);

export const Vidare = ({ v }: { v: NonNullable<Sheet['vidare']> }) => (
  <div className="a-vidare">
    <h3>Vegen vidare</h3>
    <p>{v.text}</p>
    <p>
      <b>{v.contact.name}</b>
      {`\u00a0· ${v.contact.phone}\u00a0· ${v.contact.email}`}
    </p>
  </div>
);
