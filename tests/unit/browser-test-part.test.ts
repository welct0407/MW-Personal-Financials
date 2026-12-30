import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {promisify} from 'node:util';
import {measure, measured, part, specs, split} from '../../scripts/browser-test-part.ts';

type Suite = {suites?: Suite[]; specs?: {id: string; tags: string[]; title: string; tests: {projectName: string}[]}[]};
type Found = {id: string; title: string; tags: string[]; project: string};
/** What Playwright itself would run. Nothing is started, so the database need not be there. */
async function listed(...words: string[]): Promise<Found[]> {
  const {stdout} = await promisify(execFile)(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '--list', '--reporter=json', ...words], {maxBuffer: 2 ** 27, env: {...process.env, PLAYWRIGHT_WEBKIT: '1',
    DB_HOST: '127.0.0.1', DB_PORT: '1', DB_NAME: 'personal_financials_test', DB_USER: 'x', DB_PASSWORD: 'x', DB_MIGRATOR_USER: 'x', DB_MIGRATOR_PASSWORD: 'x', DB_OWNER_ROLE: 'x'}});
  const walk = ({suites = [], specs = []}: Suite): Found[] => [...specs.flatMap(({id, title, tags, tests}) => tests.map(({projectName}) => ({id, title, tags, project: projectName}))), ...suites.flatMap(walk)];
  return walk(JSON.parse(stdout));
}
const ids = (found: Found[]) => found.map(({id, project}) => `${project} ${id}`).sort();
const everything = await listed(), of = (project: string) => everything.filter(one => one.project === project);

test('the machines of GitHub’s check together run every test of every project, and none twice', async () => {
  const machines = [...readFileSync('.github/workflows/ci.yml', 'utf8').matchAll(/\{ project: ([\w-]+), part: (\d\/\d), browser: (\w+) \}/g)].map(([, project, which, browser]) => ({project, which, browser}));
  const found = await Promise.all(machines.map(({project, which}) => listed(`--project=${project}`, ...part(project, which))));
  assert.ok(found.every(tests => tests.length));
  assert.deepEqual(ids(found.flat()), ids(everything));
  assert.equal(new Set(ids(everything)).size, everything.length);
  assert.ok(machines.every(({project, browser}) => project.endsWith(browser) || project.startsWith(`tablet-${browser}`)));
});
test('without a tag a test runs on every screen, and there are only two tags', () => {
  const computer = of('desktop-chromium'), has = (project: string) => new Set(of(project).map(({title, id}) => `${title} ${id.split('-')[0]}`)), key = ({title, id}: Found) => `${title} ${id.split('-')[0]}`;
  for (const {title, tags} of everything) assert.ok(tags.length < 2 && tags.every(tag => ['desktop', 'desktop-iphone'].includes(tag.replace('@', ''))), `${title}: ${tags}`);
  assert.deepEqual([...has('mobile-webkit')].sort(), computer.filter(({tags}) => !tags.some(tag => /desktop$/.test(tag))).map(key).sort());
  for (const ipad of ['tablet-webkit-portrait', 'tablet-webkit-landscape']) assert.deepEqual([...has(ipad)].sort(), computer.filter(({tags}) => !tags.length).map(key).sort());
});
test('the longest file goes first to the part with the least, and one that was never measured counts as a middling one', () => {
  assert.deepEqual(split(['a', 'b', 'c', 'd', 'new'], {a: 100, b: 60, c: 30, d: 10}, 2), [{files: ['a', 'c'], seconds: 130}, {files: ['b', 'new', 'd'], seconds: 130}]);
  assert.deepEqual(split(['b', 'a'], {}, 3).map(({files}) => files), [['a'], ['b'], []]);
});
test('a part that is not there is an error, not all tests', () => {
  for (const which of ['3/2', '0/2', '1', '', '1/x']) assert.throws(() => part('mobile-webkit', which), /no part/);
  for (const seconds of Object.values(measured())) assert.ok(Object.keys(seconds).every(file => specs().includes(file)), 'seconds.json has a file that is gone');
});
test('the seconds are read from the log of a job', () => {
  const at = '2026-12-30T04:43:23.1234567Z ', log = [`${at}  ✓   1 [mobile-webkit] › app.spec.ts:34:1 › it is (kept) (1.5s)`, `${at}  ✓  2 [mobile-webkit] › tests/e2e/app.spec.ts:9:3 › with › a tag @desktop-iphone (1.1m)`,
    `${at}  ✘  3 [mobile-webkit] › app.spec.ts:40:1 › fails (9.0s)`, `${at}  -  4 [mobile-webkit] › view.spec.ts:1:1 › left out`, `${at}  ✓  5 [desktop-chromium] › shell.spec.ts:8:1 › short (120ms)`].join('\n');
  assert.deepEqual(measure(log), {'desktop-chromium': {'shell.spec.ts': 1}, 'mobile-webkit': {'app.spec.ts': 68}});
});
