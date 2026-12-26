// Publishes the DEV web app (dist, made with `npm run build` and the VITE_ settings) to Firebase Hosting.
//   node scripts/publish-hosting.mjs check               inspects the build; no network, no credentials
//   node scripts/publish-hosting.mjs publish             check, then publish; prints the version it replaces
//   node scripts/publish-hosting.mjs rollback <version>  serves an earlier version again
// publish and rollback need the owner's go-ahead and GOOGLE_OAUTH_ACCESS_TOKEN.
import {createHash} from 'node:crypto';
import {readdirSync, readFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';

const PROJECT = 'clever-oasis-508610-n7';
const SITE = 'mw-personal-financials-dev-737787224638';
const API = /https:\/\/mw-pf-api-[a-z]+-[a-z0-9-]+(?:\.[a-z0-9-]+)?\.run\.app/g;
const HOSTS = ['firebasehosting.googleapis.com', 'upload-firebasehosting.googleapis.com'];

/** What browsers may do with the app: talk to its own API and to Google sign-in, and nothing else. The sign-in addresses are the loan app's proven list. */
export function hostingConfig(apiOrigin) {
  const policy = [
    "default-src 'self'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'", "form-action 'self'",
    "script-src 'self' https://apis.google.com", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
    `connect-src 'self' https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com ${apiOrigin}`,
    `frame-src https://${PROJECT}.firebaseapp.com https://accounts.google.com`, "worker-src 'self'", "manifest-src 'self'",
  ].join('; ');
  return {
    rewrites: [{glob: '**', path: '/index.html'}],
    headers: [
      {glob: '**', headers: {'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': policy, 'Cache-Control': 'no-store'}},
      // The names of these files change with their content.
      {glob: '/assets/**', headers: {'Cache-Control': 'public, max-age=31536000, immutable'}},
    ],
  };
}

/** Reads a build and refuses anything that is not a complete DEV build. */
export function inspect(folder) {
  const files = new Map();
  for (const entry of readdirSync(folder, {recursive: true, withFileTypes: true})) {
    if (entry.isDirectory()) continue;
    if (!entry.isFile() || entry.name.startsWith('.')) throw new Error(`Unexpected file ${entry.name}`);
    const full = join(entry.parentPath, entry.name);
    files.set(`/${relative(folder, full)}`, readFileSync(full));
  }
  const text = name => {
    const content = files.get(name);
    if (!content) throw new Error(`The build has no ${name}`);
    return content.toString();
  };
  const {mode, version, build} = JSON.parse(text('/build-version.json')), manifest = JSON.parse(text('/manifest.webmanifest'));
  if (mode !== 'dev' || manifest.name !== 'MW Wallet DEV' || !text('/index.html').includes('data-env="dev"')) throw new Error('This is not a DEV build');
  if (!text('/sw.js').includes(build)) throw new Error('The service worker belongs to another build');
  for (const icon of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) {
    if (!files.get(`/icons/${icon}`)?.equals(readFileSync(new URL(`../apps/pwa/pwa/icons/${icon}`, import.meta.url)))) throw new Error(`${icon} is not the DEV icon`);
  }
  const code = [...files].filter(([name]) => name.endsWith('.js')).map(([, content]) => content.toString()).join('\n');
  const origins = [...new Set(code.match(API))];
  if (origins.length !== 1 || !origins[0].startsWith('https://mw-pf-api-dev-') || !code.includes(`${PROJECT}.firebaseapp.com`)) throw new Error('Build with the DEV web settings first');
  if (/synthetic:|test-sign-in/.test(code)) throw new Error('The test sign-in is in this build');
  return {files, version, build, apiOrigin: origins[0]};
}

async function call(url, method, body) {
  if (!HOSTS.includes(new URL(url).hostname)) throw new Error('Unexpected address');
  const raw = Buffer.isBuffer(body);
  const response = await fetch(url, {method, redirect: 'error', body: raw || body === undefined ? body : JSON.stringify(body), headers: {
    Authorization: `Bearer ${process.env.GOOGLE_OAUTH_ACCESS_TOKEN}`, 'x-goog-user-project': PROJECT, 'Content-Type': raw ? 'application/octet-stream' : 'application/json'}});
  if (!response.ok) throw new Error(`Hosting answered ${response.status}: ${(await response.text()).slice(0, 500)}`);
  return raw ? undefined : response.json();
}
const api = 'https://firebasehosting.googleapis.com/v1beta1/';
const release = version => call(`${api}sites/${SITE}/releases?versionName=${encodeURIComponent(version)}`, 'POST');

async function publish({files, version, build, apiOrigin}) {
  const {releases = []} = await call(`${api}sites/${SITE}/releases?pageSize=1`, 'GET');
  const created = await call(`${api}sites/${SITE}/versions`, 'POST', {config: hostingConfig(apiOrigin), labels: {build}});
  const zipped = new Map(), names = {};
  for (const [name, content] of files) {
    const body = gzipSync(content), hash = createHash('sha256').update(body).digest('hex');
    zipped.set(hash, body);
    names[name] = hash;
  }
  const {uploadRequiredHashes = [], uploadUrl} = await call(`${api}${created.name}:populateFiles`, 'POST', {files: names});
  for (const hash of uploadRequiredHashes) await call(`${uploadUrl}/${hash}`, 'POST', zipped.get(hash));
  await call(`${api}${created.name}?updateMask=status`, 'PATCH', {status: 'FINALIZED'});
  await release(created.name);
  return {site: SITE, version, build, published: created.name, replaced: releases[0]?.version?.name ?? null};
}

async function main([action, target, ...rest]) {
  if (rest.length || !['check', 'publish', 'rollback'].includes(action) || (action === 'rollback') !== (target !== undefined)) throw new Error('Use check, publish, or rollback <version>');
  if (action !== 'check' && !process.env.GOOGLE_OAUTH_ACCESS_TOKEN) throw new Error('GOOGLE_OAUTH_ACCESS_TOKEN is not set');
  if (action === 'rollback') {
    if (!new RegExp(`^sites/${SITE}/versions/[a-z0-9]+$`).test(target)) throw new Error('That is not a version of the DEV site');
    await release(target);
    return {site: SITE, published: target};
  }
  const found = inspect('dist');
  if (action === 'publish') return publish(found);
  return {site: SITE, version: found.version, build: found.build, apiOrigin: found.apiOrigin, files: [...found.files.keys()], ...hostingConfig(found.apiOrigin)};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2)); } catch (error) { console.error(`publish-hosting: ${error.message}`); process.exitCode = 1; }
}
