import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {changedSince, lastPassed, needing} from '../../scripts/browser-tests-needed.ts';

test('notes, settings of the online services, the loan address and other tests need no browser', () => {
  assert.deepEqual(needing(['README.md', 'AGENTS.md', 'docs/Solution_Design.md', 'Change Logs/CHANGE_NOTES_X.md', 'infrastructure/README.md', 'infrastructure/app/dev.tfvars',
    'infrastructure/app/main.tf', 'infrastructure/dns/main.tf', 'infrastructure/app/loan-read-origin.tftest.hcl', 'services/lib/loan-address.ts', 'tests/unit/config.test.ts', 'tests/db/api.test.ts', 'scripts/live-database.sh']), []);
});
test('everything else does, what nobody thought of too', () => {
  const files = ['apps/pwa/src/App.tsx', 'apps/pwa/pwa/licences.txt', 'apps/pwa/README.md', 'index.html', 'vite.config.ts', 'package.json', 'package-lock.json', '.nvmrc', 'services/lib/config.ts', 'services/api/server.ts',
    'services/api/loan-profit.ts', 'database/migrations/V7__x.sql', 'database/toolchain.json', 'tests/e2e/app.spec.ts', 'tests/db/connections.ts', 'playwright.config.ts', 'scripts/db-test.sh', 'scripts/publish-hosting.mjs',
    'scripts/browser-tests-needed.ts', 'scripts/browser-test-part.ts', 'tests/e2e/seconds.json', 'tests/e2e/new.spec.ts', '.github/workflows/ci.yml', '.github/actions/database-tools/action.yml', 'Dockerfile', 'infrastructure/app/new.sh', 'something/new.md', 'services/lib/loan-address.ts.tsx'];
  assert.deepEqual(needing(files), files);
  assert.deepEqual(needing(['README.md', 'apps/pwa/src/App.tsx']), ['apps/pwa/src/App.tsx']);
});
test('it counts from the last commit that passed and is part of this one, with both names of a renamed file', context => {
  const folder = mkdtempSync(join(tmpdir(), 'scope-'));
  context.after(() => rmSync(folder, {recursive: true}));
  const git = (...words: string[]) => execFileSync('git', ['-C', folder, '-c', 'user.name=x', '-c', 'user.email=x@example.test', '-c', 'commit.gpgsign=false', ...words], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']});
  const commit = (file: string) => {writeFileSync(join(folder, file), `${file}\n`.repeat(9)); git('add', '-A'); git('commit', '-qm', file); return git('rev-parse', 'HEAD').trim()};
  git('init', '-qb', 'main');
  const first = commit('one.ts');
  git('checkout', '-qb', 'aside');
  const aside = commit('aside.ts');
  git('checkout', '-q', 'main');
  const second = commit('two.ts');
  renameSync(join(folder, 'one.ts'), join(folder, 'one é.md'));
  git('add', '-A'); git('commit', '-qm', 'renamed');
  assert.equal(lastPassed([aside, 'f'.repeat(40), second, first], git), second);
  assert.equal(lastPassed([aside], git), null);
  assert.deepEqual(changedSince(second, git).sort(), ['one é.md', 'one.ts']);
  assert.deepEqual(changedSince(first, git).sort(), ['one é.md', 'one.ts', 'two.ts']);
});
