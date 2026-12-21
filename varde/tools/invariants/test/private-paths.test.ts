import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { REPO_DIR, VARDE_DIR } from './paths.js';

const guard = join(VARDE_DIR, 'tools/secrets/check-index.sh');
const check = (cwd: string) => spawnSync('bash', [guard], { cwd, encoding: 'utf8' });

it('keeps the working index free of personal data paths', () => {
  expect(check(REPO_DIR).status).toBe(0);
});

it('checks even forced additions, using only synthetic index entries', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'private-paths-'));
  try {
    const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });
    git('init', '-q');
    writeFileSync(join(cwd, 'placeholder'), 'synthetic');
    const object = git('hash-object', '-w', 'placeholder').trim();
    const add = (name: string) =>
      git('update-index', '--add', '--cacheinfo', '100644', object, name);
    add('kjelder/LES-MEG.md');
    add('varde/tools/parity/fixtures/runde1.synthetic.js');
    expect(check(cwd).status).toBe(0);
    for (const name of [
      'kartlegging/private/runde1.js',
      'kartlegging/deploy/brukarar.seed.json',
      'kartlegging/data/nested/file',
      'Kjelder/synthetic.xlsx',
    ]) {
      add(name);
      const result = check(cwd);
      expect(result.status).toBe(1);
      expect(result.stderr).not.toContain(name);
      git('update-index', '--force-remove', '--', name);
    }
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
