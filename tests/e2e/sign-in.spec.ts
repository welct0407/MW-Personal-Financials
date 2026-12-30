import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {createServer, type Server} from 'node:http';
import type {AddressInfo} from 'node:net';
import {extname, join} from 'node:path';
import type {Page, Route} from '@playwright/test';
import {copyOf} from '../../apps/pwa/src/waiting.ts';
import {expect, test} from './people.ts';

// The start with the real Google sign-in of the app, which other tests replace. Nothing leaves this computer: every
// address but the test's own is answered, refused or left hanging here.
const API = 'https://mw-pf-api-dev-synthetic.a.run.app', KEY = 'synthetic-key', UID = 'synthetic-uid', ACCOUNT = '00000000-0000-4000-8000-000000000001';
/** Where the sign-in is kept, as the app looks for it (remembered.ts). */
const AT = `firebase:authUser:${KEY}:[DEFAULT]`;
const TYPES: Record<string, string> = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png'};
let server: Server, base = '';
test.use({serviceWorkers: 'block'});
// biome-ignore lint/correctness/noEmptyPattern: Playwright needs the braces
test.beforeAll(async ({}, info) => {
  test.setTimeout(90_000);
  const folder = info.outputPath('sign-in-build');
  execFileSync('npx', ['vite', 'build', '--mode', 'dev', '--outDir', folder, '--emptyOutDir'], {stdio: 'pipe', env: {...process.env,
    VITE_API_ORIGIN: API, VITE_FIREBASE_API_KEY: KEY, VITE_FIREBASE_APP_ID: '1:1:web:1', VITE_FIREBASE_PROJECT_ID: 'synthetic-project', VITE_FIREBASE_AUTH_DOMAIN: 'synthetic-project.firebaseapp.com'}});
  server = createServer((request, response) => {
    const file = join(folder, request.url === '/' ? 'index.html' : request.url ?? '');
    if (!existsSync(file)) return response.writeHead(404).end();
    response.writeHead(200, {'Content-Type': TYPES[extname(file)] ?? 'text/plain'}).end(readFileSync(file));
  });
  await new Promise<void>(resolve => {server.listen(0, '127.0.0.1', resolve)});
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
test.afterAll(() => {server?.close()});

/** A sign-in as Firebase keeps it, with a token that nobody has signed. */
function signedIn(expired: boolean) {
  const until = Date.now() + (expired ? -7_200_000 : 3_000_000), token = [{alg: 'none'}, {sub: UID, exp: Math.floor(until / 1000)}, 'x'].map(part => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
  return {uid: UID, email: 'synthetic@example.test', emailVerified: true, isAnonymous: false, providerData: [], stsTokenManager: {refreshToken: 'synthetic', accessToken: token, expirationTime: until}, createdAt: '1', lastLoginAt: '1', apiKey: KEY, appName: '[DEFAULT]'};
}
const form = {uid: UID, schema: 1, savedAt: '2026-12-24T00:00:00Z', person: {userId: 'u1', defaultCurrency: 'THB', language: 'en'},
  accounts: [{accountId: ACCOUNT, name: 'Card', accountType: 'card', currency: 'THB', lastUsedAt: null}], categories: [{categoryId: 'c1', nameEn: 'Food', nameTh: null, icon: 'food', sortOrder: 1, recentCount: 1}],
  currencies: [{code: 'THB', exponent: 2, nameEn: 'Thai baht', nameTh: 'บาทไทย'}], rates: [], pairs: []};
const answers: Record<string, unknown> = {
  '/api/session': {user: {userId: 'u1', displayName: 'Synthetic', email: 'synthetic@example.test', defaultCurrency: 'THB', language: 'en', isSuper: false, version: 1}, people: [], viewers: [], currencies: form.currencies},
  '/api/accounts': {accounts: [{...form.accounts[0], ownerUserId: 'u1', archivedAt: null, version: 1, balance: 0, bahtValue: 0, rateOn: null, hasOpening: false}], netWorth: {total: 0, rateOn: null, withoutRate: []}},
  '/api/categories': {categories: [{...form.categories[0], kind: 'expense', archivedAt: null, version: 1}]}, '/api/rates': {rates: []}, '/api/transactions': {transactions: [], next: null},
};

/** Google as the app asks it, played here. The token that it gives ends later than an expired one on the device. */
async function google(route: Route) {
  const cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}, {hostname} = new URL(route.request().url());
  if (route.request().method() === 'OPTIONS') return route.fulfill({status: 204, headers: cors});
  if (hostname.startsWith('securetoken')) return route.fulfill({headers: cors, json: {access_token: signedIn(false).stsTokenManager.accessToken, id_token: signedIn(false).stsTokenManager.accessToken, refresh_token: 'synthetic', expires_in: '3600', user_id: UID}});
  if (hostname.startsWith('identitytoolkit')) return route.fulfill({headers: cors, json: {users: [{localId: UID, email: 'synthetic@example.test', emailVerified: true, providerUserInfo: []}]}});
  return route.abort('internetdisconnected');
}
/** What an earlier start left on the device. */
async function leave(page: Page, user: object, form: object) {
  await page.goto(`${base}/offline.html`);
  await page.evaluate(async ([key, user, form]) => {
    localStorage.setItem(key as string, JSON.stringify(user));
    const request = indexedDB.open('mw-wallet', 1);
    request.onupgradeneeded = () => {request.result.createObjectStore('form', {keyPath: 'uid'}); request.result.createObjectStore('waiting', {keyPath: 'transactionId'})};
    await new Promise(resolve => {request.onsuccess = resolve});
    const work = request.result.transaction('form', 'readwrite');
    work.objectStore('form').put(form);
    await new Promise(resolve => {work.oncomplete = resolve});
    request.result.close();
  }, [AT, user, form] as const);
}

// This is what tells when a later Firebase keeps the sign-in under another name: the app would then never open at once, and nobody would be told.
for (const expired of [false, true]) test(`with ${expired ? 'an expired' : 'a valid'} token and a copy, the figures are there before Google or the API has answered, and Firebase keeps the sign-in where the app looks`, {tag: '@desktop-iphone'}, async ({page}) => {
  const asked: string[] = [], answered = Promise.withResolvers<void>(), now = new Date();
  const holding = (balance: number) => ({accounts: [{...form.accounts[0], ownerUserId: 'u1', archivedAt: null, version: 1, balance, bahtValue: balance, rateOn: null, hasOpening: false}], netWorth: {total: balance, rateOn: null, withoutRate: []}});
  await page.route(url => url.origin !== base, async route => {
    const url = new URL(route.request().url());
    asked.push(url.hostname);
    await answered.promise;
    if (url.origin !== API) return google(route);
    const json = url.pathname === '/api/accounts' ? holding(222_200) : answers[url.pathname];
    return route.fulfill({...(json ? {json} : {status: 404, json: {code: 'not_found', requestId: 'x'}}), headers: {'access-control-allow-origin': '*'}});
  });
  const data = {...answers['/api/session'] as object, ...holding(111_100), categories: [], order: {expense: [], income: []}} as unknown as Parameters<typeof copyOf>[0];
  await leave(page, signedIn(expired), {...form, copy: copyOf(data, {month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`, expenses: [], income: []}, [], now)});
  await page.goto(`${base}/#accounts`);
  await expect(page.getByRole('main')).toContainText('1,111 THB');
  await expect(page.locator('.updating-pill')).toHaveText('Updating');
  await expect(page.getByText('Connecting')).toHaveCount(0);
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  answered.resolve();
  await expect(page.getByRole('main')).toContainText('2,222 THB');
  await expect(page.locator('.updating-pill')).toHaveCount(0);
  const kept = await page.evaluate(() => Object.entries(localStorage).filter(([name]) => name.startsWith('firebase:authUser')));
  expect(kept.map(([name]) => name)).toEqual([AT]);
  const {uid, apiKey, appName, stsTokenManager} = JSON.parse(kept[0][1]);
  expect({uid, apiKey, appName}).toEqual({uid: UID, apiKey: KEY, appName: '[DEFAULT]'});
  // Firebase itself has written there since.
  if (expired) expect(stsTokenManager.expirationTime).toBeGreaterThan(Date.now());
});

for (const expired of [false, true]) for (const network of ['refuses', 'hangs'] as const) test(`with ${expired ? 'an expired' : 'a valid'} token and a network that ${network}, the expense form is there soon, and the app goes on with an open form`, {tag: '@desktop-iphone'}, async ({page, isMobile}) => {
  const held: Route[] = [];
  let up = false;
  await page.route(url => url.origin !== base, async route => {
    const url = new URL(route.request().url());
    if (!up) return network === 'hangs' ? void held.push(route) : route.abort('internetdisconnected');
    if (url.origin !== API) return google(route);
    return route.fulfill(answers[url.pathname] ? {json: answers[url.pathname], headers: {'access-control-allow-origin': '*'}} : {status: 404, json: {code: 'not_found', requestId: 'x'}, headers: {'access-control-allow-origin': '*'}});
  });
  await leave(page, signedIn(expired), form);
  await page.goto(`${base}/#transactions`);
  // Five seconds without an answer. When nothing answers it was up to a minute, and on an iPhone more than three.
  await expect(page.locator('.offline-pill')).toBeVisible({timeout: 8_000});
  await expect(page.getByRole('button', {name: 'Sign in with Google'})).toHaveCount(0);
  await page.getByRole('button', {name: 'Add Expense'}).first().click();
  const amount = page.getByRole('dialog').getByLabel('Amount', {exact: true});
  await amount.pressSequentially('45');
  up = true;
  // The browser gives up on what hangs when the network changes.
  for (const route of held.splice(0)) await route.abort('internetdisconnected');
  await page.evaluate(() => {dispatchEvent(new Event('online'))});
  // With an iPhone the sign-in begins again only after its own script has failed, and then the next try is within 30 seconds.
  await expect(page.locator('.offline-pill')).toHaveCount(0, {timeout: isMobile ? 32_000 : 15_000});
  await expect(amount).toHaveValue('45');
  await expect(page.getByRole('dialog').getByText('Offline: saved')).toHaveCount(0);
  expect(await page.evaluate(key => Boolean(localStorage.getItem(key)), AT)).toBe(true);
});
