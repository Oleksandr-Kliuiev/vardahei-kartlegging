// IMPROVEMENT-PLAN 1.1: in production the application may only add to its journals. A developer's own database has one
// superuser, where a change of a row would pass every other test and fail on the server: so not in the source either.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const SRC = join(__dirname, '..', '..', 'src');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : [],
  );
const JOURNALS = 'auditLog|deletionRequest|deletionTombstone|participantTombstone';
const TABLES = 'audit_log|deletion_request|deletion_tombstone|participant_tombstone';
const CHANGES = new RegExp(
  `\\b(${JOURNALS})\\s*\\.\\s*(update|updateMany|updateManyAndReturn|upsert|delete|deleteMany)\\b|` +
    `\\b(UPDATE|DELETE\\s+FROM|TRUNCATE(\\s+TABLE)?)\\s+"?(public"?\\."?)?(${TABLES})\\b`,
  'i',
);

it('sees a change when there is one', () => {
  for (const line of [
    'await tx.auditLog.update({',
    'tx.auditLog\n  .deleteMany({})',
    'tx.deletionRequest.upsert({',
    '`DELETE FROM audit_log WHERE',
    '`update "deletion_tombstone" set',
  ])
    expect(CHANGES.test(line), line).toBe(true);
  for (const line of [
    'tx.auditLog.create({',
    '`SELECT audit_log_prune()',
    'tx.auditLog.findMany({',
  ])
    expect(CHANGES.test(line), line).toBe(false);
});

it('no source file changes or deletes a row of a journal', () => {
  expect(files(SRC).filter((f) => CHANGES.test(readFileSync(f, 'utf8')))).toEqual([]);
});
