// Gold accounts. In the test environment the association always says 57,600 and 57,800 baht today (synthetic-gold.ts).
import type {Page} from '@playwright/test';
import {add, addTransfer, balance, brokenAmounts, done, goTo, misfits, open as openApp, openWallet, press, remove, row, satang, sheet, status, tap, title} from './ledger.ts';
import {addPerson, expect, type Person, test} from './people.ts';
import {seed} from './seed.ts';

// The service worker would hide the requests from page.route.
test.use({serviceWorkers: 'block'});
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

/** So many days ago, as the app in the browser counts them. */
function ago(days: number): string {
  const day = new Date();
  day.setDate(day.getDate() - days);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map(part => String(part).padStart(2, '0')).join('-');
}
/** 250,000 THB in the bank, less what one purchase cost, and 3 baht of gold for 156,000 THB. */
const start = (person: Person) => seed(person, async at => {
  await at.account('Purse', {type: 'cash', opening: 450_000});
  const bank = await at.account('Main', {opening: 25_000_000}), gold = await at.account('Bars', {type: 'gold', currency: 'GLD', opening: 2_000, paid: 10_000_000, since: ago(60)});
  await at.gold(gold, bank, 1_000, 5_600_000, ago(20));
  await at.prefer(bank);
  return {bank, gold};
});
/** Every other currency is left out. */
const open = (page: Page, person: Person, screen = 'accounts', others: Person[] = []) => openApp(page, person, screen, others, ['GLD']);
const card = (page: Page) => page.locator('.balance'), field = (page: Page, label: string) => sheet(page).getByLabel(label, {exact: true}), fact = (page: Page, label: string) => page.getByRole('main').locator('.fact').filter({hasText: label}).locator('.figure');
const inSheet = (page: Page, label: string) => sheet(page).locator('.fact').filter({hasText: label}).locator('.figure');
const enter = async (page: Page) => {await row(page, 'Bars').getByRole('link').click(); await expect(title(page)).toHaveText('Bars')};
const begin = (page: Page, what: 'Buy' | 'Sell') => page.getByRole('main').getByRole('button', {name: what, exact: true}).click();
const save = (page: Page) => tap(sheet(page).locator('[type=submit]'));
const none = async (page: Page) => expect(await page.locator('body').textContent()).not.toMatch(/GLD/);
/** As the browser says it. */
const GREEN = 'rgb(20, 108, 46)', RED = 'rgb(179, 38, 30)';

test('an account for gold has no currency and begins with the gold already owned', async ({page, person}) => {
  await seed(person, async at => {await at.account('Main', {opening: 1_000_000})});
  await open(page, person);
  await page.getByRole('button', {name: 'Add Account', exact: true}).first().click();
  await field(page, 'Name').fill('Bars');
  await field(page, 'Type').selectOption('Gold');
  await expect(sheet(page).getByRole('combobox', {name: 'Currency'})).toHaveCount(0);
  await expect(sheet(page).getByRole('heading', {name: 'Gold You Already Own'})).toBeVisible();
  await field(page, 'Weight').pressSequentially('2.5');
  // What was paid has to be there, too.
  await expect(sheet(page).getByRole('button', {name: 'Save', exact: true})).toBeDisabled();
  await field(page, 'Total Paid').pressSequentially('125000');
  await field(page, 'Date').fill(ago(60));
  await save(page);
  await done(page);
  await expect(status(page, 'Saved 125,000 THB')).toBeVisible();
  await expect(page.getByRole('heading', {level: 2})).toHaveText(['Bank', 'Gold']);
  await balance(page, 'Bars').toContainText('2.5 baht gold');
  await balance(page, 'Bars').toContainText('144,000 THB');
  await enter(page);
  await expect(card(page)).toContainText('Worth Today');
  await expect(card(page).locator('.money-in')).toContainText('+19,000 THB (+15.2%)');
  await expect(card(page).locator('small')).toContainText('2.5 baht of gold');
  await expect(row(page, 'Bought 2.5')).toContainText('50,000 THB each');
  for (const name of ['Correct Balance', 'Set Opening Balance', 'Gold You Already Own']) await expect(page.getByRole('button', {name})).toHaveCount(0);
  await expect(page.getByText('Default Account')).toHaveCount(0);
  // Its type stays, and no other account becomes one.
  await page.getByRole('button', {name: 'Edit', exact: true}).click();
  await expect(sheet(page).getByRole('combobox')).toHaveCount(0);
  await expect(sheet(page)).not.toContainText('Currency');
  await press(page, 'Cancel');
  await goTo(page, 'Accounts');
  await row(page, 'Main').getByRole('link').click();
  await page.getByRole('button', {name: 'Edit', exact: true}).click();
  await expect(field(page, 'Type').getByRole('option')).toHaveText(['Cash', 'Bank', 'Card', 'Loan', 'Other']);
  await none(page);
});
test('a purchase fills in what the shops ask, follows the weight, and is paid from an account in baht', async ({page, person}) => {
  await start(person);
  await open(page, person);
  await enter(page);
  await expect(fact(page, 'Average Cost')).toContainText('52,000 THB');
  await expect(fact(page, 'Gold Price Today')).toContainText('57,600 THB');
  await begin(page, 'Buy');
  await expect(field(page, 'Weight')).toBeFocused();
  await field(page, 'Weight').pressSequentially('0.25');
  await expect(field(page, 'Price per Baht Gold')).toHaveValue('57,800');
  await expect(field(page, 'Total Paid')).toHaveValue('14,450');
  await expect(sheet(page)).toContainText('Today’s price. Change it to what you paid.');
  await expect(field(page, 'Pay From').getByRole('option')).toHaveText(['Main · THB', 'Purse · THB']);
  await field(page, 'Price per Baht Gold').fill('58000');
  await expect(field(page, 'Total Paid')).toHaveValue('14,500');
  await expect(sheet(page)).not.toContainText('Today’s price');
  // The fee of the shop: what was typed stays, whatever the weight is.
  await field(page, 'Total Paid').fill('15100');
  await field(page, 'Weight').fill('0.5');
  await expect(field(page, 'Total Paid')).toHaveValue('15,100');
  await field(page, 'Weight').fill('0.25');
  await save(page);
  await done(page);
  await expect(status(page, 'Saved 15,100 THB')).toBeVisible();
  await expect(row(page, 'Bought 0.25')).toContainText('58,000 THB each');
  await expect(row(page, 'Bought 0.25')).toContainText('58,000 Thai baht each');
  await expect(row(page, 'Bought 0.25')).toContainText('15,100 THB');
  await expect(card(page).locator('small')).toContainText('3.25 baht gold');
  await goTo(page, 'Accounts');
  await balance(page, 'Main').toContainText('178,900 THB');
  await row(page, 'Main').getByRole('link').click();
  await expect(row(page, 'Bought 0.25 baht gold')).toContainText('−15,100 THB');
  await expect(row(page, 'Bought 0.25 baht gold')).toContainText('Bars');
  await none(page);
});
test('a sale shows its cost and profit first, never takes more than there was, and its row is green or red', async ({page, person}) => {
  await start(person);
  await open(page, person);
  await enter(page);
  await begin(page, 'Sell');
  await field(page, 'Weight').pressSequentially('1');
  await expect(field(page, 'Price per Baht Gold')).toHaveValue('57,600');
  await expect(field(page, 'Total Received')).toHaveValue('57,600');
  await expect(inSheet(page, 'Cost')).toContainText('52,000 THB');
  await expect(inSheet(page, 'Profit')).toContainText('+5,600 THB');
  await expect(sheet(page)).not.toContainText('Average');
  // All of it that is sold, not of one baht.
  await field(page, 'Weight').fill('2');
  await expect(inSheet(page, 'Cost')).toContainText('104,000 THB');
  await expect(inSheet(page, 'Profit')).toContainText('+11,200 THB');
  await field(page, 'Weight').fill('1');
  await expect(inSheet(page, 'Profit').locator('.money-in')).toHaveCSS('color', GREEN);
  await field(page, 'Weight').fill('3.001');
  await expect(sheet(page).getByRole('alert')).toHaveText('Not enough gold on that day.');
  await expect(sheet(page).locator('[type=submit]')).toBeDisabled();
  // Of that day: before the second purchase there were only 2, for less.
  await field(page, 'Weight').fill('1');
  await field(page, 'Date').fill(ago(30));
  await expect(inSheet(page, 'Cost')).toContainText('50,000 THB');
  await field(page, 'Date').fill(ago(0));
  await expect(inSheet(page, 'Cost')).toContainText('52,000 THB');
  await save(page);
  await done(page);
  await expect(row(page, 'Sold 1').locator('.money-in')).toContainText('+5,600 THB');
  await expect(row(page, 'Sold 1').locator('.money-in')).toHaveCSS('color', GREEN);
  await expect(row(page, 'Sold 1').locator('.row-value small')).toHaveText('Profit');
  await expect(row(page, 'Sold 1')).toContainText('57,600 THB each');
  await expect(card(page)).toContainText('115,200 THB');
  // The same one is opened, changed and loses money.
  await row(page, 'Sold 1').getByRole('button').click();
  await expect(sheet(page)).toHaveAccessibleName('Edit Sale');
  await expect(inSheet(page, 'Cost')).toContainText('52,000 THB');
  await field(page, 'Price per Baht Gold').fill('50000');
  await expect(inSheet(page, 'Loss')).toContainText('−2,000 THB');
  await save(page);
  await done(page);
  await expect(row(page, 'Sold 1').locator('.money-out')).toContainText('−2,000 THB');
  await expect(row(page, 'Sold 1').locator('.money-out')).toHaveCSS('color', RED);
  await expect(row(page, 'Sold 1').locator('.row-value small')).toHaveText('Loss');
  await expect(row(page, 'Sold 1')).toContainText('Loss, 2,000 Thai baht');
  await goTo(page, 'Transactions');
  const sold = row(page, 'Sold 1 baht gold');
  await expect(sold).toContainText('50,000 THB');
  await expect(sold.locator('.money-in, .money-out')).toHaveCount(0);
  // A profit is never income.
  await goTo(page, 'Overview');
  await expect(page.getByRole('main')).not.toContainText('2,000');
});
test('a purchase that a later sale needs is not deleted, and another one can be taken back', async ({page, person}) => {
  const {bank, gold} = await start(person);
  await seed(person, at => at.gold(gold, bank, -2_500, 5_760_000, ago(10)));
  await open(page, person);
  await enter(page);
  await expect(row(page, 'Sold 2.5')).toContainText('+14,000 THB');
  await row(page, 'Bought 1').getByRole('button').click();
  await expect(sheet(page)).toHaveAccessibleName('Edit Purchase');
  await press(page, 'Delete Transaction');
  await expect(sheet(page).last()).toHaveAccessibleName('Delete this purchase?');
  await press(page, 'Delete');
  await expect(sheet(page).getByRole('alert')).toHaveText('Not enough gold on that day.');
  await press(page, 'Cancel');
  await done(page);
  // From the account it was paid to, the sale opens the same sheet.
  await goTo(page, 'Accounts');
  await row(page, 'Main').getByRole('link').click();
  await row(page, 'Sold 2.5 baht gold').getByRole('button').click();
  await expect(sheet(page)).toHaveAccessibleName('Edit Sale');
  await press(page, 'Delete Transaction');
  await expect(sheet(page).last()).toHaveAccessibleName('Delete this sale?');
  await press(page, 'Delete');
  await done(page);
  await expect(row(page, 'Sold 2.5')).toHaveCount(0);
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(row(page, 'Sold 2.5 baht gold')).toContainText('+144,000 THB');
});
test('the gold already owned is changed on its own sheet, and added later while there is none', async ({page, person}) => {
  await seed(person, async at => {await at.account('Main', {opening: 1_000_000}); await at.account('Bars', {type: 'gold', currency: 'GLD'})});
  await open(page, person);
  await enter(page);
  await expect(page.getByRole('button', {name: 'Sell', exact: true})).toBeDisabled();
  await page.getByRole('button', {name: 'Gold You Already Own'}).click();
  await field(page, 'Weight').pressSequentially('1');
  await field(page, 'Total Paid').pressSequentially('40000');
  await field(page, 'Date').fill(ago(90));
  await save(page);
  await done(page);
  await expect(page.getByRole('button', {name: 'Gold You Already Own'})).toHaveCount(0);
  await row(page, 'Bought 1').getByRole('button').click();
  await expect(sheet(page)).toHaveAccessibleName('Gold You Already Own');
  await expect(sheet(page)).not.toContainText('Price per Baht Gold');
  await field(page, 'Total Paid').fill('44000');
  await save(page);
  await done(page);
  await expect(fact(page, 'Average Cost')).toContainText('44,000 THB');
  await expect(row(page, 'Bought 1')).toContainText('44,000 THB each');
  // Everything is sold, but there was something: it is not offered again.
  await begin(page, 'Sell');
  await field(page, 'Weight').pressSequentially('1');
  await expect(inSheet(page, 'Profit')).toContainText('+13,600 THB');
  await save(page);
  await done(page);
  await expect(card(page)).toContainText('0 baht gold');
  await row(page, 'Bought 1').getByRole('button').click();
  await press(page, 'Cancel');
  await done(page);
  await expect(page.getByRole('button', {name: 'Gold You Already Own'})).toHaveCount(0);
});
test('gold is offered for nothing else, and where a currency is chosen it is not there', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await start(person);
  await open(page, person);
  await balance(page, 'Bars').toContainText('3 baht gold');
  const accounts = ['Main · THB', 'Purse · THB'], sorted = async (label: string) => (await field(page, label).getByRole('option').allTextContents()).filter(text => text !== 'Choose').sort();
  await add(page).click();
  expect(await sorted('Account')).toEqual(accounts);
  expect((await sorted('Currency of This Amount')).filter(text => /GLD|[Gg]old/.test(text))).toEqual([]);
  await press(page, 'Cancel');
  await add(page, 'Work').click();
  expect(await sorted('Account')).toEqual(accounts);
  await press(page, 'Cancel');
  await addTransfer(page);
  expect(await sorted('From')).toEqual(accounts);
  await expect(sheet(page)).not.toContainText('Bars');
  await press(page, 'Cancel');
  await page.evaluate(() => {location.hash = 'rates'});
  await expect(title(page)).toHaveText('Exchange Rates');
  await page.getByRole('button', {name: 'Add Rate'}).first().click();
  expect((await sorted('Currency')).filter(text => /GLD|[Gg]old/.test(text))).toEqual([]);
});
test('the price is one more entry among the rates: one amount, for one baht of gold', async ({page, person}) => {
  await start(person);
  // Far away from every other price, so it values nobody's gold, and a day of its own.
  const part = (from: number, many: number) => String(from + Math.floor(Math.random() * many)).padStart(2, '0'), day = `${part(2000, 20)}-${part(1, 12)}-${part(1, 28)}`;
  await open(page, person, 'rates');
  const group = page.locator('.group').filter({has: page.getByRole('heading', {name: 'Gold', exact: true})});
  await expect(group).toContainText('1 baht gold = 57,600 THB');
  await expect(group).toContainText('Gold Traders Association');
  await group.getByRole('button', {name: 'Add Gold Price'}).click();
  await expect(sheet(page).getByRole('combobox')).toHaveCount(0);
  await field(page, 'Price per Baht Gold').pressSequentially('7000');
  await field(page, 'Date').fill(day);
  await save(page);
  await done(page);
  await expect(status(page, 'Saved 1 baht gold = 7,000 THB')).toBeVisible();
  await none(page);
});
test('without any price there is the weight and no value', async ({page, person}) => {
  await start(person);
  const headers = {'access-control-allow-origin': '*'};
  await open(page, person, 'overview');
  await page.route('**/api/gold-price', route => route.fulfill({headers, json: {rates: [], failed: true}}));
  await page.route('**/api/rates', async route => {const response = await route.fetch(); await route.fulfill({response, json: {...await response.json(), rates: [], gold: []}})});
  await page.route('**/api/accounts', async route => {
    const response = await route.fetch(), body = await response.json(), [bars] = body.gold;
    await route.fulfill({response, json: {...body, gold: [{...bars, bahtValue: null, rateOn: null}], netWorth: {total: 19_850_000, rateOn: null, withoutRate: [bars.accountId]}}});
  });
  await page.reload();
  await goTo(page, 'Accounts');
  await expect(row(page, 'Bars').locator('.row-value')).toHaveText('3 baht gold3 baht of gold');
  await enter(page);
  await expect(card(page)).toContainText('3 baht gold');
  await expect(card(page)).not.toContainText('THB');
  await expect(page.getByRole('main').locator('.fact').filter({hasText: 'Gold Price'})).toHaveCount(0);
  await begin(page, 'Buy');
  await field(page, 'Weight').pressSequentially('1');
  await expect(field(page, 'Price per Baht Gold')).toHaveValue('');
  await expect(sheet(page).locator('[type=submit]')).toBeDisabled();
  await field(page, 'Price per Baht Gold').fill('57000');
  await expect(field(page, 'Total Paid')).toHaveValue('57,000');
  await expect(sheet(page).locator('[type=submit]')).toBeEnabled();
  await press(page, 'Cancel');
  await sheet(page).last().getByRole('button', {name: /Discard/}).click();
  await page.evaluate(() => {location.hash = 'net-worth'});
  await expect(row(page, 'Bars')).toContainText('No price. Not included.');
});
test('a price of another day says so', async ({page, person}) => {
  await start(person);
  const headers = {'access-control-allow-origin': '*'}, rate = {rateId: '00000000-0000-4000-8000-000000000001', currency: 'GLD', rateOn: ago(2), currencyAmount: 1_000, bahtAmount: 5_700_000, sellingAmount: 5_720_000, source: 'gta', removedAt: null, version: 1};
  await page.route('**/api/gold-price', route => route.fulfill({headers, json: {rates: [], failed: true}}));
  await open(page, person);
  await page.route('**/api/rates', async route => {const response = await route.fetch(); await route.fulfill({response, json: {...await response.json(), rates: [], gold: [rate]}})});
  await page.route('**/api/accounts', async route => {const response = await route.fetch(), body = await response.json(), [bars] = body.gold; await route.fulfill({response, json: {...body, gold: [{...bars, bahtValue: 17_100_000, rateOn: ago(2)}]}})});
  await page.reload();
  await enter(page);
  await expect(card(page).locator('h2')).toHaveText('Worth');
  const fact = page.getByRole('main').locator('.fact').filter({hasText: 'Gold Price'});
  await expect(fact).toContainText('57,000 THB');
  await expect(fact.locator('small')).toHaveText(/^\d+ [A-Z][a-z]+/);
  await expect(fact).not.toContainText('Today');
  await begin(page, 'Buy');
  await expect(field(page, 'Price per Baht Gold')).toHaveValue('57,200');
  await expect(sheet(page).locator('.note').first()).toHaveText(/^Price of \d+ /);
  // A day without one near it has none filled in.
  await field(page, 'Date').fill(ago(40));
  await expect(field(page, 'Price per Baht Gold')).toHaveValue('');
});
test('another person sees it read only, and with full control it is bought there', async ({page}) => {
  const boss = await addPerson('en', {isSuper: true}), person = await addPerson();
  const {bank, gold} = await start(person);
  await seed(person, at => at.gold(gold, bank, -1_000, 5_760_000, ago(1)));
  await seed(boss, async at => {await at.account('Mine')});
  await open(page, boss, 'overview', [person]);
  await openWallet(page, person);
  await goTo(page, 'Accounts');
  await enter(page);
  await expect(row(page, 'Sold 1')).toContainText('+5,600 THB');
  for (const name of ['Buy', 'Sell']) await expect(page.getByRole('main').getByRole('button', {name, exact: true})).toHaveCount(0);
  await row(page, 'Sold 1').getByRole('button').click();
  await expect(sheet(page)).toHaveAccessibleName('Sold 1 baht gold');
  for (const text of ['Price per Baht Gold', 'Total Received', 'Profit', '5,600 THB', 'Main']) await expect(sheet(page)).toContainText(text);
  await expect(sheet(page).getByRole('button', {name: /Save|Delete/})).toHaveCount(0);
  await tap(sheet(page).getByRole('button').first());
  await done(page);
  await page.locator('.view-strip').getByRole('button').or(page.getByRole('button', {name: /^Exit/})).first().click();
  await openWallet(page, person, true);
  await goTo(page, 'Accounts');
  await enter(page);
  await begin(page, 'Sell');
  await field(page, 'Weight').pressSequentially('1');
  await expect(inSheet(page, 'Profit')).toContainText('+5,600 THB');
  await press(page, 'Cancel');
  await sheet(page).last().getByRole('button', {name: /Discard/}).click();
  await done(page);
  await begin(page, 'Buy');
  await field(page, 'Weight').pressSequentially('1');
  await expect(field(page, 'Total Paid')).toHaveValue('57,800');
  await save(page);
  await done(page);
  await expect(card(page).locator('small')).toContainText('3 baht gold');
});
for (const control of [false, true]) test(`${control ? 'full control' : 'read only'}: the first price of all is got for another person's gold, too`, async ({page}) => {
  const boss = await addPerson('en', {isSuper: true}), person = await addPerson();
  await start(person);
  await seed(boss, async at => {await at.account('Mine')});
  await open(page, boss, 'overview', [person]);
  // Nobody has asked the association yet, and the one who looks has no gold.
  let asked = 0;
  await page.route('**/api/gold-price', route => {asked++; return route.fallback()});
  await page.route('**/api/rates?as=*', async route => {if (asked) return route.fallback(); const response = await route.fetch(); await route.fulfill({response, json: {...await response.json(), rates: [], gold: []}})});
  await page.route('**/api/accounts?as=*', async route => {
    if (asked) return route.fallback();
    const response = await route.fetch(), body = await response.json(), [bars] = body.gold;
    await route.fulfill({response, json: {...body, gold: [{...bars, bahtValue: null, rateOn: null}], netWorth: {total: 19_850_000, rateOn: null, withoutRate: [bars.accountId]}}});
  });
  await openWallet(page, person, control);
  await goTo(page, 'Accounts');
  await expect(row(page, 'Bars')).toContainText('172,800 THB');
  await enter(page);
  await expect(fact(page, 'Gold Price Today')).toContainText('57,600 THB');
  expect(asked).toBe(1);
});
test('among the net worth its row says what it has gained or lost, in green or red, and no other row does', async ({page, person}) => {
  const {bank, gold} = await start(person);
  await open(page, person, 'net-worth');
  const gain = row(page, 'Bars').locator('.row-text small');
  await expect(gain).toHaveCount(1);
  await expect(gain).toContainText('+16,800 THB (+10.8%)');
  await expect(gain).toContainText('Profit, 16,800 Thai baht, 10.8%');
  await expect(gain.locator('.money-in')).toHaveCSS('color', GREEN);
  await expect(page.getByRole('main').locator('.money-in, .money-out')).toHaveCount(1);
  // Bought far above the price of today, so there is a loss.
  await seed(person, at => at.gold(gold, bank, 1_000, 9_000_000, ago(1)));
  await page.reload();
  await expect(gain).toContainText('\u221215,600 THB (\u22126.3%)');
  await expect(gain.locator('.money-out')).toHaveCSS('color', RED);
  // With nothing left there is nothing to gain.
  await seed(person, at => at.gold(gold, bank, -4_000, 5_760_000, ago(0)));
  await page.reload();
  await expect(page.getByText('Accounts minus debts.')).toBeVisible();
  await expect(page.getByRole('main').locator('.money-in, .money-out')).toHaveCount(0);
});
test('without a connection gold is only looked at', {tag: '@desktop-iphone'}, async ({page, person, context}) => {
  await start(person);
  await open(page, person);
  await enter(page);
  await expect(page.getByRole('button', {name: 'Buy', exact: true})).toBeEnabled();
  await expect(row(page, 'Bought 2')).toBeVisible();
  await context.setOffline(true);
  for (const name of ['Buy', 'Sell']) await expect(page.getByRole('main').getByRole('button', {name, exact: true})).toBeDisabled();
  await expect(card(page)).toContainText('172,800 THB');
  await context.setOffline(false);
  await expect(page.getByRole('button', {name: 'Buy', exact: true})).toBeEnabled();
});
test('deleted as what it is, a purchase gives the money back', async ({page, person}) => {
  await start(person);
  await open(page, person, 'transactions');
  await row(page, 'Bought 1 baht gold').getByRole('button').click();
  await remove(page, 'purchase');
  await done(page);
  await expect(row(page, 'Bought 1 baht gold')).toHaveCount(0);
  await goTo(page, 'Accounts');
  await balance(page, 'Main').toContainText('250,000 THB');
  await balance(page, 'Bars').toContainText('2 baht gold');
});
for (const language of ['en', 'th'] as const) test(`every screen with gold fits at any size of text, in ${language}`, async ({page}) => {
  test.setTimeout(120_000);
  const person = await addPerson(language);
  const {bank, gold} = await start(person);
  await seed(person, async at => {await at.gold(gold, bank, 1_234_567, 5_780_000, ago(5)); await at.gold(gold, bank, -234_567, 5_760_000, ago(3))});
  await open(page, person);
  await expect(row(page, 'Bars')).toContainText('1,003');
  const sizes = [[320, ''], [320, '212.5%'], [390, ''], [820, '212.5%'], [1180, '']] as const, usual = page.viewportSize() ?? {width: 1280, height: 800};
  const look = async (what: string) => {
    for (const [width, size] of sizes) {
      await page.setViewportSize({width, height: 800});
      await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
      expect({what, width, size, ...await misfits(page), broken: (await brokenAmounts(page)).broken}).toEqual({what, width, size, wide: false, cut: [], broken: []});
    }
    await page.setViewportSize(usual);
    await page.evaluate(() => {document.documentElement.style.fontSize = ''});
    expect((await satang(page)).wrong).toEqual([]);
    await none(page);
  };
  await look('accounts');
  await row(page, 'Bars').getByRole('link').click();
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(4);
  await expect(page.locator('.money-in, .money-out').first()).toBeVisible();
  await look('account');
  if (language === 'th') for (const text of ['มูลค่าวันนี้', '1,003 บาท\u2060ทอง', 'ทองคำ 1,003 บาท', 'ต้นทุนเฉลี่ย', 'ราคารับซื้อวันนี้', 'บาทละ']) await expect(page.getByRole('main')).toContainText(text);
  await expect(row(page, language === 'th' ? 'ขาย' : 'Sold').locator('.row-value small')).toHaveText(language === 'th' ? 'ขาดทุน' : 'Loss');
  for (const at of [0, 1]) {
    await page.locator('.two-buttons button').nth(at).click();
    await sheet(page).locator('.amount input').pressSequentially('1002.999');
    await expect(sheet(page).locator('.amount-value input').nth(1)).toHaveValue(/^\d\d,\d{3},\d{3}$/);
    if (at) await expect(sheet(page).locator('.fact b')).toBeVisible();
    await look(at ? 'sell' : 'buy');
    await tap(sheet(page).locator('.sheet-cancel'));
    await sheet(page).last().getByRole('button').first().click();
    await done(page);
  }
  await page.evaluate(() => {location.hash = 'net-worth'});
  await expect(row(page, 'Bars')).toContainText('1,003');
  await look('net worth');
  await page.evaluate(() => {location.hash = 'rates'});
  await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible();
  await look('rates');
});
test('a weight stays on one line', async ({page, person}) => {
  await start(person);
  await open(page, person);
  await expect(row(page, 'Bars')).toContainText('3 baht gold');
  for (const [width, size] of [[320, '212.5%'], [320, ''], [390, '']] as const) {
    await page.setViewportSize({width, height: 800});
    await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
    const lines = await row(page, 'Bars').locator('.row-value span[aria-hidden]').first().evaluate(one => {const range = document.createRange(); range.selectNodeContents(one); return new Set([...range.getClientRects()].map(({top}) => Math.round(top))).size});
    expect({width, size, lines}).toEqual({width, size, lines: 1});
  }
});
