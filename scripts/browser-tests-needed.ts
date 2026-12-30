/* Says in GitHub's check whether the browser tests run (.github/workflows/ci.yml, job "scope"). They take ten times as long
   as all the other tests, which always run.

   What changed is counted from the last commit whose check passed on GitHub, not from the last push, so nothing is left
   out when a check failed or was not started. The browser tests are left out only when every changed file is on the list
   below: files that no browser test loads or runs. A file that is not on it, a new one too, runs them. So does any doubt. */
import {execFileSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const WITHOUT_BROWSER = [
  /^[^/]+\.md$/, /^(Change Logs|docs)\/.+\.md$/, /^(database|infrastructure)\/README\.md$/, // notes
  /^infrastructure\/(app|dns|shared)\/[^/]+\.(tf|tfvars|hcl)$/, /^cloudbuild\.yaml$/, // settings of the online services
  /^services\/lib\/loan-address\.ts$/, // an address that is only used online
  /^tests\/(unit|db)\/[^/]+\.test\.ts$/, /^scripts\/live-database(\.test)?\.sh$/, // these run in the other jobs
];
/** The changed files that need the browser tests. */
export const needing = (files: string[]) => files.filter(file => !WITHOUT_BROWSER.some(pattern => pattern.test(file)));

type Git = (...words: string[]) => string;
const git: Git = (...words) => execFileSync('git', words, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 2 ** 26});
/** The newest of these commits that HEAD contains, or null. */
export function lastPassed(commits: string[], run: Git = git): string | null {
  return commits.find(commit => {
    try { run('merge-base', '--is-ancestor', commit, 'HEAD'); return true; } catch { return false; }
  }) ?? null;
}
/** A renamed file counts with both names. */
export const changedSince = (commit: string, run: Git = git) => run('diff', '--name-only', '--no-renames', '-z', commit, 'HEAD').split('\0').filter(Boolean);

async function decide({GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN, ALL_TESTS}: NodeJS.ProcessEnv): Promise<[boolean, string]> {
  if (ALL_TESTS === 'true') return [true, 'All tests were asked for.'];
  // A pull request is checked merged into its base, so its own commit is not what passed.
  const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/workflows/ci.yml/runs?status=success&per_page=100`,
    {headers: {authorization: `Bearer ${GITHUB_TOKEN}`, accept: 'application/vnd.github+json'}, signal: AbortSignal.timeout(20_000)});
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  const {workflow_runs: runs} = await response.json() as {workflow_runs: {event: string; head_sha: string}[]}, base = lastPassed(runs.filter(({event}) => event !== 'pull_request').map(run => run.head_sha));
  if (!base) return [true, 'No earlier commit has passed.'];
  const files = changedSince(base), found = needing(files), since = `since ${base.slice(0, 7)}, the last commit that passed`;
  return found.length ? [true, `Changed ${since}: ${found.slice(0, 10).join(', ')}${found.length > 10 ? ` and ${found.length - 10} more` : ''}`]
    : [false, `None of the ${files.length} files changed ${since}, is used by a browser test.`];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [needed, why] = await decide(process.env).catch((error: unknown): [boolean, string] => [true, `Not certain what changed (${error instanceof Error ? error.message : 'unknown'}).`]);
  const line = `Browser tests ${needed ? 'run' : 'are left out'}. ${why}`;
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `browser=${needed}\n`);
}
