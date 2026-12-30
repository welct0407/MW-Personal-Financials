import type {AddressInfo} from 'node:net';
import type {BrowserContext, Page, Route} from '@playwright/test';
import {preview} from 'vite';
import {DEV_APP} from './addresses.ts';
import {copied} from './copy.ts';
import {begin, done, open, openWallet, remove, row, sheet, status, tap, title} from './ledger.ts';
import {addPerson, expect, type Person, test} from './people.ts';
import {seed} from './seed.ts';
import {builds, hide, loads, lookFor, publish, ready, sights} from './updates.ts';
import {today} from './wire.ts';
import {begun, day, unpaid} from './work.ts';

// A new version applies by itself, as soon as nothing would be lost. The worker of the new build differs only in its name.
// Playwright's WebKit asks for a worker with and without the cookie by turns, so there one test has a server of its own.
const COOKIE = 'The build is chosen by a cookie, which only Chromium sends each time';
const LONGER = 30_000;
const controlled = (page: Page) => page.waitForFunction(() => navigator.serviceWorker.controller);
/** Alex in the app, with an account and one expense, and the worker of this build in charge. */
async function start(page: Page, person: Person, screen = 'transactions', others: Person[] = []) {
  await seed(person, async at => {const bank = await at.account('Bank', {opening: 1_000_000}); await at.spend(bank, 5_000, today(), {merchant: 'Noodles'})});
  await page.clock.install();
  await open(page, person, screen, others);
  await controlled(page);
}
/** The new build is there. It does not come, however long one waits. */
async function waitsFor(context: BrowserContext, page: Page, build = 'next') {
  const seen = loads(page);
  await publish(context, page, build);
  await lookFor(page);
  await ready(page, build);
  await page.clock.fastForward(LONGER);
  await page.waitForTimeout(1_500);
  expect(seen.count).toBe(0);
  return seen;
}
/** It comes, once, and stays the only one. */
async function comes(page: Page, seen: {count: number}, build = 'next') {
  // The clock of the page runs faster than what it has just asked for.
  await page.waitForTimeout(700);
  await expect.poll(async () => {await page.clock.fastForward(1_100).catch(() => {}); return seen.count}).toBe(1);
  await page.waitForLoadState();
  expect((await builds(page)).at(-1)).toBe(build);
  for (let turn = 0; turn < 3; turn++) {
    await lookFor(page);
    await page.waitForTimeout(300);
  }
  expect(seen.count).toBe(1);
}

test('it is there by itself, on the same screen, and only once', async ({browserName, page, context, person}) => {
  test.skip(browserName !== 'chromium', COOKIE);
  const opened = loads(page);
  await start(page, person, 'categories');
  // The first worker took over the page that brought it, and the page stayed.
  expect(opened.count).toBe(1);
  // The figures of the last time are there for the new build, too.
  await copied(page);
  const cut = (route: Route) => route.abort('internetdisconnected');
  await page.route('**/api/session', cut);
  const seen = loads(page), [first] = await builds(page);
  await publish(context, page, 'next');
  await lookFor(page);
  await comes(page, seen);
  await page.evaluate(() => {location.hash = 'accounts'});
  await expect(row(page, 'Bank')).toContainText('9,950 THB');
  await page.unroute('**/api/session', cut);
  await page.evaluate(() => {location.hash = 'categories'});
  await expect(page).toHaveURL(/#categories$/);
  await expect(title(page)).toHaveText('Categories');
  // Of the older builds only the last one stays, for a tab that is just opening.
  expect(await builds(page)).toEqual([first, 'next']);
  await page.evaluate(async first => {await (await caches.open(`mw-financials-shell-${first}`)).put('/assets/of-before.js', new Response('before'))}, first);
  expect(await page.evaluate(async () => (await fetch('/assets/of-before.js')).text())).toBe('before');
  const again = loads(page);
  await publish(context, page, 'third');
  await lookFor(page);
  await comes(page, again, 'third');
  expect(await builds(page)).toEqual(['next', 'third']);
});

test('it is also looked for while the app stays open', async ({browserName, page, context, person}) => {
  test.skip(browserName !== 'chromium', COOKIE);
  await start(page, person);
  const seen = loads(page);
  await publish(context, page, 'next');
  await page.clock.fastForward(61_000);
  await comes(page, seen);
});

test('opened when there is a new version, the app comes up in it and never shows the one before', async ({browserName, page, context, person}) => {
  test.skip(browserName !== 'chromium', COOKIE);
  await start(page, person);
  await copied(page);
  await publish(context, page, 'next');
  const opened = await context.newPage(), seen = await sights(opened, 'Noodles');
  await page.close();
  await opened.goto('/#transactions');
  await expect.poll(() => seen).toEqual(['load', 'updating', 'load', 'Noodles']);
  await expect(opened).toHaveURL(/#transactions$/);
  expect((await builds(opened)).at(-1)).toBe('next');
  // Opened once more there is nothing new, and nothing is said.
  await opened.reload();
  await expect.poll(() => seen.slice(4)).toEqual(['load', 'Noodles']);
});

test('opening does not wait long: not for an answer, not for a build that is not there, and not for a slow one', async ({browserName, page, context, person}) => {
  test.skip(browserName !== 'chromium', COOKIE);
  await start(page, person);
  await copied(page);
  const again = async () => {
    const opened = await context.newPage();
    await opened.clock.install();
    return {opened, seen: await sights(opened, 'Noodles')};
  };
  const silent = await again();
  await silent.opened.route('**/build-version.json', () => {/* No answer. */});
  const asked = silent.opened.waitForRequest('**/build-version.json');
  await silent.opened.goto('/#transactions');
  await asked;
  await silent.opened.clock.fastForward(1_100);
  await expect.poll(() => silent.seen).toEqual(['load', 'Noodles']);
  await silent.opened.close();

  const missing = await again();
  await missing.opened.route('**/build-version.json', route => route.fulfill({json: {build: 'elsewhere'}}));
  await missing.opened.goto('/#transactions');
  await expect.poll(() => missing.seen.filter(what => what !== 'updating')).toEqual(['load', 'Noodles']);
  await missing.opened.close();

  await publish(context, page, 'slow');
  await page.close();
  const {opened, seen} = await again();
  await opened.goto('/#transactions');
  await expect.poll(() => seen).toEqual(['load', 'updating']);
  await opened.clock.fastForward(10_100);
  await expect.poll(() => seen).toEqual(['load', 'updating', 'Noodles']);
  // It comes after all, like any other that is found while the app is open.
  await ready(opened, 'slow');
  await expect.poll(async () => {await opened.clock.fastForward(1_100).catch(() => {}); return seen.filter(what => what === 'load').length}).toBe(2);
  await expect.poll(() => seen.at(-1)).toBe('Noodles');
  expect((await builds(opened)).at(-1)).toBe('slow');
});

test('a form with something in it is not taken away, and it comes after that', async ({browserName, page, context, person}) => {
  test.skip(browserName !== 'chromium', COOKIE);
  await start(page, person);
  await begin(page);
  await page.keyboard.type('250');
  const seen = await waitsFor(context, page);
  // Not behind another app either.
  await hide(page, true);
  await page.clock.fastForward(LONGER);
  await page.waitForTimeout(1_500);
  await hide(page, false);
  expect(seen.count).toBe(0);
  await expect(sheet(page).getByLabel('Amount', {exact: true})).toHaveValue('250');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  // What it came to is there to be read first.
  await expect(status(page, 'Saved 250 THB')).toBeVisible();
  expect(seen.count).toBe(0);
  await comes(page, seen);
  await expect(row(page, '250 THB')).toBeVisible();
});

test('the other person’s app stays open, and it comes after leaving', async ({browserName, page, context}) => {
  test.skip(browserName !== 'chromium', COOKIE);
  const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'});
  await start(page, alex, 'accounts', [sam]);
  await openWallet(page, sam);
  await expect(title(page)).toHaveText('Overview');
  const seen = await waitsFor(context, page);
  await hide(page, true);
  await page.clock.fastForward(LONGER);
  await page.waitForTimeout(1_500);
  await hide(page, false);
  expect(seen.count).toBe(0);
  await page.locator('.view-exit').click();
  await expect(page.locator('.view-strip')).toHaveCount(0);
  await comes(page, seen);
});

test('Undo is kept for a look at another app, and after five minutes it and a narrowed or searched list hold only while the person is there', async ({browserName, page, context, person}) => {
  test.skip(browserName !== 'chromium', COOKIE);
  await start(page, person);
  await row(page, 'Noodles').getByRole('button').click();
  await remove(page, 'expense');
  await done(page);
  await expect(page.getByRole('button', {name: 'Undo'})).toBeVisible();
  const seen = await waitsFor(context, page), undo = page.getByRole('button', {name: 'Undo'}), nothing = async (minutes: number) => {
    await page.clock.fastForward(minutes * 60_000);
    await page.waitForTimeout(1_500);
    expect(seen.count).toBe(0);
    await expect(undo).toBeVisible();
  };
  await hide(page, true);
  await nothing(2);
  await hide(page, false);
  await nothing(1);
  // The person came back for it, so it does not go before their eyes.
  await nothing(3);
  await hide(page, true);
  await comes(page, seen);
  await hide(page, false);
  // On an iPhone nothing runs behind another app, so it comes on the way back.
  for (const [build, narrow] of [['third', () => page.getByLabel('Show').selectOption('Bank')], ['fourth', async () => {const search = page.getByRole('searchbox'); await search.fill('bank'); await search.press('Enter')}]] as const) {
    await narrow();
    const again = await waitsFor(context, page, build);
    await page.evaluate(() => {document.dispatchEvent(new Event('visibilitychange'))});
    await comes(page, again, build);
  }
});

test('it waits while work is ticked to be paid together, as long as the person is there', async ({browserName, page, context, person}) => {
  test.skip(browserName !== 'chromium', COOKIE);
  await begun(person, async (at, bank, category) => {for (const amount of [50_000, 60_000]) await at.work(bank, amount, day(0), {category})});
  await page.clock.install();
  await open(page, person, 'income');
  await controlled(page);
  await unpaid(page).getByRole('listitem').first().getByRole('checkbox').check();
  const seen = await waitsFor(context, page);
  for (let turn = 0; turn < 3; turn++) {await page.clock.fastForward(LONGER); await page.waitForTimeout(700)}
  expect(seen.count).toBe(0);
  await expect(unpaid(page).getByRole('listitem').getByRole('checkbox', {checked: true})).toHaveCount(1);
  await unpaid(page).getByRole('listitem').first().getByRole('checkbox').uncheck();
  await page.clock.fastForward(LONGER);
  await comes(page, seen);
});

test('of two tabs the idle one takes it, and the one with a form keeps it, saves, and follows', async ({browserName, page, context, person}) => {
  test.skip(browserName !== 'chromium', COOKIE);
  await start(page, person);
  const second = await context.newPage();
  await second.clock.install();
  await second.goto('/#transactions');
  await expect(row(second, 'Noodles')).toBeVisible();
  await begin(second);
  await second.keyboard.type('320');
  const seen = loads(page), kept = loads(second);
  await publish(context, page, 'next');
  await lookFor(page);
  await comes(page, seen);
  await second.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.waiting === null);
  await second.clock.fastForward(LONGER);
  await second.waitForTimeout(1_500);
  expect(kept.count).toBe(0);
  await expect(sheet(second).getByLabel('Amount', {exact: true})).toHaveValue('320');
  await tap(sheet(second).getByRole('radio', {name: 'Food'}));
  await tap(sheet(second).locator('[type=submit]'));
  await expect(status(second, 'Saved 320 THB')).toBeVisible();
  await comes(second, kept);
  await expect(row(second, '320 THB')).toBeVisible();
  expect(seen.count).toBe(1);
});

test.describe('signed out', () => {
  test.use({baseURL: DEV_APP});
  const first = async (page: Page) => {await page.clock.install(); await page.goto('/'); await controlled(page); return loads(page)};
  test('it comes there, too, once, in every engine, and at once when the app is opened', async ({page, context}) => {
    let published = '';
    const server = await preview({mode: 'dev', logLevel: 'silent', preview: {host: '127.0.0.1', port: 0}, plugins: [{name: 'next-build', configurePreviewServer({middlewares}) {
      middlewares.use(async (request, response, next) => {
        if (published && request.url === '/build-version.json') {
          response.setHeader('Content-Type', 'application/json');
          return response.end(JSON.stringify({build: published}));
        }
        if (!published || request.url !== '/sw.js') return next();
        const worker = await (await fetch(`${base}/sw.js?current`)).text();
        response.setHeader('Content-Type', 'text/javascript');
        response.end(worker.replace(/VERSION = '\w+'/, `VERSION = '${published}'`));
      });
    }}]});
    const base = `http://127.0.0.1:${(server.httpServer.address() as AddressInfo).port}`;
    try {
      await page.clock.install();
      await page.goto(base);
      await controlled(page);
      const seen = loads(page);
      published = 'next';
      await lookFor(page);
      await comes(page, seen);
      await expect(title(page)).toHaveText('Sign-In Is Not Set Up');
      published = 'third';
      const opened = await context.newPage(), sight = await sights(opened, 'Sign-In Is Not Set Up');
      await page.close();
      await opened.goto(base);
      await expect.poll(() => sight).toEqual(['load', 'updating', 'load', 'Sign-In Is Not Set Up']);
      expect((await builds(opened)).at(-1)).toBe('third');
    } finally { await server.close(); }
  });
  test('the browser goes on saying that a build waits, and nothing may be stored: still only once', async ({browserName, page, context}) => {
    test.skip(browserName !== 'chromium', COOKIE);
    await page.addInitScript(() => {
      for (const name of ['sessionStorage', 'localStorage']) Object.defineProperty(window, name, {get: () => {throw new DOMException('Refused', 'SecurityError')}});
      const {get} = Object.getOwnPropertyDescriptor(ServiceWorkerRegistration.prototype, 'waiting') as {get: () => ServiceWorker | null};
      Object.defineProperty(ServiceWorkerRegistration.prototype, 'waiting', {get(this: ServiceWorkerRegistration) {return get.call(this) ?? this.active}});
      const send = ServiceWorker.prototype.postMessage;
      ServiceWorker.prototype.postMessage = function (this: ServiceWorker, ...words: [never]) {
        if ((words[0] as {type: string}).type === 'ACTIVATE_UPDATE') console.info('takes over');
        return send.apply(this, words);
      };
    });
    const asked: string[] = [];
    page.on('console', message => {if (message.text() === 'takes over') asked.push(message.text())});
    const seen = await first(page);
    // This browser says it of the first build, too.
    await expect.poll(async () => {await page.clock.fastForward(1_100); return asked.length}).toBe(1);
    await publish(context, page, 'next');
    await lookFor(page);
    await comes(page, seen);
    expect(asked).toHaveLength(2);
  });
  test('where it cannot be noted that the page was loaded for it, the page is left alone', async ({browserName, page, context}) => {
    test.skip(browserName !== 'chromium', COOKIE);
    await page.addInitScript(() => {history.replaceState = () => {throw new DOMException('Refused', 'SecurityError')}});
    const seen = await first(page);
    await publish(context, page, 'next');
    await lookFor(page);
    await page.waitForFunction(async () => (await caches.keys()).at(-1)?.endsWith('-next') && (await navigator.serviceWorker.getRegistration())?.waiting === null);
    await page.clock.fastForward(LONGER);
    await page.waitForTimeout(1_500);
    expect(seen.count).toBe(0);
  });
});
