// What the trail marks in a draft (2.44): what stops publishing, conditions nobody can meet or nobody has finished, a
// leader part without leaders, and what is not written yet in the language shown.
import { useMemo } from 'react';
import { deadConditions } from '../../../packages/schema/src/template/dead-conditions.js';
import type { RespondentText } from '../../../packages/schema/src/template/respondent-texts.js';
import type { TemplateContent } from '../../../packages/schema/src/template/template.js';
import { conditionPlaces, nobodyLeads } from './verkstad-endre.js';
import type { Issue } from './verkstad-felt.js';
import { useHalves } from './verkstad-halve.js';
import { issueNode, missingIn, type FrozenChange, type Lang } from './verkstad-model.js';
import { NODE, nodeOfOwner } from './verkstad-stader.js';

export function useMerknader({
  version,
  content,
  lang,
  readOnly,
  issues,
  empty,
  frozen,
  spelling,
}: {
  version: string;
  content: TemplateContent;
  lang: Lang;
  readOnly: boolean;
  issues: readonly Issue[];
  empty: readonly RespondentText[];
  frozen: readonly FrozenChange[];
  spelling: Readonly<Record<string, unknown>>;
}) {
  // The survey is whole with these, but somebody made a slip.
  const dead = useMemo(() => deadConditions(content), [content]);
  const places = useMemo(() => (readOnly ? [] : conditionPlaces(content)), [content, readOnly]);
  const begun = useHalves(version, places).join();
  const halves = useMemo(() => {
    const nodes = begun ? begun.split(',').map((at) => at.split('/')[0]!) : [];
    return [...new Set(nodes)].map((x) => (x === 'end' ? NODE.end : x));
  }, [begun]);
  const problems = useMemo(() => {
    const m = new Map<string, number>();
    const add = (node: string) => m.set(node, (m.get(node) ?? 0) + 1);
    for (const i of issues) add(issueNode(content, i.path));
    for (const t of empty) add(nodeOfOwner(t.owner));
    for (const f of frozen) if (!f.semantic && !spelling[f.id]) add(f.id);
    for (const d of dead) add(d.owner === 'end' ? NODE.end : d.owner);
    if (nobodyLeads(content)) add(NODE.leader);
    for (const node of halves) add(node);
    return m;
  }, [issues, empty, frozen, spelling, dead, halves, content]);
  const untranslated = useMemo(
    () => new Set(missingIn(content, lang).map((t) => t.node)),
    [content, lang],
  );
  return { dead, halves, problems, untranslated };
}
