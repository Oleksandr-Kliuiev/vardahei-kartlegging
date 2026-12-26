// What somebody wrote for a report that was ended on another screen (2.41): it was saved nowhere, so it stands here to
// be copied until they put it away.
import type { RapportLagring } from './rapport-lagring.js';

export function Tapt({ store }: { store: RapportLagring }) {
  if (!store.lost.length) return null;
  return (
    <div className="kort rapport-tapt" role="alert">
      <p>
        <b>Nokon starta ein ny rapport medan du skreiv.</b> Dette vart ikkje lagra. Kopier det du
        vil ta vare på:
      </p>
      {store.lost.map((text, i) => (
        <blockquote key={i}>{text}</blockquote>
      ))}
      <button type="button" className="btn sm" onClick={() => store.seen()}>
        Eg har sett det
      </button>
    </div>
  );
}
