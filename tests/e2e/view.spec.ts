import type {Page, Request} from '@playwright/test';
import {connectOwner} from '../db/connections.ts';
import {copied} from './copy.ts';
import {add, addTransfer, balance, done, goTo, open, openWallet, other, press, remove, row, sheet, status, tap, title} from './ledger.ts';
import {addPerson, command, expect, type Person, setSuper, test} from './people.ts';
import {kept, pill, today, waits, wire} from './wire.ts';
import {month, seed} from './seed.ts';

// Another person's whole app, for a super user: to look at, or with full control.
test.use({serviceWorkers: 'block'});
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

const strip = (page: Page) => page.locator('.view-strip'), leave = (page: Page) => page.locator('.view-exit, .strip-exit').click();
const wayIn = (page: Page, {userId}: Person) => page.locator(`#view-${userId}`);
/** Where one is after leaving: More or, beside a wide screen, Settings. */
const home = (page: Page) => expect(title(page)).toHaveText(/^(More|Settings)$/);
const REFUSED = {json: {code: 'not_found', requestId: 'x'}, headers: {'access-control-allow-origin': '*'}, status: 404};
/** Alex, who can open the app of Sam, and what each of them has. */
async function two() {
  const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'});
  await seed(alex, async at => {await at.account('Own bank', {opening: 1_000_000}); await at.account('Own cash')});
  await seed(sam, async at => {
    const purse = await at.account('Purse', {type: 'cash', opening: 75_000}), jar = await at.account('Jar', {opening: 200_000});
    // The other account was used last, so only as the default does the jar come first.
    await at.spend(jar, 3_000, today(), {merchant: 'Guess', estimate: true});
    await at.spend(purse, 5_000, today(), {merchant: 'Noodles'});
    await at.prefer(jar);
    await command(sam, 'categoryOrder.set', {kind: 'expense', categoryIds: [await at.idOf('Travel'), await at.idOf('Food & dining')]});
  });
  return {alex, sam};
}
/** What is stored of a person: one line for each transaction, with who entered it and who changed it last. */
async function book({userId}: Person): Promise<string[]> {
  const owner = await connectOwner();
  try {
    return (await owner.query(`SELECT concat_ws(' ', t.kind, coalesce(t.original_amount, 0), t.merchant, t.note, CASE WHEN t.voided_at IS NOT NULL THEN 'deleted' END, 'by', split_part(c.display_name, ' ', 1), split_part(u.display_name, ' ', 1)) AS line
      FROM app.transactions t JOIN app.users c ON c.user_id = t.created_by JOIN app.users u ON u.user_id = t.updated_by WHERE t.owner_user_id = $1 AND t.kind <> 'opening' ORDER BY t.created_at, t.transaction_id`, [userId])).rows.map(({line}) => line);
  } finally { await owner.end(); }
}

test('read only: every screen of the other person is there, nothing can be changed, and only reads leave the app', async ({page}) => {
  test.slow();
  const {alex, sam} = await two(), main = page.getByRole('main'), sent: string[] = [], before = await book(sam);
  await open(page, alex, 'accounts', [sam]);
  await expect(row(page, 'Own bank')).toBeVisible();
  page.on('request', request => {if (request.url().includes('/api/') && !['GET', 'OPTIONS'].includes(request.method())) sent.push(`${request.method()} ${request.url()}`)});
  await openWallet(page, sam);
  await expect(title(page)).toHaveText('Overview');
  await expect(strip(page)).toHaveText(`Viewing ${sam.name}Read only`);
  await expect(page).toHaveTitle(`Viewing ${sam.name} · Overview · MW Wallet TEST`);
  await expect(page).toHaveURL(/#view\/overview$/);
  await expect(main).toContainText('2,670 THB');
  await expect(add(page)).toHaveCount(0);
  await expect(add(page, 'Work')).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'Transfer'})).toHaveCount(0);
  const nothing = async (screen: string) => {
    await expect(page.locator('.connecting')).toHaveCount(0);
    await expect(page.getByRole('button', {name: /Add|Edit|Save|Delete|Archive|Restore|Confirm|Correct|Set|Undo|Move|Manage|Try Again/}), screen).toHaveCount(0);
    await expect(page.locator('form, input:not([type=radio]):not([role=switch]):not([type=search]), .handle'), screen).toHaveCount(0);
    // A button on a screen opens a record to read it, leads to another month, shows more of a list, or narrows it to a period. None does anything else.
    await expect(page.locator('main button:not(.row.money, .months button, #dates)').filter({hasNotText: /^Show (More|All \d+)/}), screen).toHaveCount(0);
    await expect(page.locator('body'), screen).not.toContainText('Own bank');
    await expect(page.locator('.view-exit'), screen).toHaveText('Exit');
  };
  await nothing('overview');
  const food = await seed(sam, at => at.idOf('Food & dining'));
  for (const [screen, text] of [['transactions', 'Noodles'], [`category/${food}/${month()}`, 'Noodles'], ['accounts', '700 THB'], ['categories', 'Travel'], ['rates', ''], ['settings', 'Default Currency'], ['net-worth', 'Purse']] as const) {
    await page.goto(`/#view/${screen}`);
    await expect(main).toContainText(text);
    await expect(strip(page)).toBeVisible();
    await nothing(screen);
  }
  // An old address leads to their transactions, not to one's own.
  await page.goto('/#view/estimates');
  await expect(page).toHaveURL(/#view\/transactions$/);
  await expect(main).toContainText('Guess');
  await nothing('an old address');
  // Their default account and their order of categories.
  await page.goto('/#view/accounts');
  await expect(row(page, 'Jar')).toContainText('Default');
  await expect(main.getByRole('combobox')).toHaveCount(0);
  for (const [name, fact] of [['Jar', 'Yes'], ['Purse', 'No']]) {
    await row(page, name).getByRole('link').click();
    await expect(main.locator('.group .row').filter({hasText: 'Default Account'})).toHaveText(`Default Account${fact}`);
    await expect(main.getByRole('switch')).toHaveCount(0);
    await nothing(name);
    await page.goto('/#view/accounts');
  }
  await page.goto('/#view/rates');
  await expect(main.locator('.note')).toHaveText(['Shared list.', 'Rates for USD, EUR, GBP, JPY, SGD, HKD, CNY, AUD, MYR come from the Bank of Thailand through Frankfurter. Add the others yourself.']);
  await page.goto('/#view/categories');
  await expect(main.getByRole('listitem')).toContainText(['Travel', 'Food & dining', 'Groceries']);
  // Nothing about changes where there can be none.
  await expect(main.locator('.note').first()).toHaveText('Shared list. Each person has their own order.');
  await expect(main.getByRole('button')).toHaveCount(0);
  await page.goto('/#view/settings');
  await expect(main.getByRole('combobox')).toHaveCount(0);
  // The one thing to choose here is what the person looking on reads it in. A test of its own is below.
  await expect(main.getByRole('radio')).toHaveCount(2);
  await expect(main.locator('.group').last().getByRole('group', {name: 'Your Language', exact: true}).getByRole('radio')).toHaveCount(2);
  await expect(page.locator('body')).not.toContainText(alex.email);
  // An account of theirs, and a record. The record can be read, and left with one tap, like every screen.
  await page.goto('/#view/accounts');
  await row(page, 'Purse').getByRole('link').click();
  await expect(title(page)).toHaveText('Purse');
  await expect(page).toHaveTitle(`Viewing ${sam.name} · Account · MW Wallet TEST`);
  await nothing('an account');
  await row(page, 'Noodles').getByRole('button').click();
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Expense');
  await expect(sheet(page)).toContainText('Noodles');
  await expect(sheet(page).getByRole('button')).toHaveText(['Close', 'Exit']);
  await expect(sheet(page).locator('input, textarea, select')).toHaveCount(0);
  await press(page, 'Close');
  await done(page);
  await expect(row(page, 'Noodles').getByRole('button')).toBeFocused();
  await row(page, 'Noodles').getByRole('button').click();
  await tap(sheet(page).getByRole('button', {name: 'Exit'}));
  await done(page);
  await home(page);
  await expect(strip(page)).toHaveCount(0);
  await expect(wayIn(page, sam)).toBeFocused();
  await expect(page.locator('p.visually-hidden[role=status]')).toHaveText('Back in your own wallet');
  // One's own is as before, and Back does not lead into the other app again.
  await page.goBack();
  await expect(strip(page)).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Purse');
  await goTo(page, 'Accounts');
  await expect(row(page, 'Own bank')).toContainText('10,000 THB');
  await expect(page.locator('body')).not.toContainText('Purse');
  expect(sent).toEqual([]);
  expect(await book(sam)).toEqual(before);
});

for (const control of [false, true]) test(`${control ? 'full control' : 'read only'}: the language is for the one who looks on, until they leave, and nobody is told`, {tag: '@desktop-iphone'}, async ({page}) => {
  const {alex, sam} = await two(), spoken = page.locator('p.visually-hidden[role=status]'), thai = page.getByRole('radio', {name: 'ไทย'}), root = page.locator('html'), sent: string[] = [];
  const languages = async () => {
    const owner = await connectOwner();
    try { return (await owner.query('SELECT language, version FROM app.users WHERE user_id = ANY($1) ORDER BY display_name', [[alex.userId, sam.userId]])).rows; } finally { await owner.end(); }
  };
  await open(page, alex, 'overview', [sam]);
  const line = await wire(page), before = await languages(), stored = () => page.evaluate(() => JSON.stringify({...localStorage, ...sessionStorage}));
  page.on('request', request => {if (request.url().includes('/api/') && !['GET', 'OPTIONS'].includes(request.method())) sent.push(request.url())});
  const device = await stored();
  await openWallet(page, sam, control);
  await expect(strip(page)).toContainText(control ? 'Full control' : 'Viewing');
  await page.goto('/#view/settings');
  await expect(page.getByRole('radio', {name: 'English'})).toBeChecked();
  // Offline, too.
  await line.lose();
  await expect(pill(page)).toBeVisible();
  await expect(spoken).not.toBeEmpty();
  await tap(thai);
  await expect(title(page)).toHaveText('การตั้งค่า');
  await expect(page.getByRole('main').locator('.group').last()).toContainText('ภาษาของคุณ');
  // What was said was in English, and is not said again.
  await expect(spoken).toBeEmpty();
  await expect(root).toHaveAttribute('lang', 'th');
  await expect(thai).toBeChecked();
  await expect(strip(page)).not.toContainText(control ? 'Full control' : 'Viewing');
  await expect(page.getByRole('navigation')).toContainText('ภาพรวม');
  await line.back();
  await expect(spoken).toHaveText('กลับมาออนไลน์แล้ว');
  await page.goto('/#view/transactions');
  await expect(page.getByRole('main').getByRole('heading', {level: 2}).first()).toHaveText('วันนี้');
  await row(page, 'Noodles').getByRole('button').click();
  await expect(sheet(page).getByRole('heading', {level: 2}).first()).toHaveText(control ? 'แก้ไขรายจ่าย' : 'รายจ่าย');
  await tap(sheet(page).getByRole('button', {name: control ? 'ยกเลิก' : 'ปิด', exact: true}));
  await done(page);
  await expect(page.locator('.leaving')).toHaveCount(0);
  // One's own language is back at once, and with the same person's app comes what was chosen for it.
  await leave(page);
  await home(page);
  await expect(root).toHaveAttribute('lang', 'en');
  await expect(spoken).toHaveText('Back in your own wallet');
  await openWallet(page, sam, !control);
  await expect(title(page)).toHaveText('ภาพรวม');
  await expect(root).toHaveAttribute('lang', 'th');
  await leave(page);
  await home(page);
  await openWallet(page, sam, control);
  await expect(title(page)).toHaveText('ภาพรวม');
  expect(await languages()).toEqual(before);
  // It is ended from outside. With the connection back everything is asked for again.
  await setSuper(alex, false);
  await line.lose();
  await line.back();
  await expect(strip(page)).toHaveCount(0);
  await expect(root).toHaveAttribute('lang', 'en');
  await expect(status(page, `You can no longer open ${sam.name}’s wallet.`)).toBeVisible();
  expect(sent).toEqual([]);
  expect((await languages()).map(({language}) => language)).toEqual(['en', 'en']);
  expect(await stored()).toBe(device);
  await page.reload();
  await expect(root).toHaveAttribute('lang', 'en');
});

test('the other person is told who can look, and has no way to look back', {tag: '@desktop-iphone'}, async ({page}) => {
  const {alex, sam} = await two();
  await open(page, sam, 'settings', [alex]);
  await expect(page.getByText(`${alex.name} can view your transactions and balances, and manage your account list.`)).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Other People'})).toHaveCount(0);
  for (const address of ['view', 'view/overview', 'view/transactions', 'manage']) {
    await page.goto(`/#${address}`);
    await home(page);
    await expect(page).toHaveURL(/#(settings|more)$/);
    await expect(strip(page)).toHaveCount(0);
  }
  await expect(page.getByRole('heading', {name: 'Other People'})).toHaveCount(0);
});

for (const control of [false, true]) test(`${control ? 'full control' : 'read only'}: a reload, a late answer, an answer about someone else, a lost role and an ended sign-in all take the other person away`, {tag: '@desktop-iphone'}, async ({page}) => {
  test.slow();
  const {alex, sam} = await two(), main = page.getByRole('main'), theirs = async () => {await expect(page.locator('body')).not.toContainText('Purse'); await expect(page.locator('body')).not.toContainText('Noodles')};
  await open(page, alex, 'overview', [sam]);
  await openWallet(page, sam, control);
  await page.goto('/#view/accounts');
  await balance(page, 'Purse').toContainText('700 THB');
  await page.reload();
  await home(page);
  await expect(strip(page)).toHaveCount(0);
  await theirs();
  // A slow answer that arrives after leaving shows nothing.
  const slow = Promise.withResolvers<void>();
  await page.route('**/api/accounts?as=*', async route => {await slow.promise; await route.continue()});
  await openWallet(page, sam, control);
  await expect(status(page, `Loading ${sam.name}’s wallet`)).toBeVisible();
  await leave(page);
  await home(page);
  const late = page.waitForResponse('**/api/accounts?as=*');
  slow.resolve();
  await late;
  await goTo(page, 'Accounts');
  await expect(row(page, 'Own bank')).toBeVisible();
  await theirs();
  await page.unroute('**/api/accounts?as=*');
  // Nor does an answer that is about someone else, or that does not say about whom.
  for (const viewing of [{userId: alex.userId}, undefined]) {
    await page.route('**/api/accounts?as=*', async route => {const response = await route.fetch(), body = await response.json(); await route.fulfill({response, json: {...body, viewing}})});
    await openWallet(page, sam, control);
    await expect(page.getByRole('alert')).toContainText(`Unable to load ${sam.name}’s wallet.`);
    await theirs();
    await page.unroute('**/api/accounts?as=*');
    await leave(page);
    await home(page);
  }
  // The role goes: the next answer ends it.
  await openWallet(page, sam, control);
  await page.route('**/api/transactions?*', route => route.fulfill(REFUSED));
  await expect(main).toContainText('2,670 THB');
  await page.goto('/#view/transactions');
  await expect(status(page, `You can no longer open ${sam.name}’s wallet.`)).toBeVisible();
  await home(page);
  await theirs();
  await page.unroute('**/api/transactions?*');
  // An ended sign-in takes everything with it.
  await openWallet(page, sam, control);
  await expect(main).toContainText('2,670 THB');
  await page.route('**/api/transactions?*', route => route.fulfill({...REFUSED, status: 401, json: {code: 'session_invalid', requestId: 'x'}}));
  await page.goto('/#view/transactions');
  await expect(page.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
  await expect(strip(page)).toHaveCount(0);
  await theirs();
});

test('an own form that is open asks first, and what was typed in it is saved for nobody', {tag: '@desktop-iphone'}, async ({page}) => {
  const {alex, sam} = await two(), before = [await book(alex), await book(sam)];
  await open(page, alex, 'more', [sam]);
  await openWallet(page, sam);
  await leave(page);
  await home(page);
  await add(page).click();
  await page.keyboard.type('77');
  // The way back into the other app is an address of its own, and Back would be the way there.
  await page.evaluate(() => {location.hash = '#view/overview'});
  await expect(page.getByRole('button', {name: 'Discard Changes'})).toBeVisible();
  await tap(page.getByRole('button', {name: 'Discard Changes'}));
  await done(page);
  await openWallet(page, sam);
  await leave(page);
  await expect(strip(page)).toHaveCount(0);
  expect([await book(alex), await book(sam)]).toEqual(before);
});

for (const control of [false, true]) test(`${control ? 'full control' : 'read only'}: one's own waiting expense goes out meanwhile, once and as oneself, and it is said after Exit`, {tag: '@desktop-iphone'}, async ({page}) => {
  const {alex, sam} = await two(), before = await book(sam), main = page.getByRole('main'), theirs: Request[] = [];
  await open(page, alex, 'transactions', [sam]);
  const line = await wire(page);
  await expect.poll(async () => (await kept(page)).form?.accounts.length).toBe(2);
  page.on('request', request => {if (request.method() === 'POST' && request.url().includes('for=')) theirs.push(request)});
  line.command = route => route.abort('connectionreset');
  await add(page).click();
  // Known by its amount, because a list shows no note.
  await page.keyboard.type('127');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await sheet(page).getByLabel('Note', {exact: true}).fill('Mine only');
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  await expect(waits(page, '127 THB')).toBeVisible();
  await openWallet(page, sam, control);
  await expect(main).toContainText('2,670 THB');
  for (const screen of ['transactions', 'accounts', 'overview']) {
    await page.goto(`/#view/${screen}`);
    await expect(main).not.toContainText(/waiting|127 THB/i);
  }
  const form = (await kept(page)).form;
  line.command = null;
  await line.back();
  await expect.poll(() => book(alex)).toEqual(['expense 12700 Mine only by Alex Alex']);
  await expect.poll(async () => (await kept(page)).waiting).toEqual([]);
  await expect(page.getByText('1 entry sent')).toHaveCount(0);
  await page.goto('/#view/transactions');
  await expect(row(page, 'Noodles')).toBeVisible();
  await expect(main).not.toContainText('127 THB');
  // Nothing about the other person is on the device.
  expect(JSON.stringify([(await kept(page)).form, form])).not.toMatch(/Purse|Jar|Noodles/);
  expect((await kept(page)).form?.uid).toBe(alex.email);
  await leave(page);
  await expect(status(page, '1 entry sent')).toHaveCount(1);
  await page.getByRole('link', {name: 'Transactions'}).click();
  await expect(row(page, '127 THB')).toBeVisible();
  expect([theirs, await book(sam)]).toEqual([[], before]);
});

test('without a connection the other app keeps its figures, says since when, and after a reload one is back in the own one', async ({page}) => {
  const {alex, sam} = await two(), main = page.getByRole('main');
  await open(page, alex, 'overview', [sam]);
  const line = await wire(page);
  await openWallet(page, sam);
  await page.goto('/#view/accounts');
  await balance(page, 'Purse').toContainText('700 THB');
  // One's own copy is kept beneath it, and nothing of theirs.
  await copied(page);
  await line.lose();
  await expect(pill(page)).toBeVisible();
  await expect(main).toContainText(/Figures from \d\d:\d\d\./);
  await balance(page, 'Purse').toContainText('700 THB');
  // More is there on narrow screens only.
  if ((page.viewportSize()?.width ?? 0) <= 1050) {
    await page.goto('/#view/more');
    await expect(main.getByText('Categories are available when you are online.')).toBeVisible();
    await expect(main).not.toContainText('ransfer');
  }
  expect(JSON.stringify(await kept(page))).not.toMatch(/Purse|Jar|Noodles/);
  await page.reload();
  await expect(pill(page)).toBeVisible();
  await expect(strip(page)).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(/Purse|700/);
  await goTo(page, 'Accounts');
  await balance(page, 'Own bank').toContainText('10,000 THB');
  await expect(main).toContainText('Figures from');
});

test('full control: what is added, changed and deleted is the other person’s, both see by whom, and nothing of it is one’s own', async ({page}) => {
  test.slow();
  const {alex, sam} = await two();
  await open(page, alex, 'transactions', [sam]);
  await openWallet(page, sam, true);
  await expect(strip(page)).toContainText(`Full control: ${sam.name}You are changing their records`);
  await expect(page).toHaveTitle(`Full control: ${sam.name} · Overview · MW Wallet TEST`);
  await expect(page.locator('p.visually-hidden[role=status]')).toHaveText(`Full control. Changes go into ${sam.name}’s records.`);
  await add(page).click();
  await expect(sheet(page).locator('.for-person')).toHaveText(`For ${sam.name}, in their records`);
  // Their default account, and their order.
  await expect(sheet(page).getByRole('combobox', {name: 'Account'}).locator('option:checked')).toHaveText('Jar · THB');
  await expect(sheet(page).locator('.choices label').first()).toHaveText('Travel');
  await expect(sheet(page)).not.toContainText('Own bank');
  await page.keyboard.type('250');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await sheet(page).getByLabel('Note', {exact: true}).fill('Added');
  await press(page, `Save 250 THB for ${sam.name}`);
  await done(page);
  await expect(status(page, `For ${sam.name}: Saved 250 THB`)).toBeVisible();
  await page.getByRole('link', {name: 'Transactions'}).click();
  await expect(row(page, '250 THB')).toBeVisible();
  await row(page, 'Noodles').getByRole('button').click();
  await expect(sheet(page)).not.toContainText(alex.name);
  await sheet(page).getByLabel('Amount', {exact: true}).fill('60');
  await press(page, `Save 60 THB for ${sam.name}`);
  await done(page);
  await row(page, 'Guess').getByRole('button').click();
  await remove(page, 'expense');
  await done(page);
  await expect(status(page, `For ${sam.name}: Transaction deleted`)).toBeVisible();
  expect(await book(sam)).toEqual(['expense 3000 Guess deleted by Sam Alex', 'expense 6000 Noodles by Sam Alex', 'expense 25000 Added by Alex Alex']);
  await leave(page);
  await page.getByRole('link', {name: 'Transactions'}).click();
  await expect(page.getByRole('heading', {name: 'No Transactions'}).or(row(page, 'Opening Balance')).first()).toBeVisible();
  await expect(row(page, '250 THB')).toHaveCount(0);
  await goTo(page, 'Accounts');
  await expect(row(page, 'Own bank')).toContainText('10,000 THB');
  expect(await book(alex)).toEqual([]);
  // Sam finds the marks, and with Sam's own change the last one goes.
  await other(page, async samsPage => {
    await open(samsPage, sam, 'transactions', [alex]);
    await row(samsPage, '250 THB').getByRole('button').click();
    await expect(sheet(samsPage)).toContainText(`Added by ${alex.name}`);
    await sheet(samsPage).getByLabel('Amount', {exact: true}).fill('200');
    await press(samsPage, 'Save 200 THB');
    await done(samsPage);
    await row(samsPage, '200 THB').getByRole('button').click();
    await expect(sheet(samsPage)).toContainText(`Added by ${alex.name}`);
    await expect(sheet(samsPage)).not.toContainText(`Changed by ${alex.name}`);
    await press(samsPage, 'Cancel');
    await row(samsPage, 'Noodles').getByRole('button').click();
    await expect(sheet(samsPage)).toContainText(`Changed by ${alex.name}`);
    await expect(sheet(samsPage)).not.toContainText('Added by');
    await press(samsPage, 'Cancel');
    await samsPage.getByLabel('Show').selectOption('Deleted');
    await expect(row(samsPage, 'Guess')).toContainText(`Deleted by ${alex.name}`);
  });
});

test('full control: a transfer leaves their account, also to one’s own, and their settings, accounts and order are changed for them', {tag: '@desktop-iphone'}, async ({page}) => {
  test.slow();
  const {alex, sam} = await two(), main = page.getByRole('main');
  await open(page, alex, 'overview', [sam]);
  await openWallet(page, sam, true);
  await expect(main).toContainText('2,670 THB');
  await addTransfer(page);
  // The last one used comes first; the default is what is chosen.
  await expect(sheet(page).getByRole('combobox', {name: 'From'}).getByRole('option')).toHaveText(['Purse · THB', 'Jar · THB']);
  await expect(sheet(page).getByRole('combobox', {name: 'From'}).locator('option:checked')).toHaveText('Jar · THB');
  await tap(sheet(page).getByRole('radio', {name: alex.name}));
  await sheet(page).getByLabel('To Account').selectOption({label: 'Own cash · THB · Bank'});
  await sheet(page).getByLabel('Amount Sent').fill('40');
  await press(page, `Save 40 THB for ${sam.name}`);
  await done(page);
  await page.goto('/#view/accounts');
  await expect(row(page, 'Jar').locator('.mark')).toBeVisible();
  await row(page, 'Purse').getByRole('link').click();
  await main.getByRole('switch', {name: 'Default Account'}).check();
  await expect(main).toContainText('Chosen for new entries.');
  await page.goto('/#view/accounts');
  await expect(main.locator('.mark')).toHaveCount(1);
  await expect(row(page, 'Purse').locator('.mark')).toBeVisible();
  await page.getByRole('button', {name: 'Add Account'}).first().click();
  await sheet(page).getByLabel('Name', {exact: true}).fill('Tin');
  await press(page, `Save for ${sam.name}`);
  await done(page);
  await expect(row(page, 'Tin')).toBeVisible();
  await page.goto('/#view/settings');
  await main.getByRole('combobox', {name: 'Default Currency'}).selectOption('EUR');
  await expect(main.getByRole('combobox', {name: 'Default Currency'})).toHaveValue('EUR');
  // The one for the language changes only what is read here.
  await expect(main.getByRole('radio')).toHaveCount(2);
  await expect(main.locator('.group').last().getByRole('group', {name: 'Your Language', exact: true}).getByRole('radio')).toHaveCount(2);
  await leave(page);
  await home(page);
  const owner = await connectOwner();
  try {
    const {rows} = await owner.query(`SELECT split_part(u.display_name, ' ', 1) AS who, u.default_currency AS currency, u.language, a.name AS chosen, (SELECT string_agg(name, ' ' ORDER BY name) FROM app.accounts c WHERE c.owner_user_id = u.user_id) AS accounts
      FROM app.users u LEFT JOIN app.accounts a ON a.account_id = u.default_account_id WHERE u.user_id = ANY($1) ORDER BY 1`, [[alex.userId, sam.userId]]);
    expect(rows).toEqual([{who: 'Alex', currency: 'THB', language: 'en', chosen: null, accounts: 'Own bank Own cash'}, {who: 'Sam', currency: 'EUR', language: 'en', chosen: 'Purse', accounts: 'Jar Purse Tin'}]);
  } finally { await owner.end(); }
  await goTo(page, 'Accounts');
  await expect(row(page, 'Own cash')).toContainText('40 THB');
});

test('full control needs a connection: no form opens, an open one says so and stays, and nothing is kept on the device', {tag: '@desktop-iphone'}, async ({page}) => {
  const {alex, sam} = await two(), before = await book(sam);
  await open(page, alex, 'overview', [sam]);
  const line = await wire(page);
  await openWallet(page, sam, true);
  await expect(page.getByRole('main')).toContainText('2,670 THB');
  await expect.poll(async () => (await kept(page)).form?.accounts.length).toBe(2);
  // One's own copy is written by then, too.
  await copied(page);
  const device = await kept(page);
  await add(page).click();
  await page.keyboard.type('250');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await line.lose();
  await expect(sheet(page)).toContainText(`You’re offline. Nothing can be saved for ${sam.name}.`);
  await expect(sheet(page).locator('[type=submit]')).toBeDisabled();
  await expect(sheet(page).getByLabel('Amount', {exact: true})).toHaveValue('250');
  expect([(await kept(page)).waiting, (await kept(page)).form]).toEqual([device.waiting, device.form]);
  await press(page, 'Cancel');
  await tap(page.getByRole('button', {name: 'Discard Changes'}));
  await done(page);
  await add(page, 'Work').click();
  await expect(page.getByRole('main').getByRole('status').filter({hasText: `You’re offline. Nothing can be saved for ${sam.name}.`})).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
  expect(await book(sam)).toEqual(before);
});

for (const lost of [false, true]) test(`full control: the role goes while a form is open${lost ? ', after a save without an answer' : ''}, and the form says what is known`, {tag: '@desktop-iphone'}, async ({page}) => {
  const {alex, sam} = await two(), before = await book(sam);
  await open(page, alex, 'overview', [sam]);
  await openWallet(page, sam, true);
  await expect(page.getByRole('main')).toContainText('2,670 THB');
  await add(page).click();
  await page.keyboard.type('250');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  if (lost) {
    await page.route('**/api/commands?for=*', async route => {await route.fetch(); await route.abort('connectionreset')}, {times: 1});
    await tap(sheet(page).locator('[type=submit]'));
    await expect(sheet(page).getByRole('alert')).toContainText('No reply');
  }
  await setSuper(alex, false);
  await tap(sheet(page).getByRole('button', {name: lost ? 'Try Again' : /^Save/}));
  const said = lost ? `This may have been saved. Check ${sam.name}’s transactions.` : `Not saved. You can no longer open ${sam.name}’s wallet.`;
  await expect(sheet(page).getByRole('alert')).toHaveText(said);
  // Nothing more can be done with it but to close it.
  const left = sheet(page).locator('button:not([inert] *)');
  await expect(left).toHaveText([/^(Cancel|Close)$/]);
  await left.click();
  await done(page);
  await home(page);
  await expect(strip(page)).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Purse');
  await expect(status(page, lost ? said : `You can no longer open ${sam.name}’s wallet.`)).toBeVisible();
  await expect(wayIn(page, sam)).toHaveCount(0);
  expect(await book(sam)).toEqual(lost ? [...before, 'expense 25000 by Alex Alex'] : before);
});

for (const language of ['en', 'th'] as const) for (const control of [false, true]) test(`${control ? 'full control' : 'read only'}: without a connection nothing is promised that is only so in one's own app (${language})`, {tag: '@desktop-iphone'}, async ({page}) => {
  const en = language === 'en', alex = await addPerson(language, {called: 'Alex', isSuper: true}), sam = await addPerson(language, {called: 'Sam'}), spoken = page.locator('p.visually-hidden[role=status]');
  for (const each of [alex, sam]) await seed(each, async at => {await at.account('Bank', {opening: 1_000_000})});
  await open(page, alex, 'overview', [sam]);
  const line = await wire(page);
  await expect(page.locator('.adders')).toHaveAccessibleName(en ? 'Add' : 'เพิ่ม');
  await openWallet(page, sam, control);
  await expect(page.locator('main .summary').first()).toBeVisible();
  // Whom the two buttons are for is in the name of their group.
  if (control) await expect(page.getByRole('group', {name: en ? `Add for ${sam.name}` : `เพิ่มให้ ${sam.name}`, exact: true}).getByRole('button')).toHaveCount(2);
  await line.lose();
  await expect(spoken).toHaveText(control ? en ? `You’re offline. Nothing can be saved for ${sam.name}.` : `คุณออฟไลน์อยู่ บันทึกให้ ${sam.name} ไม่ได้` : en ? 'Offline' : 'ออฟไลน์');
  await line.back();
  await expect(spoken).toHaveText(en ? 'Online again' : 'กลับมาออนไลน์แล้ว');
  // Back in one's own app the old words are true again.
  await page.locator('.view-exit, .strip-exit').click();
  await expect(strip(page)).toHaveCount(0);
  // It looks at its own figures again on the way back. An answer that is still to come means that there is a connection.
  await expect(async () => {
    await line.lose();
    await expect(spoken).toHaveText(en ? 'Offline. You can still add expenses and income.' : 'ออฟไลน์ ยังเพิ่มรายจ่ายและรายรับได้', {timeout: 1_000});
  }).toPass();
});
