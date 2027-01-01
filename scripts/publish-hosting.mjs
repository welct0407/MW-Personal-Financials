// Publishes the web app of one environment to Firebase Hosting: dev (dist, made with `npm run build`) or prod (dist-prod, made
// with `npm run build:prod`), each built with its own VITE_ settings.
//   node scripts/publish-hosting.mjs dev|prod check               inspects the build; no network, no credentials
//   node scripts/publish-hosting.mjs dev|prod publish             check, then publish; prints the version it replaces
//   node scripts/publish-hosting.mjs dev|prod rollback <version>  serves an earlier version again
// publish and rollback need the owner's go-ahead and GOOGLE_OAUTH_ACCESS_TOKEN.
import {createHash} from 'node:crypto';
import {readdirSync, readFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gzipSync} from 'node:zlib';

const PROJECT = 'clever-oasis-508610-n7';
const ENVIRONMENTS = {
  dev: {title: 'DEV', folder: 'dist', name: 'MW Wallet DEV', icons: 'icons'},
  prod: {title: 'PROD', folder: 'dist-prod', name: 'MW Wallet', icons: 'icons-prod'},
};
const siteOf = env => `mw-personal-financials-${env}-737787224638`;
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

/** Reads a build and refuses anything that is not a complete build for this environment. */
export function inspect(env, folder = ENVIRONMENTS[env].folder) {
  const {title, name: appName, icons} = ENVIRONMENTS[env];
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
  if (mode !== env || manifest.name !== appName || !text('/index.html').includes(`data-env="${env}"`)) throw new Error(`This is not a ${title} build`);
  if (!text('/sw.js').includes(build)) throw new Error('The service worker belongs to another build');
  for (const icon of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'loan.png']) {
    if (!files.get(`/icons/${icon}`)?.equals(readFileSync(new URL(`../apps/pwa/pwa/${icons}/${icon}`, import.meta.url)))) throw new Error(`${icon} is not the ${title} icon`);
  }
  const code = [...files].filter(([name]) => name.endsWith('.js')).map(([, content]) => content.toString()).join('\n');
  const origins = [...new Set(code.match(API))];
  if (origins.length !== 1 || !origins[0].startsWith(`https://mw-pf-api-${env}-`) || !code.includes(`${PROJECT}.firebaseapp.com`)) throw new Error(`Build with the ${title} web settings first`);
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
const release = (site, version) => call(`${api}sites/${site}/releases?versionName=${encodeURIComponent(version)}`, 'POST');

async function publish(site, {files, version, build, apiOrigin}) {
  const {releases = []} = await call(`${api}sites/${site}/releases?pageSize=1`, 'GET');
  const created = await call(`${api}sites/${site}/versions`, 'POST', {config: hostingConfig(apiOrigin), labels: {build}});
  const zipped = new Map(), names = {};
  for (const [name, content] of files) {
    const body = gzipSync(content), hash = createHash('sha256').update(body).digest('hex');
    zipped.set(hash, body);
    names[name] = hash;
  }
  const {uploadRequiredHashes = [], uploadUrl} = await call(`${api}${created.name}:populateFiles`, 'POST', {files: names});
  for (const hash of uploadRequiredHashes) await call(`${uploadUrl}/${hash}`, 'POST', zipped.get(hash));
  await call(`${api}${created.name}?updateMask=status`, 'PATCH', {status: 'FINALIZED'});
  await release(site, created.name);
  return {site, version, build, published: created.name, replaced: releases[0]?.version?.name ?? null};
}

async function main([env, action, target, ...rest]) {
  if (rest.length || !Object.hasOwn(ENVIRONMENTS, env ?? '') || !['check', 'publish', 'rollback'].includes(action) || (action === 'rollback') !== (target !== undefined)) throw new Error('Use dev or prod, then check, publish, or rollback <version>');
  if (action !== 'check' && !process.env.GOOGLE_OAUTH_ACCESS_TOKEN) throw new Error('GOOGLE_OAUTH_ACCESS_TOKEN is not set');
  const site = siteOf(env);
  if (action === 'rollback') {
    if (!new RegExp(`^sites/${site}/versions/[a-z0-9]+$`).test(target)) throw new Error(`That is not a version of the ${ENVIRONMENTS[env].title} site`);
    await release(site, target);
    return {site, published: target};
  }
  const found = inspect(env);
  if (action === 'publish') return publish(site, found);
  return {site, version: found.version, build: found.build, apiOrigin: found.apiOrigin, files: [...found.files.keys()], ...hostingConfig(found.apiOrigin)};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(await main(process.argv.slice(2)), null, 2)); } catch (error) { console.error(`publish-hosting: ${error.message}`); process.exitCode = 1; }
}
