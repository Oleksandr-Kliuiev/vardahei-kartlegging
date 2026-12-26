// What somebody wrote for a report that was ended on another screen (2.41): it was saved nowhere, so it stands here to
// be copied until they put it away. And what another screen wrote in a block that was being written in here (2.43).
interface Tekster {
  lost: readonly string[];
  conflicts?: readonly string[];
  seen: () => void;
}
export function Tapt({ stores }: { stores: readonly Tekster[] }) {
  const lost = stores.flatMap((s) => s.lost);
  const theirs = stores.flatMap((s) => s.conflicts ?? []);
  if (!lost.length && !theirs.length) return null;
  return (
    <div className="kort rapport-tapt" role="alert">
      {lost.length > 0 && (
        <>
          <p>
            <b>Nokon starta ein ny rapport medan du skreiv.</b> Dette vart ikkje lagra. Kopier det
            du vil ta vare på:
          </p>
          {lost.map((text, i) => (
            <blockquote key={i}>{text}</blockquote>
          ))}
        </>
      )}
      {theirs.length > 0 && (
        <>
          <p>
            <b>Nokon andre endra det same som du skreiv i.</b> Din tekst står i rapporten. Der stod:
          </p>
          {theirs.map((text, i) => (
            <blockquote key={i}>{text || '(tomt)'}</blockquote>
          ))}
        </>
      )}
      <button type="button" className="btn sm" onClick={() => stores.forEach((s) => s.seen())}>
        Eg har sett det
      </button>
    </div>
  );
}
