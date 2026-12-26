// The head of the page of a round (2.36, the portal concept of 23.12), the same for the two kinds: a survey sent out
// and conversations held. The way back, the name with its pencil, what the round is and how it stands, what is done
// with all of it, and behind «…» what is done now and then.
import { type FormEvent, type ReactNode, useState } from 'react';
import { mutate } from './api.js';
import { Icon } from './icons.js';
import { Meny } from './meny.js';
import { follow, useDraftGuard } from './nav.js';
import { ErrorMessage, useAction } from './queries.js';
import { useToast } from './shell.js';

interface Props {
  round: { id: string; name: string };
  facts: readonly (string | false | null | undefined)[];
  /** Where the round lies in the API; its name is saved below it. */
  url: string;
  /** Who reads the name. */
  hint: string;
  onSaved?: () => void;
  chips?: ReactNode;
  /** The buttons, and what stands in «…». */
  children?: ReactNode;
  more?: ((close: () => void) => ReactNode) | undefined;
}
export const RUNDAR = '/admin/rounds';
export function TilRundar({
  to = RUNDAR,
  children = 'Rundar',
}: {
  to?: string;
  children?: ReactNode;
}) {
  return (
    <a className="rom-tilbake" href={to} onClick={(e) => follow(e, to)}>
      <Icon name="tilbake" small />
      {children}
    </a>
  );
}
/** A round that is on its way, or that is not there. */
export function UtanRunde({ error, gone }: { error: Error | null; gone: boolean }) {
  return (
    <div className="rom-topp">
      <TilRundar />
      <ErrorMessage error={error} />
      <p role="status">{gone ? 'Runden finst ikkje.' : 'Hentar runden …'}</p>
    </div>
  );
}

export function RundeTopp({ chips, children, more, ...name }: Props) {
  return (
    <div className="rom-topp">
      <TilRundar />
      <div className="sidetittel">
        <RundeNamn {...name} />
        <div className="runde-handlingar">
          {chips}
          {children}
          {more && <Meny label="Meir om runden">{more}</Meny>}
        </div>
      </div>
    </div>
  );
}

/**
 * The round's name with a pencil beside it (01.12): five rounds of one survey were all called
 * «Tilsettundersøkelse» and could not be told apart. The client reads the name in the report, so the
 * form says so; the version, the links and the answers stay as they are.
 */
function RundeNamn({
  round,
  facts,
  url,
  hint,
  onSaved,
}: Pick<Props, 'round' | 'facts' | 'url' | 'hint' | 'onSaved'>) {
  const action = useAction();
  const toast = useToast();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(round.name);
  useDraftGuard(naming && name.trim() !== round.name);
  const id = `runde-namn-${round.id}`;
  const close = () => {
    setNaming(false);
    action.reset();
  };
  if (!naming)
    return (
      <div>
        <div className="runde-namn">
          <h1>{round.name}</h1>
          <button
            type="button"
            className="ikonknapp"
            aria-label={`Endre namn på ${round.name}`}
            title="Endre namn"
            onClick={() => {
              setName(round.name);
              setNaming(true);
            }}
          >
            <Icon name="blyant" small />
          </button>
        </div>
        <p>{facts.filter(Boolean).join(' · ')}</p>
      </div>
    );
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next = name.trim();
    action.mutate(() => mutate(`${url}/name`, 'PUT', { name: next }), {
      onSuccess: () => {
        onSaved?.();
        toast(`Runden heiter no «${next}».`);
        close();
      },
    });
  };
  return (
    <form
      className="runde-namnskjema"
      aria-label={`Endre namn på ${round.name}`}
      noValidate
      onSubmit={save}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !action.isPending) {
          e.preventDefault();
          close();
        }
      }}
    >
      <label htmlFor={id}>Namn på runden</label>
      <input
        id={id}
        className="input"
        value={name}
        readOnly={action.isPending}
        maxLength={200}
        autoFocus
        aria-describedby={`${id}-hint`}
        onChange={(e) => setName(e.target.value)}
      />
      <p id={`${id}-hint`}>{hint}</p>
      <ErrorMessage error={action.error} />
      <div className="runde-namn-knappar">
        <button
          type="submit"
          className="btn sm primary"
          disabled={action.isPending || !name.trim() || name.trim() === round.name}
        >
          Lagre namnet
        </button>
        <button type="button" className="btn sm" disabled={action.isPending} onClick={close}>
          Avbryt
        </button>
      </div>
    </form>
  );
}
