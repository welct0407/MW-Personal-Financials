import {hostingConfig} from '../../scripts/publish-hosting.mjs';
import {API_ORIGIN} from './addresses.ts';
import {expect, test} from './people.ts';

// All browser tests use the app behind the published policy (serve.ts) and fail when it blocks something (people.ts).
test('every file comes with the published headers, and the policy blocks inline code', {tag: '@desktop-iphone'}, async ({page, request, blocked}) => {
  const [everywhere, assets] = hostingConfig(API_ORIGIN).headers;
  for (const path of ['/', '/offline.html', '/sw.js', '/manifest.webmanifest', '/licences.txt']) {
    const answer = await request.get(path);
    expect(answer.status()).toBe(200);
    for (const [name, value] of Object.entries(everywhere.headers)) expect(answer.headers()[name.toLowerCase()], `${path} ${name}`).toBe(value);
  }
  const worker = await (await request.get('/sw.js')).text(), [script] = /\/assets\/[^"]+\.js/.exec(worker) ?? [];
  expect((await request.get(script ?? '')).headers()['cache-control']).toBe(assets.headers['Cache-Control']);
  await page.goto('/offline.html');
  await page.evaluate(() => {document.body.insertAdjacentHTML('beforeend', '<button onclick="document.title = \'Ran\'">Inline</button>')});
  await page.getByRole('button', {name: 'Inline'}).click();
  await expect(page).not.toHaveTitle('Ran');
  await expect.poll(() => blocked.splice(0).length).toBeGreaterThan(0);
});

test('the licences of the drawings open as text, also with the service worker, and take no room on the device', {tag: '@desktop-iphone'}, async ({page}) => {
  await page.goto('/#accounts');
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const answer = await page.goto('/licences.txt');
  expect(answer?.headers()['content-type']).toContain('text/plain');
  await expect(page.locator('body')).toContainText('ISC License');
  await expect(page.locator('body')).toContainText('The MIT License');
  expect(await page.evaluate(() => caches.match('/licences.txt').then(Boolean))).toBe(false);
});

test('without a connection and without the app in the cache, Try Again tries again', async ({page, context, browserName}) => {
  test.skip(browserName !== 'chromium', 'Playwright supports offline service workers in Chromium only');
  const offline = page.getByRole('heading', {name: 'No connection'}), again = page.getByRole('link', {name: /Try again/});
  await page.goto('/#accounts');
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  // The device made room by dropping the page itself.
  await page.evaluate(async () => {for (const name of await caches.keys()) await (await caches.open(name)).delete('/')});
  await context.setOffline(true);
  await page.reload();
  await expect(offline).toBeVisible();
  expect((await again.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  // Still offline: the page is loaded anew and says so again.
  await Promise.all([page.waitForEvent('load'), again.click()]);
  await expect(offline).toBeVisible();
  await context.setOffline(false);
  await again.click();
  await expect(page.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
});
