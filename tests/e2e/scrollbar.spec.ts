import type {Page} from '@playwright/test';
import {add, done, goTo, open, openWallet, press, row, sheet, title} from './ledger.ts';
import {addPerson, expect, test} from './people.ts';
import {month, seed} from './seed.ts';

/* A PC draws a scrollbar beside a screen that is longer than the window, and takes the room for it from the screen. The other
   tests, like phones, have scrollbars that lie over it. */
test.use({launchOptions: {ignoreDefaultArgs: ['--hide-scrollbars']}});
test.use({serviceWorkers: 'block'});
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));
test.skip(({browserName}) => browserName !== 'chromium', 'WebKit on this system has only scrollbars that lie over the page');

/** Where everything stands that is the same on every screen: across for all of it, and down too for what is fixed. */
const places = (page: Page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.topbar, .adders, .adder, nav, nav a, .content, .view-strip')].map((node, at) => {
  const {left, right, top, bottom} = node.getBoundingClientRect(), fixed = node.closest('nav, .adders') !== null;
  return [`${at} ${node.className || node.tagName}`, [left, right, ...(fixed ? [top, bottom] : [])].map(value => Math.round(value * 10) / 10)];
})));
/** How much of the width scrollbars take, whether they are needed or not, and whether what scrolls has something to scroll. */
const bars = (page: Page) => page.evaluate(() => [document.documentElement, document.querySelector('main') as HTMLElement].map(node => ({room: node === document.documentElement ? innerWidth - node.clientWidth : node.offsetWidth - node.clientWidth, long: node.scrollHeight > node.clientHeight, across: node.scrollWidth > node.clientWidth})));
const settled = async (page: Page) => {
  await expect(page.locator('.connecting, [aria-busy=true], .leaving')).toHaveCount(0);
  await page.evaluate(async () => {await Promise.all(document.getAnimations().map(({finished}) => finished.catch(() => {})))});
};

for (const [width, height] of [[1280, 720], [900, 720], [390, 720]] as const) test(`with a scrollbar beside long screens nothing moves from screen to screen, nor under a window (${width} px)`, async ({page}) => {
  test.slow();
  const person = await addPerson('en', {isSuper: true}), pat = await addPerson();
  for (const one of [person, pat]) await seed(one, async at => {const bank = await at.account('Bank', {opening: 1_000_000}); await at.account('Cash'); for (let turn = 1; turn < 21; turn++) await at.spend(bank, 10_000, `${month(-1)}-${String(turn).padStart(2, '0')}`)});
  await page.setViewportSize({width, height});
  await open(page, person, 'overview', [pat]);
  const long = new Set<boolean>(), look = async (at: string, first: Awaited<ReturnType<typeof places>>) => {
    await settled(page);
    const [root, main] = await bars(page);
    long.add(root.long || main.long);
    expect({at, places: await places(page), across: root.across || main.across}).toEqual({at, places: first, across: false});
  };
  const round = async () => {
    await goTo(page, 'Overview');
    await settled(page);
    const first = await places(page);
    expect(Object.keys(first).length).toBeGreaterThan(5);
    for (const screen of ['Transactions', 'Income', 'Accounts', 'Categories', 'Settings', 'Overview'] as const) {
      await goTo(page, screen);
      // The screen from before must not be the one that is measured.
      await expect(title(page)).toHaveText(screen);
      await look(screen, first);
    }
    return first;
  };
  await expect(page.locator('html')).toHaveClass('scrollbars');
  const first = await round();
  // Otherwise nothing was tried.
  expect([...long].sort()).toEqual([false, true]);
  for (const screen of ['Income', 'Transactions'] as const) {
    await goTo(page, screen);
    await add(page).click();
    await expect(sheet(page)).toBeVisible();
    await look(`a window over ${screen}`, first);
    await press(page, 'Cancel');
    await done(page);
    await look(`${screen} after the window`, first);
  }
  // Two windows, one of them the small one that asks.
  await row(page, 'Food & dining').first().getByRole('button').click();
  await press(page, 'Delete Transaction');
  await expect(page.locator('dialog.action-sheet')).toBeVisible();
  await look('a question', first);
  await page.keyboard.press('Escape');
  await press(page, 'Cancel');
  await done(page);
  // In the other person's app there are other buttons, and a strip across the whole width.
  for (const control of [false, true]) {
    await openWallet(page, pat, control);
    await round();
    await page.locator('.view-exit, .strip-exit').first().click();
    await expect(page.locator('.view-strip')).toHaveCount(0);
  }
});
