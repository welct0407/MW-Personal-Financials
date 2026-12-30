import type {Page} from '@playwright/test';
import {connectOwner} from '../db/connections.ts';
import {add, addAccount, addTransfer, balance, begin, brokenAmounts, done, drawn, goTo, misfits, onlyCancel, open, openWallet, other, press, remove, row, sheet, status, tap, title} from './ledger.ts';
import {month, seed} from './seed.ts';
import {addPerson, expect, test, unique} from './people.ts';
import {today} from './wire.ts';

// The service worker would hide the requests from page.route.
test.use({serviceWorkers: 'block'});
// The app may still be loading when a test is over.
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

test('opening balance, expense, foreign expense, transfer and delete with Undo, with the balance after each', async ({page, person}) => {
  const everyday = unique('Everyday'), cash = unique('Pocket');
  await open(page, person);
  await addAccount(page, everyday, {opening: '10000'});
  await expect(status(page, 'Saved 10,000 THB')).toBeVisible();
  await balance(page, everyday).toContainText('10,000 THB');
  await addAccount(page, cash, {type: 'Cash'});
  await balance(page, cash).toContainText('0 THB');

  // An expense: three taps and the digits. The amount has the focus.
  await page.getByRole('link', {name: 'Overview'}).click();
  await add(page).click();
  await expect(sheet(page).getByLabel('Amount', {exact: true})).toBeFocused();
  await page.keyboard.type('1250.5');
  await expect(sheet(page).getByLabel('Amount', {exact: true})).toHaveValue('1,250.5');
  await tap(sheet(page).getByRole('radio', {name: 'Groceries'}));
  await sheet(page).getByRole('combobox', {name: 'Account'}).selectOption({label: `${everyday} · THB`});
  await press(page, 'Save 1,250.50 THB');
  // The list and the message show whole baht, and "Saved 1,251 THB" would not be what the button said.
  await expect(page.getByRole('status').getByText('Saved', {exact: true})).toBeVisible();
  await page.getByRole('link', {name: 'Transactions'}).click();
  await expect(row(page, 'Groceries')).toContainText('−1,251 THB');
  await goTo(page, 'Accounts');
  await balance(page, everyday).toContainText('8,750 THB');

  // A foreign expense, the first in yen: the amount in baht has to be typed.
  await add(page).click();
  await page.keyboard.type('1,000');
  await sheet(page).getByLabel('Currency of This Amount').selectOption('JPY');
  await expect(sheet(page)).toContainText('No rate for JPY yet.');
  await tap(sheet(page).getByRole('radio', {name: 'Transport'}));
  await expect(sheet(page).getByRole('button', {name: 'Save 1,000 JPY'})).toBeDisabled();
  await sheet(page).getByLabel(`Charged to ${everyday}`).pressSequentially('235.5');
  await press(page, 'Save 1,000 JPY');
  await balance(page, everyday).toContainText('8,514 THB');

  // A transfer between the person's own accounts, and deleting it.
  await addTransfer(page);
  await expect(sheet(page).getByLabel('Transfer To')).toHaveCount(0);
  await sheet(page).getByLabel('Amount Sent').pressSequentially('500');
  await press(page, 'Save 500 THB');
  await done(page);
  await goTo(page, 'Accounts');
  await balance(page, everyday).toContainText('8,014 THB');
  await balance(page, cash).toContainText('500 THB');
  await row(page, cash).getByRole('link').click();
  await expect(title(page)).toHaveText(cash);
  // Neither the address nor the title, which the browser keeps, has a name.
  await expect(page).toHaveTitle('Account · MW Wallet TEST');
  await expect(row(page, `Transfer from ${everyday}`)).toContainText('+500 THB');
  await row(page, `Transfer from ${everyday}`).getByRole('button').click();
  await remove(page, 'transfer');
  await expect(status(page, 'Transaction deleted')).toBeVisible();
  await expect(row(page, `Transfer from ${everyday}`)).toHaveCount(0);
  await expect(page.locator('.balance')).toContainText(/\D0 Thai baht/);
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(status(page, 'Transaction restored')).toBeVisible();
  await expect(row(page, `Transfer from ${everyday}`)).toBeVisible();
  await expect(page.locator('.balance')).toContainText('500 Thai baht');
  // Whole baht is only how it is shown: every satang is there.
  const owner = await connectOwner();
  try {
    const {rows} = await owner.query('SELECT a.name, sum(e.amount)::int AS balance FROM app.entries e JOIN app.accounts a USING (account_id) JOIN app.transactions t USING (transaction_id) WHERE t.voided_at IS NULL AND a.owner_user_id = $1 GROUP BY a.name', [person.userId]);
    expect(Object.fromEntries(rows.map(item => [item.name, item.balance]))).toEqual({[everyday]: 801_400, [cash]: 50_000});
  } finally { await owner.end(); }
});

test('without a rate a foreign expense goes by the last one, is listed, and can be corrected', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const card = unique('Travel');
  await open(page, person);
  await addAccount(page, card, {type: 'Card'});
  const spend = async (yen: string, baht?: string) => {
    await add(page).click();
    await sheet(page).getByLabel('Currency of This Amount').selectOption('JPY');
    await sheet(page).getByLabel('Amount', {exact: true}).pressSequentially(yen);
    if (baht) await sheet(page).getByLabel(`Charged to ${card}`).pressSequentially(baht);
    await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  };
  const charged = sheet(page).getByLabel(`Charged to ${card}`);
  await spend('1000', '235.5');
  await press(page, 'Save 1,000 JPY');
  await spend('2000');
  await expect(charged).toHaveValue('471');
  await expect(sheet(page)).toContainText('As in the last JPY entry, from');
  await expect(sheet(page).getByRole('switch')).toHaveCount(0);
  // It follows the amount until the person types it.
  await sheet(page).getByLabel('Amount', {exact: true}).press('End');
  await page.keyboard.type('0');
  await expect(charged).toHaveValue('4,710');
  await press(page, 'Save 20,000 JPY');
  await balance(page, card).toContainText('4,946 THB');
  await balance(page, card).toContainText('Owed');
  // Listed like any other, and right once the bank's amount is typed.
  await page.getByRole('link', {name: 'Transactions'}).click();
  await expect(row(page, '−20,000 JPY')).toContainText('−4,710 THB');
  await expect(page.getByRole('main')).not.toContainText(/estimate|confirm/i);
  await row(page, '−20,000 JPY').getByRole('button').first().click();
  await expect(charged).toHaveValue('4,710');
  await charged.fill('4700');
  await press(page, 'Save 20,000 JPY');
  await done(page);
  await expect(row(page, '−20,000 JPY')).toContainText('−4,700 THB');
  await goTo(page, 'Accounts');
  await balance(page, card).toContainText('4,936 THB');
});

test('without an answer about earlier exchanges nobody is held up', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const card = unique('Dollar');
  await open(page, person);
  await addAccount(page, card, {type: 'Card', currency: 'USD'});
  await page.route('**/api/rates', route => route.abort('connectionreset'));
  await page.route('**/api/rate-hint*', route => route.abort('connectionreset'));
  await page.reload();
  await expect(page.getByRole('navigation')).toBeVisible();
  await add(page).click();
  await sheet(page).getByLabel('Currency of This Amount').selectOption('JPY');
  await sheet(page).getByLabel('Amount', {exact: true}).pressSequentially('1500');
  await expect(sheet(page)).toContainText('First time with JPY.');
  await sheet(page).getByLabel(`Charged to ${card}`).pressSequentially('9.8');
  // Neither is in baht, so its value in baht is asked for too.
  await sheet(page).getByLabel('Value in Baht').pressSequentially('320');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await press(page, 'Save 1,500 JPY');
  await balance(page, card).toContainText('9.80 USD');
});

test('each kind can be entered with the keyboard alone', async ({page, person, browserName}) => {
  test.skip(browserName !== 'chromium', 'Safari leaves buttons out of the Tab order unless the person changes a setting');
  await open(page, person);
  await addAccount(page, unique('Keys'));
  await addAccount(page, unique('Lock'));
  const focused = () => page.evaluate(() => {const node = document.activeElement as HTMLInputElement; return `${node.labels?.[0]?.textContent ?? ''}${node.getAttribute('aria-label') ?? ''}${node.type === 'submit' ? node.textContent : ''}`});
  const tabTo = async (name: string) => {
    for (let presses = 0; presses < 25; presses++) {
      if ((await focused()).includes(name)) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`Tab never reached ${name}`);
  };
  for (const kind of ['Expense', 'Income', 'Transfer'] as const) {
    const opener = kind === 'Transfer' ? page.getByRole('navigation').getByRole('button', {name: kind}) : add(page, kind);
    if (kind === 'Income') await goTo(page, kind);
    await opener.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.type('12');
    await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText(kind === 'Transfer' ? kind : `Add ${kind}`);
    if (kind !== 'Transfer') {
      await tabTo(kind === 'Expense' ? 'Food' : 'Salary');
      await page.keyboard.press('Space');
    }
    await tabTo('Save 12 THB');
    await page.keyboard.press('Enter');
    await done(page);
    await expect(opener).toBeFocused();
    await expect(status(page, 'Saved 12 THB')).toBeVisible();
  }
});

test('amounts are read as they are typed, pasted and corrected in the middle', async ({page, person}) => {
  await open(page, person);
  await addAccount(page, unique('Typed'));
  await add(page).click();
  const amount = sheet(page).getByLabel('Amount', {exact: true}), says = (text: string) => expect(sheet(page).locator('[type=submit]')).toHaveAccessibleName(text);
  await amount.pressSequentially('1,200');
  await expect(amount).toHaveValue('1,200');
  await says('Save 1,200 THB');
  // In the middle: the caret stays where the digit went in, and the digits are grouped on leaving.
  await amount.press('Home');
  await page.keyboard.type('93');
  await says('Save 931,200 THB');
  expect(await amount.evaluate((node: HTMLInputElement) => node.selectionStart)).toBe(2);
  await amount.blur();
  await expect(amount).toHaveValue('931,200');
  // Text that could mean two amounts is refused instead of guessed.
  await amount.fill('1.234,56');
  await expect(amount).toHaveAccessibleDescription('This amount is unclear. Type it again.');
  await says('Save');
  await amount.fill('๑๒๐.๕๐');
  await says('Save 120.50 THB');
  await amount.fill('99999999999999');
  await expect(amount).toHaveAccessibleDescription('The amount is too large.');
});

test('digits typed after the decimal mark never make an amount in yen larger', async ({page, person}) => {
  const tokyo = unique('Tokyo');
  await open(page, person);
  await addAccount(page, tokyo, {type: 'Cash', currency: 'JPY'});
  await add(page).click();
  const amount = sheet(page).getByLabel('Amount', {exact: true}), currency = sheet(page).getByLabel('Currency of This Amount');
  const says = (text: string) => expect(sheet(page).locator('[type=submit]')).toHaveAccessibleName(text);
  await currency.selectOption('JPY');
  await amount.focus();
  // Key by key: the field sees only its own text each time.
  for (const [key, text, label] of [['1', '1', 'Save 1 JPY'], ['2', '12', 'Save 12 JPY'], ['.', '12.', 'Save 12 JPY'], ['5', '12.', 'Save 12 JPY'], ['9', '12.', 'Save 12 JPY']]) {
    await page.keyboard.press(key);
    await expect(amount).toHaveValue(text);
    await says(label);
  }
  await amount.blur();
  await expect(amount).toHaveValue('12');
  // In the middle of the digits: what stands after the mark does not count.
  await amount.fill('1200');
  await amount.press('Home');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.type('.5');
  await says('Save 1 JPY');
  await amount.blur();
  await expect(amount).toHaveValue('1');
  // A mark alone does not stay.
  await amount.fill('');
  await amount.press('.');
  await expect(amount).toHaveValue('0.');
  await says('Save');
  await amount.blur();
  await expect(amount).toHaveValue('');
  // To yen and back, the decimals are gone and do not become whole numbers.
  await currency.selectOption('THB');
  await amount.focus();
  await page.keyboard.type('12.50');
  await says('Save 12.50 THB');
  await currency.selectOption('JPY');
  await expect(amount).toHaveValue('12');
  await says('Save 12 JPY');
  await currency.selectOption('THB');
  await says('Save 12 THB');
  await currency.selectOption('JPY');
  // What the button says is what is stored.
  await amount.fill('');
  await amount.focus();
  await page.keyboard.type('125.75');
  await sheet(page).getByLabel('Value in Baht').pressSequentially('29.5');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await press(page, 'Save 125 JPY');
  await expect(status(page, 'Saved 125 JPY')).toBeVisible();
  await balance(page, tokyo).toContainText('−125 JPY');
  const owner = await connectOwner();
  try {
    const {rows} = await owner.query('SELECT t.original_amount::int AS original, t.baht_amount::int AS baht, e.amount::int AS line FROM app.transactions t JOIN app.entries e USING (transaction_id) WHERE t.owner_user_id = $1', [person.userId]);
    expect(rows).toEqual([{original: 125, baht: 2_950, line: -125}]);
  } finally { await owner.end(); }
});

test('a balance is corrected to the real one, and its opening can be changed', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const bank = unique('Bank');
  await open(page, person);
  await addAccount(page, bank);
  await row(page, bank).getByRole('link').click();
  await page.getByRole('button', {name: 'Set Opening Balance'}).click();
  await sheet(page).getByLabel('Opening Balance').pressSequentially('100');
  await tap(sheet(page).getByRole('radio', {name: 'Overdrawn'}));
  await press(page, 'Save 100 THB');
  await expect(page.locator('.balance')).toContainText('−100 THB');
  await expect(page.getByRole('button', {name: 'Set Opening Balance'})).toHaveCount(0);
  await page.getByRole('button', {name: 'Correct Balance'}).click();
  await expect(sheet(page)).toContainText('The app shows −100 THB.');
  await tap(sheet(page).getByRole('radio', {name: 'Available'}));
  await sheet(page).getByLabel('Real Balance').pressSequentially('50');
  await expect(sheet(page)).toContainText('A correction of +150 THB will be saved.');
  await press(page, 'Save 50 THB');
  await expect(page.locator('.balance')).toContainText('50 Thai baht');
  await row(page, 'Opening Balance').getByRole('button').click();
  await tap(sheet(page).getByRole('radio', {name: 'Available'}));
  await press(page, 'Save 100 THB');
  await expect(page.locator('.balance')).toContainText('250 Thai baht');
  // An account with money in it is archived only after a question.
  await page.getByRole('button', {name: 'Edit', exact: true}).click();
  await press(page, 'Archive Account');
  await expect(page.getByRole('dialog').last()).toContainText(`${bank} still has 250 THB.`);
  await tap(page.getByRole('button', {name: 'Archive', exact: true}));
  await expect(title(page)).toHaveText('Accounts');
  await page.getByRole('button', {name: 'Undo'}).click();
  await balance(page, bank).toContainText('250 THB');
});

test('what is not certain is said: a lost answer, balances that did not load, and a delete elsewhere', async ({page, person}) => {
  const bank = unique('Unsure');
  await open(page, person);
  await addAccount(page, bank, {opening: '100'});
  // Refunds can no longer be added in the app. The ones that there are stay, and are changed and deleted as before.
  await seed(person, async at => at.refund(await at.named(bank), 2_000));
  await page.reload();
  let sent = 0, balancesFail = false;
  await page.route('**/api/commands', async route => {
    if (++sent > 1) return route.continue();
    await route.fetch();
    await route.abort('connectionreset');
  });
  await page.route('**/api/accounts', route => balancesFail ? route.abort('connectionreset') : route.continue());
  // A new expense or income would go to the waiting list (offline.spec.ts). A change of what is stored cannot.
  await page.getByRole('link', {name: 'Transactions'}).click();
  await row(page, 'Food').getByRole('button').click();
  await sheet(page).getByLabel('Amount', {exact: true}).fill('30');
  await press(page, 'Save Refund 30 THB');
  await expect(sheet(page).getByRole('alert')).toContainText('No reply');
  balancesFail = true;
  await press(page, 'Try Again');
  await done(page);
  await expect(status(page, 'Saved 30 THB')).toBeVisible();
  await expect(status(page, 'Balances could not be updated.')).toBeVisible();
  balancesFail = false;
  await page.getByRole('button', {name: 'Try Again'}).click();
  await expect(status(page, 'Balances could not be updated.')).toHaveCount(0);
  await goTo(page, 'Accounts');
  await balance(page, bank).toContainText('130 THB');
  // Deleted on the person's other device while it is open here.
  await page.getByRole('link', {name: 'Transactions'}).click();
  await row(page, 'Food').getByRole('button').click();
  await other(page, async elsewhere => {
    await open(elsewhere, person, 'transactions');
    await row(elsewhere, 'Food').getByRole('button').click();
    await remove(elsewhere, 'refund');
    await done(elsewhere);
  });
  await sheet(page).getByLabel('Note').fill('Lunch');
  await press(page, 'Save Refund 30 THB');
  await expect(sheet(page).getByRole('alert')).toHaveText('Deleted on another device.');
  await onlyCancel(page);
  await press(page, 'Cancel');
  await tap(page.getByRole('button', {name: 'Discard Changes'}));
  await expect(row(page, 'Food')).toHaveCount(0);
  await page.getByLabel('Show').selectOption('Deleted');
  await row(page, 'Food').getByRole('button', {name: /^Restore/}).click();
  await expect(page.getByRole('heading', {name: 'Nothing to Show'})).toBeVisible();
  // The same for an opening balance, and when it is this device that deletes it second.
  await page.getByLabel('Show').selectOption('All Accounts');
  await row(page, 'Opening Balance').getByRole('button').click();
  await other(page, async elsewhere => {
    await open(elsewhere, person, 'transactions');
    await row(elsewhere, 'Opening Balance').getByRole('button').click();
    await remove(elsewhere, 'opening balance');
    await done(elsewhere);
  });
  await remove(page, 'opening balance');
  await expect(sheet(page).getByRole('alert')).toHaveText('Deleted on another device.');
  await onlyCancel(page);
  await press(page, 'Cancel');
  await done(page);
});

test('a new account whose opening balance got no answer says so, and the same request is sent again', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const bank = unique('Fresh'), sent: string[] = [];
  await open(page, person);
  await page.route('**/api/commands', async route => {
    const {operation, requestId} = route.request().postDataJSON();
    if (operation !== 'transaction.create' || sent.push(requestId) > 1) return route.continue();
    await route.fetch();
    await route.abort('connectionreset');
  });
  await addAccount(page, bank, {opening: '100'});
  await expect(title(page)).toHaveText(bank);
  const notice = status(page, 'Account added. Its opening balance was not saved.');
  await notice.getByRole('button', {name: 'Try Again'}).click();
  await expect(status(page, 'Saved 100 THB')).toBeVisible();
  await expect(page.locator('.balance')).toContainText('100 Thai baht');
  await expect(row(page, 'Opening Balance')).toHaveCount(1);
  expect(sent).toHaveLength(2);
  expect(sent[1]).toBe(sent[0]);
});

test('a transfer to the other person is recorded for both, and only its sender can change it', {tag: '@desktop-iphone'}, async ({page}) => {
  const alex = await addPerson('en', {called: 'Alex'}), sam = await addPerson('en', {called: 'Sam'}), wallet = unique('Wallet'), savings = unique('Savings');
  await other(page, async samsPage => {
    await open(samsPage, sam, 'accounts', [alex]);
    await addAccount(samsPage, savings);
    const asked: string[] = [];
    page.on('request', request => {if (request.url().includes('/api/other-accounts')) asked.push(request.url())});
    await open(page, alex, 'accounts', [sam]);
    await addAccount(page, wallet, {opening: '1000'});
    await addTransfer(page);
    await expect(sheet(page)).toContainText('A transfer needs two accounts.');
    expect(asked).toHaveLength(0);
    await tap(sheet(page).getByRole('radio', {name: sam.name}));
    await expect(sheet(page).getByLabel('To Account')).toHaveValue(/./);
    await expect(sheet(page).getByLabel('To Account')).toContainText(`${savings} · THB · Bank`);
    await sheet(page).getByLabel('Amount Sent').pressSequentially('400');
    await sheet(page).getByLabel('Note').fill('Rent');
    const save = sheet(page).getByRole('button', {name: 'Save 400 THB'});
    await expect(save).toHaveAccessibleDescription(new RegExp(`^The transfer shows ${sam.name} its amount, date and note, but not the account it comes from.`));
    await save.click();
    await done(page);
    await goTo(page, 'Accounts');
    await balance(page, wallet).toContainText('600 THB');
    await page.getByRole('link', {name: 'Transactions'}).click();
    await expect(row(page, `To ${sam.name} · ${savings}`)).toContainText('−400 THB');

    // Sam sees what arrived, not where it came from, and can only read it.
    await samsPage.reload();
    await balance(samsPage, savings).toContainText('400 THB');
    await samsPage.getByRole('link', {name: 'Transactions'}).click();
    await expect(row(samsPage, `From ${alex.name}`)).toContainText('+400 THB');
    const read = async () => {
      await row(samsPage, `From ${alex.name}`).getByRole('button').click();
      await expect(sheet(samsPage)).toContainText(`This transfer is in ${alex.name}’s records. It cannot be changed here.`);
      await expect(sheet(samsPage)).toContainText('Rent');
      await expect(sheet(samsPage).getByRole('button')).toHaveText(['Close']);
      await expect(samsPage.locator('body')).not.toContainText(wallet);
      await press(samsPage, 'Close');
    };
    await read();

    await row(page, `To ${sam.name}`).getByRole('button').click();
    await expect(sheet(page)).toContainText(`Changes apply to ${sam.name} too.`);
    await sheet(page).getByLabel('Amount Sent').fill('300');
    await press(page, 'Save 300 THB');
    await done(page);
    await row(page, `To ${sam.name}`).getByRole('button').click();
    await press(page, 'Delete Transaction');
    await tap(page.getByRole('button', {name: 'Delete for Both'}));
    await expect(status(page, `Transfer deleted for you and ${sam.name}`)).toBeVisible();
    await samsPage.reload();
    await expect(samsPage.getByRole('heading', {name: 'No Transactions'})).toBeVisible();
    // The deleted one is there to explain the balance.
    await samsPage.getByLabel('Show').selectOption('Deleted');
    await read();
    await page.getByRole('button', {name: 'Undo'}).click();
    await goTo(samsPage, 'Accounts');
    await samsPage.reload();
    await balance(samsPage, savings).toContainText('300 THB');
  });
});

test('the account that a transfer to someone last went to is chosen again, while it is open', async ({page}) => {
  const alex = await addPerson('en', {called: 'Alex'}), sam = await addPerson('en', {called: 'Sam'}), [first, second, third] = ['A', 'B', 'C'].map(unique), note = 'word '.repeat(30) + 'x'.repeat(50);
  await other(page, async samsPage => {
    await open(samsPage, sam, 'accounts', [alex]);
    for (const name of [first, second, third]) await addAccount(samsPage, name);
    await open(page, alex, 'accounts', [sam]);
    await addAccount(page, unique('Wallet'));
    const to = sheet(page).getByLabel('To Account'), start = async () => {
      await addTransfer(page);
      await tap(sheet(page).getByRole('radio', {name: sam.name}));
      await sheet(page).getByLabel('Amount Sent').pressSequentially('9');
    };
    await start();
    await expect(to.locator('option:checked')).toHaveText('Choose');
    await to.selectOption({label: `${second} · THB · Bank`});
    await sheet(page).getByLabel('Note').fill(note);
    await press(page, 'Save 9 THB');
    await done(page);
    await start();
    await expect(to.locator('option:checked')).toHaveText(`${second} · THB · Bank`);
    // Closed by its owner meanwhile: it is refused, and nothing else is chosen in its place.
    await samsPage.reload();
    await row(samsPage, second).getByRole('link').click();
    await samsPage.getByRole('button', {name: 'Edit', exact: true}).click();
    await press(samsPage, 'Archive Account');
    await tap(samsPage.getByRole('button', {name: 'Archive', exact: true}));
    await expect(title(samsPage)).toHaveText('Accounts');
    await press(page, 'Save 9 THB');
    await expect(sheet(page).getByRole('alert')).toHaveText('This account is no longer available. Choose another.');
    await expect(to.locator('option:checked')).toHaveText('Choose');
    await expect(sheet(page).getByRole('button', {name: 'Save 9 THB'})).toBeDisabled();
    await to.selectOption({label: `${third} · THB · Bank`});
    await press(page, 'Save 9 THB');
    await done(page);
    // A long note is whole for the receiver.
    await samsPage.setViewportSize({width: 375, height: 750});
    await samsPage.goto('/#transactions');
    await expect(title(samsPage)).toHaveText('Transactions');
    await samsPage.reload();
    await row(samsPage, `From ${alex.name}`).last().getByRole('button').click();
    const value = sheet(samsPage).getByText('word');
    expect(await value.evaluate(node => {const box = node.getBoundingClientRect(), card = node.closest('.rows')?.getBoundingClientRect(); return card && box.left >= card.left && box.right <= card.right})).toBe(true);
  });
});

test('a long list loads 50 at a time, and what failed to load is asked for again in its place', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const account = {accountId: '10000000-0000-4000-8000-000000000000', name: 'Busy', accountType: 'bank', ownerUserId: person.userId, currency: 'THB', archivedAt: null, version: 1, balance: 5, lastUsedAt: null, hasOpening: true};
  const all = Array.from({length: 2_000}, (_, index) => ({transactionId: `20000000-0000-4000-8000-${String(index).padStart(12, '0')}`, kind: 'opening', ownerUserId: person.userId, counterpartyUserId: null, occurredOn: `2024-01-${String(28 - Math.floor(index / 75)).padStart(2, '0')}`,
    categoryId: null, originalCurrency: null, originalAmount: null, bahtAmount: null, isEstimate: false, note: `Row ${index}`, voidedAt: null, version: 1, createdAt: `2024-02-01T00:00:00.${String(999 - index % 1000).padStart(3, '0')}Z`, entries: [{lineNo: 1, accountId: account.accountId, amount: 100 + index}]}));
  const headers = {'access-control-allow-origin': '*'}, asked: string[] = [];
  let fail = false;
  await page.route('**/api/accounts', route => route.fulfill({json: {accounts: [account]}, headers}));
  await page.route('**/api/transactions?*', route => {
    const query = new URL(route.request().url()).searchParams, from = Number(query.get('before') ?? 0), limit = Number(query.get('limit'));
    asked.push(`${limit}@${from}`);
    return fail ? route.abort('connectionreset') : route.fulfill({json: {transactions: all.slice(from, from + limit), nextCursor: from + limit < all.length ? String(from + limit) : null}, headers});
  });
  await open(page, person, 'transactions');
  const rows = page.getByRole('main').getByRole('listitem'), more = page.getByRole('button', {name: 'Show More'});
  await expect(rows).toHaveCount(50);
  await more.click();
  await expect(rows).toHaveCount(100);
  fail = true;
  await more.click();
  await expect(page.getByRole('alert')).toContainText('Unable to load transactions.');
  await expect(rows).toHaveCount(100);
  fail = false;
  await page.getByRole('button', {name: 'Try Again'}).click();
  await expect(rows).toHaveCount(150);
  expect(asked).toEqual(['50@0', '50@50', '50@100', '50@100']);
});

test('no amount, note or name is kept on the device, in an address or in the console', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const name = unique('Secret'), said: string[] = [], addresses: string[] = [];
  page.on('console', message => said.push(message.text()));
  page.on('framenavigated', frame => addresses.push(frame.url()));
  page.on('request', request => addresses.push(request.url()));
  await open(page, person);
  await addAccount(page, name, {opening: '98765'});
  await row(page, name).getByRole('link').click();
  await add(page).click();
  await page.keyboard.type('43.21');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await sheet(page).getByLabel('Note').fill('Quiet lunch');
  await press(page, 'Save 43.21 THB');
  await expect(row(page, '43 THB')).toBeVisible();
  // Overview, a category in it, and what is searched for.
  await page.goto('/#overview');
  await row(page, 'Food & dining').getByRole('link').click();
  await expect(row(page, '43 THB')).toBeVisible();
  await page.goto('/#transactions');
  for (const text of ['quiet LUNCH', '43.21']) {
    await page.getByRole('searchbox', {name: 'Search'}).fill(text);
    await expect(page.getByText('1 result', {exact: true})).toBeAttached();
    await expect(row(page, '43 THB')).toBeVisible();
    await page.getByRole('button', {name: 'Clear Search'}).click();
    await expect(page.getByText('1 result', {exact: true})).toHaveCount(0);
  }
  await expect(row(page, name)).toHaveCount(2);
  const kept = JSON.stringify([said, addresses, await page.evaluate(async () => [{...localStorage}, {...sessionStorage}, await caches.keys(), (await indexedDB.databases()).length, document.title, history.state])]);
  for (const secret of [name, '98765', '98,765', '4321', '43.21', 'Quiet', 'quiet', 'LUNCH', 'dining', encodeURIComponent(name)]) expect(kept).not.toContain(secret);
});

test('each day says what it comes to, transfers apart, and only where all of the day is there', async ({page, person}) => {
  const [older, old] = [`${month(-1)}-03`, `${month(-1)}-05`], line = (day: string) => page.getByRole('main').locator('.group.day').filter({has: page.getByRole('heading', {name: day, exact: true})}).locator('.day-line > p');
  await seed(person, async at => {
    const bank = await at.account('Bank', {opening: 1_000_000}); await at.account('Cash');
    await at.spend(bank, 12_300, today(), {merchant: 'Shop'}); await at.earn(bank, 100_000, today());
    await at.spend(bank, 30_000, old, {merchant: 'Shop'}); await at.refund(bank, 5_000, {day: old});
    await at.spend(bank, 7_000, `${month(-1)}-04`, {merchant: 'Lent'}); await at.earn(bank, 7_000, `${month(-1)}-04`);
    for (let one = 0; one < 60; one++) await at.spend(bank, 1_000, older, {merchant: `Tea ${one}`});
  });
  await open(page, person, 'transactions');
  const [named, level, first] = [old, `${month(-1)}-04`, older].map(day => new Intl.DateTimeFormat('en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC', ...(day.slice(0, 4) !== today().slice(0, 4) && {year: 'numeric'})}).format(new Date(`${day}T00:00:00Z`)));
  await expect(line('Today')).toHaveText('+877 THBIn, 877 Thai baht');
  await expect(line('Today').locator('.money-in')).toBeVisible();
  await expect(line(named)).toHaveText('−250 THBOut, 250 Thai baht');
  await expect(line(named).locator('.money-out')).toBeVisible();
  await expect(line(level)).toHaveText('0 THB0 Thai baht');
  await expect(line(level).locator('.money-in, .money-out')).toHaveCount(0);
  // More of that day is still to come.
  await expect(page.getByRole('heading', {name: first, exact: true})).toBeVisible();
  await expect(line(first)).toHaveCount(0);
  await page.getByRole('button', {name: 'Show More'}).click();
  await expect(line(first)).toHaveText('−600 THBOut, 600 Thai baht');
  // An opening balance is no income.
  await expect(page.getByRole('heading', {name: '1 Jan 2020', exact: true})).toBeVisible();
  await expect(line('1 Jan 2020')).toHaveCount(0);
  // Its text stands on the line of the day's name. It follows what is added.
  expect(await line('Today').evaluate(node => {
    const bottom = (of: Element) => {const mark = document.createElement('span'); mark.style.display = 'inline-block'; of.append(mark); const at = mark.getBoundingClientRect().bottom; mark.remove(); return at};
    return Math.abs(bottom(node.firstElementChild as Element) - bottom(node.previousElementSibling as Element));
  })).toBeLessThan(1);
  await begin(page);
  await page.keyboard.type('77');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await press(page, 'Save 77 THB');
  await done(page);
  await expect(line('Today')).toHaveText('+800 THBIn, 800 Thai baht');
  // In large text it goes below the day, and stays at the right.
  const ends = () => line('Today').evaluate(node => {const own = node.getBoundingClientRect(), all = (node.parentElement as Element).getBoundingClientRect(), day = (node.previousElementSibling as Element).getBoundingClientRect(); return {right: Math.round(all.right - own.right), below: own.top >= day.bottom - 1}});
  const size = page.viewportSize();
  expect(await ends()).toEqual({right: 0, below: false});
  await page.setViewportSize({width: 320, height: 800});
  await page.evaluate(() => {document.documentElement.style.fontSize = '312.5%'});
  await expect.poll(ends).toEqual({right: 0, below: true});
  await page.evaluate(() => {document.documentElement.style.fontSize = ''});
  if (size) await page.setViewportSize(size);
  // With a search it is what was found of that day.
  await page.getByRole('main').getByRole('searchbox').fill('Shop');
  await expect(line('Today')).toHaveText('−123 THBOut, 123 Thai baht');
  // An account can be in another currency, and what was deleted counts nowhere.
  await page.goto('/#accounts');
  await row(page, 'Bank').getByRole('link').click();
  await expect(page.getByRole('heading', {name: 'Today', exact: true})).toBeVisible();
  await expect(page.locator('.day-line')).toHaveCount(0);
});

for (const language of ['en', 'th'] as const) test(`the days head the list in large, wherever transactions are, and fit (${language})`, async ({page}) => {
  const person = await addPerson(language), before = new Date(), old = '2024-09-25';
  before.setDate(before.getDate() - 1);
  const yesterday = `${before.getFullYear()}-${String(before.getMonth() + 1).padStart(2, '0')}-${String(before.getDate()).padStart(2, '0')}`;
  await seed(person, async at => {const bank = await at.account('Bank', {opening: 1_000_000}); for (const day of [today(), yesterday, old]) await at.spend(bank, 5_000, day)});
  await open(page, person, 'transactions');
  const days = page.getByRole('main').locator('.group.day').getByRole('heading', {level: 2}), sized = () => days.first().evaluate(node => {const {fontSize, color} = getComputedStyle(node); return [Number.parseFloat(fontSize) / Number.parseFloat(getComputedStyle(document.documentElement).fontSize) * 17, color === getComputedStyle(document.querySelector('h1') as Element).color]});
  await expect(days).toHaveText(language === 'en' ? ['Today', 'Yesterday', /^25 Sept? 2024$/, /^1 Jan 2020$/] : ['วันนี้', 'เมื่อวาน', /^25 ก\.ย\. /, /^1 ม\.ค\. /]);
  expect(await sized()).toEqual([20, true]);
  for (const font of ['', '"DejaVu Sans"']) for (const [width, size] of [[320, ''], [320, '312.5%'], [390, '212.5%'], [1280, '']] as const) {
    await page.setViewportSize({width, height: 800});
    await page.evaluate(([size, font]) => {document.documentElement.style.fontSize = size; document.documentElement.style.fontFamily = font}, [size, font]);
    await drawn(page);
    expect(await days.evaluateAll(all => all.filter(node => {const range = document.createRange(), {left, right} = node.getBoundingClientRect(); range.selectNodeContents(node); return [...range.getClientRects()].some(box => box.left < left - .5 || box.right > right + .5)}).map(node => node.textContent)), `${width} px, ${size} ${font}`).toEqual([]);
  }
  await page.evaluate(() => {document.documentElement.style.fontSize = ''; document.documentElement.style.fontFamily = ''});
  // The same in an account and in Deleted. Other titles stay small.
  await page.goto('/#accounts');
  await row(page, 'Bank').getByRole('link').click();
  await expect(days).toHaveCount(4);
  expect(await sized()).toEqual([20, true]);
  await page.goto('/#net-worth');
  await expect(page.locator('.group > h2').first()).toBeVisible();
  expect(await page.locator('.group:not(.day) > h2').first().evaluate(node => getComputedStyle(node).fontSize)).toBe('13px');
});

for (const language of ['en', 'th'] as const) {
  test(`at 375 px and twice the text size nothing is cut off or too wide (${language})`, async ({page}) => {
    test.slow();
    const alex = await addPerson(language, {called: 'Alex', isSuper: true}), sam = await addPerson(language, {called: 'Sam'}), name = 'Household savings account', food = await seed(sam, at => at.idOf('Food & dining'));
    await page.setViewportSize({width: 375, height: 750});
    await open(page, alex, 'accounts', [sam]);
    await page.evaluate(() => {document.documentElement.style.fontSize = '212.5%'});
    const fits = async (where: string) => {
      expect(await misfits(page), where).toEqual({wide: false, cut: []});
    };
    const main = page.getByRole('main');
    await main.getByRole('button').click();
    await sheet(page).locator('input[type=text]').first().fill(name);
    await sheet(page).locator('.amount-field input').fill('9999999999.99');
    await fits('add account');
    await tap(sheet(page).locator('[type=submit]'));
    await done(page);
    await fits('accounts');
    await page.locator('.adder').nth(1).click();
    await fits('income');
    await tap(sheet(page).locator('.sheet-cancel'));
    await page.locator('.adder').first().click();
    await sheet(page).locator('.amount input').fill('9999999.99');
    await sheet(page).locator('.chooses select').selectOption('JPY');
    await sheet(page).locator('.amount-field input').fill('2222222.22');
    await fits('foreign expense');
    await tap(sheet(page).locator('.choices input').first());
    await tap(sheet(page).locator('[type=submit]'));
    await done(page);
    await page.goto('/#transactions');
    await expect(main.getByRole('listitem').first()).toBeVisible();
    await fits('transactions');
    await page.goto('/#accounts');
    await main.getByRole('listitem').getByRole('link').click();
    await expect(title(page)).toHaveText(name);
    await fits('account');
    await page.goto('/#settings');
    await fits('settings');
    await page.goto('/#more');
    await fits('more');
    for (const control of [false, true]) {
      await openWallet(page, sam, control);
      for (const screen of ['overview', 'transactions', 'accounts', 'more', 'settings', 'categories', `category/${food}/${month()}`]) {
        await page.evaluate(to => {location.hash = to}, `view/${screen}`);
        await expect(page.locator('main .connecting')).toHaveCount(0);
        await expect(page.locator('.view-strip')).toBeVisible();
        await fits(`${control ? 'control' : 'view'}, ${screen}`);
      }
      await page.locator('.view-exit, .strip-exit').click();
      await expect(page.locator('.view-strip')).toHaveCount(0);
    }
  });
}

for (const language of ['en', 'th'] as const) {
  test(`the largest amounts are never split or cut, at any text size (${language})`, async ({page}) => {
    test.setTimeout(90_000);
    const alex = await addPerson(language, {called: 'Alex', isSuper: true}), sam = await addPerson(language, {called: 'Sam'}), main = page.getByRole('main'), large = '999999999999';
    const whole = async (where: string) => {
      // Wider than the fonts of Apple's devices.
      await page.evaluate(() => {document.documentElement.style.fontFamily = '"DejaVu Sans"'});
      for (const [width, size] of [[320, ''], [320, '212.5%'], [375, ''], [375, '212.5%'], [440, '150%'], [440, '212.5%'], [820, '212.5%'], [1180, '212.5%']] as const) {
        await page.setViewportSize({width, height: 750});
        await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
        expect(await brokenAmounts(page), `${where}, ${width} px, text ${size || '100%'}`).toEqual({found: true, broken: []});
      }
    };
    const field = (index: number) => sheet(page).locator('.amount-value input').nth(index), save = async () => {await tap(sheet(page).locator('[type=submit]')); await done(page)};
    const make = async (on: Page, name: string, currency: string, type: string, opening: string) => {
      await on.locator('.topbar-actions .round-button').click();
      await on.locator('dialog input[type=text]').first().fill(name);
      await on.locator('dialog select').first().selectOption(type);
      await on.locator('dialog select').nth(1).selectOption(currency);
      if (opening) await on.locator('dialog .amount-value input').fill(opening);
      if (on === page && opening) await whole(`add account ${name}`);
      await tap(on.locator('dialog [type=submit]'));
      await done(on);
    };
    await other(page, async samsPage => {await open(samsPage, sam, 'accounts', [alex]); await make(samsPage, 'Yen', 'JPY', 'cash', large)});
    await open(page, alex, 'accounts', [sam]);
    await make(page, 'Everyday', 'THB', 'bank', '9999999999.99');
    await make(page, 'Tokyo', 'JPY', 'cash', large);
    // The sheet closes before the list has the new accounts, and only an amount without satang is in the message.
    await expect(row(page, 'Everyday')).toContainText('10,000,000,000 THB');
    await expect(row(page, 'Tokyo')).toContainText('999,999,999,999 JPY');
    await expect(status(page, '999,999,999,999 JPY')).toBeVisible();
    await whole('accounts and the saved message');
    // A foreign expense, with every amount as large as it can be.
    await page.locator('.adder').first().click();
    await sheet(page).locator('.chooses select').selectOption('JPY');
    await sheet(page).locator('.amount input').fill(large);
    await sheet(page).locator('.rows select').last().selectOption({label: 'Everyday · THB'});
    await field(0).fill('9999999999.99');
    await tap(sheet(page).locator('.choices input').first());
    await whole('foreign expense');
    await save();
    // A transfer to the other person in another currency.
    await addTransfer(page, language === 'en' ? 'Transfer' : 'โอน', language === 'en' ? 'More' : 'เพิ่มเติม');
    await tap(sheet(page).locator('.field .segments input').nth(1));
    await sheet(page).locator('select').first().selectOption({label: 'Everyday · THB'});
    await sheet(page).locator('.amount input').fill('9999999999.99');
    await field(0).fill(large);
    await whole('transfer');
    await save();
    await page.goto('/#transactions');
    await expect(main.getByRole('listitem')).toHaveCount(4);
    await whole('transactions');
    await page.goto('/#accounts');
    await main.getByRole('listitem').getByRole('link').filter({hasText: 'Everyday'}).click();
    await expect(page.locator('.balance')).toBeVisible();
    await whole('account');
    await main.locator('.row-action').last().click();
    await tap(sheet(page).locator('.segments input').first());
    await field(0).fill('9999999999.99');
    await whole('correct balance');
    await tap(sheet(page).locator('.sheet-cancel'));
    await tap(page.locator('.action-sheet-destructive'));
    // Archiving asks with the balance, and the archived one still shows it.
    await page.locator('.topbar .secondary-button').click();
    await tap(sheet(page).locator('.row-action'));
    await whole('question before archiving');
    await tap(page.locator('.action-sheet-destructive'));
    await done(page);
    await main.getByRole('switch').check();
    await expect(row(page, 'Everyday')).toContainText('10,000,000,000 THB');
    await whole('archived');
    await openWallet(page, sam);
    await page.goto('/#view/accounts');
    await expect(main.getByRole('listitem')).toHaveCount(1);
    await whole('view');
    await main.getByRole('listitem').getByRole('link').click();
    await expect(main.locator('li button.money')).toHaveCount(2);
    await whole('account in the view');
  });
}

test('a merchant is the title of its row, the category comes before the account, and no list shows a note', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const day = `${month()}-01`, account = await seed(person, async at => {
    const bank = await at.account('Bank', {opening: 1_000_000});
    await at.spend(bank, 5_000, day, {merchant: 'Cafe', note: 'Secret'});
    await at.spend(bank, 6_000, day, {merchant: 'Airline', note: 'Secret', estimate: true});
    await at.spend(bank, 7_000, day, {note: 'Secret'});
    await at.refund(bank, 1_000, {note: 'Secret'});
    return bank;
  });
  await open(page, person, 'transactions');
  const text = (name: string) => row(page, name).first().locator('.row-text'), food = await seed(person, at => at.idOf('Food & dining'));
  await expect(text('Cafe')).toHaveText('CafeFood & dining · Bank');
  await expect(row(page, '−70 THB').locator('.row-text')).toHaveText('Food & diningBank');
  await expect(row(page, '+10 THB').locator('.row-text')).toHaveText('Food & diningRefund · Bank');
  await expect(row(page, 'Cafe').locator('.tile:not(.tile-plain)')).toHaveCount(1);
  for (const [screen, line] of [['transactions', 'AirlineFood & dining · Bank'], [`category/${food}/${month()}`, 'AirlineBank'], [`account/${account}`, 'AirlineFood & dining']]) {
    await page.goto(`/#${screen}`);
    await expect(text('Airline'), screen).toHaveText(line);
    await expect(page.getByRole('main'), screen).not.toContainText('Secret');
  }
  await row(page, 'Cafe').getByRole('button').click();
  await expect(sheet(page).getByLabel('Note')).toHaveValue('Secret');
  // It is asked about first, and nothing is deleted before the answer.
  await press(page, 'Delete Transaction');
  await expect(sheet(page).last()).toHaveAccessibleName('Delete this expense?');
  await tap(sheet(page).last().getByRole('button', {name: 'Cancel'}));
  await expect(sheet(page)).toHaveCount(1);
  await expect(sheet(page).getByLabel('Note')).toHaveValue('Secret');
  await remove(page, 'expense');
  await done(page);
  await expect(row(page, 'Cafe')).toHaveCount(0);
  await page.goto('/#transactions');
  await page.getByLabel('Show').selectOption('Deleted');
  await expect(text('Cafe')).toHaveText('CafeFood & dining · Bank');
  await expect(row(page, 'Cafe').getByRole('button')).toHaveAccessibleName('Restore Cafe');
});

test('a correction is only deleted when that was meant', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await seed(person, async at => {await at.account('Bank')});
  await open(page, person);
  await row(page, 'Bank').getByRole('link').click();
  await page.getByRole('button', {name: 'Correct Balance'}).click();
  await sheet(page).getByLabel('Real Balance').fill('80');
  await sheet(page).locator('[type=submit]').click();
  await done(page);
  await row(page, 'Balance Correction').getByRole('button').click();
  await remove(page, 'correction');
  await expect(row(page, 'Balance Correction')).toHaveCount(0);
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(row(page, 'Balance Correction')).toBeVisible();
});
