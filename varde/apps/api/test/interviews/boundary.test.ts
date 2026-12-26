// 2.20: conversations stay out of the survey data paths (aggregates, snapshots, the client CSV, the
// assistant, Atlas). Only the interviews module reads their tables; retention reaches them through it.
// 2.21: the overview, its CSV and the referat read them in the same module (interview-report.service).
// 2.22b: the actions of the catalogue chosen in a conversation (`interview_action`) are one of them, also
// through the relations from the catalogue and from seminars (`in_interviews`, `interview_actions`).
// 2.24: the boundary «samtale → client report» (decision of 08.12): the report's draft of a marked question
// gets its rating, «Konklusjon og tiltak» and the chosen catalogue actions through interview-draft.ts only.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..', '..', 'src');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sources(join(dir, e.name))
      : e.name.endsWith('.ts')
        ? [join(dir, e.name)]
        : [],
  );
}
const files = sources(SRC).map((f) => ({ path: relative(SRC, f), text: readFileSync(f, 'utf8') }));

/** A Prisma call on a conversation table (`db.interview.findMany`, `db['interviewAnswer']`), the
 * relation from a client, a round, an action or a seminar (`include: { interviews: true }`), or SQL
 * naming one. */
const TABLES = new RegExp(
  [
    /\.(?:interview|interviewAnswer|interviewRound|interviewAction)\s*\.\s*(?:find|create|update|upsert|delete|count|aggregate|groupBy)/
      .source,
    /\[\s*['"`](?:interview|interviewAnswer|interviewRound|interviewAction)['"`]\s*\]/.source,
    /\b(?:interviews|in_interviews|interview_actions)\s*:\s*(?:true|\{)/.source,
    /\binterview_(?:answer|round|action)\b/.source,
    /\b(?:FROM|JOIN|INTO|UPDATE)\s+"?interview"?\b/.source,
  ].join('|'),
  'i',
);

describe('conversations stay in their own module (2.20)', () => {
  it('only the interviews module touches the conversation tables', () => {
    expect(
      files
        .filter((f) => TABLES.test(f.text))
        .map((f) => f.path)
        .sort(),
    ).toEqual([
      'modules/interviews/interview-actions.ts',
      // 2.24: what a report draft may use of one marked question (rating, «Konklusjon og tiltak», the
      // chosen catalogue actions); never the answer, the notes or the people.
      'modules/interviews/interview-draft.ts',
      // 2.32: that a conversation took place, and when, for «Opplegg»: the client, the day and the state,
      // never who sat there or what was said (the test below holds it to that).
      'modules/interviews/interview-facts.ts',
      // 2.23: what «Innsikt» on the client page shows of a conversation; the insight module asks it.
      'modules/interviews/interview-insight.ts',
      'modules/interviews/interview-move.ts',
      // 23.12: the client and the round of a conversation, for a line of the journal; nothing of the people in it.
      'modules/interviews/interview-names.ts',
      'modules/interviews/interview-report.service.ts',
      'modules/interviews/interview-retention.ts',
      'modules/interviews/interviews.service.ts',
      // 10.11: the name of a round and the end of a tour; the same module, the same tables.
      'modules/interviews/rounds-admin.service.ts',
    ]);
  });

  it('outside it, only the app module, retention (forget, ledger, handover) the check before deleting a client, a deleted seminar (reopening its actions), «Innsikt» (2.23) and «Opplegg» (2.32) import it', () => {
    expect(
      files
        .filter((f) => !f.path.startsWith('modules/interviews/'))
        .filter((f) => /from '[./]+(?:modules\/)?interviews\//.test(f.text))
        .map((f) => f.path)
        .sort(),
    ).toEqual([
      // 23.12: the journal says whose conversation it was, through the module's own names.
      'admin/audit-names.ts',
      'admin/clients.service.ts',
      'app.module.ts',
      // 2.23: «Innsikt» takes the latest finished conversation and one rated question through the
      // module's export (interview-insight.ts), never the conversation tables.
      'modules/insight/insight-view.ts',
      'modules/insight/insight.module.ts',
      'modules/insight/insight.service.ts',
      // 2.24: the report reads a marked question and its draft material through the module's exports
      // (interview-insight.ts, interview-draft.ts), never the conversation tables.
      'modules/insight/report-draft.ts',
      'modules/insight/report-sources.ts',
      // 2.32: when the last conversation was held (interview-facts.ts), to say when the next one is due.
      'modules/plans/activities.service.ts',
      'modules/retention/forget.service.ts',
      'modules/retention/handover.ts',
      'modules/retention/ledger.ts',
      // A deleted seminar reopens the actions of conversations taken up in it (acceptance of 2.22b).
      'modules/seminars/seminars.service.ts',
    ]);
  });
});

it('«Opplegg» learns of a conversation its day and its state, nothing else (2.32)', () => {
  const facts = files.find((f) => f.path === 'modules/interviews/interview-facts.ts')!.text;
  const code = facts.replace(/^\s*(?:\/\/|\*|\/\*\*).*$/gm, '');
  expect([...code.matchAll(/select: \{([^}]*)\}/g)].map((m) => m[1]!.trim())).toEqual([
    'client_id: true, held_on: true, done_at: true, status: true',
  ]);
  const plans = files.find((f) => f.path === 'modules/plans/activities.service.ts')!.text;
  expect([...plans.matchAll(/from '[./]+interviews\/([^']+)'/g)].map((m) => m[1])).toEqual([
    'interview-facts.js',
  ]);
});

it('the journal learns whose conversation it was, and nothing of the people in it (23.12)', () => {
  const text = files.find((f) => f.path === 'modules/interviews/interview-names.ts')!.text;
  const code = text.replace(/^\s*(?:\/\/|\*|\/\*\*).*$/gm, '');
  expect(code).not.toMatch(/\binclude\s*:/);
  expect([...code.matchAll(/(\w+): (?:true|\{ select)/g)].map((m) => m[1])).toEqual([
    'id',
    'client',
    'name',
    'round',
    'name',
    'id',
    'name',
  ]);
});

describe('the boundary «samtale → client report» (2.24)', () => {
  const draft = files.find((f) => f.path === 'modules/interviews/interview-draft.ts')!.text;
  const code = draft.replace(/^\s*(?:\/\/|\*|\/\*\*).*$/gm, '');

  it('the draft reader selects the rating, «Konklusjon og tiltak» and the catalogue actions, nothing else of a conversation', () => {
    // A `select` everywhere (never `include`), so a new column is never read by default.
    expect(code).not.toMatch(/\binclude\s*:/);
    for (const field of ['answer', 'note', 'interviewees', 'interviewers', 'summary', 'agreed'])
      expect(code, field).not.toMatch(new RegExp(`\\b${field}\\s*:`));
    expect(code).toMatch(/rating: true/);
    expect(code).toMatch(/action: true/);
  });

  it('the report never names a conversation field that is not its rating or conclusion', () => {
    const report = files.filter(
      (f) => f.path.startsWith('modules/insight/report') && f.path.endsWith('.ts'),
    );
    expect(report.length).toBeGreaterThan(5);
    for (const f of report) {
      const body = f.text.replace(/^\s*(?:\/\/|\*|\/\*\*).*$/gm, '');
      for (const field of ['interviewees', 'interviewers', 'summary', 'agreed', 'roles'])
        expect(body, `${f.path}: ${field}`).not.toMatch(new RegExp(`\\b${field}\\b`));
    }
  });
});
