import type {Page} from '@playwright/test';
import {connectOwner} from '../db/connections.ts';
import {add, addAccount, addTransfer, balance, brokenAmounts, done, drawn, goTo, onlyCancel, open, openWallet, other, press, remove, row, sheet, status, tap, title} from './ledger.ts';
import {addCurrency, addPerson, expect, type Person, signIn, test, unique} from './people.ts';
import {month, seed} from './seed.ts';

// The service worker would hide the requests from page.route.
test.use({serviceWorkers: 'block'});
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

/** The person's day, some days ago, as a date field takes it. */
const daysAgo = (days: number) => {const day = new Date(); day.setDate(day.getDate() - days); return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`};
const baht = (page: Page) => sheet(page).getByLabel('Equals in Baht'), notice = (page: Page) => page.getByRole('main').locator('[role=status]:not(dialog *)').filter({hasText: /./});
/** The visible text of a rate, without what a screen reader hears. */
const rate = (page: Page, text: string) => page.locator('li .rate').filter({hasText: text});
const saveIt = (page: Page) => tap(sheet(page).locator('[type=submit]'));
async function addRate(page: Page, code: string, foreign: string, value: string, day?: string) {
  await page.getByRole('button', {name: 'Add Rate'}).first().click();
  await sheet(page).getByRole('combobox', {name: 'Currency'}).selectOption(code);
  await sheet(page).getByLabel(`Amount in ${code}`).fill(foreign);
  await baht(page).fill(value);
  if (day) await sheet(page).getByLabel('Date').fill(day);
  await saveIt(page);
}
async function spend(page: Page, code: string, amount: string, account: string) {
  await add(page).click();
  await sheet(page).getByLabel('Currency of This Amount').selectOption(code);
  await sheet(page).getByLabel('Amount', {exact: true}).fill(amount);
  await sheet(page).getByRole('combobox', {name: 'Account'}).selectOption({label: `${account} · THB`});
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
}
/** What is stored of a person's expenses, to the satang. */
async function stored({userId}: Person) {
  const owner = await connectOwner();
  try {
    return (await owner.query(`SELECT t.original_amount::int AS original, t.baht_amount::int AS baht, e.amount::int AS line, t.is_estimate AS estimate
      FROM app.transactions t JOIN app.entries e USING (transaction_id) WHERE t.owner_user_id = $1 AND t.kind = 'expense' ORDER BY t.created_at`, [userId])).rows;
  } finally { await owner.end(); }
}

test('a rate estimates an expense, which is confirmed in one step, and values an account', async ({page}) => {
  const code = await addCurrency(), alex = await addPerson('en', {called: 'Alex'}), boss = await addPerson('en', {called: 'Boss', isSuper: true}), bank = unique('Bank'), purse = unique('Purse');
  await open(page, alex, 'accounts', [boss], [code]);
  await addAccount(page, bank);
  await addAccount(page, purse, {type: 'Cash', currency: code, opening: '45300'});
  await goTo(page, 'Settings');
  await page.getByRole('link', {name: 'Exchange Rates'}).click();
  await expect(title(page)).toHaveText('Exchange Rates');
  await expect(page.getByRole('heading', {name: 'No Rates'})).toBeVisible();
  await expect(page.getByRole('main').locator('.note').last()).toContainText('come from the Bank of Thailand');
  await page.getByRole('banner').getByRole('button', {name: 'Add Rate'}).click();
  await expect(baht(page)).toBeFocused();
  await expect(baht(page)).toHaveAttribute('inputmode', 'numeric');
  await press(page, 'Cancel');
  await addRate(page, code, '1000', '235');
  await expect(notice(page)).toContainText(`Saved 1,000 ${code} = 235 THB`);
  await expect(row(page, `1,000 ${code} =`)).toContainText(`1,000 Test ${code} equals 235 Thai baht`);

  // The last amount of this currency is filled in, and what stands for this day is replaced.
  await page.getByRole('banner').getByRole('button', {name: 'Add Rate'}).click();
  await sheet(page).getByRole('combobox', {name: 'Currency'}).selectOption(code);
  await expect(sheet(page).getByLabel(`Amount in ${code}`)).toHaveValue('1,000');
  await expect(sheet(page)).toContainText('Saving replaces');
  await press(page, 'Cancel');
  await done(page);

  await page.goto('/#overview');
  await spend(page, code, '1280', bank);
  const charged = sheet(page).getByLabel(`Charged to ${bank}`), estimate = sheet(page).getByRole('switch', {name: 'Estimate'});
  await expect(charged).toHaveValue('301');
  await expect(estimate).toBeChecked();
  await expect(sheet(page)).toContainText('Estimated with');
  await expect(sheet(page).getByRole('button', {name: 'Add Today’s Rate'})).toHaveCount(0);
  await press(page, `Save 1,280 ${code}`);
  await done(page);

  await page.getByRole('link', {name: 'Transactions'}).click();
  const way = page.getByRole('link', {name: /^Estimates to confirm/}), item = row(page, `−1,280 ${code}`);
  await expect(way).toHaveAccessibleName('Estimates to confirm, 1');
  await expect(page.getByLabel('Show').getByRole('option', {name: 'Estimates'})).toHaveCount(0);
  await way.click();
  await expect(title(page)).toHaveText('Estimates');
  await item.getByRole('button', {name: 'Confirm Food & dining, 301 Thai baht'}).click();
  await expect(item).toContainText('Confirmed');
  await expect(notice(page)).toHaveText('All amounts are confirmed.');
  const undo = item.getByRole('button', {name: 'Undo confirming Food & dining'});
  await expect(undo).toBeFocused();
  expect(await stored(alex)).toEqual([{original: 1_280, baht: 30_100, line: -30_100, estimate: false}]);
  await undo.click();
  await expect(item.getByRole('button', {name: /^Confirm/})).toBeVisible();
  expect(await stored(alex)).toEqual([{original: 1_280, baht: 30_100, line: -30_100, estimate: true}]);
  // It is still there after going back without confirming, and the focus is where the person left.
  await page.getByRole('link', {name: 'Back'}).click();
  await expect(way).toBeFocused();
  await way.click();
  await item.getByRole('button', {name: /^Confirm/}).click();
  await expect(undo).toBeVisible();
  await page.getByRole('link', {name: 'Back'}).click();
  await expect(title(page)).toBeFocused();
  await expect(way).toHaveCount(0);

  // The account in the other currency says what it is worth and by which rate.
  await goTo(page, 'Accounts');
  await row(page, purse).getByRole('link').click();
  const card = page.locator('.balance');
  await expect(card).toContainText(`45,300 ${code}`);
  await expect(card).toContainText('About 10,646 THB');
  await expect(card).toContainText(`With 1,000 ${code} = 235 THB`);
  await expect(card).toContainText('About 10,646 Thai baht');
  await expect(page.getByRole('button', {name: 'Add Today’s Rate'})).toHaveCount(0);
  await page.goto('/#rates');
  await rate(page, code).click();
  await press(page, 'Delete Rate');
  await expect(notice(page)).toContainText('Rate deleted');
  await expect(page.getByRole('heading', {name: 'No Rates'})).toBeVisible();
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(notice(page)).toContainText('Rate restored');
  await expect(rate(page, code)).toBeVisible();
  await rate(page, code).click();
  await press(page, 'Delete Rate');
  await done(page);
  await page.goto('/#accounts');
  await row(page, purse).getByRole('link').click();
  await expect(card).toContainText(`No rate for ${code}, so no value in baht.`);
  await expect(card).not.toContainText('About');
  await page.getByRole('button', {name: 'Add Today’s Rate'}).click();
  await expect(sheet(page).getByRole('combobox', {name: 'Currency'})).toHaveValue(code);
  await sheet(page).getByLabel(`Amount in ${code}`).fill('1000');
  await baht(page).fill('240');
  await saveIt(page);
  await expect(card).toContainText('About 10,872 THB');
  // The saved expense is what it was.
  expect(await stored(alex)).toEqual([{original: 1_280, baht: 30_100, line: -30_100, estimate: false}]);

  // In the view: the value and its rate, and nothing to change either with.
  await other(page, async viewer => {
    await open(viewer, boss, 'settings', [alex], [code]);
    await openWallet(viewer, alex);
    await viewer.goto('/#view/accounts');
    await row(viewer, purse).getByRole('link').click();
    await expect(viewer.locator('.balance')).toContainText('About 10,872 THB');
    await expect(viewer.locator('.balance')).toContainText(`With 1,000 ${code} = 240 THB`);
    // The records of the account can be read; there is no other button.
    await expect(viewer.locator('main button:not(.money)')).toHaveCount(0);
    for (const screen of ['rates', 'estimates']) {
      await viewer.goto(`/#view/${screen}`);
      await expect(viewer.getByRole('main').getByRole('button')).toHaveCount(0);
      await expect(viewer.getByRole('banner').getByRole('button')).toHaveCount(0);
    }
  });
});

test('a rate that is missing or old is added from within the expense', async ({page, person}) => {
  const code = await addCurrency(), bank = unique('Bank');
  await open(page, person, 'rates', [], [code]);
  await page.goto('/#accounts');
  await addAccount(page, bank);
  await spend(page, code, '1280', bank);
  const charged = sheet(page).getByLabel(`Charged to ${bank}`), field = sheet(page).getByLabel(`100 ${code} Equals`), addIt = sheet(page).getByRole('button', {name: 'Add Today’s Rate'}), save = sheet(page).getByRole('button', {name: 'Save Rate'});
  await expect(sheet(page)).toContainText(`No rate for ${code} yet.`);
  await expect(charged).toHaveValue('');
  await expect(sheet(page).getByRole('switch', {name: 'Estimate'})).not.toBeChecked();
  await addIt.click();
  await expect(field).toBeFocused();
  // Decimals are explained and not cut off.
  await field.fill('23.50');
  await expect(sheet(page)).toContainText(`Whole baht only. For an exact rate, use a larger amount in ${code}.`);
  await expect(field).toHaveValue('23.50');
  await expect(save).toBeDisabled();
  await field.fill('24');
  // Return saves the rate, not the expense.
  await field.press('Enter');
  await expect(charged).toBeFocused();
  await expect(charged).toHaveValue('307');
  await expect(status(page, `Saved 100 ${code} = 24 THB`)).toHaveCount(1);
  await expect(field).toHaveCount(0);
  expect(await stored(person)).toEqual([]);
  // For a day before the first rate there is none again. A rate from here is for that day.
  await sheet(page).getByLabel('Date').fill(daysAgo(20));
  await expect(charged).toHaveValue('');
  await tap(sheet(page).getByRole('button', {name: /^Add Rate for /}));
  await field.fill('240');
  await expect(sheet(page)).toContainText('Very different from');
  await field.fill('25');
  await expect(sheet(page)).not.toContainText('Very different from');
  await save.click();
  await expect(charged).toHaveValue('320');
  // Eight days later it is old, and says so.
  await sheet(page).getByLabel('Date').fill(daysAgo(13));
  await expect(sheet(page)).toContainText('Estimated with');
  await sheet(page).getByLabel('Date').fill(daysAgo(12));
  await expect(sheet(page)).toContainText(`Old rate: 100 ${code} = 25 THB`);
  await expect(sheet(page)).toContainText('8 days earlier.');
  await expect(charged).toHaveValue('320');
  await expect(sheet(page).getByRole('button', {name: /^Add Rate for /})).toBeVisible();
  // Return saves only the rate, also when the expense is ready, and what the person typed as charged stays.
  await charged.fill('321');
  await expect(sheet(page).getByRole('button', {name: `Save 1,280 ${code}`})).toBeEnabled();
  await tap(sheet(page).getByRole('button', {name: /^Add Rate for /}));
  await field.fill('26');
  await field.press('Enter');
  await expect(status(page, `Saved 100 ${code} = 26 THB`)).toHaveCount(1);
  await expect(charged).toHaveValue('321');
  expect(await stored(person)).toEqual([]);
  // The expense is not saved, the rates are.
  await press(page, 'Cancel');
  await tap(page.getByRole('button', {name: 'Discard Changes'}));
  await done(page);
  await page.goto('/#rates');
  await expect(row(page, `100 ${code} =`)).toHaveCount(3);
});

test('estimates are gone through with a statement at hand, and each can be undone', async ({page, person}) => {
  const code = await addCurrency(), card = unique('Card'), bank = unique('Bank');
  await open(page, person, 'rates', [], [code]);
  await addRate(page, code, '1000', '235');
  await done(page);
  await page.goto('/#accounts');
  await addAccount(page, card, {type: 'Card'});
  await addAccount(page, bank);
  for (const [amount, account] of [['1000', card], ['2000', card], ['3000', bank]] as const) {
    await spend(page, code, amount, account);
    await press(page, `Save ${amount.replace('000', ',000')} ${code}`);
    await done(page);
  }
  await page.getByRole('link', {name: 'Transactions'}).click();
  await page.getByRole('link', {name: 'Estimates to confirm, 3'}).click();
  const items = page.getByRole('main').getByRole('listitem'), item = (amount: string) => row(page, `−${amount} ${code}`), charged = sheet(page).getByLabel(`Charged to ${card}`);
  await expect(items).toHaveCount(3);
  await expect(page.getByLabel('Account').getByRole('option')).toHaveText(['All Accounts', bank, card]);
  // The line about what is left has its place from the start, and says nothing until there is something to say.
  const top = async () => (await items.first().boundingBox())?.y, before = await top(), line = page.getByRole('main').getByRole('status').filter({has: page.locator('[aria-hidden]')});
  await expect(line).toMatchAriaSnapshot('- status');
  await item('3,000').getByRole('button', {name: /^Confirm/}).click();
  await expect(item('3,000')).toContainText('Confirmed');
  expect(await top()).toBe(before);
  await item('3,000').getByRole('button', {name: /^Undo/}).click();
  await expect(item('3,000')).toContainText('Estimate');
  expect(await top()).toBe(before);
  // The real amount, typed over the estimate.
  await item('1,000').getByRole('button').first().click();
  await expect(charged).toBeFocused();
  await expect(sheet(page)).toContainText('This amount is an estimate. Correct it when the bank shows the real amount.');
  await expect(sheet(page)).not.toContainText('Based on');
  expect(await charged.evaluate((node: HTMLInputElement) => [node.selectionStart, node.selectionEnd])).toEqual([0, 3]);
  await page.keyboard.type('236.41');
  await press(page, `Save 1,000 ${code}`);
  await done(page);
  await expect(item('1,000')).toContainText('−236 THB');
  await expect(item('1,000')).toContainText('Confirmed');
  await expect(notice(page).filter({hasText: 'left'})).toHaveText('Confirmed. 2 left.');
  await item('2,000').getByRole('button', {name: /^Confirm/}).click();
  await expect(item('2,000')).toContainText('Confirmed');
  // Nothing has moved, and another look at the server moves nothing either.
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await expect(items).toHaveText([/3,000/, /2,000/, /1,000/]);
  await item('1,000').getByRole('button', {name: /^Undo/}).click();
  await expect(item('1,000')).toContainText(/−235 THB.* · Estimate/);
  await expect(notice(page).filter({hasText: 'left'})).toHaveText('Confirmed. 2 left.');
  expect((await stored(person)).map(({line, estimate}) => [line, estimate])).toEqual([[-23_500, true], [-47_000, false], [-70_500, true]]);

  // On another device one is changed, one is confirmed, and one is deleted. Nothing is confirmed that was not seen.
  await other(page, async elsewhere => {
    await open(elsewhere, person, 'transactions', [], [code]);
    await row(elsewhere, `−3,000 ${code}`).getByRole('button').click();
    await sheet(elsewhere).getByLabel('Amount', {exact: true}).fill('4000');
    await press(elsewhere, `Save 4,000 ${code}`);
    await done(elsewhere);
    await elsewhere.getByRole('link', {name: /^Estimates to confirm/}).click();
    await row(elsewhere, `−1,000 ${code}`).getByRole('button', {name: /^Confirm/}).click();
    await expect(row(elsewhere, `−1,000 ${code}`)).toContainText('Confirmed');
  });
  await item('3,000').getByRole('button', {name: /^Confirm/}).click();
  await expect(item('4,000').getByRole('alert')).toHaveText('Changed on another device.');
  await expect(item('4,000')).toContainText(/−940 THB.* · Estimate/);
  await item('1,000').getByRole('button', {name: /^Confirm/}).click();
  await expect(item('1,000')).toContainText('Confirmed');
  await expect(item('1,000').getByRole('button')).toHaveCount(1);
  // A lost answer: the same request again, and it is confirmed once.
  const sent: string[] = [];
  await page.route('**/api/commands', async route => {
    if (sent.push(route.request().postDataJSON().requestId) > 1) return route.continue();
    await route.fetch();
    await route.abort('connectionreset');
  });
  await item('4,000').getByRole('button', {name: /^Confirm/}).click();
  await expect(item('4,000').getByRole('alert')).toContainText('No reply');
  // It stands in line with the row, on a phone and beside it on a tablet.
  for (const width of [320, 820]) {
    await page.setViewportSize({width, height: 800});
    const [card, alert, again] = await Promise.all([item('4,000'), item('4,000').getByRole('alert').getByText('No reply'), item('4,000').getByRole('button', {name: 'Try Again'})].map(part => part.boundingBox()));
    if (!card || !alert || !again) throw new Error('No box');
    expect([Math.round(alert.x - card.x), card.x + card.width - again.x - again.width >= 15, card.y + card.height - again.y - again.height >= 7], `${width} px`).toEqual([16, true, true]);
  }
  await item('4,000').getByRole('button', {name: 'Try Again'}).click();
  await expect(item('4,000')).toContainText('Confirmed');
  expect(sent[1]).toBe(sent[0]);
  await expect(notice(page).filter({hasText: 'confirmed'})).toHaveText('All amounts are confirmed.');
  // Undone where it was deleted meanwhile.
  await other(page, async elsewhere => {
    await open(elsewhere, person, 'transactions', [], [code]);
    await row(elsewhere, `−2,000 ${code}`).getByRole('button').click();
    await remove(elsewhere, 'expense');
    await done(elsewhere);
  });
  await item('2,000').getByRole('button', {name: /^Undo/}).click();
  await expect(item('2,000').getByRole('alert')).toHaveText('Deleted on another device.');
  await expect(item('2,000').getByRole('button')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', {name: 'No Estimates'})).toBeVisible();
});

test('two people write down rates at once, and nobody loses one unseen', async ({page, person}) => {
  const code = await addCurrency(2), friend = await addPerson('en', {called: 'Friend'});
  await open(page, person, 'rates', [], [code]);
  await other(page, async theirs => {
    await open(theirs, friend, 'rates', [], [code]);
    await addRate(theirs, code, '100', '3625');
    await done(theirs);
    await addRate(page, code, '100', '3640');
    await expect(sheet(page).getByRole('alert')).toHaveText('Someone just saved a rate for this day.');
    await expect(sheet(page)).toContainText(`Saving replaces 100 ${code} = 3,625 THB`);
    await saveIt(page);
    await done(page);
    await expect(rate(page, code)).toHaveText(`100 ${code} = 3,640 THB`);
    // Theirs is out of date now.
    await rate(theirs, code).click();
    await expect(sheet(theirs)).toContainText('To change the currency or date, delete this rate and add another.');
    await expect(sheet(theirs).getByRole('heading')).toBeFocused();
    await baht(theirs).fill('3650');
    await saveIt(theirs);
    await expect(sheet(theirs).getByRole('alert')).toContainText('Changed on another device.');
    await press(theirs, 'Load Latest');
    await expect(baht(theirs)).toHaveValue('3,640');
    await baht(theirs).fill('3650');
    // Deleted here while it is open there.
    await rate(page, code).click();
    await press(page, 'Delete Rate');
    await done(page);
    await saveIt(theirs);
    await expect(sheet(theirs).getByRole('alert')).toHaveText('Deleted on another device.');
    await onlyCancel(theirs);
    await press(theirs, 'Cancel');
    await tap(theirs.getByRole('button', {name: 'Discard Changes'}));
    // Another one for that day is there before the Undo.
    await addRate(theirs, code, '100', '3700');
    await done(theirs);
    await page.getByRole('button', {name: 'Undo'}).click();
    await expect(notice(page)).toContainText('Someone just saved a rate for this day.');
    await expect(page.getByRole('button', {name: 'Undo'})).toHaveCount(0);
  });
});

test('a rate that someone else saves while one is typed in the expense takes over, and says so', async ({page, person}) => {
  const code = await addCurrency(), friend = await addPerson('en', {called: 'Friend'}), bank = unique('Bank');
  await open(page, person, 'accounts', [], [code]);
  await addAccount(page, bank);
  await spend(page, code, '1000', bank);
  const charged = sheet(page).getByLabel(`Charged to ${bank}`), field = sheet(page).getByLabel(`100 ${code} Equals`), told = sheet(page).getByRole('status').filter({hasText: 'Someone just saved a rate for this day.'});
  // Coming back to the app after a while asks for everything again.
  const again = async () => {const answer = page.waitForResponse('**/api/rates'); await page.clock.runFor(120_000); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await answer};
  await page.clock.install();
  await other(page, async theirs => {
    await open(theirs, friend, 'rates', [], [code]);
    await tap(sheet(page).getByRole('button', {name: 'Add Today’s Rate'}));
    await field.fill('24');
    await addRate(theirs, code, '100', '25');
    await done(theirs);
    await field.press('Enter');
    await expect(told).toBeVisible();
    await expect(field).toHaveCount(0);
    await expect(charged).toBeFocused();
    await expect(charged).toHaveValue('250');
    await expect(sheet(page)).not.toContainText('Saved 100');
    // The same when it turns up by itself, for another day.
    await sheet(page).getByLabel('Date').fill(daysAgo(20));
    await tap(sheet(page).getByRole('button', {name: /^Add Rate for /}));
    await expect(told).toHaveCount(0);
    await field.fill('27');
    await addRate(theirs, code, '100', '26', daysAgo(20));
    await done(theirs);
    await again();
    await expect(told).toBeVisible();
    await expect(charged).toBeFocused();
    await expect(charged).toHaveValue('260');
    // One that only makes the last rate less old leaves the row and what is typed there. The focus is not taken away either.
    await sheet(page).getByLabel('Date').fill(daysAgo(10));
    await tap(sheet(page).getByRole('button', {name: /^Add Rate for /}));
    await field.fill('28');
    await sheet(page).getByLabel('Note').focus();
    await addRate(theirs, code, '100', '27', daysAgo(11));
    await done(theirs);
    await again();
    await expect(charged).toHaveValue('270');
    await expect(field).toHaveValue('28');
    await addRate(theirs, code, '100', '29', daysAgo(10));
    await done(theirs);
    await again();
    await expect(told).toBeVisible();
    await expect(charged).toHaveValue('290');
    await expect(sheet(page).getByLabel('Note')).toBeFocused();
  });
  // One's own rate whose answer was lost is not somebody else's.
  await sheet(page).getByLabel('Date').fill(daysAgo(40));
  await tap(sheet(page).getByRole('button', {name: /^Add Rate for /}));
  await field.fill('30');
  await page.route('**/api/commands', async route => {await route.fetch(); await route.abort('connectionreset')});
  await field.press('Enter');
  await expect(sheet(page).getByRole('alert')).toContainText('No reply');
  await again();
  await expect(status(page, `Saved 100 ${code} = 30 THB`)).toHaveCount(1);
  await expect(told).toHaveCount(0);
  await expect(charged).toHaveValue('300');
  expect(await stored(person)).toEqual([]);
});

test('a rate that is only typed is asked about before the expense is left', async ({page, person}) => {
  const code = await addCurrency(), owner = await connectOwner(), bank = unique('Bank');
  try { await owner.query('UPDATE app.users SET default_currency = $2, version = version + 1 WHERE user_id = $1', [person.userId, code]); } finally { await owner.end(); }
  await open(page, person, 'accounts', [], [code]);
  await addAccount(page, bank);
  // Its currency is the person's own, so the rate is all that is typed.
  await add(page).click();
  await tap(sheet(page).getByRole('button', {name: 'Add Today’s Rate'}));
  await press(page, 'Cancel');
  await done(page);
  await add(page).click();
  await tap(sheet(page).getByRole('button', {name: 'Add Today’s Rate'}));
  await page.keyboard.type('24');
  await press(page, 'Cancel');
  await tap(page.getByRole('button', {name: 'Discard Changes'}));
  await done(page);
});

test('without the rates everything else works, and they are asked for again', async ({page, person}) => {
  const code = await addCurrency(), bank = unique('Bank');
  let fail = true;
  await open(page, person, 'accounts', [], [code]);
  await page.route('**/api/rates', route => fail ? route.fulfill({status: 500, json: {code: 'internal_error', requestId: 'x'}, headers: {'access-control-allow-origin': '*'}}) : route.fallback());
  await page.reload();
  await addAccount(page, bank);
  await addAccount(page, 'Purse', {type: 'Cash', currency: code, opening: '5000'});
  await spend(page, code, '1000', bank);
  // The app does not claim that there is no rate.
  await expect(sheet(page)).toContainText(`First time with ${code}.`);
  await sheet(page).getByLabel(`Charged to ${bank}`).fill('235.5');
  await press(page, `Save 1,000 ${code}`);
  await balance(page, bank).toContainText('−236 THB');
  await spend(page, code, '2000', bank);
  await expect(sheet(page).getByLabel(`Charged to ${bank}`)).toHaveValue('471');
  await expect(sheet(page)).toContainText(`Based on the last ${code} entry.`);
  await press(page, `Save 2,000 ${code}`);
  await done(page);
  await page.goto('/#rates');
  await expect(page.getByRole('alert')).toContainText('Unable to load rates.');
  await expect(page.getByRole('heading', {name: 'No Rates'})).toHaveCount(0);
  fail = false;
  await page.getByRole('button', {name: 'Try Again'}).click();
  await expect(page.getByRole('heading', {name: 'No Rates'})).toBeVisible();
});

test('the newest of many rates are shown, and an old one says so', async ({page, person}) => {
  const code = await addCurrency();
  await open(page, person, 'rates', [], [code]);
  for (const [days, value] of [[8, '231'], [9, '232'], [10, '233'], [11, '234']] as const) {
    await addRate(page, code, '1000', value, daysAgo(days));
    await done(page);
  }
  const rows = page.getByRole('main').getByRole('listitem');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toContainText('231 THB');
  await expect(rows.nth(0)).toContainText('8 days old');
  await expect(rows.nth(1)).not.toContainText('days old');
  await page.getByRole('button', {name: `Show all 4 rates for Test ${code}`}).click();
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(3)).toContainText('234 THB');
});

for (const language of ['en', 'th'] as const) {
  test(`baht is whole on every screen, seen and heard (${language})`, async ({page}) => {
    test.setTimeout(90_000);
    const code = await addCurrency(2), alex = await addPerson(language, {called: 'Alex', isSuper: true}), sam = await addPerson(language, {called: 'Sam'}), main = page.getByRole('main');
    const checked: string[] = [];
    /** All text with what only a screen reader hears, names of controls, and what stands in fields. */
    const whole = async (where: string, allowed: string[] = []) => {
      // A form that has just closed shows for a moment what was typed in it.
      await expect(page.locator('.leaving')).toHaveCount(0);
      const texts = await page.evaluate(() => {
        const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), found: string[] = [];
        for (let node = texts.nextNode(); node; node = texts.nextNode()) found.push(node.nodeValue ?? '');
        for (const node of document.querySelectorAll('[aria-label], [placeholder], [title], input')) found.push(node.getAttribute('aria-label') ?? '', node.getAttribute('placeholder') ?? '', node.getAttribute('title') ?? '', node instanceof HTMLInputElement ? node.value : '');
        return [...found, document.title];
      });
      const baht = texts.filter(text => /\d\s?(THB|Thai baht|บาท)/.test(text));
      if (baht.length) checked.push(where);
      // In a field the currency stands beside the digits; no other amount in these screens has decimals when nothing foreign is typed.
      expect(texts.filter(text => /\d[.,]\d{1,2}(?!\d)\s?(THB|Thai baht|บาท|$)/.test(text) && !allowed.includes(text) && !/^\d+\.\d+\.\d+$/.test(text)), where).toEqual([]);
    };
    const account = async (on: Page, name: string, type: string, currency: string, opening: string) => {
      await on.locator('.topbar-actions .round-button').click();
      await on.locator('dialog input').first().fill(name);
      await on.locator('dialog select').first().selectOption(type);
      await on.locator('dialog select').nth(1).selectOption(currency);
      if (opening) await on.locator('dialog .amount-value input').fill(opening);
      await tap(on.locator('dialog [type=submit]'));
      await done(on);
    };
    const entry = async (kind: number, amount: string, fill?: () => Promise<void>) => {
      if (kind < 2) await page.locator('.adder').nth(kind).click(); else await addTransfer(page, language === 'en' ? 'Transfer' : 'โอน', language === 'en' ? 'More' : 'เพิ่มเติม');
      await sheet(page).locator('.amount input').fill(amount);
      await fill?.();
      if (kind < 2) await tap(sheet(page).locator('.choices input').first());
      await tap(sheet(page).locator('[type=submit]'));
      await done(page);
    };
    await other(page, async samsPage => {await open(samsPage, sam, 'accounts', [alex]); await account(samsPage, 'Jar', 'bank', 'THB', '77.77')});
    await open(page, alex, 'accounts', [sam], [code]);
    await account(page, 'Bank', 'bank', 'THB', '1234.60');
    await whole('saved opening balance');
    await account(page, 'Card', 'card', 'THB', '0.30');
    await account(page, 'Dust', 'card', 'THB', '0.30');
    await account(page, 'Trip', 'cash', code, '100.25');
    await page.goto('/#rates');
    await page.locator('.topbar .round-button').last().click();
    await sheet(page).locator('select').selectOption(code);
    await sheet(page).locator('.amount-value input').nth(1).fill('3625');
    await whole('add rate');
    await tap(sheet(page).locator('[type=submit]'));
    await done(page);
    await whole('rates');
    await page.goto('/#accounts');
    // Every kind, each with satang.
    await entry(0, '120.50');
    await whole('saved message');
    await entry(0, '0.30');
    await entry(1, '99.99');
    const accounts = sheet(page).locator('.rows select'), from = () => accounts.first().selectOption({label: 'Bank · THB'});
    await entry(2, '10.45', async () => {await from(); await accounts.nth(1).selectOption({label: 'Card · THB'})});
    await entry(2, '20.55', async () => {await from(); await tap(sheet(page).locator('.field .segments input').nth(1))});
    await entry(0, '50.33', async () => {
      await sheet(page).locator('.chooses select').selectOption(code);
      await expect(sheet(page).locator('.amount-value input').first()).toHaveValue('1,824');
      await sheet(page).locator('.rows select').last().selectOption({label: 'Bank · THB'});
      await whole('foreign expense', ['50.33', `Save 50.33 ${code}`]);
    });
    for (const hash of ['overview', 'transactions', 'budgets', 'accounts', 'settings', 'categories', 'rates', 'estimates']) {
      await page.goto(`/#${hash}`);
      await page.waitForTimeout(200);
      await whole(hash);
    }
    // Budgets with satang spent: the figures, the sheets, and what they say.
    await page.goto('/#budgets');
    await main.locator('.primary-button').click();
    await sheet(page).locator('.budget-field input').first().fill('200');
    await sheet(page).locator('.budget-field input').nth(2).fill('90');
    await whole('several budgets');
    await tap(sheet(page).locator('[type=submit]'));
    await done(page);
    await expect(main.locator('.budget-row').first()).toContainText('200 THB');
    await whole('budgets with figures');
    await page.locator('.months button').last().click();
    await expect(main.locator('.summary')).toContainText('290 THB');
    await whole('next month');
    await page.locator('.months button').first().click();
    await main.locator('.budget-row').first().click();
    // The figures and the list are two answers, and only this screen has the row with the budget.
    await expect(main.locator('.fact')).toBeVisible();
    await expect(main.locator('.money').first()).toBeVisible();
    await whole('one category');
    await main.locator('.row-action').click();
    await whole('one budget');
    await tap(sheet(page).locator('.sheet-cancel'));
    await page.goto('/#overview');
    await expect(main.locator('.summary')).toHaveCount(2);
    await expect(main.locator('.summary').last()).toContainText('290 THB');
    await whole('overview with figures');
    await page.goto('/#transactions');
    await main.locator('select').selectOption('deleted');
    await whole('deleted');
    for (const name of ['Bank', 'Card', 'Trip']) {
      await page.goto('/#accounts');
      await main.getByRole('listitem').getByRole('link').filter({hasText: name}).click();
      await expect(page.locator('.balance')).toBeVisible();
      await expect(main.getByRole('listitem').first()).toBeVisible();
      await whole(`account ${name}`);
    }
    // Less than half a baht is nothing: no "Owed", no question before archiving. Only the sheet where it is typed has the satang.
    await page.goto('/#accounts');
    await main.getByRole('listitem').getByRole('link').filter({hasText: 'Dust'}).click();
    await expect(page.locator('.balance')).toHaveText(/^\D+0 THB0 (Thai baht|บาทไทย)$/);
    await main.getByRole('listitem').getByRole('button').click();
    await expect(sheet(page).locator('[type=submit]')).toHaveAccessibleName(/ 0\.30 THB$/);
    await tap(sheet(page).locator('.sheet-cancel'));
    await done(page);
    await main.locator('.row-action').last().click();
    await expect(sheet(page)).toContainText('0.30 THB');
    await sheet(page).locator('.amount-value input, .amount input').fill('0.70');
    await expect(sheet(page)).toContainText('0.40 THB');
    await expect(sheet(page).locator('[type=submit]')).toHaveAccessibleName(/ 0\.70 THB$/);
    await tap(sheet(page).locator('.sheet-cancel'));
    await tap(page.locator('.action-sheet-destructive'));
    await done(page);
    await page.locator('.topbar .secondary-button').click();
    await tap(sheet(page).locator('.row-action'));
    await done(page);
    await expect(title(page)).toHaveText(/^(Accounts|บัญชี)$/);
    await seed(sam, async at => {const jar = await at.account('Tin'); await at.budget(month(-1), 12_300); await at.spend(jar, 4_567, `${month()}-01`)});
    await openWallet(page, sam);
    await expect(main.locator('.summary')).toHaveCount(2);
    await expect(main.locator('.summary').first()).toContainText('53 THB');
    await expect(main.locator('.summary').last()).toContainText('46 THB');
    await whole('overview in the view');
    await main.locator('a.summary').click();
    await expect(main.locator('.months')).toBeVisible();
    await expect(main.locator('.summary')).toBeVisible();
    await whole('budgets in the view');
    await page.goto('/#view/accounts');
    await expect(main.getByRole('listitem').first()).toBeVisible();
    await expect(main).toContainText('98 THB');
    await whole('view');
    await row(page, 'Jar').getByRole('link').click();
    await expect(main.locator('li button.money').first()).toBeVisible();
    await whole('account in the view');
    await page.goto('/#view/transactions');
    await expect(main.locator('li button.money').first()).toBeVisible();
    await whole('transactions in the view');
    await page.locator('.view-exit').click();
    // What Sam received opens for reading.
    await other(page, async samsPage => {
      await open(samsPage, sam, 'transactions', [alex]);
      await samsPage.getByRole('main').getByRole('listitem').getByRole('button').first().click();
      await expect(sheet(samsPage)).toContainText('21 THB');
      await expect(sheet(samsPage)).not.toContainText('20.55');
    });
    expect(checked).toEqual(expect.arrayContaining(['saved opening balance', 'rates', 'transactions', 'accounts', 'estimates', 'account Bank', 'account Trip', 'several budgets', 'budgets with figures', 'next month', 'one category', 'one budget', 'overview with figures', 'overview in the view', 'budgets in the view', 'view', 'account in the view', 'transactions in the view']));
  });

  test(`the largest rate and value fit at any text size, also in a wide font (${language})`, async ({page}) => {
    test.setTimeout(90_000);
    const code = await addCurrency(2), whole = await addCurrency(), alex = await addPerson(language), main = page.getByRole('main');
    const account = {accountId: '10000000-0000-4000-8000-000000000001', name: 'Purse', accountType: 'bank', ownerUserId: alex.userId, currency: whole, archivedAt: null, version: 1, balance: -999_999_999_999, bahtValue: -Number.MAX_SAFE_INTEGER, rateOn: daysAgo(12), lastUsedAt: null, hasOpening: true};
    const list = [[whole, 12, 1], [code, 3, 999_999_999_999], [code, 4, 999_999_999_999]].map(([currency, days, currencyAmount], index) => ({rateId: `30000000-0000-4000-8000-00000000000${index}`, currency, rateOn: daysAgo(Number(days)), currencyAmount, bahtAmount: 999_999_999_900, removedAt: null, version: 1}));
    await open(page, alex, 'rates', [], [code]);
    const headers = {'access-control-allow-origin': '*'};
    await page.route('**/api/rates', route => route.fulfill({json: {rates: list}, headers}));
    await page.route('**/api/accounts', route => route.fulfill({json: {accounts: [account], estimateCount: 0}, headers}));
    await page.reload();
    await expect(rate(page, code).first()).toBeVisible();
    // Wider than the fonts of Apple's devices.
    await page.evaluate(() => {document.documentElement.style.fontFamily = '"DejaVu Sans"'});
    const fits = async (where: string) => {
      for (const [width, size] of [[320, ''], [320, '212.5%'], [375, ''], [375, '212.5%'], [440, '150%'], [440, '212.5%'], [820, '212.5%'], [1180, '212.5%']] as const) {
        await page.setViewportSize({width, height: 750});
        await drawn(page);
        await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
        const at = `${where}, ${width} px, text ${size || '100%'}`;
        expect(await brokenAmounts(page, [code, whole]), at).toEqual({found: true, broken: []});
        expect(await page.evaluate(() => {
          const front = document.querySelector('dialog:modal') ?? document.body;
          const small = [...front.querySelectorAll('button, a, select, input[type=text]')].filter(node => node.checkVisibility() && !node.closest('footer')).filter(node => {const {width, height} = node.getBoundingClientRect(); return width < 43.9 || height < 43.9}).map(node => node.textContent);
          const cut = [...front.querySelectorAll('.row-text, .row-value, .choices button, .adder, .note, label, .secondary-button')].filter(node => node.checkVisibility() && node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== 'inline').map(node => node.textContent);
          return {wide: [document.documentElement, front].some(node => node.scrollWidth > node.clientWidth), small, cut};
        }), at).toEqual({wide: false, small: [], cut: []});
      }
    };
    await fits('rates');
    await rate(page, code).first().click();
    await fits('edit rate');
    await tap(sheet(page).locator('.sheet-cancel'));
    await done(page);
    await page.locator('.topbar .round-button').last().click();
    await sheet(page).locator('select').selectOption(code);
    await sheet(page).locator('.amount-value input').first().fill('0.01');
    await sheet(page).locator('.amount-value input').nth(1).fill('9999999999');
    await expect(sheet(page).locator('.note .rate')).toHaveCount(1);
    await fits('add rate');
    await tap(sheet(page).locator('.sheet-cancel'));
    await tap(page.locator('.action-sheet-destructive'));
    await done(page);
    await page.goto('/#accounts');
    await main.getByRole('listitem').getByRole('link').click();
    await expect(page.locator('.balance .about')).toContainText('−90,071,992,547,410 THB');
    await fits('account');
    // In the expense: an old rate with its note, and the one that is being added.
    await page.locator('.adder').first().click();
    await sheet(page).locator('.chooses select').selectOption('THB');
    await sheet(page).locator('.amount input').fill('9999999999');
    await tap(sheet(page).locator('.rows .row-action'));
    await sheet(page).locator('.rate-inline input').fill('9999999998');
    await fits('expense with a rate');
  });
}

test('estimates fit a small phone at twice the text size, and Confirm stands beside the row on a tablet', async ({page, person}) => {
  const code = await addCurrency(), bank = unique('Household savings');
  await open(page, person, 'rates', [], [code]);
  await addRate(page, code, '1', '1');
  await done(page);
  await page.goto('/#accounts');
  await addAccount(page, bank);
  await addAccount(page, 'Second');
  await spend(page, code, '999999999', bank);
  await press(page, `Save 999,999,999 ${code}`);
  await done(page);
  await page.goto('/#estimates');
  const item = row(page, code), button = item.getByRole('button').last(), box = async () => [await item.getByRole('button').first().boundingBox(), await button.boundingBox()];
  await expect(button).toBeVisible();
  await page.evaluate(() => {document.documentElement.style.fontFamily = '"DejaVu Sans"'});
  for (const [width, size] of [[320, ''], [320, '212.5%'], [440, ''], [820, ''], [1180, '']] as const) {
    await page.setViewportSize({width, height: 750});
    await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
    expect(await brokenAmounts(page, [code]), `${width} ${size}`).toEqual({found: true, broken: []});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const [line, confirm] = await box();
    if (!line || !confirm) throw new Error('No box');
    expect(confirm.height).toBeGreaterThanOrEqual(44);
    if (width < 768) expect(confirm.y).toBeGreaterThanOrEqual(line.y + line.height);
    else expect(confirm.x).toBeGreaterThanOrEqual(line.x + line.width);
  }
});

type Row = {rateId: string; currency: string; rateOn: string; currencyAmount: number; bahtAmount: number; source: 'bot' | null; removedAt: null; version: number};
/** The bank's rates as the server would find them: `day` is the day they were published, and without any it fails. What was found is among all rates from then on. */
async function bank(page: Page, rates: Record<string, [day: string, amount: number, baht: number]>) {
  const asked: string[] = [], found = new Map<string, Row>(), now = {rates, wait: Promise.resolve() as Promise<unknown>}, headers = {'access-control-allow-origin': '*'};
  await page.route('**/api/rates', async route => {
    const response = await route.fetch(), body = await response.json();
    await route.fulfill({response, json: {...body, rates: [...(body.rates ?? []).filter(({currency}: Row) => currency in now.rates && !found.has(currency)), ...found.values()]}});
  });
  await page.route('**/api/rates/find', async route => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    const {currencies, on} = route.request().postDataJSON() as {currencies: string[]; on: string}, wait = now.wait;
    asked.push(`${currencies.join(' ')} ${on}`);
    await wait;
    for (const currency of currencies) if (now.rates[currency]) {
      const [day, currencyAmount, bahtAmount] = now.rates[currency];
      found.set(currency, {rateId: `00000000-0000-4000-8000-0000000000${currency.charCodeAt(0)}`, currency, rateOn: day, currencyAmount, bahtAmount, source: 'bot', removedAt: null, version: 1});
    }
    await route.fulfill({json: {rates: currencies.flatMap(currency => found.get(currency) ?? []), failed: currencies.filter(currency => !now.rates[currency])}, headers});
  });
  return {asked, now};
}
const shortDay = (day: string) => new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC', ...(day.slice(0, 4) !== daysAgo(0).slice(0, 4) && {year: 'numeric'})}).format(new Date(`${day}T00:00:00Z`));

test.describe('rates of the Bank of Thailand', () => {
  test('a foreign expense gets the rate of its day, says where it is from, and what was typed stays', async ({page, person}) => {
    await seed(person, async at => {await at.account('Bank')});
    await open(page, person, 'transactions');
    const {asked, now} = await bank(page, {USD: [daysAgo(2), 100_000, 3_392_700]}), slow = Promise.withResolvers<void>();
    now.wait = slow.promise;
    await spend(page, 'USD', '20', 'Bank');
    const charged = sheet(page).getByLabel('Charged to Bank'), save = sheet(page).getByRole('button', {name: /^Save/}), addOne = sheet(page).getByRole('button', {name: 'Add Today’s Rate'});
    // Not known yet: nothing is suggested, and nobody is asked to type a rate.
    await expect(charged).toHaveValue('');
    await expect(save).toBeDisabled();
    await expect(addOne).toHaveCount(0);
    const getting = sheet(page).getByText('Getting the rate…');
    await expect(getting).toBeVisible();
    // Not without an amount, nor for one that was typed.
    const amount = sheet(page).getByLabel('Amount', {exact: true});
    await amount.fill('');
    await expect(getting).toHaveCount(0);
    await amount.fill('20');
    await expect(getting).toBeVisible();
    slow.resolve();
    await expect(charged).toHaveValue('679');
    await expect(getting).toHaveCount(0);
    await expect(sheet(page).getByRole('switch', {name: 'Estimate'})).toBeChecked();
    await expect(sheet(page)).toContainText(`from ${shortDay(daysAgo(2))} (Bank of Thailand). Correct it when`);
    await expect(sheet(page).locator('.note .rate')).toHaveText('1,000 USD = 33,927 THB');
    // Asked once for a day, however often it comes back to it.
    const date = sheet(page).getByLabel('Date');
    await date.fill(daysAgo(30));
    await expect.poll(() => asked).toEqual([`USD ${daysAgo(0)}`, `USD ${daysAgo(30)}`]);
    await date.fill(daysAgo(0));
    await expect(charged).toHaveValue('679');
    await press(page, 'Save 20.00 USD');
    await done(page);
    expect(await stored(person)).toEqual([{original: 2_000, baht: 67_900, line: -67_900, estimate: true}]);
    expect(asked).toHaveLength(2);

    // A late answer changes nothing that was typed.
    const late = Promise.withResolvers<void>();
    now.wait = late.promise;
    await spend(page, 'USD', '20', 'Bank');
    await date.fill(daysAgo(1));
    await expect(getting).toBeVisible();
    await charged.fill('701.5');
    await expect(getting).toHaveCount(0);
    late.resolve();
    await expect.poll(() => asked.length).toBe(3);
    await page.waitForTimeout(300);
    await expect(charged).toHaveValue('701.5');
    await expect(sheet(page).getByRole('switch', {name: 'Estimate'})).not.toBeChecked();
    await press(page, 'Save 20.00 USD');
    await done(page);
    // Editing keeps what it was saved with, and asks nobody.
    await row(page, '702 THB').getByRole('button').click();
    await expect(charged).toHaveValue('701.50');
    await sheet(page).getByLabel('Amount', {exact: true}).fill('40');
    await expect(charged).toHaveValue('701.50');
    expect(asked).toHaveLength(3);
  });

  test('without an answer within five seconds, or with a failure, the form goes on as if nobody had been asked', async ({page, context, person}) => {
    await seed(person, async at => {await at.account('Bank')});
    await open(page, person, 'transactions');
    const {asked, now} = await bank(page, {}), never = Promise.withResolvers<void>();
    now.wait = never.promise;
    await spend(page, 'EUR', '10', 'Bank');
    const charged = sheet(page).getByLabel('Charged to Bank'), addOne = sheet(page).getByRole('button', {name: 'Add Today’s Rate'}), from = Date.now();
    await expect(addOne).toBeVisible({timeout: 8_000});
    expect(Date.now() - from).toBeGreaterThan(3_500);
    await expect(sheet(page)).toContainText('No rate for EUR yet.');
    // Late, it is still a rate.
    now.rates = {EUR: [daysAgo(0), 100_000, 3_900_000]};
    never.resolve();
    await expect(charged).toHaveValue('390');
    await expect(addOne).toHaveCount(0);
    // One that failed is asked for again by the next form; the currencies that are typed never are.
    now.wait = Promise.resolve();
    for (let turn = 0; turn < 2; turn++) {
      await press(page, 'Cancel');
      await tap(page.getByRole('button', {name: 'Discard Changes'}));
      await done(page);
      await spend(page, 'GBP', '10', 'Bank');
      await expect(addOne).toBeVisible();
    }
    await sheet(page).getByLabel('Currency of This Amount').selectOption('KRW');
    await expect(sheet(page)).toContainText('No rate for KRW yet.');
    await expect(addOne).toBeVisible();
    // Without a connection there is nobody to ask.
    await context.setOffline(true);
    await expect(sheet(page)).toContainText('Offline');
    await sheet(page).getByLabel('Currency of This Amount').selectOption('JPY');
    await expect(sheet(page)).toContainText('No rate for JPY on this device.');
    await expect(addOne).toHaveCount(0);
    expect(asked).toEqual(['EUR', 'GBP', 'GBP'].map(code => `${code} ${daysAgo(0)}`));
    await context.setOffline(false);
  });

  test('opening the app brings today’s rates for the accounts, once, and their worth follows without a word', async ({page, person}) => {
    await seed(person, async at => {await at.account('Trip', {currency: 'SGD', opening: 10_000}); await at.account('Bank', {opening: 100_000}); await at.account('Seoul', {currency: 'KRW'})});
    let accounts = 0;
    await page.route('**/api/accounts', async route => {
      const response = await route.fetch(), body = await response.json(), known = ++accounts > 1;
      if (!body.accounts) return route.fulfill({response, json: body});
      const trip = body.accounts.find(({name}: {name: string}) => name === 'Trip');
      Object.assign(trip, known ? {rateOn: daysAgo(1), bahtValue: 262_000} : {rateOn: null, bahtValue: null});
      return route.fulfill({response, json: {...body, netWorth: known ? {total: 362_000, rateOn: daysAgo(1), withoutRate: []} : {total: 100_000, rateOn: null, withoutRate: [trip.accountId]}}});
    });
    const {asked, now} = await bank(page, {SGD: [daysAgo(1), 100_000, 2_620_000]}), slow = Promise.withResolvers<void>();
    now.wait = slow.promise;
    await page.goto('/#overview');
    await signIn(page, person.email);
    const worth = page.locator('.summary').first();
    // The app does not wait for them, and offers no rate to type that may still come.
    await expect(worth).toContainText('1,000 THB');
    await expect(worth).toContainText('Not included: Trip');
    await expect(worth.getByRole('button')).toHaveCount(0);
    slow.resolve();
    await expect(worth).toContainText('3,620 THB');
    await expect(worth).not.toContainText('Not included');
    await page.evaluate(() => {dispatchEvent(new Event('online'))});
    await expect.poll(() => accounts).toBeGreaterThan(2);
    expect(asked).toEqual([`SGD ${daysAgo(0)}`]);

    // Nothing came: it can be typed, and nothing is said about it.
    now.rates = {};
    accounts = -5;
    await page.reload();
    await expect(worth.getByRole('button', {name: 'Add SGD Rate'})).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(asked).toHaveLength(2);
  });

  test('of the server, too, and the list says where each rate is from', async ({page, person}) => {
    // Every browser has a day of its own, because the rates are everybody's.
    const day = `2003-05-${String(1 + Math.floor(Math.random() * 28)).padStart(2, '0')}`, said = shortDay(day), mine = page.getByRole('listitem').filter({hasText: said});
    await seed(person, async at => {await at.account('Bank')});
    await open(page, person, 'transactions', [], ['MYR']);
    await spend(page, 'MYR', '100', 'Bank');
    await sheet(page).getByLabel('Date').fill(day);
    // 11.2345 baht for one, kept as 1,000 for 11,235.
    await expect(sheet(page).getByLabel('Charged to Bank')).toHaveValue('1,124');
    await expect(sheet(page)).toContainText(`from ${said} (Bank of Thailand)`);
    await press(page, 'Cancel');
    await tap(page.getByRole('button', {name: 'Discard Changes'}));
    await page.goto('/#rates');
    await expect(mine.locator('small')).toHaveText(new RegExp(`^${said}.* · Bank of Thailand$`));
    await expect(mine.locator('.rate')).toHaveText('1,000 MYR = 11,235 THB');
    const notes = page.getByRole('main').locator('.note');
    await expect(notes).toHaveText(['Shared list. Changes apply to everyone. Saved transactions stay as they are.', 'Rates for USD, EUR, GBP, JPY, SGD, HKD, CNY, AUD, MYR come from the Bank of Thailand through Frankfurter. Add the others yourself.']);
    // The one above the list, the other below the last rate.
    const [above, below] = [await notes.first().boundingBox(), await notes.last().boundingBox()], [first, last] = [await page.locator('main .group').first().boundingBox(), await page.locator('main .group').last().boundingBox()];
    expect((above?.y ?? 0) + (above?.height ?? 0)).toBeLessThanOrEqual(first?.y ?? 0);
    expect(below?.y).toBeGreaterThanOrEqual((last?.y ?? 0) + (last?.height ?? 0));
    // Corrected, it is a typed one.
    await mine.getByRole('button').click();
    await baht(page).fill('11300');
    await saveIt(page);
    await done(page);
    await expect(mine.locator('.rate')).toHaveText('1,000 MYR = 11,300 THB');
    await expect(mine.locator('small')).not.toContainText('Bank of Thailand');
  });

  test('in the other person’s app only the form asks, and only with full control', async ({page}) => {
    const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'});
    await seed(alex, async at => {await at.account('Mine')});
    await seed(sam, async at => {await at.account('Bank'); await at.account('Trip', {currency: 'AUD', opening: 10_000})});
    await open(page, alex, 'more', [sam]);
    const {asked} = await bank(page, {AUD: [daysAgo(0), 100_000, 2_200_000]});
    for (const control of [false, true]) {
      await openWallet(page, sam, control);
      await goTo(page, 'Accounts');
      await expect(row(page, 'Trip')).toBeVisible();
      expect(asked).toEqual([]);
      if (!control) await page.getByRole('button', {name: `Exit ${sam.name}’s wallet`}).click();
    }
    await spend(page, 'AUD', '10', 'Bank');
    await expect(sheet(page).getByLabel('Charged to Bank')).toHaveValue('220');
    expect(asked).toEqual([`AUD ${daysAgo(0)}`]);
  });
});
