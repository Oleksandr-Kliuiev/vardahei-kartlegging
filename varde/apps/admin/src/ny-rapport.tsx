// One report after the other (2.41). A report that was saved or sent and not changed since is finished: what is
// chosen after that belongs in the next one, or changes the one that is out, and only a person knows which. So
// «Funn» asks once, with the usual answer chosen, and the report says it over the builder. Starting a new one ends
// nothing for good: the one before is kept with its texts, and «Angre» takes it up again.
import { useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { innsiktKey } from './innsikt-models.js';
import { longDate } from './overview.js';
import { ErrorMessage } from './queries.js';
import { formerReport, startReport } from './rapport-models.js';
import { Dialog } from './samtale-start.js';
import { useToast } from './shell.js';
import './ny-rapport.css';

/** The report as it was saved or sent, when nothing has changed in it since. */
export interface Settled {
  at: string;
  sent: boolean;
}
export type Choice = 'ny' | 'same';
const when = (s: Settled) =>
  `${s.sent ? 'vart send' : 'vart lagra som PDF'} ${longDate(new Date(s.at))}`;

/** «Ny rapport» or the one that is out, as two answers to one question. */
export function RapportVal({
  settled,
  value,
  onChange,
}: {
  settled: Settled;
  value: Choice;
  onChange: (c: Choice) => void;
}) {
  const id = useId();
  const answers: [Choice, string, string][] = [
    [
      'ny',
      'Start ny rapport',
      'Han startar tom og viser kva som har endra seg. Den førre ligg under «Til kunden».',
    ],
    [
      'same',
      settled.sent ? 'Endre rapporten som er send' : 'Endre rapporten som er lagra',
      'Funna kjem inn i same rapport, som ein ny versjon.',
    ],
  ];
  return (
    <fieldset className="rapport-val">
      <legend>Kunderapporten {when(settled)}. Kvar skal funna stå?</legend>
      {answers.map(([v, word, under]) => (
        <label key={v}>
          <input
            type="radio"
            name={`${id}-rapport`}
            checked={value === v}
            onChange={() => onChange(v)}
          />
          <span>
            <b>{word}</b>
            <small>{under}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/** Asked when a finding is put into a finished report from the list. */
export function RapportSporsmal({
  settled,
  onAnswer,
  onClose,
}: {
  settled: Settled;
  onAnswer: (c: Choice) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState<Choice>('ny');
  return (
    <Dialog
      title="Ny rapport?"
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault();
        onAnswer(value);
      }}
      footer={
        <span className="sm-dlg-knappar">
          <button type="button" className="btn ghost" onClick={onClose}>
            Avbryt
          </button>
          <button className="btn primary">Hald fram</button>
        </span>
      }
    >
      <RapportVal settled={settled} value={value} onChange={setValue} />
    </Dialog>
  );
}

/** Starts the next report of a client and says so, with the way back while it is empty. */
export function useNyRapport(client: string) {
  const queries = useQueryClient();
  const toast = useToast();
  const refresh = () => queries.invalidateQueries({ queryKey: innsiktKey(client) });
  return async (number: number, silent = false) => {
    const made = await startReport(client, number);
    if (silent) return;
    await refresh();
    toast('Ny rapport er starta. Den førre ligg under «Til kunden».', {
      label: 'Angre',
      run: () => {
        void formerReport(client, made.number)
          .then(refresh)
          .catch((e: unknown) => toast(e instanceof Error ? e.message : 'Prøv igjen.'));
      },
    });
  };
}

/** «Start ny rapport» from the report itself: what happens to this one is said before it does. */
export function StartNy({
  client,
  number,
  settled,
  saved,
  before,
}: {
  client: string;
  number: number;
  settled: Settled | null;
  /** Some version of this report was saved. */
  saved: boolean;
  /** What is being written is sent first; false when it could not be. */
  before: () => Promise<boolean>;
}) {
  const start = useNyRapport(client);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      if (!(await before())) throw new Error('Endringane er ikkje lagra. Prøv igjen.');
      await start(number);
      setOpen(false);
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" className="btn sm" onClick={() => setOpen(true)}>
        Start ny rapport
      </button>
      {open && (
        <Dialog
          title="Starte ny rapport?"
          busy={busy}
          onClose={() => setOpen(false)}
          onSubmit={(e) => {
            e.preventDefault();
            void go();
          }}
          footer={
            <span className="sm-dlg-knappar">
              <button
                type="button"
                className="btn ghost"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                Avbryt
              </button>
              <button className="btn primary" disabled={busy}>
                {busy ? 'Startar …' : 'Start ny rapport'}
              </button>
            </span>
          }
        >
          <p>
            Den nye rapporten startar tom. Vel funn til han under «Funn», så viser han òg kva som
            har endra seg sidan førre gong.
          </p>
          <p>
            {settled
              ? `Rapporten som ${when(settled)}, ligg uendra under «Til kunden».`
              : saved
                ? 'Den siste versjonen du lagra, ligg under «Til kunden». Det du har endra etterpå, kjem ikkje med i han.'
                : 'Denne rapporten er aldri lagra som PDF, så kunden har ikkje fått han. Tekstane blir tekne vare på, og kjem fram att om du vel same funn på nytt.'}
          </p>
          <ErrorMessage error={error} />
        </Dialog>
      )}
    </>
  );
}
