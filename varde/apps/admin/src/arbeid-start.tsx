// A survey that is due for one or several clients (2.35): one round, filled in from what was planned. The name,
// who is with, the survey and the deadline can all be changed here; everything else in the round wizard.
import { useState } from 'react';
import { mutate } from './api.js';
import { Sagt, useKept, Val, type WorkOf } from './arbeid-delar.js';
import { type Version, versionText } from './models.js';
import { follow, goTo } from './nav.js';
import { daysTo, todayValue } from './overview.js';
import { every, startRound, useComing } from './opplegg-models.js';
import { Panel } from './panel.js';
import { ErrorMessage, useVersions } from './queries.js';
import { kortDag } from './norsk.js';
import { plural } from './tiltak-models.js';

/** Three weeks to answer, as the rounds until now have had. */
const WEEKS = 3;
const inWeeks = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n * 7);
  return todayValue(d);
};
/** The newest version of each survey, or of the one that is asked for first. */
export function newest(versions: readonly Version[], key: string | undefined) {
  const seen = new Set<string>();
  return [...versions]
    .sort(
      (a, b) =>
        Number(b.template.key === key) - Number(a.template.key === key) ||
        (b.version_no ?? 0) - (a.version_no ?? 0),
    )
    .filter((v) => !seen.has(v.template.key) && !!seen.add(v.template.key));
}

export function StartPanel({ job, said, finish, onClose, kept }: WorkOf<'start'>) {
  const coming = useComing();
  const versions = useVersions();
  const due = (coming.data ?? []).filter((a) => job.activities.includes(a.id));
  const [first] = due;
  const name = useKept(kept, `start:${job.activities.join()}`);
  const [out, setOut] = useState<ReadonlySet<string>>(new Set());
  const [version, setVersion] = useState<string | null>(null);
  const [deadline, setDeadline] = useState(() => inWeeks(WEEKS));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Error | null>(null);
  const clients = [...new Map(due.map((a) => [a.client.id, a.client])).values()];
  const chosen = clients.filter((c) => !out.has(c.id));
  const wizard =
    first &&
    startRound(
      first,
      clients.map((c) => c.id),
    );
  const suggested = wizard ? new URLSearchParams(wizard.split('?')[1]).get('namn')! : '';
  const title = name.value ?? suggested;
  const all = newest(versions.data ?? [], first?.template?.key);
  // Only the survey that was planned is filled in. One that is not published, or a plan that names none, leaves
  // it open: somebody has to say which.
  const planned = first?.template && all[0]?.template.key === first.template.key ? all[0].id : '';
  const survey = version ?? planned;
  const late = !deadline || (daysTo(deadline) ?? 0) < 0;
  const wrong = !title.trim()
    ? 'Skriv eit namn på runden.'
    : !chosen.length
      ? 'Vel minst éin kunde.'
      : !survey
        ? 'Vel skjemaet.'
        : late
          ? 'Vel ein frist i dag eller seinare.'
          : null;
  const [asked, setAsked] = useState(false);
  async function start() {
    if (wrong) return setAsked(true);
    setBusy(true);
    setFailed(null);
    try {
      const made = await mutate<{ id: string }>('/api/admin/rounds/launch', 'POST', {
        name: title.trim(),
        template_version_id: survey,
        open: true,
        clients: chosen.map((c) => ({ client_id: c.id, deadline })),
      });
      await finish({
        text: `«${title.trim()}» er open hos ${plural(chosen.length, 'kunde', 'kundar')}.`,
        on: {
          label: 'Hent invitasjonane',
          run: () => goTo(`/admin/rounds/${made.id}/kundar`),
        },
      });
      name.drop();
    } catch (e) {
      setFailed(e as Error);
      setBusy(false);
    }
  }
  return (
    <Panel
      title={first ? `Start ${first.title.toLowerCase()}` : 'Start runde'}
      busy={busy}
      still={!!said}
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="btn primary"
            disabled={busy || !first || !versions.data}
            onClick={() => void start()}
          >
            {busy ? 'Opnar …' : 'Opne for svar'}
          </button>
          {asked && wrong ? (
            <p role="alert">{wrong}</p>
          ) : (
            <small className="under">Invitasjonane hentar du etterpå.</small>
          )}
          <ErrorMessage error={failed} />
        </>
      }
    >
      <Sagt said={said} />
      <ErrorMessage error={coming.error ?? versions.error} />
      {coming.data && !first && <p>Dette er ikkje planlagt lenger.</p>}
      {first && (
        <>
          <p>
            {clients.length > 1
              ? `Tid for undersøking hos ${clients.length} kundar.`
              : `${first.client.name} · planlagd ${kortDag(first.next)}.`}{' '}
            {every(first.every_months)}. Alt er fylt ut frå opplegget, og kan endrast.
          </p>
          <label className="arb-felt">
            <span>Namn på runden</span>
            <input
              className="input"
              type="text"
              maxLength={200}
              value={title}
              onChange={(e) => name.set(e.target.value)}
            />
          </label>
          {clients.length > 1 && (
            <fieldset className="arb-gruppe">
              <legend>Kundar</legend>
              {clients.map((c) => (
                <Val
                  key={c.id}
                  type="checkbox"
                  name={`arb-kunde-${c.id}`}
                  checked={!out.has(c.id)}
                  onChange={(on) => {
                    const next = new Set(out);
                    if (on) next.delete(c.id);
                    else next.add(c.id);
                    setOut(next);
                  }}
                >
                  {c.name}
                </Val>
              ))}
            </fieldset>
          )}
          <label className="arb-felt">
            <span>Skjema</span>
            <select
              className="input"
              value={survey}
              onChange={(e) => setVersion(e.target.value)}
              disabled={!versions.data}
            >
              {!survey && <option value="">Vel skjema</option>}
              {all.map((v) => (
                <option key={v.id} value={v.id}>
                  {versionText(v, all)}
                </option>
              ))}
            </select>
          </label>
          {first.template && versions.data && !planned && (
            <p className="under">Skjemaet som var planlagt, er ikkje publisert enno.</p>
          )}
          <label className="arb-felt">
            <span>Frist for svar</span>
            <input
              className="input"
              type="date"
              min={todayValue()}
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </label>
          {wizard && (
            <a className="lenkje" href={wizard} onClick={(e) => follow(e, wizard)}>
              Eigen frist per kunde, eller opprett utan å opne
            </a>
          )}
        </>
      )}
    </Panel>
  );
}
