// «Funn og tiltak» (2.5; in «Skjema og lister» since 2.36): the rules behind the findings in the dashboard, and the
// measures under them. Choose the questionnaire and the part,
// then a rule; edit it beside a live preview and save it as a new version.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { mayLeave } from './nav.js';
import { api } from './api.js';
import { Bibliotek } from './bibliotek.js';
import { RuleEditor } from './funn-editor.js';
import { Tiltakskatalog } from './funn-tiltak.js';
import {
  type Channel,
  type Family,
  type PreviewScope,
  type RuleSummary,
  familyOf,
  plain,
  summary,
} from './funn-models.js';
import { Finn } from './rom-element.js';
import { flatNorsk } from './norsk.js';
import { ErrorMessage } from './queries.js';
import { Korleis, Seg } from './widgets.js';
import './funn.css';

const FAMILIES = [
  ['tryggleik', 'Tryggleik'],
  ['ki', 'KI'],
] as const;
const CHANNELS = [
  ['aggregate', 'Felles del'],
  ['leader', 'Leiar'],
] as const;

export function FindingsPage() {
  // «Regelen har ein nyare versjon» in the dashboard links here with ?rule=<key>.
  const asked = useRef(new URLSearchParams(window.location.search).get('rule'));
  const [family, setFamily] = useState<Family>(
    asked.current ? familyOf(asked.current) : 'tryggleik',
  );
  const [channel, setChannel] = useState<Channel>('aggregate');
  const [find, setFind] = useState('');
  const [selected, setSelected] = useState<string | null>(asked.current);
  const [scopes, setScopes] = useState<Partial<Record<Family, PreviewScope>>>({});
  const onScope = useCallback(
    (scope: PreviewScope) => setScopes((all) => ({ ...all, [family]: scope })),
    [family],
  );
  const [jump, setJump] = useState(0);
  const list = useQuery({
    queryKey: ['findings', 'rules', family, channel],
    queryFn: () =>
      api<RuleSummary[]>(`/api/admin/finding-rules?family=${family}&channel=${channel}`),
  });
  const rules = Array.isArray(list.data) ? list.data : [];
  useEffect(() => {
    if (!list.data || (selected && rules.some((r) => r.key === selected))) return;
    // A linked rule of the leader channel is not in the first list: look there once.
    if (selected && selected === asked.current && channel === 'aggregate') {
      setChannel('leader');
      return;
    }
    asked.current = null;
    setSelected(rules[0]?.key ?? null);
  }, [list.data]);
  // Filtering leaves unsaved edits in place. Only choosing another rule can change the editor.
  const term = flatNorsk(find.trim());
  const visible = term
    ? rules.filter((s) =>
        [s.key, ...s.questions.map((q) => q.id), plain(s.rule.text.nn), summary(s.rule)].some(
          (value) => flatNorsk(value).includes(term),
        ),
      )
    : rules;
  const editing = rules.find((r) => r.key === selected);
  const ruleName = (rule: RuleSummary) => rule.questions.map((q) => q.id).join(' × ') || rule.key;
  function choose(key: string) {
    if (key !== selected && !mayLeave('regel')) return;
    setSelected(key);
    // Tapping the highlighted row again should also reach the form on a phone.
    if (window.matchMedia?.('(max-width: 860px)').matches) setJump((n) => n + 1);
  }
  return (
    <Bibliotek current="/admin/surveys/funn">
      <p className="under bib-ingress">
        Reglane bak funna under «Resultat» i kvar runde. Ei endring blir lagra som ein ny versjon,
        og du ser med ein gong kva ho gjer med tala i ein runde.
      </p>
      <div className="funn-filter">
        <Seg
          label="Skjema"
          value={family}
          options={FAMILIES}
          onChange={(v) => {
            if (v !== family && mayLeave('regel')) {
              asked.current = null;
              setFind('');
              setFamily(v);
              setJump(0);
              setSelected(null);
            }
          }}
        />
        <Seg
          label="Del"
          value={channel}
          options={CHANNELS}
          onChange={(v) => {
            if (v !== channel && mayLeave('regel')) {
              asked.current = null;
              setFind('');
              setChannel(v);
              setJump(0);
              setSelected(null);
            }
          }}
        />
        <button
          className="btn sm"
          type="button"
          onClick={() => {
            const target = document.getElementById('tiltakskatalog');
            target?.focus({ preventScroll: true });
            target?.scrollIntoView?.({ block: 'start' });
          }}
        >
          Tiltakskatalog
        </button>
        <Korleis del="funn" />
      </div>
      <ErrorMessage error={list.error} />
      <div className="funn-flate">
        <section className="kort funn-liste" aria-labelledby="reglar-tittel">
          <div className="kort-hovud">
            <h2 id="reglar-tittel">Reglar</h2>
            <span className="muted">
              {list.data
                ? term
                  ? `${visible.length} av ${rules.length}`
                  : `${rules.length} i alt`
                : 'Hentar …'}
            </span>
          </div>
          <Finn>
            <input
              type="search"
              className="input"
              aria-label="Finn regel"
              placeholder="Finn regel"
              value={find}
              onChange={(e) => setFind(e.target.value)}
            />
          </Finn>
          {term && !visible.length && (
            <p className="tom" role="status">
              Ingen reglar passar.
            </p>
          )}
          <ul className="regel-liste">
            {visible.map((s) => (
              <li key={s.key}>
                <button
                  type="button"
                  className="regel-rad"
                  aria-current={s.key === selected ? 'true' : undefined}
                  onClick={() => choose(s.key)}
                >
                  <span className="regel-topp">
                    <span className="kjeldebrikke">
                      {s.questions.map((q) => q.id).join(' × ') || s.key}
                    </span>
                    <span className={s.versions > 1 ? 'chip accent' : 'chip'}>v{s.version}</span>
                  </span>
                  <span className="regel-tekst">{plain(s.rule.text.nn)}</span>
                  <span className="regel-meta">{summary(s.rule)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <div className="funn-arbeid">
          {term && editing && !visible.includes(editing) && (
            <div className="kort funn-sokvarsel">
              <span role="status">Du redigerer {ruleName(editing)}. Regelen er utanfor søket.</span>
              {visible.length === 1 && (
                <button className="btn sm" type="button" onClick={() => choose(visible[0]!.key)}>
                  Opne {ruleName(visible[0]!)}
                </button>
              )}
              <button className="btn sm" type="button" onClick={() => setFind('')}>
                Vis alle reglane
              </button>
            </div>
          )}
          {selected ? (
            <RuleEditor
              key={selected}
              ruleKey={selected}
              jump={jump}
              scope={scopes[family] ?? { round: '', client: 'alle' }}
              onScope={onScope}
            />
          ) : (
            <section className="kort funn-redigering">
              <p className="tom">{list.data ? 'Vel ein regel i lista.' : 'Hentar reglane …'}</p>
            </section>
          )}
        </div>
      </div>
      <Tiltakskatalog />
    </Bibliotek>
  );
}
