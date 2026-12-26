import type {Page} from '@playwright/test';
import {connectOwner} from '../db/connections.ts';
import {addPerson, expect, type Person, setSuper, signIn, test, unique} from './people.ts';

// The service worker would hide the requests from page.route.
test.use({serviceWorkers: 'block'});
// The app may still be loading when a test is over.
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

const title = (page: Page) => page.getByRole('heading', {level: 1});
const sheet = (page: Page) => page.getByRole('dialog');
const row = (page: Page, name: string | RegExp) => page.getByRole('main').getByRole('listitem').filter({hasText: name});
const done = (page: Page) => expect(page.locator('dialog')).toHaveCount(0);
const status = (page: Page, text: string) => page.getByRole('status').filter({hasText: text});
const balance = (page: Page, account: string) => expect(row(page, account).getByRole('link'));
const add = (page: Page) => page.getByRole('button', {name: 'Add Transaction'}).first();

/** Opens the app. The database is shared by all tests, so everyone else on the list is left out, except these. */
async function open(page: Page, person: Person, screen = 'accounts', others: Person[] = []) {
  await page.route('**/api/session', async route => {
    const response = await route.fetch(), body = await response.json();
    if (body.people) body.people = body.people.filter((item: {userId: string}) => others.some(other => other.userId === item.userId));
    if (body.viewers) body.viewers = body.viewers.filter((item: {displayName: string}) => others.some(other => other.name === item.displayName));
    await route.fulfill({response, json: body});
  });
  await page.goto(`/#${screen}`);
  await signIn(page, person.email);
  await expect(page.getByRole('navigation')).toBeVisible();
}
async function addAccount(page: Page, name: string, {type = 'Bank', currency = 'THB', opening = ''} = {}) {
  await page.getByRole('main').getByRole('button', {name: 'Add Account'}).click();
  await sheet(page).getByLabel('Name', {exact: true}).fill(name);
  await sheet(page).getByLabel('Type').selectOption(type);
  await sheet(page).getByRole('combobox', {name: 'Currency'}).selectOption(currency);
  if (opening) await sheet(page).getByLabel('Opening Balance').pressSequentially(opening);
  await sheet(page).getByRole('button', {name: 'Save', exact: true}).click();
  await done(page);
}
const press = (page: Page, name: string) => sheet(page).getByRole('button', {name, exact: true}).click();
/** Nothing can be saved or deleted any more, and the keyboard is still in the sheet. */
async function onlyCancel(page: Page) {
  await expect(sheet(page).getByRole('button', {name: /^Save|^Delete/})).toHaveCount(0);
  await expect(sheet(page).getByRole('button', {name: 'Cancel', exact: true})).toBeEnabled();
  await expect(sheet(page).locator(':focus')).toHaveCount(1);
}
async function other<T>(page: Page, use: (page: Page) => Promise<T>): Promise<T> {
  const context = await page.context().browser()?.newContext({baseURL: test.info().project.use.baseURL, serviceWorkers: 'block'});
  if (!context) throw new Error('No browser');
  const opened = await context.newPage();
  try { return await use(opened); } finally { await opened.unrouteAll({behavior: 'ignoreErrors'}); await context.close(); }
}

test('opening balance, expense, foreign expense, transfer and delete with Undo, with the balance after each', async ({page, person}) => {
  const everyday = unique('Everyday'), cash = unique('Pocket');
  await open(page, person);
  await addAccount(page, everyday, {opening: '10000'});
  await expect(status(page, 'Saved 10,000.00 THB')).toBeVisible();
  await balance(page, everyday).toContainText('10,000.00 THB');
  await addAccount(page, cash, {type: 'Cash'});
  await balance(page, cash).toContainText('0.00 THB');

  // An expense: three taps and the digits. The amount has the focus.
  await page.getByRole('link', {name: 'Overview'}).click();
  await add(page).click();
  await expect(sheet(page).getByLabel('Amount', {exact: true})).toBeFocused();
  await page.keyboard.type('1250.5');
  await expect(sheet(page).getByLabel('Amount', {exact: true})).toHaveValue('1,250.5');
  await sheet(page).getByRole('radio', {name: 'Groceries'}).click();
  await sheet(page).getByRole('combobox', {name: 'Account'}).selectOption({label: `${everyday} · THB`});
  await press(page, 'Save 1,250.50 THB');
  await expect(status(page, 'Saved 1,250.50 THB')).toBeVisible();
  await page.getByRole('link', {name: 'Transactions'}).click();
  await expect(row(page, 'Groceries')).toContainText('−1,250.50 THB');
  await page.getByRole('link', {name: 'Accounts'}).click();
  await balance(page, everyday).toContainText('8,749.50 THB');

  // A foreign expense, the first in yen: the amount in baht has to be typed.
  await add(page).click();
  await page.keyboard.type('1,000');
  await sheet(page).getByLabel('Currency of This Amount').selectOption('JPY');
  await expect(sheet(page)).toContainText('First time with JPY.');
  await sheet(page).getByRole('radio', {name: 'Transport'}).click();
  await expect(sheet(page).getByRole('button', {name: 'Save 1,000 JPY'})).toBeDisabled();
  await sheet(page).getByLabel(`Charged to ${everyday}`).pressSequentially('235.5');
  await press(page, 'Save 1,000 JPY');
  await balance(page, everyday).toContainText('8,514.00 THB');

  // A transfer between the person's own accounts, and deleting it.
  await add(page).click();
  await sheet(page).getByRole('radio', {name: 'Transfer', exact: true}).click();
  await expect(sheet(page).getByLabel('Transfer To')).toHaveCount(0);
  await sheet(page).getByLabel('Amount Sent').pressSequentially('500');
  await press(page, 'Save 500.00 THB');
  await balance(page, everyday).toContainText('8,014.00 THB');
  await balance(page, cash).toContainText('500.00 THB');
  await row(page, cash).getByRole('link').click();
  await expect(title(page)).toHaveText(cash);
  // Neither the address nor the title, which the browser keeps, has a name.
  await expect(page).toHaveTitle('Account · MW Wallet TEST');
  await expect(row(page, `Transfer from ${everyday}`)).toContainText('+500.00 THB');
  await row(page, `Transfer from ${everyday}`).getByRole('button').click();
  await press(page, 'Delete Transaction');
  await expect(status(page, 'Transaction deleted')).toBeVisible();
  await expect(row(page, `Transfer from ${everyday}`)).toHaveCount(0);
  await expect(page.locator('.balance')).toContainText('0.00 Thai baht');
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(status(page, 'Transaction restored')).toBeVisible();
  await expect(row(page, `Transfer from ${everyday}`)).toBeVisible();
  await expect(page.locator('.balance')).toContainText('500.00 Thai baht');
});

test('a foreign expense is estimated from the last one, listed, and corrected later', async ({page, person}) => {
  const card = unique('Travel');
  await open(page, person);
  await addAccount(page, card, {type: 'Card'});
  const spend = async (yen: string, baht?: string) => {
    await add(page).click();
    await sheet(page).getByLabel('Currency of This Amount').selectOption('JPY');
    await sheet(page).getByLabel('Amount', {exact: true}).pressSequentially(yen);
    if (baht) await sheet(page).getByLabel(`Charged to ${card}`).pressSequentially(baht);
    await sheet(page).getByRole('radio', {name: 'Food'}).click();
  };
  const charged = sheet(page).getByLabel(`Charged to ${card}`), estimate = sheet(page).getByRole('switch', {name: 'Estimate'});
  await spend('1000', '235.5');
  await expect(estimate).not.toBeChecked();
  await press(page, 'Save 1,000 JPY');
  await spend('2000');
  await expect(charged).toHaveValue('471.00');
  await expect(estimate).toBeChecked();
  await expect(sheet(page)).toContainText('Based on your last JPY entry.');
  // It follows the amount until the person types it.
  await sheet(page).getByLabel('Amount', {exact: true}).press('End');
  await page.keyboard.type('0');
  await expect(charged).toHaveValue('4,710.00');
  await press(page, 'Save 20,000 JPY');
  await balance(page, card).toContainText('4,945.50 THB');
  await balance(page, card).toContainText('Owed');
  // Found under Estimates, and right once the bank's amount is typed.
  await page.getByRole('link', {name: 'Transactions'}).click();
  await page.getByLabel('Show').selectOption('Estimates');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
  await expect(row(page, '−20,000 JPY')).toContainText(/−4,710\.00 THB.* · Estimate/);
  await row(page, '−20,000 JPY').getByRole('button').click();
  await charged.fill('4700');
  await expect(estimate).not.toBeChecked();
  await press(page, 'Save 20,000 JPY');
  await expect(page.getByRole('heading', {name: 'Nothing to Show'})).toBeVisible();
  await page.getByRole('link', {name: 'Accounts'}).click();
  await balance(page, card).toContainText('4,935.50 THB');
});

test('without an answer about earlier exchanges nobody is held up', async ({page, person}) => {
  const card = unique('Dollar');
  await open(page, person);
  await addAccount(page, card, {type: 'Card', currency: 'USD'});
  await page.route('**/api/rate-hint*', route => route.abort('connectionreset'));
  await add(page).click();
  await sheet(page).getByLabel('Currency of This Amount').selectOption('JPY');
  await sheet(page).getByLabel('Amount', {exact: true}).pressSequentially('1500');
  await expect(sheet(page)).toContainText('First time with JPY.');
  await sheet(page).getByLabel(`Charged to ${card}`).pressSequentially('9.8');
  // Neither is in baht, so its value in baht is asked for too.
  await sheet(page).getByLabel('Value in Baht').pressSequentially('320');
  await sheet(page).getByRole('radio', {name: 'Food'}).click();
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
  const kinds = [['Expense', 0, true], ['Income', 1, true], ['Transfer', 2, false]] as const;
  for (const [kind, steps, categories] of kinds) {
    await add(page).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.type('12');
    await tabTo('Expense');
    for (let step = 0; step < steps; step++) await page.keyboard.press('ArrowRight');
    await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText(`Add ${kind}`);
    if (categories) {
      await tabTo(kind === 'Expense' ? 'Food' : 'Salary');
      await page.keyboard.press('Space');
    }
    await tabTo('Save 12.00 THB');
    await page.keyboard.press('Enter');
    await done(page);
    await expect(add(page)).toBeFocused();
    await expect(status(page, 'Saved 12.00 THB')).toBeVisible();
  }
  // Refund is the same expense with money coming back.
  await page.keyboard.press('Enter');
  await page.keyboard.type('5');
  await tabTo('Food');
  await page.keyboard.press('Space');
  await tabTo('Refund');
  await page.keyboard.press('Space');
  await press(page, 'Save Refund 5.00 THB');
  await done(page);
  await page.getByRole('link', {name: 'Transactions'}).click();
  await expect(row(page, 'Refund')).toContainText('+5.00 THB');
});

test('amounts are read as they are typed, pasted and corrected in the middle', async ({page, person}) => {
  await open(page, person);
  await addAccount(page, unique('Typed'));
  await add(page).click();
  const amount = sheet(page).getByLabel('Amount', {exact: true}), says = (text: string) => expect(sheet(page).locator('.save-wide')).toHaveText(text);
  await amount.pressSequentially('1,200');
  await expect(amount).toHaveValue('1,200');
  await says('Save 1,200.00 THB');
  // In the middle: the caret stays where the digit went in, and the digits are grouped on leaving.
  await amount.press('Home');
  await page.keyboard.type('93');
  await says('Save 931,200.00 THB');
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
  const says = (text: string) => expect(sheet(page).locator('.save-wide')).toHaveText(text);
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
  await says('Save 12.00 THB');
  await currency.selectOption('JPY');
  // What the button says is what is stored.
  await amount.fill('');
  await amount.focus();
  await page.keyboard.type('125.75');
  await sheet(page).getByLabel('Value in Baht').pressSequentially('29.5');
  await sheet(page).getByRole('radio', {name: 'Food'}).click();
  await press(page, 'Save 125 JPY');
  await expect(status(page, 'Saved 125 JPY')).toBeVisible();
  await balance(page, tokyo).toContainText('−125 JPY');
  const owner = await connectOwner();
  try {
    const {rows} = await owner.query('SELECT t.original_amount::int AS original, t.baht_amount::int AS baht, e.amount::int AS line FROM app.transactions t JOIN app.entries e USING (transaction_id) WHERE t.owner_user_id = $1', [person.userId]);
    expect(rows).toEqual([{original: 125, baht: 2_950, line: -125}]);
  } finally { await owner.end(); }
});

test('a balance is corrected to the real one, and its opening can be changed', async ({page, person}) => {
  const bank = unique('Bank');
  await open(page, person);
  await addAccount(page, bank);
  await row(page, bank).getByRole('link').click();
  await page.getByRole('button', {name: 'Set Opening Balance'}).click();
  await sheet(page).getByLabel('Opening Balance').pressSequentially('100');
  await sheet(page).getByRole('radio', {name: 'Overdrawn'}).click();
  await press(page, 'Save 100.00 THB');
  await expect(page.locator('.balance')).toContainText('−100.00 THB');
  await expect(page.getByRole('button', {name: 'Set Opening Balance'})).toHaveCount(0);
  await page.getByRole('button', {name: 'Correct Balance'}).click();
  await expect(sheet(page)).toContainText('The app shows −100.00 THB.');
  await sheet(page).getByRole('radio', {name: 'Available'}).click();
  await sheet(page).getByLabel('Real Balance').pressSequentially('50');
  await expect(sheet(page)).toContainText('A correction of +150.00 THB will be saved.');
  await press(page, 'Save 50.00 THB');
  await expect(page.locator('.balance')).toContainText('50.00 Thai baht');
  await row(page, 'Opening Balance').getByRole('button').click();
  await sheet(page).getByRole('radio', {name: 'Available'}).click();
  await press(page, 'Save 100.00 THB');
  await expect(page.locator('.balance')).toContainText('250.00 Thai baht');
  // An account with money in it is archived only after a question.
  await page.getByRole('button', {name: 'Edit', exact: true}).click();
  await press(page, 'Archive Account');
  await expect(page.getByRole('dialog').last()).toContainText(`${bank} still has 250.00 THB.`);
  await page.getByRole('button', {name: 'Archive', exact: true}).click();
  await expect(title(page)).toHaveText('Accounts');
  await page.getByRole('button', {name: 'Undo'}).click();
  await balance(page, bank).toContainText('250.00 THB');
});

test('what is not certain is said: a lost answer, balances that did not load, and a delete elsewhere', async ({page, person}) => {
  const bank = unique('Unsure');
  await open(page, person);
  await addAccount(page, bank, {opening: '100'});
  let sent = 0, balancesFail = false;
  await page.route('**/api/commands', async route => {
    if (++sent > 1) return route.continue();
    await route.fetch();
    await route.abort('connectionreset');
  });
  await page.route('**/api/accounts', route => balancesFail ? route.abort('connectionreset') : route.continue());
  await add(page).click();
  await page.keyboard.type('30');
  await sheet(page).getByRole('radio', {name: 'Food'}).click();
  await press(page, 'Save 30.00 THB');
  await expect(sheet(page).getByRole('alert')).toContainText('No reply');
  balancesFail = true;
  await press(page, 'Try Again');
  await done(page);
  await expect(status(page, 'Saved 30.00 THB')).toBeVisible();
  await expect(status(page, 'Balances could not be updated.')).toBeVisible();
  balancesFail = false;
  await page.getByRole('button', {name: 'Try Again'}).click();
  await expect(status(page, 'Balances could not be updated.')).toHaveCount(0);
  await balance(page, bank).toContainText('70.00 THB');
  // Deleted on the person's other device while it is open here.
  await page.getByRole('link', {name: 'Transactions'}).click();
  await row(page, 'Food').getByRole('button').click();
  await other(page, async elsewhere => {
    await open(elsewhere, person, 'transactions');
    await row(elsewhere, 'Food').getByRole('button').click();
    await press(elsewhere, 'Delete Transaction');
    await done(elsewhere);
  });
  await sheet(page).getByLabel('Note').fill('Lunch');
  await press(page, 'Save 30.00 THB');
  await expect(sheet(page).getByRole('alert')).toHaveText('Deleted on another device.');
  await onlyCancel(page);
  await press(page, 'Cancel');
  await page.getByRole('button', {name: 'Discard Changes'}).click();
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
    await press(elsewhere, 'Delete Transaction');
    await done(elsewhere);
  });
  await press(page, 'Delete Transaction');
  await expect(sheet(page).getByRole('alert')).toHaveText('Deleted on another device.');
  await onlyCancel(page);
  await press(page, 'Cancel');
  await done(page);
});

test('a new account whose opening balance got no answer says so, and the same request is sent again', async ({page, person}) => {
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
  await expect(status(page, 'Saved 100.00 THB')).toBeVisible();
  await expect(page.locator('.balance')).toContainText('100.00 Thai baht');
  await expect(row(page, 'Opening Balance')).toHaveCount(1);
  expect(sent).toHaveLength(2);
  expect(sent[1]).toBe(sent[0]);
});

test('a transfer to the other person is recorded for both, and only its sender can change it', async ({page}) => {
  const alex = await addPerson('en', {called: 'Alex'}), sam = await addPerson('en', {called: 'Sam'}), wallet = unique('Wallet'), savings = unique('Savings');
  await other(page, async samsPage => {
    await open(samsPage, sam, 'accounts', [alex]);
    await addAccount(samsPage, savings);
    const asked: string[] = [];
    page.on('request', request => {if (request.url().includes('/api/other-accounts')) asked.push(request.url())});
    await open(page, alex, 'accounts', [sam]);
    await addAccount(page, wallet, {opening: '1000'});
    await add(page).click();
    await sheet(page).getByRole('radio', {name: 'Transfer', exact: true}).click();
    await expect(sheet(page)).toContainText('A transfer needs two accounts.');
    expect(asked).toHaveLength(0);
    await sheet(page).getByRole('radio', {name: sam.name}).click();
    await expect(sheet(page).getByLabel('To Account')).toHaveValue(/./);
    await expect(sheet(page).getByLabel('To Account')).toContainText(`${savings} · THB · Bank`);
    await sheet(page).getByLabel('Amount Sent').pressSequentially('400');
    await sheet(page).getByLabel('Note').fill('Rent');
    const save = sheet(page).getByRole('button', {name: 'Save 400.00 THB'});
    await expect(save).toHaveAccessibleDescription(new RegExp(`^${sam.name} will see this transfer`));
    await save.click();
    await balance(page, wallet).toContainText('600.00 THB');
    await page.getByRole('link', {name: 'Transactions'}).click();
    await expect(row(page, `To ${sam.name} · ${savings}`)).toContainText('−400.00 THB');

    // Sam sees what arrived, not where it came from, and can only read it.
    await samsPage.reload();
    await balance(samsPage, savings).toContainText('400.00 THB');
    await samsPage.getByRole('link', {name: 'Transactions'}).click();
    await expect(row(samsPage, `From ${alex.name}`)).toContainText('+400.00 THB');
    const read = async () => {
      await row(samsPage, `From ${alex.name}`).getByRole('button').click();
      await expect(sheet(samsPage)).toContainText(`Only ${alex.name} can change or delete it.`);
      await expect(sheet(samsPage)).toContainText('Rent');
      await expect(sheet(samsPage).getByRole('button')).toHaveText(['Close']);
      await expect(samsPage.locator('body')).not.toContainText(wallet);
      await press(samsPage, 'Close');
    };
    await read();

    await row(page, `To ${sam.name}`).getByRole('button').click();
    await expect(sheet(page)).toContainText(`Changes apply to ${sam.name} too.`);
    await sheet(page).getByLabel('Amount Sent').fill('300');
    await press(page, 'Save 300.00 THB');
    await done(page);
    await row(page, `To ${sam.name}`).getByRole('button').click();
    await press(page, 'Delete Transaction');
    await page.getByRole('button', {name: 'Delete for Both'}).click();
    await expect(status(page, `Transfer deleted for you and ${sam.name}`)).toBeVisible();
    await samsPage.reload();
    await expect(samsPage.getByRole('heading', {name: 'No Transactions'})).toBeVisible();
    // The deleted one is there to explain the balance.
    await samsPage.getByLabel('Show').selectOption('Deleted');
    await read();
    await page.getByRole('button', {name: 'Undo'}).click();
    await samsPage.getByRole('link', {name: 'Accounts'}).click();
    await samsPage.reload();
    await balance(samsPage, savings).toContainText('300.00 THB');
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
      await add(page).click();
      await sheet(page).getByRole('radio', {name: 'Transfer', exact: true}).click();
      await sheet(page).getByRole('radio', {name: sam.name}).click();
      await sheet(page).getByLabel('Amount Sent').pressSequentially('9');
    };
    await start();
    await expect(to.locator('option:checked')).toHaveText('Choose');
    await to.selectOption({label: `${second} · THB · Bank`});
    await sheet(page).getByLabel('Note').fill(note);
    await press(page, 'Save 9.00 THB');
    await done(page);
    await start();
    await expect(to.locator('option:checked')).toHaveText(`${second} · THB · Bank`);
    // Closed by its owner meanwhile: it is refused, and nothing else is chosen in its place.
    await samsPage.reload();
    await row(samsPage, second).getByRole('link').click();
    await samsPage.getByRole('button', {name: 'Edit', exact: true}).click();
    await press(samsPage, 'Archive Account');
    await samsPage.getByRole('button', {name: 'Archive', exact: true}).click();
    await expect(title(samsPage)).toHaveText('Accounts');
    await press(page, 'Save 9.00 THB');
    await expect(sheet(page).getByRole('alert')).toHaveText('This account is no longer available. Choose another.');
    await expect(to.locator('option:checked')).toHaveText('Choose');
    await expect(sheet(page).getByRole('button', {name: 'Save 9.00 THB'})).toBeDisabled();
    await to.selectOption({label: `${third} · THB · Bank`});
    await press(page, 'Save 9.00 THB');
    await done(page);
    // A long note is whole for the receiver.
    await samsPage.setViewportSize({width: 375, height: 750});
    await samsPage.goto('/#transactions');
    await samsPage.reload();
    await row(samsPage, 'word').getByRole('button').click();
    const value = sheet(samsPage).getByText('word');
    expect(await value.evaluate(node => {const box = node.getBoundingClientRect(), card = node.closest('.rows')?.getBoundingClientRect(); return card && box.left >= card.left && box.right <= card.right})).toBe(true);
  });
});

test.describe('for a super user', () => {
  test('the view shows what the other person sees, cannot change anything, and goes at once when the role does', async ({page}) => {
    const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'}), purse = unique('Purse'), own = unique('Own');
    await other(page, async samsPage => {
      await open(samsPage, sam, 'accounts', [alex]);
      await addAccount(samsPage, purse, {type: 'Cash', opening: '750'});
      await add(samsPage).click();
      await samsPage.keyboard.type('50');
      await sheet(samsPage).getByRole('radio', {name: 'Food'}).click();
      await press(samsPage, 'Save 50.00 THB');
      await done(samsPage);
      // Sam is told who can look, and has no way to look back.
      await samsPage.getByRole('link', {name: 'Settings'}).click();
      await expect(samsPage.getByText(`${alex.name} can view your transactions and balances`)).toBeVisible();
      await expect(samsPage.getByRole('heading', {name: 'Other People'})).toHaveCount(0);
      for (const hash of ['view', 'view/transactions', 'manage']) {
        await samsPage.goto(`/#${hash}`);
        await expect(samsPage).toHaveURL(/#settings$/);
        await expect(title(samsPage)).toHaveText('Settings');
      }
    });
    await open(page, alex, 'accounts', [sam]);
    await addAccount(page, own);
    await page.getByRole('link', {name: 'Settings'}).click();
    const wayIn = page.getByRole('button', {name: `View ${sam.name}’s Accounts`});
    await wayIn.click();
    await expect(title(page)).toHaveText(`${sam.name}, Viewing ${sam.name}, read only`);
    await expect(title(page)).toBeFocused();
    await expect(page).toHaveTitle(`Viewing ${sam.name} · MW Wallet TEST`);
    await expect(page).toHaveURL(/#view$/);
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await balance(page, purse).toContainText('700.00 THB');
    await expect(page.locator('body')).not.toContainText(own);
    await expect(page.getByRole('button')).toHaveText(['Exit']);
    await row(page, purse).getByRole('link').click();
    await expect(row(page, 'Food')).toContainText('−50.00 THB');
    await expect(page.getByRole('button')).toHaveText(['Exit']);
    await page.goBack();
    await page.getByRole('radio', {name: 'Transactions'}).click();
    await expect(row(page, 'Food')).toBeVisible();
    await expect(page.getByLabel('Show').getByRole('option')).toHaveText(['All Accounts', purse]);
    // A reload ends in the person's own Settings, and so does Exit.
    await page.reload();
    await expect(title(page)).toHaveText('Settings');
    await expect(page.locator('body')).not.toContainText(purse);
    await wayIn.click();
    await page.getByRole('button', {name: 'Exit'}).click();
    await expect(wayIn).toBeFocused();
    // A slow answer about Sam that arrives after leaving shows nothing.
    const slow = Promise.withResolvers<void>();
    await page.route('**/api/accounts?as=*', async route => {await slow.promise; await route.continue()});
    await wayIn.click();
    await expect(status(page, 'Loading')).toBeVisible();
    await page.goBack();
    const late = page.waitForResponse('**/api/accounts?as=*');
    slow.resolve();
    await late;
    await expect(page.locator('body')).not.toContainText(purse);
    // Nor does an answer that is about someone else, or that does not say about whom.
    await page.unroute('**/api/accounts?as=*');
    await page.route('**/api/accounts?as=*', async route => {const response = await route.fetch(), {accounts} = await response.json(); await route.fulfill({response, json: {accounts, viewing: {userId: alex.userId}}})});
    await wayIn.click();
    await expect(page.getByRole('alert')).toContainText(`Unable to load ${sam.name}’s accounts.`);
    await expect(page.locator('body')).not.toContainText(purse);
    await page.unroute('**/api/accounts?as=*');
    await page.getByRole('button', {name: 'Exit'}).click();
    // The role goes while the view is open.
    await page.route('**/api/transactions?*', route => route.fulfill({status: 404, json: {code: 'not_found', requestId: 'x'}, headers: {'access-control-allow-origin': '*'}}));
    await wayIn.click();
    await balance(page, purse).toContainText('700.00 THB');
    await page.getByRole('radio', {name: 'Transactions'}).click();
    await expect(status(page, `You can no longer view ${sam.name}’s accounts.`)).toBeVisible();
    await expect(title(page)).toHaveText('Settings');
    await expect(page.locator('body')).not.toContainText(purse);
    // An ended sign-in takes the view with it.
    await wayIn.click();
    await balance(page, purse).toContainText('700.00 THB');
    await page.unroute('**/api/transactions?*');
    await page.route('**/api/transactions?*', route => route.fulfill({status: 401, json: {code: 'session_invalid', requestId: 'x'}, headers: {'access-control-allow-origin': '*'}}));
    await page.getByRole('radio', {name: 'Transactions'}).click();
    await expect(page.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
    await expect(page.locator('body')).not.toContainText(purse);
  });

  test("the other person's accounts are managed without their balances", async ({page}) => {
    const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'}), jar = unique('Jar'), box = unique('Box');
    await other(page, async samsPage => {await open(samsPage, sam); await addAccount(samsPage, jar, {opening: '12345'})});
    await open(page, alex, 'settings', [sam]);
    await page.getByRole('button', {name: `Manage ${sam.name}’s Accounts`}).click();
    await expect(title(page)).toHaveText(`${sam.name}’s Accounts`);
    await expect(row(page, jar)).toHaveText(`${jar}THB`);
    await expect(page.getByRole('button', {name: 'Add Transaction'})).toHaveCount(0);
    await page.getByRole('button', {name: 'Add Account'}).click();
    await expect(sheet(page).getByRole('heading', {name: `Add Account for ${sam.name}`})).toBeVisible();
    await expect(sheet(page).getByLabel('Opening Balance')).toHaveCount(0);
    await sheet(page).getByLabel('Name', {exact: true}).fill(box);
    await press(page, 'Save');
    await row(page, box).getByRole('button').click();
    await press(page, 'Archive Account');
    await expect(sheet(page).last()).toContainText(`Archive ${sam.name}’s account “${box}”?`);
    await page.getByRole('button', {name: 'Archive', exact: true}).click();
    await expect(row(page, box)).toHaveCount(0);
    await page.getByRole('button', {name: 'Undo'}).click();
    await expect(row(page, box)).toBeVisible();
    // None of them became Alex's own.
    await page.getByRole('link', {name: 'Accounts'}).click();
    await expect(page.getByRole('heading', {name: 'No Accounts'})).toBeVisible();
    // The role goes: the next answer ends it.
    await page.getByRole('link', {name: 'Settings'}).click();
    await page.route('**/api/other-accounts?*', route => route.fulfill({status: 404, json: {code: 'not_found', requestId: 'x'}, headers: {'access-control-allow-origin': '*'}}));
    await page.getByRole('button', {name: `Manage ${sam.name}’s Accounts`}).click();
    await expect(status(page, `You can no longer manage ${sam.name}’s accounts.`)).toBeVisible();
    await expect(title(page)).toHaveText('Settings');
  });

  test('losing the role while an account of the other person is open closes the sheet and changes nothing', async ({page}) => {
    const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'}), jar = unique('Jar'), renamed = unique('Renamed');
    await other(page, async samsPage => {
      await open(samsPage, sam);
      await addAccount(samsPage, jar);
      await open(page, alex, 'settings', [sam]);
      await page.getByRole('button', {name: `Manage ${sam.name}’s Accounts`}).click();
      await row(page, jar).getByRole('button').click();
      await sheet(page).getByLabel('Name', {exact: true}).fill(renamed);
      await setSuper(alex, false);
      await press(page, 'Save');
      await expect(status(page, `You can no longer manage ${sam.name}’s accounts.`)).toBeVisible();
      await done(page);
      await expect(title(page)).toHaveText('Settings');
      await expect(page).toHaveURL(/#settings$/);
      await expect(page.getByRole('heading', {name: 'Other People'})).toHaveCount(0);
      await expect(page.locator('body')).not.toContainText(jar);
      await samsPage.reload();
      await expect(row(samsPage, jar)).toBeVisible();
      await expect(samsPage.locator('body')).not.toContainText(renamed);
    });
  });
});

test('a long list loads 50 at a time, and what failed to load is asked for again in its place', async ({page, person}) => {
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

test('no amount, note or name is kept on the device, in an address or in the console', async ({page, person}) => {
  const name = unique('Secret'), said: string[] = [], addresses: string[] = [];
  page.on('console', message => said.push(message.text()));
  page.on('framenavigated', frame => addresses.push(frame.url()));
  page.on('request', request => addresses.push(request.url()));
  await open(page, person);
  await addAccount(page, name, {opening: '98765'});
  await row(page, name).getByRole('link').click();
  await add(page).click();
  await page.keyboard.type('43.21');
  await sheet(page).getByRole('radio', {name: 'Food'}).click();
  await sheet(page).getByLabel('Note').fill('Quiet lunch');
  await press(page, 'Save 43.21 THB');
  await expect(row(page, 'Quiet lunch')).toBeVisible();
  const kept = JSON.stringify([said, addresses, await page.evaluate(async () => [{...localStorage}, {...sessionStorage}, await caches.keys(), (await indexedDB.databases()).length, document.title, history.state])]);
  for (const secret of [name, '98765', '98,765', '4321', '43.21', 'Quiet', encodeURIComponent(name)]) expect(kept).not.toContain(secret);
});

for (const language of ['en', 'th'] as const) {
  test(`at 375 px and twice the text size nothing is cut off or too wide (${language})`, async ({page}) => {
    const alex = await addPerson(language, {called: 'Alex', isSuper: true}), sam = await addPerson(language, {called: 'Sam'}), name = 'Household savings account';
    await page.setViewportSize({width: 375, height: 750});
    await open(page, alex, 'accounts', [sam]);
    await page.evaluate(() => {document.documentElement.style.fontSize = '212.5%'});
    const fits = async (where: string) => {
      const found = await page.evaluate(() => {
        const front = document.querySelector('dialog:modal') ?? document.body;
        const wide = [document.documentElement, front].some(node => node.scrollWidth > node.clientWidth);
        // Texts that end outside of what they stand in.
        const cut = [...front.querySelectorAll('.row-text, .row-value, .choices span, .segments span, .save-wide, .note, .viewer p, label')].filter(node => node.checkVisibility() && node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== 'inline').map(node => node.textContent);
        return {wide, cut};
      });
      expect(found, where).toEqual({wide: false, cut: []});
    };
    const main = page.getByRole('main');
    await main.getByRole('button').click();
    await sheet(page).locator('input').first().fill(name);
    await sheet(page).locator('.amount-field input').fill('9999999999.99');
    await fits('add account');
    await sheet(page).locator('[type=submit]').click();
    await done(page);
    await fits('accounts');
    await page.locator('.add-button').click();
    await sheet(page).locator('.amount input').fill('9999999.99');
    await sheet(page).locator('.chooses select').selectOption('JPY');
    await sheet(page).locator('.amount-field input').fill('2222222.22');
    await fits('foreign expense');
    await sheet(page).locator('.choices input').first().click();
    await sheet(page).locator('.save-wide').click();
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
    await main.locator(`#view-${sam.userId}`).click();
    await expect(page.locator('.viewer')).toBeVisible();
    await fits('view');
  });
}

/** Amounts on the screen that are split over two lines, or do not fit what they stand in. */
const brokenAmounts = (page: Page) => page.evaluate(() => {
  const front = document.querySelector('dialog.action-sheet:modal') ?? document.querySelector('dialog:modal') ?? document.body, broken: string[] = [];
  let found = 0;
  const texts = document.createTreeWalker(front, NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const text = node.nodeValue ?? '', parent = node.parentElement;
    if (!parent?.checkVisibility() || parent.closest('.visually-hidden, option')) continue;
    for (const {0: amount, index} of text.matchAll(/[+\u2212]?\d{1,3}(?:,\d{3})+(?:\.\d+)?/g)) {
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + amount.length);
      const boxes = [...range.getClientRects()], card = (parent.closest('.card, .rows, .save-wide, .action-sheet-group, .sheet-body') ?? document.documentElement).getBoundingClientRect();
      found++;
      if (new Set(boxes.map(box => Math.round(box.top))).size > 1 || boxes.some(box => box.left < card.left - .5 || box.right > card.right + .5)) broken.push(`${amount} in ${parent.className || parent.tagName}`);
    }
  }
  for (const input of front.querySelectorAll('input')) {
    if (!/\d,\d/.test(input.value) || !input.checkVisibility()) continue;
    found++;
    if (input.scrollWidth > input.clientWidth) broken.push(`${input.value} in a field, ${input.scrollWidth} in ${input.clientWidth} px`);
  }
  return {found: found > 0, broken};
});
for (const language of ['en', 'th'] as const) {
  test(`the largest amounts are never split or cut, at any text size (${language})`, async ({page}) => {
    test.setTimeout(90_000);
    const alex = await addPerson(language, {called: 'Alex', isSuper: true}), sam = await addPerson(language, {called: 'Sam'}), main = page.getByRole('main'), large = '999999999999';
    const whole = async (where: string) => {
      for (const [width, size] of [[320, ''], [320, '212.5%'], [375, ''], [375, '212.5%'], [440, '150%'], [440, '212.5%'], [820, '212.5%'], [1180, '212.5%']] as const) {
        await page.setViewportSize({width, height: 750});
        await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
        expect(await brokenAmounts(page), `${where}, ${width} px, text ${size || '100%'}`).toEqual({found: true, broken: []});
      }
    };
    const field = (index: number) => sheet(page).locator('.amount-value input').nth(index), save = async () => {await sheet(page).locator('.save-wide').click(); await done(page)};
    const make = async (on: Page, name: string, currency: string, type: string, opening: string) => {
      await on.getByRole('main').getByRole('button').last().click();
      await on.locator('dialog input').first().fill(name);
      await on.locator('dialog select').first().selectOption(type);
      await on.locator('dialog select').nth(1).selectOption(currency);
      if (opening) await on.locator('dialog .amount-value input').fill(opening);
      if (on === page && opening) await whole(`add account ${name}`);
      await on.locator('dialog [type=submit]').click();
      await done(on);
    };
    await other(page, async samsPage => {await open(samsPage, sam, 'accounts', [alex]); await make(samsPage, 'Yen', 'JPY', 'cash', large)});
    await open(page, alex, 'accounts', [sam]);
    await make(page, 'Everyday', 'THB', 'bank', '9999999999.99');
    await whole('accounts and the saved message');
    await make(page, 'Tokyo', 'JPY', 'cash', large);
    // A foreign expense, with every amount as large as it can be.
    await page.locator('.add-button').click();
    await sheet(page).locator('.chooses select').selectOption('JPY');
    await sheet(page).locator('.amount input').fill(large);
    await sheet(page).locator('.rows select').last().selectOption({label: 'Everyday · THB'});
    await field(0).fill('9999999999.99');
    await sheet(page).locator('.choices input').first().click();
    await whole('foreign expense');
    await save();
    // A transfer to the other person in another currency.
    await page.locator('.add-button').click();
    await sheet(page).locator('.segments-kind input').nth(2).click();
    await sheet(page).locator('.field .segments input').nth(1).click();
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
    await sheet(page).locator('.segments input').first().click();
    await field(0).fill('9999999999.99');
    await whole('correct balance');
    await sheet(page).locator('.sheet-cancel').click();
    await page.locator('.action-sheet-destructive').click();
    // Archiving asks with the balance, and the archived one still shows it.
    await page.locator('.topbar .secondary-button').click();
    await sheet(page).locator('.row-action').click();
    await whole('question before archiving');
    await page.locator('.action-sheet-destructive').click();
    await done(page);
    await main.getByRole('switch').check();
    await whole('archived');
    await page.goto('/#settings');
    await main.locator(`#view-${sam.userId}`).click();
    await expect(page.locator('.viewer')).toBeVisible();
    await expect(main.getByRole('listitem')).toHaveCount(1);
    await whole('view');
    await main.getByRole('listitem').getByRole('link').click();
    await expect(main.locator('.money-plain')).toHaveCount(2);
    await whole('account in the view');
  });
}
