import type {Page} from '@playwright/test';
import {connectOwner} from '../db/connections.ts';
import {add, addTransfer, done, goTo, open, press, remove, row, sheet, status, tap, title} from './ledger.ts';
import {expect, type Person, test, unique} from './people.ts';
import {seed} from './seed.ts';
import {kept, today, waits, wire} from './wire.ts';

// What the form for an expense or for income offers, and the windows over it.
test.use({serviceWorkers: 'block'});
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

const chosenAccount = (page: Page, label = 'Account') => sheet(page).getByRole('combobox', {name: label}).locator('option:checked');
const merchant = (page: Page) => sheet(page).first().getByRole('button', {name: /^Merchant/}), window = (page: Page) => sheet(page).last();
/** The merchant and the note of each expense as they are stored, in the order they came. */
async function details({userId}: Person): Promise<[string | null, string | null][]> {
  const owner = await connectOwner();
  try { return (await owner.query("SELECT merchant, note FROM app.transactions WHERE owner_user_id = $1 AND kind = 'expense' ORDER BY created_at, transaction_id", [userId])).rows.map(({merchant, note}) => [merchant, note]); } finally { await owner.end(); }
}

test('new entries start with the default account, or with the account they are opened from, and with the last one when there is no default', async ({page, person}) => {
  await seed(person, async at => {await at.account('Alpha'); await at.spend(await at.account('Beta'), 1_000, today()); await at.account('Gamma', {opening: 50_000})});
  await open(page, person, 'accounts');
  const chosen = page.getByRole('main').getByRole('combobox', {name: 'Default Account'}), starts = async (name: string) => {
    for (const kind of ['Expense', 'Income'] as const) {
      await add(page, kind).click();
      await expect(chosenAccount(page)).toHaveText(`${name} · THB`);
      await press(page, 'Cancel');
      await done(page);
    }
    await addTransfer(page);
    await expect(chosenAccount(page, 'From')).toHaveText(`${name} · THB`);
    await press(page, 'Cancel');
    await done(page);
    await goTo(page, 'Accounts');
  };
  await expect(chosen.locator('option:checked')).toHaveText('None');
  await expect(page.getByRole('main')).toContainText('Without one, new entries use the last account.');
  await starts('Beta');
  await chosen.selectOption({label: 'Gamma'});
  await expect(status(page, 'Default account: Gamma')).toBeVisible();
  await expect(row(page, 'Gamma')).toContainText('Default');
  await starts('Gamma');
  // From an account, that one.
  await row(page, 'Alpha').getByRole('link').click();
  await expect(title(page)).toHaveText('Alpha');
  await add(page).click();
  await expect(chosenAccount(page)).toHaveText('Alpha · THB');
  await press(page, 'Cancel');
  await goTo(page, 'Accounts');
  // Archived, it is no default any more, and it is said. Restored, it is one again.
  await row(page, 'Gamma').getByRole('link').click();
  await page.getByRole('button', {name: 'Edit', exact: true}).click();
  await press(page, 'Archive Account');
  await tap(page.getByRole('button', {name: 'Archive', exact: true}));
  await expect(page.getByRole('status').filter({hasText: 'Account archived'})).toContainText('It was the default. Choose another if you like.');
  await starts('Beta');
  await goTo(page, 'Accounts');
  await expect(title(page)).toHaveText('Accounts');
  await page.reload();
  await expect(chosen.locator('option:checked')).toHaveText('None');
  await page.getByRole('switch', {name: 'Show Archived'}).check();
  await row(page, 'Gamma').getByRole('button', {name: /^Restore/}).click();
  await expect(chosen.locator('option:checked')).toHaveText('Gamma');
  await chosen.selectOption({label: 'None'});
  await expect(status(page, 'No default account')).toBeVisible();
  await starts('Beta');
});

test('a merchant is typed once, offered for its category the next time, found by a part of its name, changed and taken away', async ({page, person}) => {
  await seed(person, async at => {await at.account('Bank')});
  await open(page, person, 'transactions');
  const spend = async (category: string, choice: () => Promise<unknown>) => {
    await add(page).click();
    await page.keyboard.type('20');
    await tap(sheet(page).getByRole('radio', {name: category}));
    await merchant(page).click();
    await expect(window(page).getByRole('heading', {name: 'Select Merchant'})).toBeVisible();
    await choice();
    await expect(sheet(page)).toHaveCount(1);
  };
  const search = window(page).getByRole('textbox', {name: 'Merchant'});
  await spend('Food', async () => {
    await expect(window(page)).toContainText('No merchants yet. Type a name to add one.');
    await search.fill('  Blue   Door ');
    await tap(window(page).getByRole('button', {name: 'Add “Blue Door”'}));
  });
  await expect(merchant(page)).toHaveText('MerchantBlue Door');
  await press(page, 'Save 20 THB');
  await done(page);
  await spend('Food', async () => {
    await expect(window(page).getByRole('heading', {name: 'Often for Food & dining'})).toBeVisible();
    await tap(window(page).getByRole('button', {name: 'Blue Door'}));
  });
  await press(page, 'Save 20 THB');
  await done(page);
  // Enter takes the one that has just this name, whatever its case, and else adds a new one.
  await spend('Transport', async () => {
    await expect(window(page).getByRole('heading', {name: 'Often Used'})).toBeVisible();
    await search.fill('door');
    await expect(window(page).getByRole('listitem')).toHaveText(['Blue Door', 'Add “door”']);
    await search.fill('BLUE door');
    await expect(window(page).getByRole('listitem')).toHaveText(['Blue Door']);
    await search.press('Enter');
  });
  await press(page, 'Save 20 THB');
  await done(page);
  await expect(row(page, 'Blue Door')).toHaveCount(3);
  await row(page, 'Transport').getByRole('button').click();
  await merchant(page).click();
  await expect(window(page).getByRole('button', {name: 'Blue Door'})).toHaveAttribute('aria-pressed', 'true');
  await tap(window(page).getByRole('button', {name: 'No Merchant'}));
  await expect(merchant(page)).toHaveText('MerchantSelect');
  await press(page, 'Save 20 THB');
  await done(page);
  expect(await details(person)).toEqual([['Blue Door', null], ['Blue Door', null], [null, null]]);
  // Only an expense has one.
  await add(page, 'Income').click();
  await expect(sheet(page)).toBeVisible();
  await expect(merchant(page)).toHaveCount(0);
});

test('a note has several lines, and as many characters as are counted, whatever they are', async ({page, person}) => {
  await seed(person, async at => {await at.account('Bank')});
  await open(page, person, 'transactions');
  const field = sheet(page).getByLabel('Note', {exact: true}), type = async (text: string) => {
    await add(page).click();
    await page.keyboard.type('20');
    await tap(sheet(page).getByRole('radio', {name: 'Food'}));
    await field.fill(text);
  };
  await type('Lunch');
  // Enter is a new line here, not Save.
  await field.press('End');
  await field.press('Enter');
  await page.keyboard.type('with Kim');
  await field.press('Enter');
  await page.keyboard.type('by the river');
  await press(page, 'Save 20 THB');
  await done(page);
  // The list says nothing of it. It is there once the expense is opened.
  await expect(row(page, 'Food & dining')).not.toContainText(/Lunch|river/);
  await row(page, 'Food & dining').getByRole('button').click();
  await expect(field).toHaveValue('Lunch\nwith Kim\nby the river');
  await press(page, 'Cancel');
  const smiles = '\u{1F600}'.repeat(200);
  await type(smiles);
  await expect(field).toHaveValue(smiles);
  await field.press('End');
  await page.keyboard.type('x');
  await expect(field).toHaveValue(smiles);
  await press(page, 'Save 20 THB');
  await done(page);
  expect(await details(person)).toEqual([[null, 'Lunch\nwith Kim\nby the river'], [null, smiles]]);
});

test('Back and Escape close only the window in front, and the form behind it is protected again', async ({page, person}) => {
  await seed(person, async at => {await at.account('Bank')});
  await open(page, person, 'overview');
  await page.getByRole('link', {name: 'Transactions'}).click();
  await expect(title(page)).toHaveText('Transactions');
  await add(page).click();
  await page.keyboard.type('20');
  const back = () => page.evaluate(() => {history.back()}), discard = page.getByRole('button', {name: 'Discard Changes'}), amount = sheet(page).first().getByLabel('Amount', {exact: true});
  for (const [openIt, heading] of [[() => tap(sheet(page).getByRole('button', {name: 'More categories'})), 'Choose Category'], [() => merchant(page).click(), 'Select Merchant']] as const) {
    for (const close of [back, () => page.keyboard.press('Escape'), () => tap(window(page).getByRole('button', {name: 'Cancel'}))]) {
      await openIt();
      await expect(window(page).getByRole('heading', {name: heading})).toBeVisible();
      await expect(sheet(page)).toHaveCount(2);
      await close();
      await expect(sheet(page)).toHaveCount(1);
      await expect(discard).toHaveCount(0);
      await expect(amount).toHaveValue('20');
      await expect(sheet(page).locator(':focus')).toHaveCount(1);
      // And now it is the form that is asked about.
      await back();
      await expect(discard).toBeVisible();
      await tap(page.getByRole('button', {name: 'Keep Editing'}));
      await expect(amount).toHaveValue('20');
      expect(await page.evaluate(() => location.hash)).toBe('#transactions');
    }
  }
  await back();
  await tap(discard);
  await done(page);
  await expect(title(page)).toHaveText('Transactions');
});

test('a category behind More stands on the form once it is chosen, and stays chosen', async ({page, person}) => {
  await seed(person, async at => {await at.account('Bank')});
  await open(page, person, 'transactions');
  await add(page).click();
  await page.keyboard.type('20');
  await expect(sheet(page).getByRole('radio')).toHaveCount(5);
  await tap(sheet(page).getByRole('button', {name: 'More categories'}));
  await expect(window(page).getByRole('button', {name: 'Food & dining'})).toHaveCount(0);
  await tap(window(page).getByRole('button', {name: 'Travel'}));
  const more = sheet(page).getByRole('button', {name: 'Travel, more categories'});
  await expect(more).toBeFocused();
  await expect(sheet(page).getByRole('radio', {checked: true})).toHaveCount(0);
  await more.click();
  await expect(window(page).getByRole('button', {name: 'Travel'})).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await press(page, 'Save 20 THB');
  await done(page);
  await row(page, 'Travel').getByRole('button').click();
  await expect(more).toBeVisible();
  // Income has few enough for all of them.
  await press(page, 'Cancel');
  await add(page, 'Income').click();
  await expect(sheet(page).getByRole('radio', {name: 'Salary'})).toBeVisible();
  await expect(sheet(page).getByRole('switch')).toHaveCount(0);
});

test('a saved refund is opened, changed and deleted, and nothing offers a new one', async ({page, person}) => {
  await seed(person, async at => {await at.refund(await at.account('Bank', {opening: 100_000}), 5_000, {note: 'Shoes back'})});
  await open(page, person, 'transactions');
  await expect(row(page, 'Refund')).toContainText('+50 THB');
  await row(page, 'Refund').getByRole('button').click();
  await expect(sheet(page).getByRole('heading', {name: 'Edit Refund'})).toBeVisible();
  await expect(sheet(page).getByRole('switch')).toHaveCount(0);
  await sheet(page).getByLabel('Amount', {exact: true}).fill('45');
  await press(page, 'Save Refund 45 THB');
  await done(page);
  await expect(row(page, 'Refund')).toContainText('+45 THB');
  await row(page, 'Refund').getByRole('button').click();
  await remove(page, 'refund');
  await done(page);
  await expect(row(page, 'Refund')).toHaveCount(0);
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(row(page, 'Refund')).toContainText('+45 THB');
  for (const kind of ['Expense', 'Income'] as const) {
    await add(page, kind).click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page)).not.toContainText('Refund');
    await press(page, 'Cancel');
    await done(page);
  }
});

test('without a connection an expense keeps its new merchant and its lines, is offered both kinds of help, and is saved once', async ({page, person}) => {
  await seed(person, async at => {const bank = await at.account('Bank'); await at.account('Cash'); await at.prefer(bank)});
  await open(page, person, 'transactions');
  const line = await wire(page), shop = unique('Shop');
  await expect.poll(async () => (await kept(page)).form?.accounts.length).toBe(2);
  line.mode = 'down';
  await page.reload();
  await add(page).click();
  await expect(chosenAccount(page)).toHaveText('Bank · THB');
  await page.keyboard.type('20');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await merchant(page).click();
  await window(page).getByRole('textbox', {name: 'Merchant'}).fill(shop);
  await tap(window(page).getByRole('button', {name: `Add “${shop}”`}));
  await sheet(page).getByLabel('Note', {exact: true}).fill('One\nTwo');
  await press(page, 'Save 20 THB');
  await done(page);
  await expect(waits(page, shop)).toBeVisible();
  // It is known for the next one, before it was ever sent.
  await add(page).click();
  await merchant(page).click();
  await tap(window(page).getByRole('button', {name: shop}));
  await press(page, 'Cancel');
  await tap(page.getByRole('button', {name: 'Discard Changes'}));
  await done(page);
  await line.back();
  await expect(status(page, '1 entry sent')).toBeVisible();
  expect(await details(person)).toEqual([[shop, 'One\nTwo']]);
  await expect(row(page, shop)).toHaveCount(1);
});

test('a second tap at once leaves the form as it opened: the amount can be typed, and nothing else was chosen', async ({page, person, isMobile}) => {
  await seed(person, async at => {await at.account('Alpha'); await at.account('Beta')});
  await open(page, person, 'overview');
  for (const [width, height] of [[320, 690], [440, 956], [820, 1106], [1180, 746]]) for (const kind of ['Expense', 'Income'] as const) {
    await page.setViewportSize({width, height});
    await expect(page.locator('nav a')).toHaveCount(width > 1050 ? 6 : 3);
    const button = await add(page, kind).boundingBox();
    if (!button) throw new Error('No button');
    const x = button.x + button.width / 2, y = button.y + button.height / 2, where = `${kind}, ${width} px`;
    if (isMobile) {await page.touchscreen.tap(x, y); await page.touchscreen.tap(x + 3, y - 2)} else await page.mouse.dblclick(x, y);
    await expect(sheet(page), where).toHaveCount(1);
    await expect(sheet(page).getByLabel('Amount', {exact: true}), where).toBeFocused();
    await page.keyboard.type('20');
    await expect(sheet(page).getByLabel('Amount', {exact: true}), where).toHaveValue('20');
    await expect(sheet(page).getByRole('radio', {checked: true}), where).toHaveCount(0);
    // And the form answers once the moment is over.
    await tap(sheet(page).getByRole('radio').first());
    await expect(sheet(page).getByRole('radio', {checked: true}), where).toHaveCount(1);
    await press(page, 'Cancel');
    await tap(page.getByRole('button', {name: 'Discard Changes'}));
    await done(page);
  }
});
