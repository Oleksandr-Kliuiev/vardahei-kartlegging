import { useFormDraft } from './form-draft.js';
import { useState, type FormEvent } from 'react';
import { mutate } from './api.js';
import { Kundeval } from './kundeval.js';
import { versionText, type Client, type Version } from './models.js';
import { daysTo, todayValue } from './overview.js';
import { ErrorMessage, useAction } from './queries.js';
import { SendOut } from './round-client.js';

/**
 * The round wizard (1d), the one way to start a round (2.17): with clients it creates and may open
 * them in one step; without clients it makes a round that is not opened, to fill client by client.
 * With `seminar` (3.8) it starts the survey after that seminar: the seminar's clients are chosen,
 * and the new round becomes its «Etter» in the same step.
 */
export function LaunchForm({
  clients,
  versions,
  seminar,
  version,
  preset,
  onLaunched,
  onCreated,
}: {
  clients: Client[];
  versions: Version[];
  seminar?: { id: string; topic: string };
  /** The published version to start from («Start ein runde med v3» in the workshop). */
  version?: string | undefined;
  /** The clients and the name from what was planned for them («Opplegg», 2.32); all can be changed. */
  preset?: { clients: string[]; name: string } | undefined;
  onLaunched?: () => void;
  /** The round page takes over (its «Utsending» has the invitations); without it they show here. */
  onCreated?: (id: string, open: boolean) => void;
}) {
  const [launched, setLaunched] = useState<{ id: string; name: string; deadline: string }[]>([]);
  const action = useAction();
  const deadlines: Record<string, { deadline: string }> = {};
  const draft = useFormDraft(
    // Filled in from «Opplegg», it is no draft of its own: one begun for another round stays where it is.
    seminar || preset ? null : 'round',
    {
      selected: seminar ? clients.map((c) => c.id) : (preset?.clients ?? []),
      each: deadlines,
      common: '',
      open: false,
      name: seminar ? `Etter seminaret: ${seminar.topic}`.slice(0, 200) : (preset?.name ?? ''),
      version: version ?? '',
    },
    action.isPending,
    // «Start ein runde med v3» decides the survey. A draft begun for another one keeps its clients and
    // dates, not the name, which said what that round was about.
    (v) =>
      !version || v.version === version ? v : { ...v, version, name: v.version ? '' : v.name },
  );
  const { selected, each, common, open, name } = draft.value;
  const setEach = draft.field('each'),
    setSelected = draft.field('selected'),
    setCommon = draft.field('common'),
    setOpen = draft.field('open');
  const missingClient = selected.some((id) => !clients.some((c) => c.id === id));
  const empty = !seminar && selected.length === 0;
  const detail = (id: string) => each[id] ?? { deadline: common };
  const forAll = (value: string) => {
    // Dates that only repeat the old common one, and emptied ones, follow the new one.
    setEach((was) =>
      Object.fromEntries(
        Object.entries(was).filter(([, d]) => d.deadline !== '' && d.deadline !== common),
      ),
    );
    setCommon(value);
  };
  const commonPast = (daysTo(common || null) ?? 0) < 0;
  const set = (id: string, part: Partial<{ deadline: string }>) =>
    setEach((was) => ({ ...was, [id]: { ...detail(id), ...part } }));
  /** Picked, but still without a deadline — the round cannot start before they have one. */
  const missing = selected.filter((id) => detail(id).deadline === '');
  /** A deadline that has passed: said at the field itself, before the round is made. */
  const past = (id: string) => (daysTo(detail(id).deadline || null) ?? 0) < 0;
  const late = selected.filter(past);
  const [reset, setReset] = useState(0);
  const focusId = late[0] ?? missing[0];
  /** Said at the client's own field only where the date is its own; the common one says it once. */
  const ownPast = (id: string) => past(id) && each[id] !== undefined;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (missingClient) return;
    const form = new FormData(event.currentTarget);
    action.mutate(async () => {
      if (empty) {
        const round = await mutate<{ id: string }>('/api/admin/rounds', 'POST', {
          name: form.get('name'),
          template_version_id: form.get('version'),
        });
        draft.finish();
        onCreated?.(round.id, false);
        return;
      }
      const result = await mutate<{ id: string; round_client_ids: string[]; status: string }>(
        '/api/admin/rounds/launch',
        'POST',
        {
          name: form.get('name'),
          template_version_id: form.get('version'),
          open: form.has('open'),
          clients: selected.map((id) => ({
            client_id: id,
            deadline: detail(id).deadline,
          })),
          ...(seminar ? { seminar: seminar.id } : {}),
        },
      );
      draft.finish();
      onLaunched?.();
      if (onCreated) {
        onCreated(result.id, result.status === 'open');
        return;
      }
      setLaunched(
        result.status === 'open'
          ? result.round_client_ids.map((id, i) => ({
              id,
              name: clients.find((c) => c.id === selected[i])?.name ?? '',
              deadline: detail(selected[i]!).deadline,
            }))
          : [],
      );
    });
  }
  return (
    <section className="del start-runde">
      <h2>{seminar ? 'Undersøking etter seminaret' : 'Start ein runde'}</h2>
      {seminar && (
        <p className="under">
          Undersøkinga går til kundane på seminaret, med eiga lenkje for kvar kunde, og blir kopla
          til seminaret som «Etter». Vel same skjema som undersøkinga før, så kan svara
          samanliknast.
        </p>
      )}
      {draft.notice}
      {missingClient && (
        <p role="alert">
          Ein vald kunde er ikkje tilgjengeleg.{' '}
          <button
            type="button"
            className="linkbtn"
            onClick={() => setSelected(selected.filter((id) => clients.some((c) => c.id === id)))}
          >
            Fjern frå utvalet
          </button>
        </p>
      )}
      <form className="editor-form" onSubmit={submit}>
        <label>
          Namn på den nye runden{' '}
          <input
            required
            name="name"
            onChange={(e) => draft.field('name')(e.target.value)}
            maxLength={200}
            value={name}
          />
        </label>
        <label>
          Versjon for den nye runden{' '}
          <select
            name="version"
            onChange={(e) => draft.field('version')(e.target.value)}
            required
            value={draft.value.version}
          >
            <option value="">Vel publisert versjon</option>
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                {versionText(v, versions)}
              </option>
            ))}
          </select>
        </label>
        <div className="start-steg">
          <label>
            Frist for alle kundane{' '}
            <input
              type="date"
              name="common-deadline"
              min={todayValue()}
              value={common}
              aria-invalid={commonPast || undefined}
              aria-describedby="frist-alle-hjelp"
              onChange={(e) => forAll(e.target.value)}
            />
          </label>
          {commonPast ? (
            <small className="felt-feil" id="frist-alle-hjelp" role="alert">
              Fristen har gått ut. Vel i dag eller seinare.
            </small>
          ) : (
            <small className="felt-hjelp" id="frist-alle-hjelp">
              Gjeld alle kundane du vel under. Ein kunde kan få si eiga frist der.
            </small>
          )}
        </div>
        <Kundeval
          key={reset}
          clients={clients}
          chosen={selected}
          onChange={setSelected}
          legend={seminar ? 'Kundar på seminaret' : 'Kundar i runden'}
          extra={(c) => (
            <label>
              Frist for {c.name}
              <input
                type="date"
                required
                min={todayValue()}
                id={`frist-kunde-${c.id}`}
                value={detail(c.id).deadline}
                aria-invalid={past(c.id) || undefined}
                aria-describedby={ownPast(c.id) ? `frist-feil-${c.id}` : undefined}
                onChange={(e) => set(c.id, { deadline: e.target.value })}
              />
              {ownPast(c.id) && (
                <small className="felt-feil" id={`frist-feil-${c.id}`} role="alert">
                  Fristen har gått ut. Vel i dag eller seinare.
                </small>
              )}
            </label>
          )}
        />
        {missing.length > 0 && (
          <p className="forklaring" role="status">
            {missing.length === 1
              ? 'Ein vald kunde manglar'
              : `${missing.length} valde kundar manglar`}{' '}
            frist:{' '}
            {missing
              .slice(0, 3)
              .map((id) => clients.find((c) => c.id === id)?.name)
              .join(', ')}
            {missing.length > 3 ? ' og fleire' : ''}.
          </p>
        )}
        {focusId && (
          <p role="alert">
            {late.length > 0 &&
              `${late.length} av dei valde kundane har ein frist som har gått ut. `}
            <button
              type="button"
              className="linkbtn"
              onClick={() => {
                setReset((x) => x + 1);
                window.requestAnimationFrame(() =>
                  document.getElementById(`frist-kunde-${focusId}`)?.focus(),
                );
              }}
            >
              Vis kunden
            </button>
          </p>
        )}
        {!empty && (
          <label>
            <input
              type="checkbox"
              name="open"
              checked={open}
              onChange={(e) => setOpen(e.target.checked)}
            />
            Opne med ein gong
          </label>
        )}
        {!empty && (
          <p className="under">
            {selected.length} {selected.length === 1 ? 'kunde' : 'kundar'} · Eigen frist for{' '}
            {selected.filter((id) => detail(id).deadline !== common).length} ·{' '}
            {open ? 'Opnar med ein gong' : 'Blir oppretta som utkast'}
          </p>
        )}
        <button
          disabled={
            missingClient ||
            action.isPending ||
            (!!seminar && !selected.length) ||
            missing.length > 0 ||
            late.length > 0
          }
        >
          {seminar
            ? 'Start undersøkinga'
            : empty
              ? 'Opprett runden utan kundar'
              : open
                ? 'Start runden'
                : 'Opprett runden'}
        </button>
        {!empty && !open && (
          <p className="forklaring">
            {seminar ? 'Undersøkinga' : 'Runden'} blir oppretta, men ikkje opna: ingen kan svare før
            du opnar kundane under «Utsending».
          </p>
        )}
        {empty && (
          <p className="forklaring">
            Utan kundar blir runden oppretta, men ikkje opna. Legg til kundane ein for ein, med eiga
            frist, på sida til runden.
          </p>
        )}
        {seminar && !selected.length && (
          <p className="forklaring">Vel minst éin kunde for å starte.</p>
        )}
        <ErrorMessage error={action.error} />
      </form>
      {launched.length > 0 && (
        <div>
          <h3>Invitasjonar til den nye runden</h3>
          {launched.map(({ id, name, deadline }) => (
            <article key={id}>
              <h3>{name}</h3>
              <SendOut id={id} deadline={deadline} />
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
