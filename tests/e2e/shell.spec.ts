import type {AddressInfo} from 'node:net';
import {expect, test} from '@playwright/test';
import {preview} from 'vite';

test('the four screens open from the main navigation', async ({page}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', {level: 1})).toHaveText('Overview');
  for (const name of ['Transactions', 'Budgets', 'Accounts', 'Overview']) {
    await page.getByRole('navigation').getByRole('link', {name}).click();
    await expect(page.getByRole('heading', {level: 1})).toHaveText(name);
    await expect(page.getByRole('link', {name})).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveTitle(`${name} · MW Financials DEV`);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('the phone has a bottom tab bar and wider screens a sidebar', async ({page}) => {
  await page.setViewportSize({width: 440, height: 850});
  await page.goto('/');
  const bar = await page.getByRole('navigation').boundingBox();
  expect(Math.round((bar?.y ?? 0) + (bar?.height ?? 0))).toBe(850);
  await page.setViewportSize({width: 820, height: 1106});
  const sidebar = await page.getByRole('navigation').boundingBox();
  expect(sidebar).toMatchObject({x: 0, y: 0, width: 220});
});

test('the installed app opens without a connection', async ({page, context, browserName}) => {
  test.skip(browserName !== 'chromium', 'Playwright supports offline service workers in Chromium only');
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', {level: 1})).toHaveText('Overview');
});

test('a new build is offered in every open tab and applied only when accepted', async ({context, browserName}) => {
  test.skip(browserName !== 'chromium', 'One engine is enough for the worker update flow');
  let published = false, finishInstall = () => {};
  const downloaded = new Promise<void>(resolve => {finishInstall = resolve});
  // Serves the built app; once published, sw.js differs and its install waits for the last icon.
  const server = await preview({mode: 'dev', logLevel: 'silent', preview: {host: '127.0.0.1', port: 0}, plugins: [{name: 'next-build', configurePreviewServer({middlewares}) {
    middlewares.use(async (request, response, next) => {
      if (published && request.url === '/icons/icon-512.png') await downloaded;
      if (published && request.url === '/sw.js') {
        const worker = await (await fetch(`${base}/sw.js?current`)).text();
        response.setHeader('Content-Type', 'text/javascript');
        response.end(worker.replace(/VERSION = '\w+'/, "VERSION = 'next'"));
      } else next();
    });
  }}]});
  const base = `http://127.0.0.1:${(server.httpServer.address() as AddressInfo).port}`;
  try {
    const first = await context.newPage(), second = await context.newPage();
    const prompt = {first: first.getByRole('button', {name: 'Update now'}), second: second.getByRole('button', {name: 'Update now'})};
    await first.clock.install();
    await first.goto(base);
    await first.waitForFunction(() => navigator.serviceWorker.controller);
    await expect(prompt.first).toHaveCount(0);
    published = true;
    // Returning to the app after more than a minute looks for a new build.
    await first.clock.fastForward(61_000);
    await first.evaluate(() => {dispatchEvent(new Event('focus'))});
    await first.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.installing);
    // The second tab registers while the new worker is still installing.
    await second.goto(base);
    await expect(second.getByRole('heading', {level: 1})).toHaveText('Overview');
    finishInstall();
    await expect(prompt.first).toBeVisible();
    await expect(prompt.second).toBeVisible();
    await Promise.all([first.waitForEvent('load'), prompt.first.click()]);
    await expect(prompt.first).toHaveCount(0);
    expect(await first.evaluate(() => caches.keys())).toEqual(['mw-financials-shell-next']);
    // The other tab was not reloaded, and its button still works.
    await expect(prompt.second).toBeVisible();
    await Promise.all([second.waitForEvent('load'), prompt.second.click()]);
    await expect(prompt.second).toHaveCount(0);
  } finally {
    finishInstall();
    await server.close();
  }
});
