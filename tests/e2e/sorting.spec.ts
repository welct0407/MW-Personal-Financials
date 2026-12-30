import type {Page} from '@playwright/test';
import {add, open, other, sheet, status, tap} from './ledger.ts';
import {addPerson, expect, test} from './people.ts';
import {seed} from './seed.ts';
import {wire} from './wire.ts';

// The order of the categories, which each person has for themselves.
test.use({serviceWorkers: 'block'});
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

const names = (page: Page) => page.getByRole('main').locator('li:not(.split) .row-text > span');
const FIRST = ['Food & dining', 'Groceries', 'Transport', 'Housing', 'Utilities', 'Phone & internet'];
const top = (page: Page, expected: string[]) => expect.poll(async () => (await names(page).allTextContents()).slice(0, expected.length)).toEqual(expected);
const handle = (page: Page, name: string) => page.getByRole('button', {name: `Move ${name}`});
async function sort(page: Page) {
  await page.getByRole('button', {name: 'Edit order'}).click();
  await expect(handle(page, 'Groceries')).toBeVisible();
}
/** Takes a row at its handle and lets go of it over another one. */
async function drag(page: Page, name: string, onto: string, drop = true) {
  await handle(page, name).scrollIntoViewIfNeeded();
  const from = await handle(page, name).boundingBox(), to = await handle(page, onto).boundingBox();
  if (!from || !to) throw new Error('No handle');
  await page.mouse.move(from.x + 22, from.y + 22);
  await page.mouse.down();
  await page.mouse.move(from.x + 22, from.y + 32, {steps: 3});
  await page.mouse.move(to.x + 22, to.y + 22 + (to.y > from.y ? 8 : -8), {steps: 8});
  if (drop) await page.mouse.up();
}

test('a row that is dragged leads the form, for this person only, and also after a reload', async ({page, person}) => {
  const sam = await addPerson('en', {called: 'Sam'});
  for (const each of [person, sam]) await seed(each, async at => {await at.account('Bank')});
  await open(page, person, 'categories');
  await top(page, FIRST);
  await sort(page);
  await drag(page, 'Transport', 'Food & dining');
  await top(page, ['Transport', 'Food & dining', 'Groceries', 'Housing']);
  await expect(handle(page, 'Transport')).toBeFocused();
  // Escape puts a row back that is still held.
  await drag(page, 'Housing', 'Transport', false);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await top(page, ['Transport', 'Food & dining', 'Groceries', 'Housing']);
  await expect(sheet(page)).toHaveCount(0);
  await page.getByRole('button', {name: 'Done'}).click();
  await expect(handle(page, 'Transport')).toHaveCount(0);
  await page.reload();
  await top(page, ['Transport', 'Food & dining', 'Groceries', 'Housing']);
  await add(page).click();
  await expect(sheet(page).locator('.choices label')).toHaveText(['Transport', 'Food & dining', 'Groceries', 'Housing', 'Utilities']);
  await other(page, async samsPage => {
    await open(samsPage, sam, 'categories');
    await top(samsPage, FIRST);
  });
});

test('with the keyboard and with the choices of a tap a row moves one step or to an end, and it is said', async ({page, person}) => {
  await open(page, person, 'categories');
  await sort(page);
  const said = page.getByRole('main').locator('p[role=status]').last();
  await handle(page, 'Groceries').focus();
  await page.keyboard.press('ArrowDown');
  await top(page, ['Food & dining', 'Transport', 'Groceries']);
  await expect(said).toHaveText(/^Groceries, 3 of \d+$/);
  await expect(handle(page, 'Groceries')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await top(page, ['Groceries', 'Food & dining', 'Transport']);
  // Nothing is above it.
  await page.keyboard.press('ArrowUp');
  await top(page, ['Groceries', 'Food & dining', 'Transport']);
  await page.keyboard.press('Enter');
  await expect(sheet(page).getByRole('button')).toHaveText(['Move Down', 'Move to Bottom', 'Cancel']);
  await tap(sheet(page).getByRole('button', {name: 'Move Down'}));
  await top(page, ['Food & dining', 'Groceries', 'Transport']);
  await expect(handle(page, 'Groceries')).toBeFocused();
  await handle(page, 'Housing').click();
  await tap(sheet(page).getByRole('button', {name: 'Move to Top'}));
  await top(page, ['Housing', 'Food & dining', 'Groceries', 'Transport']);
  await handle(page, 'Housing').click();
  await tap(sheet(page).getByRole('button', {name: 'Move to Bottom'}));
  await top(page, ['Food & dining', 'Groceries', 'Transport']);
  await expect(names(page).last()).toHaveText('Housing');
  // Income is sorted for itself.
  await page.getByRole('radio', {name: 'Income'}).click();
  await expect(names(page).first()).toHaveText('Salary');
  await page.getByRole('button', {name: 'Move Salary'}).click();
  await tap(sheet(page).getByRole('button', {name: 'Move to Bottom'}));
  await expect(names(page).last()).toHaveText('Salary');
  await page.reload();
  await top(page, ['Food & dining', 'Groceries', 'Transport']);
  await expect(names(page).last()).toHaveText('Housing');
});

test('an order that got no answer stays as it is seen, says so, and is sent again with the same request', async ({page, person}) => {
  await open(page, person, 'categories');
  const line = await wire(page);
  line.command = async (route, _, turn) => {if (turn > 1) return route.fallback(); await route.fetch(); return route.abort('connectionreset')};
  await sort(page);
  await handle(page, 'Groceries').click();
  await tap(sheet(page).getByRole('button', {name: 'Move to Top'}));
  const notice = status(page, 'Order not saved.');
  await expect(notice).toBeVisible();
  await top(page, ['Groceries', 'Food & dining']);
  const saved = page.waitForResponse(response => response.url().endsWith('/api/commands') && response.ok());
  await notice.getByRole('button', {name: 'Try Again'}).click();
  await expect(notice).toHaveCount(0);
  // The notice goes as it is sent. What follows is about the next one.
  await saved;
  expect(line.sent.map(({operation, requestId}) => [operation, requestId])).toEqual([0, 1].map(() => ['categoryOrder.set', line.sent[0].requestId]));
  // Several moves while one is on its way are sent after it, as one.
  let answer = () => {};
  const wait = new Promise<void>(resolve => {answer = resolve});
  line.command = async (route, _, turn) => {if (turn === 3) await wait; return route.fallback()};
  await handle(page, 'Groceries').focus();
  for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowDown');
  await top(page, ['Food & dining', 'Transport', 'Housing', 'Groceries']);
  answer();
  await expect.poll(() => line.sent.length).toBe(4);
  await page.waitForTimeout(300);
  expect(line.sent).toHaveLength(4);
  await page.reload();
  await top(page, ['Food & dining', 'Transport', 'Housing', 'Groceries']);
});

test('near the end of the screen the list goes on by itself while a row is held', async ({page, person}) => {
  await page.setViewportSize({width: 375, height: 667});
  await open(page, person, 'categories');
  await sort(page);
  const from = await handle(page, 'Food & dining').boundingBox();
  if (!from) throw new Error('No handle');
  await page.mouse.move(from.x + 22, from.y + 22);
  await page.mouse.down();
  await page.mouse.move(from.x + 22, from.y + 60, {steps: 4});
  await page.mouse.move(from.x + 22, 530, {steps: 6});
  await expect.poll(() => page.evaluate(() => scrollY + innerHeight >= document.documentElement.scrollHeight - 2), {timeout: 15_000}).toBe(true);
  await page.waitForTimeout(300);
  await page.mouse.up();
  await expect.poll(async () => (await names(page).allTextContents()).indexOf('Food & dining')).toBeGreaterThan(5);
});

test('without a connection the order cannot be changed', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await open(page, person, 'categories');
  const line = await wire(page);
  await expect(page.getByRole('button', {name: 'Edit order'})).toBeVisible();
  await line.lose();
  await expect(page.getByRole('button', {name: 'Edit order'})).toHaveCount(0);
});
