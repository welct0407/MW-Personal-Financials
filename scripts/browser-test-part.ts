/* Splits the browser tests of one project of playwright.config.ts over several machines (.github/workflows/ci.yml, job "e2e").

     node scripts/browser-test-part.ts mobile-webkit 1/2       the files of that part, for `playwright test`
     node scripts/browser-test-part.ts --measure <log files>   writes tests/e2e/seconds.json anew, from the logs of all parts of a project

   A file stays whole, because its tests run one after another. The longest file goes first, each to the part that has the
   least so far. The seconds only decide how even the parts are: a file without any counts as a middling one, and is run. */
import {readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const FOLDER = 'tests/e2e', SECONDS = `${FOLDER}/seconds.json`;
type Seconds = Record<string, number>;
export const specs = () => readdirSync(FOLDER, {recursive: true, encoding: 'utf8'}).filter(file => /\.(spec|test)\.[cm]?[jt]sx?$/.test(file)).sort();
export const measured = () => JSON.parse(readFileSync(SECONDS, 'utf8')) as Record<string, Seconds>;

export function split(files: string[], seconds: Seconds, of: number): {files: string[]; seconds: number}[] {
  const known = files.flatMap(file => seconds[file] ?? []).sort((a, b) => a - b), middling = known[known.length >> 1] ?? 1;
  const parts = Array.from({length: of}, () => ({files: [] as string[], seconds: 0})), all = files.map(file => ({file, takes: seconds[file] ?? middling}));
  for (const {file, takes} of all.sort((a, b) => b.takes - a.takes || (a.file < b.file ? -1 : 1))) {
    const least = parts.reduce((least, part) => part.seconds < least.seconds ? part : least);
    least.files.push(file);
    least.seconds += takes;
  }
  return parts;
}
/** One part as Playwright takes it: patterns for the whole path, so that `view` is not `overview` too. */
export function part(project: string, which: string): string[] {
  const [, number, of] = /^([1-9])\/([1-9])$/.exec(which) ?? [], files = Number(number) <= Number(of) ? split(specs(), measured()[project] ?? {}, Number(of))[Number(number) - 1].files : [];
  // Without a file Playwright would run all of them, and nobody would notice.
  if (!files.length) throw new Error(`There is no part ${which} of ${project}.`);
  return files.map(file => `/${FOLDER}/${file.replaceAll('.', '[.]')}$`);
}
/** The seconds of each file by project, from what the list reporter wrote. A test that passed at the second try counts with that one. */
export function measure(log: string): Record<string, Seconds> {
  const found: Record<string, Seconds> = {}, unit = {ms: 0.001, s: 1, m: 60};
  for (const [, project, file, time, of] of log.matchAll(/✓ +\d+ \[([\w-]+)\] › (?:tests\/e2e\/)?(\S+?):\d+:\d+ › .*\(([\d.]+)(ms|s|m)\)\s*$/gm)) {
    found[project] ??= {};
    found[project][file] = (found[project][file] ?? 0) + Number(time) * unit[of as keyof typeof unit];
  }
  return Object.fromEntries(Object.entries(found).sort().map(([project, seconds]) => [project, Object.fromEntries(Object.entries(seconds).sort().map(([file, all]) => [file, Math.max(1, Math.round(all))]))]));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [project, ...rest] = process.argv.slice(2);
  if (project !== '--measure') console.log(part(project, rest[0] ?? '').join('\n'));
  else {
    const found = measure(rest.map(file => readFileSync(file, 'utf8').replace(/\u001b\[[\d;]*m/g, '')).join('\n'));
    if (!Object.keys(found).length) throw new Error('These logs have no tests with their seconds.');
    writeFileSync(SECONDS, `${JSON.stringify({...measured(), ...found}, null, 2)}\n`);
  }
}
