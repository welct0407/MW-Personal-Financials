import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build, type PluginOption} from 'vite';

/** Builds the app in memory and returns each output file as text. */
async function output(mode: string, release?: string, plugins: PluginOption[] = []): Promise<Map<string, string>> {
  if (release === undefined) delete process.env.MW_RELEASE_NUMBER;
  else process.env.MW_RELEASE_NUMBER = release;
  const result = await build({mode, plugins, logLevel: 'silent', build: {write: false}});
  assert.ok('output' in result);
  return new Map(result.output.map(file => [file.fileName, file.type === 'chunk' ? file.code : Buffer.from(file.source).toString()]));
}
const versionOf = (files: Map<string, string>): string => JSON.parse(files.get('build-version.json') ?? '').version;

test('a prod build carries the prod name only, a dev build the DEV name', async () => {
  const prod = await output('prod', 'F001'), dev = await output('dev');
  assert.equal(JSON.parse(prod.get('manifest.webmanifest') ?? '').name, 'MW Financials');
  for (const [name, text] of prod) assert.doesNotMatch(text, /Financials DEV|Fin DEV|%APP_/, name);
  assert.equal(JSON.parse(dev.get('manifest.webmanifest') ?? '').name, 'MW Financials DEV');
  assert.match(dev.get('index.html') ?? '', /<title>MW Financials DEV<\/title>/);
  for (const [files, name] of [[prod, 'Financials'], [dev, 'Fin DEV']] as const) {
    assert.equal(JSON.parse(files.get('manifest.webmanifest') ?? '').short_name, name);
    assert.ok(files.get('index.html')?.includes(`<meta name="apple-mobile-web-app-title" content="${name}">`));
  }
});
test('a prod build needs a valid release number', async () => {
  await assert.rejects(output('prod'), /requires MW_RELEASE_NUMBER/);
  await assert.rejects(output('prod', 'R001'), /must look like F001/);
});
test('the worker keeps every app file for offline use', async () => {
  const files = await output('dev');
  const worker = files.get('sw.js') ?? '';
  for (const name of files.keys()) if (!['index.html', 'sw.js', 'build-version.json'].includes(name)) assert.ok(worker.includes(`/${name}`), name);
  assert.ok(worker.includes(versionOf(files)));
});
test('a change in index.html alone is a new version', async () => {
  const changed = await output('dev', undefined, [{name: 'change-page', transformIndexHtml: html => html.replace('<body>', '<body class="new">')}]);
  assert.notEqual(versionOf(changed), versionOf(await output('dev')));
});
