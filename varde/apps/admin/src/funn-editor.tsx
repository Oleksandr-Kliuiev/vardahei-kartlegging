// Editor of one FindingRule (2.5): texts, thresholds and answers on the left, the live preview with
// «Lagre som versjon N+1» beside it, the versions below. Saving never changes a version: it adds one.
import { klokke } from './norsk.js';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ease, reduced, stagger } from '@varde/ui/motion';
import { api, ApiError, mutate } from './api.js';
import { Answers, Limits, TextPair } from './funn-fields.js';
import { Kundetekst } from './funn-kundetekst.js';
import {
  FIELD_NAMES,
  problems,
  type PreviewScope,
  type Rule,
  type RuleDetail,
  example,
  summary,
} from './funn-models.js';
import { FindingPreview } from './funn-preview.js';
import { mayLeave, useDraftGuard } from './nav.js';
import { longDate } from './overview.js';
import { ErrorMessage } from './queries.js';
import { useToast } from './shell.js';
import { Seg } from './widgets.js';

const sorted = (r: Rule) => JSON.stringify({ ...r, options: [...r.options].sort() });
const time = (iso: string) => {
  const d = new Date(iso);
  return `${longDate(d)}, kl. ${klokke(d)}`;
};

export function RuleEditor({
  ruleKey,
  jump,
  scope,
  onScope,
}: {
  ruleKey: string;
  jump: number;
  scope: PreviewScope;
  onScope: (scope: PreviewScope) => void;
}) {
  const detail = useQuery({
    queryKey: ['findings', 'rule', ruleKey],
    queryFn: () => api<RuleDetail>(`/api/admin/finding-rules/${encodeURIComponent(ruleKey)}`),
  });
  const data = detail.data;
  useLayoutEffect(() => {
    if (!jump || !data?.rule || !window.matchMedia?.('(max-width: 860px)').matches) return;
    const heading = document.getElementById('funn-tittel');
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ behavior: reduced() ? 'instant' : 'smooth', block: 'start' });
  }, [jump, data?.key]);
  if (!data?.rule)
    return (
      <section className="kort funn-redigering" id="funn-redigering">
        <div className="kort-innhald">
          <ErrorMessage error={detail.error} />
          {!detail.error && <p className="muted">Hentar regelen …</p>}
        </div>
      </section>
    );
  return <EditorForm key={data.key} detail={data} scope={scope} onScope={onScope} />;
}

function EditorForm({
  detail,
  scope,
  onScope,
}: {
  detail: RuleDetail;
  scope: PreviewScope;
  onScope: (scope: PreviewScope) => void;
}) {
  const client = useQueryClient(),
    toast = useToast();
  // The saved base and the editable copy can advance independently during a slow save.
  const [rule, setRule] = useState<Rule>(detail.rule);
  const [draft, setDraft] = useState<Rule>(detail.rule);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<Error | null>(null);
  const fields = useRef<HTMLDivElement>(null);
  const latest = detail.rule;
  const dirty = sorted(draft) !== sorted(rule);
  const issues = problems(draft, detail);
  const set = (change: Partial<Rule>) => setDraft((d) => ({ ...d, ...change }));
  useDraftGuard(dirty || busy, false, 'regel');
  useEffect(() => {
    if (busy || dirty || latest.version <= rule.version) return;
    setRule(latest);
    setDraft(latest);
    setError(null);
  }, [latest, rule.version, dirty, busy]);

  async function takeLatest() {
    if (busy || !mayLeave('regel')) return;
    setBusy(true);
    try {
      const fresh = await client.fetchQuery({
        queryKey: ['findings', 'rule', rule.key],
        queryFn: () => api<RuleDetail>(`/api/admin/finding-rules/${encodeURIComponent(rule.key)}`),
        staleTime: 0,
      });
      setRule(fresh.rule);
      setDraft((current) =>
        current === draft ? fresh.rule : { ...current, version: fresh.rule.version },
      );
      setError(null);
      void client.invalidateQueries({ queryKey: ['findings', 'rules'] });
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Kunne ikkje hente regelen.'));
    } finally {
      setBusy(false);
    }
  }
  // A newly chosen rule enters field by field; with reduced motion it is simply there.
  useLayoutEffect(() => {
    if (!fields.current || reduced()) return;
    void stagger(
      fields.current.children,
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 380, step: 35, max: 6, easing: ease.inn, fill: 'backwards' },
    );
  }, []);
  async function save() {
    setBusy(true);
    setError(null);
    try {
      const body: Partial<Rule> = { ...draft };
      delete body.version;
      const saved = await mutate<{ version: number }>(
        `/api/admin/finding-rules/${encodeURIComponent(rule.key)}/versions`,
        'POST',
        { base_version: rule.version, rule: body },
      );
      const acknowledged = { ...draft, version: saved.version };
      setRule(acknowledged);
      setDraft((current) =>
        current === draft ? acknowledged : { ...current, version: saved.version },
      );
      toast(`Lagra som versjon ${saved.version}.`);
      // Only the rule and the list: the preview reads again once, under the new version.
      void client.invalidateQueries({ queryKey: ['findings', 'rules'] });
      await client.invalidateQueries({ queryKey: ['findings', 'rule', rule.key] });
      void client.invalidateQueries({ queryKey: ['responses'] });
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Kunne ikkje lagre.'));
    } finally {
      setBusy(false);
    }
  }
  const ids = detail.questions.map((q) => q.id).join(' × ');
  const about = detail.questions.find((q) => q.id === (rule.question ?? q.id))?.label ?? '';
  return (
    <>
      <section className="kort funn-redigering" id="funn-redigering" aria-labelledby="funn-tittel">
        <div className="kort-hovud">
          <h2 id="funn-tittel" tabIndex={-1}>
            <span className="kjeldebrikke">{ids || rule.key}</span> {about}
          </h2>
          <span className="merkelappar">
            <span className="chip">Versjon {rule.version}</span>
            {dirty && <span className="chip warn">Ikkje lagra</span>}
          </span>
        </div>
        <div className="kort-innhald felt-grid" ref={fields}>
          <TextPair
            legend="Funnet"
            hint={`Døme med oppdikta tal: «${example(draft)}».${detail.placeholders.length ? ` Plasshaldarar: ${detail.placeholders.map((p) => `{${p}}`).join(', ')}.` : ''}`}
            value={draft.text}
            onChange={(text) => set({ text })}
          />
          <TextPair
            legend="Kva vi gjer"
            hint="Til oss. Står som «Forslag» under funnet i resultatet, og aldri i ein rapport til kunden."
            value={draft.action_text}
            onChange={(action_text) => set({ action_text })}
          />
          <Limits draft={draft} set={set} />
          <Answers detail={detail} draft={draft} set={set} />
          <div className="field">
            <span>Type funn</span>
            <Seg
              label="Type funn"
              value={draft.severity}
              options={[
                ['risk', 'Risiko'],
                ['opportunity', 'Moglegheit'],
              ]}
              onChange={(severity) => set({ severity })}
            />
          </div>
        </div>
      </section>
      <FindingPreview detail={detail} draft={draft} dirty={dirty} scope={scope} onScope={onScope}>
        <div className="lagring">
          {dirty &&
            issues.map((p) => (
              <p role="alert" key={p}>
                {p}
              </p>
            ))}
          <ErrorMessage error={error} />
          {latest.version > rule.version && (
            <p role="status">
              Nokon har lagra versjon {latest.version} medan du skreiv. Endringane dine er ikkje
              lagra.
            </p>
          )}
          {((error instanceof ApiError && error.status === 409) ||
            latest.version > rule.version) && (
            <button
              type="button"
              className="linkbtn"
              disabled={busy}
              onClick={() => void takeLatest()}
            >
              Hent nyaste versjon
            </button>
          )}
          <div className="handlingar">
            <span id="lagre-regel">Du redigerer {ids || rule.key}</span>
            <button
              type="button"
              aria-describedby="lagre-regel"
              className="btn primary"
              disabled={!dirty || issues.length > 0 || busy}
              onClick={() => void save()}
            >
              Lagre som versjon {rule.version + 1}
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={!dirty || busy}
              onClick={() => setDraft(rule)}
            >
              Forkast endringane
            </button>
          </div>
          <p className="forklaring">
            Opne rundar får den nye versjonen med ein gong. Avslutta rundar held fram med funna dei
            fekk då dei vart avslutta.
          </p>
        </div>
      </FindingPreview>
      {rule.channel === 'aggregate' && detail.client && <Kundetekst detail={detail} />}
      <section className="kort funn-historikk" aria-labelledby="versjonar-tittel">
        <div className="kort-hovud">
          <h2 id="versjonar-tittel">Versjonar</h2>
          <span className="muted">{detail.versions.length} i alt</span>
        </div>
        <ol className="versjonar kort-innhald">
          {detail.versions.map((v) => (
            <li key={v.version} aria-current={v.version === rule.version ? 'true' : undefined}>
              <span className="versjon-nr">v{v.version}</span>
              <span className="versjon-tekst">
                <b>{time(v.created_at)}</b>
                <small>
                  {v.version === 1 && !v.changed.length
                    ? 'Første versjon'
                    : `Endra: ${v.changed.map((f) => FIELD_NAMES[f] ?? f).join(', ')}`}
                  {' · '}
                  {summary(v.rule)}
                </small>
              </span>
              {v.version !== rule.version && (
                <button
                  type="button"
                  className="linkbtn"
                  disabled={busy}
                  onClick={() => {
                    if (mayLeave('regel')) setDraft({ ...v.rule, version: rule.version });
                  }}
                >
                  Hent inn i redigeringa
                </button>
              )}
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
