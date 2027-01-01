import type {Locator, Page} from '@playwright/test';
import {brokenAmounts, done, goTo, misfits, open, openWallet, other, press, sheet, status, tap, title} from './ledger.ts';
import {addPerson, expect, type Person, test, unique} from './people.ts';
import {seed} from './seed.ts';
import {wire} from './wire.ts';
import {begun, day, drag, faint, got, item, left, paid, unpaid, works} from './work.ts';
import {workDay} from '../../apps/pwa/src/months.ts';

test.use({serviceWorkers: 'block'});
/* Money that came in one sum for several pieces of work: they are ticked and marked as paid together. All names and figures are made up. */

test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

/** Those of the rows, and the one above them for all. */
const boxes = (page: Page) => unpaid(page).getByRole('listitem').getByRole('checkbox'), all = (page: Page) => unpaid(page).getByRole('checkbox', {name: 'Select All', exact: true}), box = (page: Page, text: string) => item(page, text).getByRole('checkbox');
const subtotal = (page: Page) => unpaid(page).locator('.subtotal'), button = (page: Page) => page.locator('.pay-ticked').getByRole('button');
/** Three that are unpaid, of 500, 600 and 700 baht. The last is the newest and first in the list. */
const three = (person: Person) => begun(person, async (at, bank, category) => {for (const [amount, back] of [[50_000, 3], [60_000, 2], [70_000, 1]]) await at.work(bank, amount, day(back), {category})});
const place = (what: Locator) => what.evaluate(node => {const {x, y, width, height} = node.getBoundingClientRect(); return [x, y, width, height].map(Math.round)});
const still = [`${day(3)} 50000 THB`, `${day(2)} 60000 THB`, `${day(1)} 70000 THB`];
/** The app loads again, and from now on these are all the rates it hears of, because the rates are everybody's. */
async function onlyRates(page: Page, rates: object[], found: object[] = []) {
  const headers = {'access-control-allow-origin': '*'}, whole = (rate: object, at: number) => ({rateId: `00000000-0000-4000-8000-00000000000${at + 1}`, source: 'bot', removedAt: null, version: 1, ...rate});
  let list = rates;
  await page.route('**/api/rates', route => route.fulfill({headers, json: {rates: list.map(whole)}}));
  await page.route('**/api/rates/find', route => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    // What was found is in the list from then on.
    list = found.length ? found : rates;
    return route.fulfill({headers, json: {rates: found.map(whole), failed: []}});
  });
  await page.reload();
}

test('two are ticked, paid with one day and one account, and taken back at once', async ({page, person}) => {
  const name = await three(person);
  // The month of yesterday, when they are paid: on the first of a month that is the last one.
  await open(page, person, `income/${day(1).slice(0, 7)}`);
  const line = await wire(page);
  await expect(boxes(page)).toHaveCount(3);
  await expect(button(page)).toHaveCount(0);
  await expect(subtotal(page)).toHaveText('');
  const rows = unpaid(page).getByRole('listitem'), before = await Promise.all([0, 1, 2].map(at => place(rows.nth(at)))), total = await place(unpaid(page).locator('.total'));
  await box(page, '500 THB').check();
  await expect(button(page)).toHaveText('Mark as Paid');
  await expect(subtotal(page)).toHaveText('500 THB500 Thai baht1 selected');
  // The rows are where they were, so the next one is under the finger.
  expect([await Promise.all([0, 1, 2].map(at => place(rows.nth(at)))), await place(unpaid(page).locator('.total'))]).toEqual([before, total]);
  await box(page, '700 THB').check();
  await expect(subtotal(page)).toHaveText('1,200 THB1,200 Thai baht2 selected');
  await expect(unpaid(page).locator('.total > div').first()).toHaveText('1,800 THB1,800 Thai baht');
  // On the line of the total, at the other end, and a little smaller.
  const [all, some] = await Promise.all([unpaid(page).locator('.total > div').first(), subtotal(page)].map(what => what.locator('.main').evaluate(node => {const {right, bottom} = node.getBoundingClientRect(); return {right, bottom, size: Number.parseFloat(getComputedStyle(node).fontSize)}})));
  expect(Math.abs(all.bottom - some.bottom)).toBeLessThan(5);
  expect(some.right).toBeGreaterThan(all.right + 50);
  expect(some.size / all.size).toBeCloseTo(.84, 2);
  await button(page).click();
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Mark 2 as Paid');
  await expect(sheet(page)).toContainText('Amount1,200 THB');
  await expect(sheet(page).getByLabel('Paid On')).toHaveValue(workDay());
  await expect(sheet(page).getByLabel('Account')).toHaveValue(await seed(person, at => at.named('Bank')));
  await sheet(page).getByLabel('Paid On').fill(day(1));
  await press(page, 'Save');
  await done(page);
  await expect(status(page, '2 marked as paid')).toBeVisible();
  await expect(rows).toHaveCount(1);
  await expect(got(page, name)).toHaveCount(2);
  await expect(boxes(page).first()).not.toBeChecked();
  await expect(button(page)).toHaveCount(0);
  // Where it is after a single one, too.
  await expect(unpaid(page).getByRole('heading')).toBeFocused();
  expect(line.sent.map(({operation}) => operation)).toEqual(['work.pay_all']);
  expect(await works(person)).toEqual([`${day(3)} 50000 THB, paid ${day(1)} 50000`, `${day(2)} 60000 THB`, `${day(1)} 70000 THB, paid ${day(1)} 70000`]);
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(status(page, '2 marked as not paid')).toBeVisible();
  await expect(rows).toHaveCount(3);
  await expect(got(page, name)).toHaveCount(0);
  await expect(unpaid(page).getByRole('checkbox', {checked: true})).toHaveCount(0);
  expect(line.sent.map(({operation}) => operation)).toEqual(['work.pay_all', 'work.unpay_all']);
  expect(await works(person)).toEqual(still);
});

test('one box ticks all of them or none, says when it is only some, and nothing moves', async ({page, person}) => {
  await three(person);
  await open(page, person, 'income');
  const rows = unpaid(page).getByRole('listitem'), places = async () => [await place(all(page)), ...await Promise.all([0, 1, 2].map(at => place(rows.nth(at))))], line = await wire(page);
  await expect(all(page)).not.toBeChecked();
  await expect(all(page)).not.toBeChecked({indeterminate: true});
  const before = await places();
  // Its circle stands over those of the rows, and a finger can hit it, also on the words.
  const circle = (what: Locator) => what.evaluate(node => {const {x, width} = (node.nextElementSibling as Element).getBoundingClientRect(); return [x, width]});
  expect(await circle(all(page))).toEqual(await circle(boxes(page).first()));
  expect((await unpaid(page).locator('.tick-all').boundingBox())?.height).toBeGreaterThanOrEqual(44);
  await unpaid(page).getByText('Select All').click();
  await expect(unpaid(page).getByRole('checkbox', {checked: true})).toHaveCount(4);
  await expect(all(page)).not.toBeChecked({indeterminate: true});
  await expect(subtotal(page)).toHaveText('1,800 THB1,800 Thai baht3 selected');
  await expect(button(page)).toHaveText('Mark 3 as Paid');
  expect(await places()).toEqual(before);
  await box(page, '600 THB').uncheck();
  // Mixed, also for a screen reader.
  await expect(all(page)).toBeChecked({indeterminate: true});
  expect(await places()).toEqual(before);
  // From there it ticks all of them, and then none, also with the keyboard.
  await all(page).focus();
  await page.keyboard.press('Space');
  await expect(subtotal(page)).toContainText('3 selected');
  await expect(all(page)).toBeChecked();
  await page.keyboard.press('Space');
  await expect(unpaid(page).getByRole('checkbox', {checked: true})).toHaveCount(0);
  await expect(subtotal(page)).toHaveText('');
  await expect(button(page)).toHaveCount(0);
  await expect(all(page)).not.toBeChecked({indeterminate: true});
  await expect(all(page)).toBeFocused();
  // Ticked one by one it is all of them, too.
  for (const each of [0, 1, 2]) await boxes(page).nth(each).check();
  await expect(all(page)).toBeChecked();
  await button(page).click();
  await press(page, 'Save');
  await done(page);
  await expect(status(page, '3 marked as paid')).toBeVisible();
  await expect(unpaid(page)).toHaveCount(0);
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(boxes(page)).toHaveCount(3);
  await expect(all(page)).not.toBeChecked();
  await expect(all(page)).not.toBeChecked({indeterminate: true});
  expect(line.sent.map(({operation}) => operation)).toEqual(['work.pay_all', 'work.unpay_all']);
  expect(await works(person)).toEqual(still);
});

test('one that has to be marked alone is left out by the box for all, which is only there for two or more', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await begun(person, async (at, bank, category) => {await at.work(bank, 500_000, day(2), {category, currency: 'KRW'}); await at.work(bank, 50_000, day(1), {category}); await at.work(bank, 60_000, day(0), {category})});
  await open(page, person, 'income');
  await onlyRates(page, []);
  await box(page, 'KRW').check();
  await all(page).click();
  await expect(box(page, 'KRW')).not.toBeChecked();
  // Not every row is ticked. A second tap clears them all the same.
  await expect(all(page)).toBeChecked({indeterminate: true});
  await all(page).click();
  await expect(unpaid(page).getByRole('checkbox', {checked: true})).toHaveCount(0);
  await expect(all(page)).not.toBeChecked({indeterminate: true});
  await all(page).click();
  await expect(subtotal(page)).toHaveText('1,100 THB1,100 Thai baht2 selected');
  await button(page).click();
  await expect(sheet(page).locator('.row-error')).toHaveCount(0);
  await tap(sheet(page).locator('.sheet-cancel'));
  await done(page);
  await box(page, '500 THB').uncheck();
  await button(page).click();
  await press(page, 'Save');
  await done(page);
  // One and one alone are left.
  await expect(boxes(page)).toHaveCount(2);
  await expect(all(page)).toHaveCount(0);
  expect((await works(person)).filter(text => text.includes('paid'))).toEqual([`${day(0)} 60000 THB, paid ${day(0)} 60000`]);
});

test('one that another device has paid while all are ticked is not ticked any more, and one that it has added is not yet', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await three(person);
  await open(page, person, 'income');
  await all(page).check();
  await other(page, async second => {
    await open(second, person, 'income');
    await item(second, '600 THB').getByRole('button').click();
    await press(second, 'Mark as Paid');
    await expect(status(second, 'Marked as paid')).toBeVisible();
  });
  await button(page).click();
  await press(page, 'Save');
  await expect(sheet(page)).toContainText('Changed on another device.');
  await press(page, 'Load Latest');
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Mark 2 as Paid');
  await tap(sheet(page).locator('.sheet-cancel'));
  await done(page);
  await expect(boxes(page)).toHaveCount(2);
  await expect(all(page)).toBeChecked();
  await seed(person, async at => {await at.work(await at.named('Bank'), 90_000, day(0), {category: await at.category(unique('Work two'), {work: true})})});
  // What is saved here loads the list again, so what the other device has added comes along.
  await item(page, '500 THB').getByRole('button').click();
  await press(page, 'Mark as Paid');
  await done(page);
  await expect(item(page, '900 THB')).toBeVisible();
  await expect(box(page, '900 THB')).not.toBeChecked();
  await expect(box(page, '700 THB')).toBeChecked();
  await expect(all(page)).toBeChecked({indeterminate: true});
});

test('all of them go, balances and the overview follow, and the default account is the one that is chosen', async ({page, person}) => {
  await begun(person, async (at, bank, category) => {await at.account('Archive'); const purse = await at.account('Purse', {type: 'cash'}); await at.prefer(purse); await at.work(bank, 50_000, day(1), {category}); await at.work(bank, 60_000, day(0), {category})});
  await open(page, person, 'income');
  for (const each of [0, 1]) await boxes(page).nth(each).check();
  await button(page).click();
  await expect(sheet(page).getByLabel('Account')).toHaveValue(await seed(person, at => at.named('Purse')));
  await press(page, 'Save');
  await done(page);
  await expect(unpaid(page)).toHaveCount(0);
  await expect(title(page)).toBeFocused();
  await expect(paid(page).locator('.total')).toContainText('1,100 THB');
  await goTo(page, 'Accounts');
  await expect(page.getByRole('main').getByRole('listitem').filter({hasText: 'Purse'})).toContainText('1,100 THB');
  await goTo(page, 'Transactions');
  await expect(page.locator('main .day li').filter({hasText: '+'})).not.toHaveCount(0);
});

test('without a default it is the account that all are for, and the one used last where they differ', async ({page, person}) => {
  await begun(person, async (at, bank, category) => {const other = await at.account('Other'); await at.work(other, 50_000, day(3), {category}); await at.work(other, 60_000, day(2), {category}); await at.work(bank, 70_000, day(1), {category})});
  const ids = await seed(person, async at => ({bank: await at.named('Bank'), other: await at.named('Other')}));
  await open(page, person, 'income');
  await box(page, '500 THB').check();
  await box(page, '600 THB').check();
  await button(page).click();
  await expect(sheet(page).getByLabel('Account')).toHaveValue(ids.other);
  await tap(sheet(page).locator('.sheet-cancel'));
  await done(page);
  // Cancelled, they are still ticked, and the focus is back at the button.
  await expect(subtotal(page)).toContainText('2 selected');
  await expect(button(page)).toBeFocused();
  await box(page, '700 THB').check();
  await button(page).click();
  await expect(sheet(page).getByLabel('Account')).toHaveValue(ids.bank);
});

test('a tap beside the box opens the entry, a swipe pays one, and the box does neither', async ({page, person}) => {
  await three(person);
  await open(page, person, 'income');
  const line = await wire(page), first = item(page, '500 THB'), target = await first.locator('.tick').boundingBox();
  expect(Math.min(target?.width ?? 0, target?.height ?? 0)).toBeGreaterThanOrEqual(44);
  await expect(first.getByRole('button').locator('input')).toHaveCount(0);
  // The whole place at the start of the row is the box, down to its corners.
  await first.locator('.tick').click({position: {x: 2, y: 2}});
  await expect(box(page, '500 THB')).toBeChecked();
  await expect(sheet(page)).toHaveCount(0);
  await box(page, '700 THB').check();
  await first.getByRole('button').click();
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Edit Work');
  await page.keyboard.press('Escape');
  await done(page);
  await expect(subtotal(page)).toContainText('2 selected');
  await drag(first.locator('.swipe > .money'), left(12, 200, 2_000));
  await expect(status(page, 'Marked as paid')).toBeVisible();
  // It is not unpaid any more, so it is not ticked either. The other one is.
  await expect(subtotal(page)).toHaveText('700 THB700 Thai baht1 selected');
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(first).toBeVisible();
  await expect(box(page, '500 THB')).not.toBeChecked();
  expect(line.sent.map(({operation}) => operation)).toEqual(['work.pay', 'work.unpay']);
  // Another month below changes nothing about them; leaving the page does.
  await page.getByRole('button', {name: 'Previous Month'}).click();
  await expect(paid(page).getByRole('heading')).toBeVisible();
  await expect(box(page, '700 THB')).toBeChecked();
  await goTo(page, 'Transactions');
  await expect(title(page)).toHaveText('Transactions');
  await goTo(page, 'Income');
  await expect(boxes(page)).toHaveCount(3);
  await expect(unpaid(page).getByRole('checkbox', {checked: true})).toHaveCount(0);
});

test('with the keyboard each box has a name of its own, and Space ticks it', async ({page, person}) => {
  const name = await three(person);
  await open(page, person, 'income');
  await expect(boxes(page).first()).toHaveAccessibleName(new RegExp(`^${name}, .+, 700 Thai baht$`));
  await boxes(page).first().focus();
  await page.keyboard.press('Space');
  await expect(boxes(page).first()).toBeChecked();
  await expect(page.getByRole('status').filter({hasText: '1 selected'})).toHaveCount(1);
  await button(page).press('Enter');
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Mark as Paid');
  await sheet(page).getByLabel('Paid On').press('Enter');
  await done(page);
  await expect(status(page, '1 marked as paid')).toHaveCount(0);
  await expect(status(page, 'Marked as paid')).toBeVisible();
});

test('a reply that got lost is asked for again as the same request, and nothing is paid twice', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await three(person);
  await open(page, person, 'income');
  const line = await wire(page);
  line.command = async (route, _, turn) => {if (turn > 1) return route.fallback(); await route.fetch(); return route.abort('connectionreset')};
  await box(page, '500 THB').check();
  await box(page, '600 THB').check();
  await button(page).click();
  await press(page, 'Save');
  await expect(sheet(page)).toContainText('it will not be saved twice');
  await expect(sheet(page).locator('[type=submit]')).toBeDisabled();
  await press(page, 'Try Again');
  await done(page);
  await expect(status(page, '2 marked as paid')).toBeVisible();
  expect(line.sent.map(({requestId}) => requestId)).toEqual([line.sent[0].requestId, line.sent[0].requestId]);
  expect(await works(person)).toEqual([`${day(3)} 50000 THB, paid ${day(0)} 50000`, `${day(2)} 60000 THB, paid ${day(0)} 60000`, `${day(1)} 70000 THB`]);
});

test('one that another device has marked as paid meanwhile stops all of them, and the rest can be paid', async ({page, person}) => {
  await three(person);
  await open(page, person, 'income');
  for (const each of [0, 1, 2]) await boxes(page).nth(each).check();
  await button(page).click();
  await other(page, async second => {
    await open(second, person, 'income');
    await drag(item(second, '600 THB').locator('.swipe > .money'), left(12, 200, 2_000));
    await expect(status(second, 'Marked as paid')).toBeVisible();
  });
  await press(page, 'Save');
  await expect(sheet(page)).toContainText('Changed on another device.');
  expect(await works(person)).toEqual([still[0], `${still[1]}, paid ${day(0)} 60000`, still[2]]);
  await press(page, 'Load Latest');
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Mark 2 as Paid');
  await expect(sheet(page)).toContainText('Amount1,200 THB');
  await press(page, 'Save');
  await done(page);
  await expect(status(page, '2 marked as paid')).toBeVisible();
  expect(await works(person)).toEqual([[3, 50_000], [2, 60_000], [1, 70_000]].map(([back, amount]) => `${day(back)} ${amount} THB, paid ${day(0)} ${amount}`));
});

test('work in another currency is paid by the rate of the day, and without one nothing is', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await begun(person, async (at, bank, category) => {await at.work(bank, 10_000, day(2), {category, currency: 'JPY'}); await at.work(bank, 50_000, day(1), {category}); await at.work(bank, 500_000, day(0), {category, currency: 'KRW'}); await at.account('Dollars', {currency: 'USD'})});
  const today = workDay(), yen = {currency: 'JPY', rateOn: today, currencyAmount: 1_000, bahtAmount: 23_000};
  await open(page, person, 'income');
  await onlyRates(page, [], [yen]);
  await box(page, 'KRW').check();
  await expect(subtotal(page)).toHaveText('1 selected1 without a rate');
  await box(page, '500 THB').check();
  await expect(subtotal(page)).toHaveText('500 THB500 Thai baht2 selected1 without a rate');
  await button(page).click();
  await expect(sheet(page).locator('.row-error')).toHaveText('No rate for KRW. Mark it as paid on its own.');
  await expect(sheet(page).locator('[type=submit]')).toBeDisabled();
  await tap(sheet(page).locator('.sheet-cancel'));
  await done(page);
  await box(page, 'KRW').uncheck();
  await box(page, 'JPY').check();
  // The rate comes while the form is open, for its day.
  await button(page).click();
  await expect(sheet(page)).toContainText('Amount2,800 THB');
  await expect(sheet(page).locator('.row-error')).toHaveCount(0);
  // An account in a currency without one has nothing that could be put into it.
  await sheet(page).getByLabel('Account').selectOption({label: 'Dollars · USD'});
  await expect(sheet(page).locator('.row-error')).toHaveText('No rate for USD. Mark these as paid on their own.');
  await sheet(page).getByLabel('Account').selectOption({label: 'Bank · THB'});
  await press(page, 'Save');
  await done(page);
  await expect(status(page, '2 marked as paid')).toBeVisible();
  expect(await works(person)).toEqual([`${day(2)} 10000 JPY, paid ${today} 230000`, `${day(1)} 50000 THB, paid ${today} 50000`, `${day(0)} 500000 KRW`]);
});

test('one alone without a rate has a form of its own, as after a swipe, where what arrived is typed', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await begun(person, async (at, bank, category) => {await at.work(bank, 500_000, day(1), {category, currency: 'KRW'}); await at.work(bank, 50_000, day(0), {category})});
  await open(page, person, 'income');
  await onlyRates(page, []);
  await box(page, 'KRW').check();
  await button(page).click();
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Mark as Paid');
  await expect(sheet(page).locator('.row-error')).toHaveCount(0);
  await expect(sheet(page).locator('[type=submit]')).toBeDisabled();
  // Cancelled, it is still ticked.
  await tap(sheet(page).locator('.sheet-cancel'));
  await done(page);
  await expect(subtotal(page)).toHaveText('1 selected1 without a rate');
  await button(page).click();
  await sheet(page).getByLabel('Paid into Bank').fill('120');
  await sheet(page).locator('[type=submit]').click();
  await done(page);
  await expect(status(page, 'Marked as paid')).toBeVisible();
  await expect(button(page)).toHaveCount(0);
  expect(await works(person)).toEqual([`${day(1)} 500000 KRW, paid ${day(0)} 12000`, `${day(0)} 50000 THB`]);
});

test('Undo leaves one out that another device has changed since, and takes back the rest', async ({page, person}) => {
  const name = await three(person), taken = async (amount: string) => other(page, async second => {
    await open(second, person, 'income');
    await got(second, amount).getByRole('button').click();
    await press(second, 'Mark as Not Paid');
    await expect(status(second, 'Marked as not paid')).toBeVisible();
  });
  await open(page, person, 'income');
  for (const each of [0, 1, 2]) await boxes(page).nth(each).check();
  await button(page).click();
  await press(page, 'Save');
  await expect(status(page, '3 marked as paid')).toBeVisible();
  await taken('500 THB');
  const undo = page.getByRole('button', {name: 'Undo'});
  await undo.click();
  await expect(status(page, '1 changed on another device. 2 marked as paid')).toBeVisible();
  // The list is up to date again, and nothing was taken back yet.
  await expect(got(page, name)).toHaveCount(2);
  await expect(item(page, '500 THB')).toBeVisible();
  expect(await works(person)).toEqual([still[0], `${still[1]}, paid ${day(0)} 60000`, `${still[2]}, paid ${day(0)} 70000`]);
  await undo.click();
  await expect(status(page, '2 marked as not paid')).toBeVisible();
  await expect(boxes(page)).toHaveCount(3);
  await expect(undo).toHaveCount(0);
  expect(await works(person)).toEqual(still);
  // Of two, both are changed. Then there is nothing left to take back.
  await box(page, '600 THB').check();
  await box(page, '700 THB').check();
  await button(page).click();
  await press(page, 'Save');
  await expect(status(page, '2 marked as paid')).toBeVisible();
  await taken('600 THB');
  await taken('700 THB');
  await undo.click();
  await expect(status(page, '1 changed on another device. 1 marked as paid')).toBeVisible();
  await undo.click();
  await expect(status(page, '2 changed on another device.')).toHaveText('2 changed on another device.');
  await expect(undo).toHaveCount(0);
  await expect(title(page)).toBeFocused();
  expect(await works(person)).toEqual(still);
});

test('into an account in another currency, what arrives there is said as well', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await begun(person, async (at, _, category) => {const dollars = await at.account('Dollars', {currency: 'USD'}); await at.work(dollars, 5_000, day(1), {category, currency: 'USD'}); await at.work(dollars, 70_000, day(0), {category})});
  await open(page, person, 'income');
  await onlyRates(page, [{currency: 'USD', rateOn: workDay(), currencyAmount: 100, bahtAmount: 3_500}]);
  for (const each of [0, 1]) await boxes(page).nth(each).check();
  await button(page).click();
  await expect(sheet(page)).toContainText('Amount2,450 THB');
  await expect(sheet(page)).toContainText('Paid Into Dollars70.00 USD');
  await press(page, 'Save');
  await done(page);
  expect(await works(person)).toEqual([`${day(1)} 5000 USD, paid ${day(0)} 5000`, `${day(0)} 70000 THB, paid ${day(0)} 2000`]);
});

test('without a connection nothing is ticked or paid, and what was ticked still is when it is back', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await three(person);
  await open(page, person, 'income');
  const line = await wire(page);
  await box(page, '500 THB').check();
  await line.lose();
  await expect(box(page, '600 THB')).toBeDisabled();
  await expect(all(page)).toBeDisabled();
  await expect(button(page)).toHaveCount(0);
  await expect(box(page, '500 THB')).toBeChecked();
  await line.back();
  await expect(button(page)).toBeVisible();
  await expect(box(page, '500 THB')).toBeChecked();
  await box(page, '600 THB').check();
  await expect(subtotal(page)).toContainText('2 selected');
});

test('in the app of the other person there are no boxes to look at, and with full control it is done for them', {tag: '@desktop-iphone'}, async ({page}) => {
  const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'});
  await begun(alex);
  await three(sam);
  await seed(sam, async at => at.prefer(await at.account('Purse')));
  await open(page, alex, 'overview', [sam]);
  await openWallet(page, sam);
  await goTo(page, 'Income');
  await expect(unpaid(page).getByRole('listitem')).toHaveCount(3);
  await expect(unpaid(page).getByRole('checkbox')).toHaveCount(0);
  await page.locator('.adders .view-exit').click();
  await openWallet(page, sam, true);
  await goTo(page, 'Income');
  await box(page, '500 THB').check();
  await box(page, '600 THB').check();
  await button(page).click();
  await expect(sheet(page).locator('.for-person')).toContainText('Sam');
  await expect(sheet(page).getByLabel('Account').locator('option:checked')).toHaveText('Purse · THB');
  await sheet(page).locator('[type=submit]').click();
  await done(page);
  await expect(status(page, '2 marked as paid')).toContainText('Sam');
  expect(await works(sam)).toEqual([`${still[0]}, paid ${day(0)} 50000`, `${still[1]}, paid ${day(0)} 60000`, still[2]]);
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(boxes(page)).toHaveCount(3);
  expect(await works(sam)).toEqual(still);
  expect(await works(alex)).toEqual([]);
});

for (const [width, height] of [[390, 700], [820, 900], [1280, 700]] as const) test(`in a long list the button is always there, below what is ticked and above the bars (${width} px)`, async ({page, person}) => {
  await begun(person, async (at, bank, category) => {for (let back = 0; back < 16; back++) await at.work(bank, 10_000 * (back + 1), day(back), {category})});
  await page.setViewportSize({width, height});
  await open(page, person, 'income');
  await expect(boxes(page)).toHaveCount(16);
  const second = unpaid(page).getByRole('listitem').nth(1), before = await place(second);
  await boxes(page).first().check();
  expect(await place(second)).toEqual(before);
  const where = () => page.evaluate(() => {
    const shown = document.querySelector('.pay-ticked button')?.getBoundingClientRect(), bar = getComputedStyle(document.querySelector('.adders') as Element).position === 'fixed' ? document.querySelector('.adders')?.getBoundingClientRect().top : innerHeight, block = document.querySelector('.unpaid')?.getBoundingClientRect();
    return shown && bar && block ? {inside: shown.top >= block.top && shown.bottom <= block.bottom, clear: shown.bottom <= bar, front: document.elementFromPoint(shown.x + shown.width / 2, shown.y + shown.height / 2)?.closest('.pay-ticked') !== null} : null;
  });
  await expect.poll(where).toEqual({inside: true, clear: true, front: true});
  // A box that the keyboard comes to is not behind it.
  for (const at of [6, 10, 15]) {
    await boxes(page).nth(at).focus();
    await expect.poll(() => page.evaluate(() => {const box = document.activeElement?.getBoundingClientRect(), over = document.querySelector('.pay-ticked button')?.getBoundingClientRect(); return box && over ? box.bottom <= over.top + 1 : null})).toBe(true);
  }
  await boxes(page).last().check();
  await expect(button(page)).toHaveText('Mark 2 as Paid');
  // After the last row, it is below it.
  await page.evaluate(() => {for (const node of [document.documentElement, document.querySelector('main') as Element]) node.scrollTop = node.scrollHeight});
  await expect.poll(() => page.evaluate(() => (document.querySelector('.pay-ticked button') as Element).getBoundingClientRect().top - (document.querySelector('.unpaid li:last-child') as Element).getBoundingClientRect().bottom)).toBeGreaterThan(0);
});

for (const [width, height, motion] of [[440, 956, 'no-preference'], [440, 956, 'reduce'], [1280, 700, 'no-preference']] as const) test(`a row that the button would lie over when it is ticked comes to stand above it, and no other moves the page (${width} px, ${motion})`, async ({page, person}) => {
  await begun(person, async (at, bank, category) => {for (let back = 0; back < 16; back++) await at.work(bank, 10_000 * (back + 1), day(back), {category})});
  await page.emulateMedia({reducedMotion: motion});
  await page.setViewportSize({width, height});
  await open(page, person, 'income');
  await expect(boxes(page)).toHaveCount(16);
  const scrolled = () => page.evaluate(() => document.documentElement.scrollTop + (document.querySelector('main') as Element).scrollTop);
  /** The place of each row as against the button, which appears with the first one. */
  await boxes(page).first().check();
  const over = await page.evaluate(() => {const top = (document.querySelector('.pay-ticked button') as Element).getBoundingClientRect().top; return [...document.querySelectorAll('.unpaid li')].map(node => node.getBoundingClientRect().bottom - top)}), covered = over.findIndex(by => by > 0);
  expect(await scrolled()).toBe(0);
  // By the mouse and nothing else: a click of the test would scroll by itself.
  const [x, y] = await place(boxes(page).nth(covered - 1));
  await page.mouse.click(x + 20, y + 20);
  await expect(boxes(page).nth(covered - 1)).toBeChecked();
  expect(await scrolled()).toBe(0);
  await boxes(page).nth(covered - 1).uncheck();
  await boxes(page).first().uncheck();
  await expect(button(page)).toHaveCount(0);
  const [side, top] = await place(boxes(page).nth(covered));
  await page.mouse.click(side + 20, top + 20);
  // Just far enough: all of it, and a little space, in whole pixels.
  const by = Math.ceil(over[covered] + 8);
  if (motion === 'reduce') expect(await scrolled()).toBe(by); else await expect.poll(scrolled).toBe(by);
  await expect(boxes(page).nth(covered)).toBeChecked();
});

test('the place for the subtotal leaves no empty line above the first row, and on a wide screen the note is one line', async ({page, person}) => {
  // Short enough for both sums to be on one line in a wide font, too.
  await begun(person, async (at, bank, category) => {await at.work(bank, 80_000, day(1), {category}); await at.work(bank, 500_000, day(0), {category, currency: 'KRW'})});
  await open(page, person, 'income');
  await onlyRates(page, []);
  await expect(boxes(page)).toHaveCount(2);
  for (const width of [390, 1280]) {
    await page.setViewportSize({width, height: 800});
    const measure = () => page.evaluate(() => {
      const [left, note, row] = ['.total > div', '.total > div small', '.unpaid li'].map(what => (document.querySelector(what) as Element).getBoundingClientRect()), style = getComputedStyle(document.querySelector('.total small') as Element);
      return {below: row.top - left.bottom, lines: Math.round(note.height / Number.parseFloat(style.lineHeight))};
    });
    await expect.poll(async () => (await measure()).lines, `${width} px`).toBe(width === 390 ? 2 : 1);
    expect((await measure()).below, `${width} px`).toBeLessThan(16);
  }
});

for (const language of ['en', 'th'] as const) test(`it fits at 320 px with the largest text in a wide font, and everything can be read (${language})`, async ({page}) => {
  test.slow();
  const person = await addPerson(language);
  await begun(person, async (at, bank, category) => {await at.work(bank, 123_456_700, day(2), {category}); await at.work(bank, 50_000, day(0), {category, currency: 'KRW'}); await at.work(bank, 98_765_400, day(1), {category})});
  await open(page, person, 'income');
  await onlyRates(page, []);
  await expect(boxes(page)).toHaveCount(3);
  await expect(unpaid(page).locator('.tick-all')).toHaveText(language === 'en' ? 'Select All' : 'เลือกทั้งหมด');
  for (const font of ['', '"DejaVu Sans"']) for (const [width, size] of [[320, '212.5%'], [320, ''], [390, ''], [820, '212.5%'], [1180, '']] as const) {
    await page.setViewportSize({width, height: 700});
    await page.evaluate(([size, font]) => {document.documentElement.style.fontSize = size; document.documentElement.style.fontFamily = font}, [size, font]);
    const where = `${width} px, text ${size || '100%'} ${font}`, rows = async () => (await unpaid(page).getByRole('listitem').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().top - (node.closest('.unpaid') as Element).getBoundingClientRect().top))).map(Math.round);
    for (const each of [0, 1, 2]) await boxes(page).nth(each).uncheck();
    const before = await rows();
    for (const each of [0, 1, 2]) {await boxes(page).nth(each).check(); expect(await rows(), `${where}, ${each + 1} ticked`).toEqual(before)}
    await expect.poll(() => misfits(page), where).toEqual({wide: false, cut: []});
    await expect.poll(() => brokenAmounts(page), where).toEqual({found: true, broken: []});
  }
  await page.setViewportSize({width: 320, height: 700});
  await page.evaluate(() => {document.documentElement.style.fontSize = '212.5%'});
  await button(page).click();
  await expect(sheet(page).locator('.row-error')).toBeVisible();
  await expect.poll(() => misfits(page), 'the form').toEqual({wide: false, cut: []});
  for (const colorScheme of ['light', 'dark'] as const) for (const contrast of ['no-preference', 'more'] as const) {
    await page.emulateMedia({colorScheme, contrast});
    expect(await faint(page, '.unpaid .total .main, .unpaid .total small, .tick-all > span, .pay-ticked span, .sheet .row-text, .sheet .row-value, .sheet .row-error, .sheet h2'), `${colorScheme}, ${contrast}`).toEqual([]);
  }
});
