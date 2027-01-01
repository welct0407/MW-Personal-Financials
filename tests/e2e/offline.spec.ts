import type {Page, Route} from '@playwright/test';
import {connectOwner} from '../db/connections.ts';
import {age, copied} from './copy.ts';
import type {FormRecord} from '../../apps/pwa/src/waiting.ts';
import {add, addTransfer, begin, brokenAmounts, done, goTo, leaveOut, misfits, open, openWallet, press, remove, row, sheet, status, tap, title} from './ledger.ts';
import {addCurrency, addPerson, expect, type Person, setSuper, signIn, test, unique} from './people.ts';
import {month, monthName, seed} from './seed.ts';
import {builds, lookFor, publish} from './updates.ts';
import {group, kept, pill, states, stored, today, waits, type Wire, wire} from './wire.ts';

// The service worker would hide the requests from page.route. Starting with it and without a network is a test of its own below.
test.use({serviceWorkers: 'block'});
test.afterEach(async ({page}) => {if (!page.isClosed()) await page.unrouteAll({behavior: 'ignoreErrors'})});

/** A person with one account of 10,000 THB, in the app. */
async function start(page: Page, person: Person, screen = 'transactions') {
  await seed(person, async at => {await at.account('Bank', {opening: 1_000_000})});
  await open(page, person, screen);
  const line = await wire(page);
  await expect.poll(async () => (await kept(page)).form?.accounts.some(({name}) => name === 'Bank')).toBe(true);
  return line;
}
/** The app in another tab of the same browser, or after everything was closed: then with whoever was signed in, because Safari
    writes the sign-in of the tests to the disk a moment late, and a page that is closed at once takes it along. */
async function again(page: Page, mode: Wire['mode'] = 'up', screen = 'transactions', signedIn?: Person): Promise<[Page, Wire]> {
  const opened = await page.context().newPage();
  if (signedIn) await opened.addInitScript(email => localStorage.setItem('test-sign-in', email), signedIn.email);
  await leaveOut(opened);
  const line = await wire(opened, mode);
  await opened.goto(`/#${screen}`);
  await expect(opened.getByRole('navigation')).toBeVisible();
  return [opened, line];
}
type Kind = 'Expense' | 'Income';
/** Three taps: Expense or, on its screen, Income, then the category and Save. What waits of income is on that screen, too. */
async function spend(page: Page, amount: string, note = '', kind: Kind = 'Expense') {
  await begin(page, kind);
  await page.keyboard.type(amount);
  await tap(sheet(page).getByRole('radio', {name: kind === 'Income' ? 'Salary' : 'Food'}));
  if (note) await sheet(page).getByLabel('Note', {exact: true}).fill(note);
  await tap(sheet(page).locator('[type=submit]'));
}
/**
 * What waits is an expense or income, and nothing may be lost, doubled or mixed up with either. `spend` enters one of the
 * kinds after the other, and `is` is how it stands in the database.
 */
function entering(kinds: readonly Kind[]) {
  const of = new Map<string, Kind>();
  return {
    spend: (page: Page, amount: string, note: string) => {const kind = kinds[of.size % kinds.length]; of.set(note, kind); return spend(page, amount, note, kind)},
    is: (satang: number, note: string, now = note) => `${of.get(note) === 'Income' ? 'income ' : ''}${today()} ${satang} THB ${satang} ${now}`,
    kind: (note: string) => of.get(note) as Kind, sign: (note: string) => of.get(note) === 'Income' ? '+' : '−',
  };
}
const ONE = {'an expense': ['Expense'], income: ['Income']} as const, SEVERAL = {expenses: ['Expense'], income: ['Income'], 'income and expenses': ['Income', 'Expense']} as const;
const SAVED_HERE = 'saved on this device. Waiting to send.';

test.describe('with the service worker, as on a phone in flight mode', () => {
  test.use({serviceWorkers: 'allow'});
  test('the app opens at once from the device, takes expenses, keeps them over another start, and sends them once', async ({page, context, person, browserName}) => {
    test.skip(browserName !== 'chromium', 'Playwright supports offline service workers in Chromium only');
    await seed(person, async at => {await at.account('Bank', {opening: 1_000_000})});
    await page.goto('/');
    await signIn(page, person.email);
    await expect(page.getByRole('navigation')).toBeVisible();
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await copied(page);
    await context.setOffline(true);
    await page.reload();
    // With the figures of the last time and their time.
    await expect(page.getByRole('main')).toContainText('10,000 THB', {timeout: 3_000});
    await expect(page.getByRole('main')).toContainText('Figures from');
    await expect(pill(page)).toHaveText('Offline');
    await spend(page, '180');
    await expect(status(page, `180 THB ${SAVED_HERE}`)).toBeVisible();
    await page.reload();
    await spend(page, '95.5');
    // The list shows whole baht, so the message leaves the amount to the button that was pressed.
    await expect(page.getByRole('status').getByText('Saved on this device. Waiting to send.', {exact: true})).toBeVisible();
    await page.getByRole('link', {name: 'Transactions'}).click();
    await expect(group(page).getByRole('listitem')).toHaveCount(2);
    expect(await stored(person)).toEqual([]);
    await context.setOffline(false);
    await expect(status(page, '2 entries sent')).toBeVisible();
    await expect(pill(page)).toHaveCount(0);
    await expect(group(page)).toHaveCount(0);
    expect(await stored(person)).toEqual([`${today()} 18000 THB 18000`, `${today()} 9550 THB 9550`]);
    await goTo(page, 'Accounts');
    await expect(title(page)).toHaveText('Accounts');
    await expect(row(page, 'Bank')).toContainText('9,725 THB');
  });

  test('a new version of the app takes over what waits', async ({page, context, person, browserName}) => {
    test.skip(browserName !== 'chromium', 'Playwright supports offline service workers in Chromium only');
    await seed(person, async at => {await at.account('Bank')});
    await page.clock.install();
    await page.goto('/#transactions');
    await signIn(page, person.email);
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await expect.poll(async () => (await kept(page)).form?.accounts.length).toBe(1);
    await context.setOffline(true);
    await spend(page, '120', 'Before');
    await done(page);
    // The API is still away, so nothing is sent before the update.
    await context.route('**/api/**', route => route.abort('internetdisconnected'));
    await context.setOffline(false);
    await publish(context, page, 'next');
    await Promise.all([page.waitForEvent('load'), lookFor(page)]);
    expect((await builds(page)).at(-1)).toBe('next');
    await expect(waits(page, '120 THB')).toBeVisible();
    expect(await stored(person)).toEqual([]);
    await context.unroute('**/api/**');
    await page.evaluate(() => {dispatchEvent(new Event('online'))});
    await expect.poll(() => stored(person)).toEqual([`${today()} 12000 THB 12000 Before`]);
  });
});

test('opened without an answer after more than a day: every screen says so, without a figure and without a failure', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const line = await start(page, person, 'overview');
  await age(page, 25);
  line.mode = 'down';
  await page.reload();
  const main = page.getByRole('main');
  for (const [name, text] of [['Overview', 'Overview appears when you are online. You can add expenses and work now.'], ['Transactions', 'Earlier transactions appear'], ['Income', 'Income appears'], ['Accounts', 'Accounts and balances appear']] as const) {
    await goTo(page, name);
    await expect(title(page)).toHaveText(name);
    await expect(main.getByRole('heading', {name: 'You’re Offline'})).toBeVisible();
    await expect(main).toContainText(text);
    await expect(pill(page)).toBeVisible();
    await expect(main).not.toContainText(/\d THB|Unable|could not|Try Again|Figures from/i);
    await expect(main.getByRole('alert')).toHaveCount(0);
  }
  await goTo(page, 'Settings');
  await expect(main).toContainText('Settings can be changed when you are online.');
  await expect(main.getByRole('combobox')).toHaveCount(0);
  await expect(main.getByRole('link')).toHaveCount(0);
  await expect(main.getByRole('button')).toHaveText(['Sign Out']);
  for (const address of ['rates', 'categories', 'account/00000000-0000-4000-8000-000000000000', `overview/${month(-1)}`]) {
    await page.evaluate(to => {location.hash = to}, address);
    await expect(main.getByText(address.startsWith('overview') ? 'Overview appears when you are online.' : 'This appears when you are online.')).toHaveCount(1);
    await expect(main).not.toContainText(/\d THB|Unable|could not/i);
  }
  // It goes on by itself, on the screen where the person is.
  await line.back();
  await expect(pill(page)).toHaveCount(0);
  await expect(main).toContainText(monthName(month(-1)));
});

test('nothing answers: after five seconds the form is there, an open form survives the late answer, and what the device keeps for the forms has no balance', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const line = await start(page, person, 'overview');
  // Not one number that says what the person has or what something is worth.
  await age(page, 25);
  const {copy: _, ...forms} = (await kept(page)).form as FormRecord;
  expect(JSON.stringify(forms)).not.toMatch(/1000000|balance|bahtValue|netWorth|email|displayName/i);
  line.mode = 'hang';
  await page.reload();
  await expect(page.getByText('Connecting')).toBeVisible();
  const from = Date.now();
  await expect(page.getByRole('heading', {name: 'You’re Offline'})).toBeVisible({timeout: 8_000});
  expect(Date.now() - from).toBeLessThan(6_500);
  await add(page).click();
  await expect(sheet(page).getByRole('heading', {name: 'Add Expense'})).toBeVisible();
  await expect(sheet(page).locator('[type=submit]')).toHaveAccessibleDescription('Offline: saved on this device, sent when you are online.');
  await page.keyboard.type('77');
  await sheet(page).getByLabel('Note', {exact: true}).fill('Snack');
  await line.back();
  await expect(pill(page)).toHaveCount(0);
  await expect(sheet(page)).not.toContainText('Offline: saved');
  await expect(sheet(page).getByLabel('Amount', {exact: true})).toHaveValue('77');
  await expect(sheet(page).getByLabel('Note', {exact: true})).toHaveValue('Snack');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await press(page, 'Save 77 THB');
  await expect(status(page, 'Saved 77 THB')).toBeVisible();
  expect(await stored(person)).toEqual([`${today()} 7700 THB 7700 Snack`]);
});

test('abroad: three taps in the default currency with a kept rate, and an amount typed where there is none', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const yen = await addCurrency(), other = await addCurrency();
  await seed(person, async at => {await at.account('Bank', {opening: 1_000_000}); await at.rate(yen, today(-2), 1_000, 23_500)});
  const owner = await connectOwner();
  try { await owner.query('UPDATE app.users SET default_currency = $2, version = version + 1 WHERE user_id = $1', [person.userId, yen]); } finally { await owner.end(); }
  await open(page, person, 'transactions', [], [yen]);
  const line = await wire(page);
  await expect.poll(async () => (await kept(page)).form?.rates.length).toBe(1);
  line.mode = 'down';
  await page.reload();
  await add(page).click();
  await page.keyboard.type('1200');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await expect(sheet(page).getByLabel('Charged to Bank')).toHaveValue('282');
  await expect(sheet(page).getByRole('switch')).toHaveCount(0);
  await press(page, `Save 1,200 ${yen}`);
  await expect(status(page, `1,200 ${yen} ${SAVED_HERE}`)).toBeVisible();
  await expect(waits(page, 'Food')).toContainText(/1,200.*282 THB/);
  await expect(waits(page, 'Food')).not.toContainText('Estimate');

  await add(page).click();
  await page.keyboard.type('40');
  await sheet(page).getByLabel('Currency of This Amount').selectOption(other);
  await expect(sheet(page)).toContainText(`No rate for ${other} on this device. Enter the amount yourself.`);
  await expect(sheet(page).getByRole('button', {name: /Rate/})).toHaveCount(0);
  await expect(sheet(page).locator('[type=submit]')).toBeDisabled();
  await sheet(page).getByLabel('Charged to Bank').pressSequentially('900');
  await tap(sheet(page).getByRole('radio', {name: 'Transport'}));
  await press(page, `Save 40 ${other}`);
  await done(page);
  await line.back();
  await expect(status(page, '2 entries sent')).toBeVisible();
  expect(await stored(person)).toEqual([`${today()} 1200 ${yen} 28200`, `${today()} 40 ${other} 90000`]);
});

for (const [what, kinds] of Object.entries(ONE)) test(`${what}: the app is closed before anything was sent, and it is sent at the next start`, {tag: '@desktop-iphone'}, async ({page, person}) => {
  const {spend, is, sign} = entering(kinds);
  const line = await start(page, person);
  await line.lose();
  await spend(page, '120', 'Closed');
  await done(page);
  await page.close();
  const [opened, next] = await again(page, 'up', 'transactions', person);
  await expect(status(opened, '1 entry sent')).toBeVisible();
  // For a moment it can stand under what waits and in the list.
  await expect(row(opened, '120 THB')).toHaveCount(1);
  await expect(row(opened, '120 THB')).toContainText(`${sign('Closed')}120 THB`);
  expect(next.sent).toHaveLength(1);
  expect(await stored(person)).toEqual([is(12_000, 'Closed')]);
});

for (const [what, kinds] of Object.entries(ONE)) for (const arrived of [true, false]) test(`${what}: the app is closed ${arrived ? 'after a request arrived and before its answer' : 'after a request that was lost'}: it is saved once`, {tag: '@desktop-iphone'}, async ({page, person}) => {
  const {spend, is} = entering(kinds);
  const line = await start(page, person);
  await line.lose();
  await spend(page, '120', 'Killed');
  await done(page);
  const held = Promise.withResolvers<void>();
  line.command = async route => {await (arrived ? route.fetch() : route.abort('connectionreset')); held.resolve()};
  await line.back();
  await held.promise;
  await page.close();
  expect(await stored(person)).toHaveLength(arrived ? 1 : 0);
  // Without a connection nobody can know yet, so it is locked.
  const [opened, next] = await again(page, 'down', 'transactions', person);
  await expect(waits(opened, '120 THB')).toContainText('Checking if this was sent. It cannot be changed yet.');
  await expect(waits(opened, '120 THB').getByRole('button')).toHaveCount(0);
  await next.back();
  await expect(status(opened, '1 entry sent')).toBeVisible();
  await expect(group(opened)).toHaveCount(0);
  expect(next.sent[0].requestId).toBe(line.sent[0].requestId);
  expect(await stored(person)).toEqual([is(12_000, 'Killed')]);
  expect((await kept(opened)).waiting).toEqual([]);
});

for (const [what, kinds] of Object.entries(ONE)) test(`${what}: an answer that is lost locks the entry, and Send Now settles it`, {tag: '@desktop-iphone'}, async ({page, person}) => {
  const {spend} = entering(kinds);
  const line = await start(page, person);
  await line.lose();
  await spend(page, '120', 'Lost');
  await done(page);
  await expect(group(page).getByRole('button', {name: 'Send Now'})).toHaveCount(0);
  line.command = async (route, _, turn) => {if (turn > 1) return route.fallback(); await route.fetch(); return route.abort('connectionreset')};
  await line.back();
  await expect(waits(page, '120 THB')).toContainText('Checking if this was sent.');
  expect(await states(page)).toEqual(['maybe']);
  // Without a session nothing is tried, so nothing changes.
  await page.route('**/api/session', route => route.abort('connectionreset'), {times: 1});
  await group(page).getByRole('button', {name: 'Send Now'}).click();
  await expect(pill(page)).toBeVisible();
  expect(line.sent).toHaveLength(1);
  await line.back();
  await expect(group(page)).toHaveCount(0);
  await expect(row(page, '120 THB')).toHaveCount(1);
  expect(line.sent.map(({requestId}) => requestId)).toEqual([line.sent[0].requestId, line.sent[0].requestId]);
  expect(await stored(person)).toHaveLength(1);
});

test('a browser that says it is online where nothing answers never locks an entry', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const line = await start(page, person);
  await line.lose();
  await spend(page, '120', 'Plane');
  await done(page);
  // The Wi-Fi of a plane.
  await page.evaluate(() => {dispatchEvent(new Event('online'))});
  await page.waitForTimeout(500);
  expect([await states(page), line.sent]).toEqual([['waiting'], []]);
  await waits(page, '120 THB').getByRole('button').click();
  await expect(sheet(page).getByRole('heading', {name: 'Edit Expense'})).toBeVisible();
});

for (const [what, kinds] of Object.entries(ONE)) test(`${what}: saved online without an answer: after eight seconds it waits here, and it is saved once`, {tag: '@desktop-iphone'}, async ({page, person}) => {
  const {spend, is} = entering(kinds);
  const line = await start(page, person);
  const heard = Promise.withResolvers<void>();
  line.command = async (route, _, turn) => {const response = await route.fetch(); if (turn > 1) {await heard.promise; return route.fulfill({response})}};
  await spend(page, '240', 'Slow');
  const from = Date.now();
  await expect(sheet(page).getByRole('button', {name: 'Cancel'})).toBeDisabled();
  await expect(status(page, 'No reply yet. 240 THB is kept on this device.')).toBeVisible({timeout: 12_000});
  expect(Date.now() - from).toBeGreaterThan(7_000);
  await done(page);
  await expect(waits(page, '240 THB')).toContainText('Sending');
  heard.resolve();
  await expect(status(page, '1 entry sent')).toBeVisible();
  await expect(group(page)).toHaveCount(0);
  await expect(row(page, '240 THB')).toHaveCount(1);
  expect(new Set(line.sent.map(({requestId}) => requestId)).size).toBe(1);
  expect(await stored(person)).toEqual([is(24_000, 'Slow')]);
});

test('other changes wait for their answer as before', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await seed(person, async at => {await at.account('Cash')});
  const line = await start(page, person);
  line.command = async route => {await route.fetch()};
  await addTransfer(page);
  await page.keyboard.type('50');
  await press(page, 'Save 50 THB');
  await page.waitForTimeout(9_500);
  await expect(sheet(page).getByRole('button', {name: 'Cancel'})).toBeDisabled();
  await expect(sheet(page).getByRole('alert')).toContainText('No reply', {timeout: 9_000});
  expect((await kept(page)).waiting).toEqual([]);
});

for (const [what, kinds] of Object.entries(ONE)) test(`${what}: two tabs go online together: one of them sends, both show it`, {tag: '@desktop-iphone'}, async ({page, person}) => {
  const {spend} = entering(kinds);
  const line = await start(page, person);
  await line.lose();
  await spend(page, '120', 'Shared');
  await done(page);
  const [second, theirs] = await again(page, 'down');
  await expect(waits(second, '120 THB')).toBeVisible();
  await Promise.all([line.back(), theirs.back()]);
  for (const tab of [page, second]) {
    await expect(group(tab)).toHaveCount(0);
    await expect(row(tab, '120 THB')).toHaveCount(1);
  }
  expect([...line.sent, ...theirs.sent].every(({requestId}, _, [first]) => requestId === first.requestId)).toBe(true);
  expect(await stored(person)).toHaveLength(1);
});

for (const [what, kinds] of Object.entries(SEVERAL)) test(`${what}: an entry that is open here is not sent from here, and what another tab did to it is said`, {tag: '@desktop-iphone'}, async ({page, person}) => {
  const {spend, is} = entering(kinds);
  const line = await start(page, person);
  await line.lose();
  for (const [note, amount] of [['Open', '130'], ['Rest', '120']]) {await spend(page, amount, note); await done(page)}
  const [second, theirs] = await again(page, 'down');
  const edit = async (text: string) => {
    await waits(page, '130 THB').getByRole('button').click();
    await sheet(page).getByLabel('Note', {exact: true}).fill(text);
  };
  await edit('Mine');
  // The other one goes, this one stays.
  await line.back();
  await expect.poll(() => stored(person)).toEqual([is(12_000, 'Rest')]);
  expect(await states(page)).toEqual(['waiting']);

  // Changed in the other tab meanwhile.
  await waits(second, '130 THB').getByRole('button').click();
  await sheet(second).getByLabel('Note', {exact: true}).fill('Open elsewhere');
  await tap(sheet(second).locator('[type=submit]'));
  await done(second);
  await tap(sheet(page).locator('[type=submit]'));
  await expect(sheet(page).getByRole('alert')).toContainText('Changed on another device.');
  await expect(sheet(page).getByLabel('Note', {exact: true})).toHaveValue('Mine');
  await press(page, 'Load Latest');
  await expect(sheet(page).getByLabel('Note', {exact: true})).toHaveValue('Open elsewhere');

  // The other tab is sending it, and no answer has come yet.
  const slow = Promise.withResolvers<void>();
  theirs.command = async route => {await slow.promise; return route.fallback()};
  await theirs.back();
  await expect.poll(() => states(page)).toEqual(['maybe']);
  await sheet(page).getByLabel('Note', {exact: true}).fill('Too late');
  await tap(sheet(page).locator('[type=submit]'));
  await expect(sheet(page).getByRole('alert')).toHaveText('Checking if this was sent. It cannot be changed yet.');
  await expect(sheet(page).getByLabel('Note', {exact: true})).toHaveValue('Too late');
  slow.resolve();
  await expect.poll(() => states(page)).toEqual([]);
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  await expect(status(page, 'Already sent. Open it in Transactions to change it.')).toBeVisible();
  expect(await stored(person)).toEqual([is(12_000, 'Rest'), is(13_000, 'Open', 'Open elsewhere')]);
});

for (const [what, kinds] of Object.entries(SEVERAL)) test(`${what}: one is not accepted, the next one still goes, and with the date corrected the first goes too`, async ({page, person}) => {
  const {spend, is} = entering(kinds);
  const line = await start(page, person);
  // The device's clock is three days ahead when it is typed.
  await page.clock.install({time: new Date(Date.now() + 3 * 86_400_000)});
  await line.lose();
  await spend(page, '120', 'Ahead');
  await done(page);
  await page.clock.setSystemTime(new Date());
  await spend(page, '80', 'Fine');
  await done(page);
  await page.getByRole('link', {name: 'Overview'}).click();
  await line.back();
  const notice = page.getByRole('status').filter({has: page.getByText('1 entry sent. 1 entry was not accepted.', {exact: true})});
  await expect(notice).toBeVisible();
  const link = page.getByRole('link', {name: /^Waiting to send, 1/});
  await expect(link).toContainText('1 entry was not accepted');
  // It stays wherever the person goes, and leads to the row.
  await goTo(page, 'Accounts');
  await notice.getByRole('button', {name: 'Check'}).click();
  await expect(title(page)).toHaveText('Transactions');
  await expect(notice).toHaveCount(0);
  const first = waits(page, '120 THB').getByRole('button');
  await expect(first).toBeFocused();
  await expect(first).toContainText('Not accepted: check the date.');
  await expect(group(page).getByRole('button', {name: 'Send Now'})).toHaveCount(0);
  await first.click();
  await expect(sheet(page).locator('.trouble')).toHaveText('Not accepted: check the date.');
  await sheet(page).getByLabel('Date').fill(today());
  await press(page, 'Save 120 THB');
  await done(page);
  await expect(group(page)).toHaveCount(0);
  const [before, , after] = line.sent;
  expect([after.data.transactionId === before.data.transactionId, after.requestId === before.requestId]).toEqual([true, false]);
  expect(await stored(person)).toEqual([is(8_000, 'Fine'), is(12_000, 'Ahead')]);
});

for (const [what, kinds] of Object.entries(SEVERAL)) test(`${what}: edited, deleted and brought back while it waits: only what is left at the end is sent`, async ({page, person}) => {
  const {spend, is, kind, sign} = entering(kinds);
  const line = await start(page, person);
  await line.lose();
  // By their amounts, because a note is not in the list.
  const amounts = {Edit: '110 THB', Drop: '120 THB', Keep: '130 THB'};
  for (const note of ['Edit', 'Drop', 'Keep'] as const) {await spend(page, amounts[note].slice(0, 3), note); await done(page)}
  // Income was entered on its own screen. Here all of them wait.
  await goTo(page, 'Transactions');
  // The newest first.
  await expect(group(page).getByRole('listitem')).toContainText([amounts.Keep, amounts.Drop, amounts.Edit]);
  await waits(page, amounts.Edit).getByRole('button').click();
  await sheet(page).getByLabel('Amount', {exact: true}).fill('99');
  await press(page, 'Save 99 THB');
  await done(page);
  await expect(waits(page, '99 THB')).toContainText(`${sign('Edit')}99 THB`);
  await expect(waits(page, '99 THB').getByRole('button')).toBeFocused();
  for (const note of ['Drop', 'Keep'] as const) {
    await waits(page, amounts[note]).getByRole('button').click();
    await expect(sheet(page).getByRole('heading', {name: `Edit ${kind(note)}`})).toBeVisible();
    await remove(page, kind(note) === 'Income' ? 'income' : 'expense', kind(note) === 'Income' ? 'Delete Transaction' : 'Delete Expense');
    await done(page);
    await expect(status(page, 'Entry deleted')).toBeVisible();
    await expect(waits(page, amounts[note])).toHaveCount(0);
  }
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(status(page, 'Entry restored')).toBeVisible();
  await expect(group(page).getByRole('listitem')).toContainText([amounts.Keep, '99 THB']);
  await line.back();
  await expect(status(page, '2 entries sent')).toBeVisible();
  expect(line.sent.map(({data}) => data.note)).toEqual(['Edit', 'Keep']);
  expect(await stored(person)).toEqual([is(9_900, 'Edit'), is(13_000, 'Keep')]);
});

test.describe('signing out', () => {
  const ask = async (page: Page) => {await goTo(page, 'Settings'); await page.getByRole('main').getByRole('button', {name: 'Sign Out'}).click()};
  test('asks about what waits, counts again when that has changed, and then leaves nothing', async ({page, person}) => {
    const line = await start(page, person);
    await line.lose();
    await spend(page, '120', 'One');
    await done(page);
    await spend(page, '80', 'Two');
    await done(page);
    await ask(page);
    await expect(sheet(page)).toContainText('2 entries are waiting on this device. Signing out deletes them. Signing in again needs a connection.');
    await expect(sheet(page).getByRole('button', {name: 'Cancel'})).toBeFocused();
    await press(page, 'Cancel');
    expect(await states(page)).toEqual(['waiting', 'waiting']);
    await page.getByRole('main').getByRole('button', {name: 'Sign Out'}).click();
    await expect(sheet(page)).toContainText('2 entries');
    // One more from another tab while the question is there.
    const [second] = await again(page, 'down');
    await spend(second, '60', 'Three');
    await done(second);
    await second.close();
    // A double tap answers only the question that was read, not the new one in the same place.
    await sheet(page).getByRole('button', {name: 'Delete and Sign Out'}).dblclick();
    await expect(sheet(page)).toContainText('3 entries are waiting');
    expect(await states(page)).toHaveLength(3);
    await press(page, 'Delete and Sign Out');
    await expect(page.getByRole('navigation')).toHaveCount(0);
    expect(await kept(page)).toEqual({form: null, waiting: []});
    expect(await stored(person)).toEqual([]);
  });

  test('with a connection what waits is sent first, and then there is nothing to ask about', {tag: '@desktop-iphone'}, async ({page, person}) => {
    const line = await start(page, person);
    await line.lose();
    await spend(page, '120', 'First');
    await done(page);
    line.command = async (route, _, turn) => turn > 1 ? route.fallback() : route.abort('connectionreset');
    await line.back();
    await expect(group(page).getByRole('button', {name: 'Send Now'})).toBeVisible();
    await ask(page);
    await expect(sheet(page)).toContainText('Sign out on this device?');
    expect(await stored(person)).toHaveLength(1);
    await press(page, 'Sign Out');
    await expect(page.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
    expect(await kept(page)).toEqual({form: null, waiting: []});
  });

  test('is not done when the device does not let go of them', {tag: '@desktop-iphone'}, async ({page, person}) => {
    const line = await start(page, person);
    await line.lose();
    await spend(page, '120', 'Stuck');
    await done(page);
    await ask(page);
    await expect(sheet(page)).toContainText('1 entry is waiting');
    await page.evaluate(() => {IDBObjectStore.prototype.delete = () => {throw new Error('No')}});
    await press(page, 'Delete and Sign Out');
    await expect(page.getByRole('alert')).toContainText('Could not delete the entries on this device. You are still signed in.');
    expect(await states(page)).toEqual(['waiting']);
    await expect(page.getByRole('navigation')).toBeVisible();
  });
});

for (const [what, kinds] of Object.entries(SEVERAL)) test(`${what}: a sign-in that has ended keeps what waits for the same person, and another person sees nothing of it`, {tag: '@desktop-iphone'}, async ({page, person}) => {
  const {spend, is} = entering(kinds);
  const sam = await addPerson('en', {called: 'Sam'});
  await seed(sam, async at => {await at.account('Purse')});
  const line = await start(page, person);
  await line.lose();
  await spend(page, '120', 'Private note');
  await done(page);
  await spend(page, '80', 'Second');
  await done(page);
  const refuse = (route: Route) => route.fulfill({status: 401, json: {code: 'session_invalid', requestId: 'x'}, headers: {'access-control-allow-origin': '*'}});
  await page.route('**/api/session', refuse);
  line.mode = 'up';
  await page.evaluate(() => {dispatchEvent(new Event('online'))});
  await expect(status(page, 'Entries waiting on this device are kept. Sign in again to send them.')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/Private|120|Second/);
  expect([(await kept(page)).form, await states(page), line.sent]).toEqual([null, ['waiting', 'waiting'], []]);
  await page.unroute('**/api/session', refuse);

  // The other person has no part in it, and does not take it along when signing out.
  await signIn(page, sam.email);
  await expect(page.getByRole('navigation')).toBeVisible();
  await page.getByRole('link', {name: 'Transactions'}).click();
  await expect(group(page)).toHaveCount(0);
  await expect.poll(async () => (await kept(page)).form?.uid).toBe(sam.email);
  await goTo(page, 'Settings');
  await page.getByRole('main').getByRole('button', {name: 'Sign Out'}).click();
  await expect(sheet(page)).toContainText('Sign out on this device?');
  await press(page, 'Sign Out');
  await expect(page.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
  expect([line.sent, await states(page)]).toEqual([[], ['waiting', 'waiting']]);

  await signIn(page, person.email);
  await expect.poll(() => stored(person)).toEqual([is(12_000, 'Private note'), is(8_000, 'Second')]);
  expect(await stored(sam)).toEqual([]);
});

test('without access any more nothing is sent, and what waits is counted and stays', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const line = await start(page, person);
  await line.lose();
  await spend(page, '120', 'Kept');
  await done(page);
  await page.route('**/api/{session,accounts,categories}', route => route.fulfill({status: 403, json: {code: 'not_allowed', requestId: 'x'}, headers: {'access-control-allow-origin': '*'}}));
  await line.back();
  await expect(title(page)).toHaveText('This Account Has No Access');
  await expect(page.getByRole('main')).toContainText('1 entry is waiting on this device. It stays here until you sign out.');
  await expect.poll(async () => (await kept(page)).form).toBeNull();
  expect([await states(page), line.sent]).toEqual([['waiting'], []]);
  await page.getByRole('button', {name: 'Sign Out'}).click();
  await expect(sheet(page)).toContainText('1 entry is waiting on this device. Signing out deletes it.');
  await press(page, 'Delete and Sign Out');
  await expect(page.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
  expect((await kept(page)).waiting).toEqual([]);
});

test('what the version before this one kept on the device is still there, and is sent as it was written', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const line = await start(page, person);
  await line.lose();
  await spend(page, '120', 'From before');
  await done(page);
  // As that version wrote it: without what has been added since, in the form and in the entry.
  await page.evaluate(async () => {
    const request = indexedDB.open('mw-wallet');
    const database = await new Promise<IDBDatabase>(resolve => {request.onsuccess = () => resolve(request.result)}), work = database.transaction(['form', 'waiting'], 'readwrite');
    for (const [store, added] of [['form', ['defaultAccountId', 'merchants', 'order', 'incomeCategories', 'copy']], ['waiting', []]] as const) {
      const all = work.objectStore(store).getAll();
      all.onsuccess = () => {for (const item of all.result) {for (const name of added) delete item[name]; if (item.data) delete item.data.merchant; work.objectStore(store).put(item)}};
    }
    await new Promise(resolve => {work.oncomplete = resolve});
    database.close();
  });
  const [before] = (await kept(page)).waiting;
  expect(before.data).not.toHaveProperty('merchant');
  await page.reload();
  await expect(waits(page, '120 THB')).toContainText('−120 THB');
  // It can also be opened, and another one added beside it.
  await waits(page, '120 THB').getByRole('button').click();
  await expect(sheet(page).getByRole('button', {name: /^Merchant/})).toContainText('Select');
  await press(page, 'Cancel');
  await spend(page, '80', 'From now');
  await done(page);
  await line.back();
  await expect(status(page, '2 entries sent')).toBeVisible();
  expect(line.sent[0]).toMatchObject({requestId: before.requestId, data: before.data});
  expect(line.sent[0].data).not.toHaveProperty('merchant');
  expect(await stored(person)).toEqual([`${today()} 12000 THB 12000 From before`, `${today()} 8000 THB 8000 From now`]);
});

test('where the browser keeps nothing, the form says so and stays, and online everything works', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await page.addInitScript(() => {Object.defineProperty(window, 'indexedDB', {get: () => {throw new Error('Blocked')}})});
  await seed(person, async at => {await at.account('Bank')});
  await open(page, person, 'transactions');
  const line = await wire(page);
  await line.lose();
  await spend(page, '120', 'Nowhere');
  await expect(sheet(page).getByRole('alert')).toHaveText('Could not save on this device. Keep this open and save again when you are online.');
  await expect(sheet(page).getByLabel('Note', {exact: true})).toHaveValue('Nowhere');
  await line.back();
  await expect(pill(page)).toHaveCount(0);
  await press(page, 'Save 120 THB');
  await expect(status(page, 'Saved 120 THB')).toBeVisible();
  expect(await stored(person)).toHaveLength(1);
  // The first start without a connection has nothing to open with.
  line.mode = 'down';
  await page.reload();
  await expect(title(page)).toHaveText('Connect to Get Started');
  await expect(page.getByRole('main')).toContainText('Open the app once with a connection.');
});

test('the date is the day where it was typed, whatever the clock says where it is sent', {tag: '@desktop-iphone'}, async ({browser, baseURL, person}) => {
  await seed(person, async at => {await at.account('Bank')});
  const far = await browser.newContext({baseURL, serviceWorkers: 'block', timezoneId: 'Pacific/Kiritimati'}), page = await far.newPage();
  await open(page, person, 'transactions');
  const line = await wire(page);
  await expect.poll(async () => (await kept(page)).form?.accounts.length).toBe(1);
  await line.lose();
  await spend(page, '120', 'Island');
  await done(page);
  const typed = new Intl.DateTimeFormat('en-CA', {timeZone: 'Pacific/Kiritimati'}).format(new Date()), storageState = await far.storageState({indexedDB: true});
  await page.unrouteAll({behavior: 'ignoreErrors'});
  await far.close();
  const home = await browser.newContext({baseURL, serviceWorkers: 'block', timezoneId: 'Pacific/Pago_Pago', storageState}), [opened] = await again(await home.newPage());
  await expect.poll(() => stored(person)).toEqual([`${typed} 12000 THB 12000 Island`]);
  await opened.unrouteAll({behavior: 'ignoreErrors'});
  await home.close();
});

test('the connection goes while forms are open: figures stay with their time, nothing typed is lost, and a transfer cannot be kept', async ({page, person}) => {
  await seed(person, at => at.account('Cash'));
  const line = await start(page, person, 'accounts'), from = page.getByText(/^Figures from \d\d:\d\d\.$/), main = page.getByRole('main');
  await page.getByRole('button', {name: 'Add Account', exact: true}).first().click();
  const name = sheet(page).getByLabel('Name', {exact: true});
  await name.fill('Purse');
  await line.lose();
  await expect(sheet(page)).toContainText('You’re offline. Keep this open and save when you are online.');
  await expect(name).toHaveValue('Purse');
  // The try does no harm.
  await tap(sheet(page).getByRole('button', {name: 'Save', exact: true}));
  await expect(sheet(page).getByRole('alert')).toContainText('No reply');
  await line.back();
  await expect(sheet(page)).not.toContainText('You’re offline.');
  await press(page, 'Try Again');
  await done(page);
  await expect(row(page, 'Purse')).toBeVisible();
  await expect(from).toHaveCount(0);

  await addTransfer(page);
  await page.keyboard.type('20');
  await line.lose();
  await expect(sheet(page)).toContainText('You’re offline. Keep this open and save when you are online.');
  await expect(sheet(page)).not.toContainText('Offline: saved');
  await expect(sheet(page).getByLabel('Amount Sent')).toHaveValue('20');
  await press(page, 'Cancel');
  await tap(page.getByRole('button', {name: 'Discard Changes'}));
  await done(page);
  // Another one is not begun.
  const transfer = page.getByRole('button', {name: 'Transfer', exact: true});
  if (await transfer.count()) {
    await transfer.click();
    await expect(status(page, 'Transfers can be added when you are online.')).toBeVisible();
  } else {
    await goTo(page, 'More');
    await expect(main).toContainText('Categories and transfers are available when you are online.');
    await expect(main.getByRole('button', {name: 'Transfer'})).toHaveCount(0);
  }
  await expect(sheet(page)).toHaveCount(0);
  await line.back();
  await goTo(page, 'Overview');
  await expect(main).toContainText('10,000 THB');
  await add(page).click();
  await page.keyboard.type('30');
  await line.lose();
  await expect(sheet(page).getByText('Offline: saved on this device, sent when you are online.')).toBeVisible();
  await expect(sheet(page)).not.toContainText('You’re offline.');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await press(page, 'Save 30 THB');
  await expect(status(page, `30 THB ${SAVED_HERE}`)).toBeVisible();
  await expect(from).toHaveCount(1);
  await expect(main).toContainText('10,000 THB');
  await expect(main.getByText('1 entry waiting to send is not included.')).toBeVisible();
  // Another month was never loaded.
  await main.getByRole('button', {name: 'Previous Month'}).click();
  await expect(main.getByText('This appears when you are online.')).toHaveCount(1);
  await expect(main.locator('.part')).toHaveCount(0);
  await goTo(page, 'Accounts');
  await expect(row(page, 'Bank')).toContainText('10,000 THB');
  await expect(from).toHaveCount(1);
  await row(page, 'Bank').getByRole('link').click();
  await expect(main.getByText('1 entry waiting to send is not included.')).toBeVisible();
  await line.back();
  await expect(from).toHaveCount(0);
  await expect(main.getByText('waiting to send')).toHaveCount(0);
  await expect(page.locator('.balance')).toContainText('9,970 Thai baht');
});

/** Refuses what has this note, as the API does with a date that is too far away. */
const refuse = (note: string): Wire['command'] => (route, {data}) => data.note === note
  ? route.fulfill({status: 400, headers: {'access-control-allow-origin': '*'}, json: {code: 'invalid_request', field: 'occurredOn', requestId: 'synthetic'}}) : route.fallback();
/** What only a screen reader hears. */
/** What the app says, wherever the person is. A screen can have a line of its own. */
const spoken = (page: Page) => page.locator('p.visually-hidden[role=status]:not(main *)');

test('what came of sending waits until the form in front of it has closed', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const line = await start(page, person), saved = status(page, 'Saved 30 THB'), sent = page.getByText(/(entry|entries) sent/);
  await line.lose();
  await spend(page, '120', 'Good');
  await done(page);
  await add(page).click();
  await page.keyboard.type('30');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await line.back();
  await expect.poll(() => stored(person)).toHaveLength(1);
  await expect(group(page)).toHaveCount(0);
  await expect(sent).toHaveCount(0);
  await press(page, 'Save 30 THB');
  await done(page);
  // The good news does not take the place of what the person has just done.
  await expect(spoken(page)).toHaveText('1 entry sent');
  await expect(saved).toBeVisible();

  line.command = refuse('Bad');
  await line.lose();
  await spend(page, '50', 'Bad');
  await done(page);
  await add(page).click();
  await page.keyboard.type('30');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await line.back();
  await expect.poll(() => states(page)).toEqual(['refused']);
  await expect(page.getByText('1 entry was not accepted')).toHaveCount(0);
  await press(page, 'Save 30 THB');
  await done(page);
  await expect(status(page, '1 entry was not accepted').getByRole('button', {name: 'Check'})).toBeVisible();
  await expect(saved).toHaveCount(0);
});

test('it also waits for the forms of categories, rates and transactions', {tag: '@desktop-iphone'}, async ({page, person}) => {
  test.slow();
  await seed(person, async at => {await at.spend(await at.account('Cash'), 5_000, today(), {merchant: 'Guess'})});
  const line = await start(page, person), sent = status(page, '1 entry sent');
  const forms = {categories: () => page.getByRole('button', {name: 'Add Category'}).first(), rates: () => page.getByRole('button', {name: 'Add Rate'}).first(), transactions: () => page.getByRole('main').getByRole('button', {name: /Guess/}).first()};
  for (const [turn, screen] of (Object.keys(forms) as (keyof typeof forms)[]).entries()) {
    await page.evaluate(() => {location.hash = '#transactions'});
    await expect(title(page)).toHaveText('Transactions');
    // There is a connection. Only the commands do not get through.
    line.command = route => route.abort('connectionreset');
    await spend(page, '120');
    await done(page);
    await page.evaluate(to => {location.hash = to}, screen);
    await forms[screen]().click();
    await expect(sheet(page)).toBeVisible();
    line.command = null;
    await line.back();
    await expect.poll(async () => (await stored(person)).length).toBe(turn + 2);
    await expect.poll(() => states(page)).toEqual([]);
    await expect(page.getByText('1 entry sent')).toHaveCount(0);
    await tap(sheet(page).getByRole('button', {name: 'Cancel'}));
    await done(page);
    await expect(sent).toBeVisible();
  }
});

test('with Undo on the screen, what was sent is only spoken', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const line = await start(page, person);
  await line.lose();
  for (const [note, amount] of [['Drop', '110'], ['Keep', '120']]) {await spend(page, amount, note); await done(page)}
  await waits(page, '110 THB').getByRole('button').click();
  await remove(page, 'expense', 'Delete Expense');
  await done(page);
  await line.back();
  await expect(spoken(page)).toHaveText('1 entry sent');
  await expect(status(page, 'Entry deleted').getByRole('button', {name: 'Undo'})).toBeVisible();
});

test('Send Now keeps the focus while it sends, and says what came of it', async ({page, person}) => {
  const line = await start(page, person), send = group(page).getByRole('button', {name: 'Send Now'}), unclear = status(page, 'Checking if this was sent.');
  let answer = () => {};
  const held = () => {const wait = new Promise<void>(resolve => {answer = resolve}); line.command = async route => {await wait; await route.abort('connectionreset')}};
  line.command = route => route.abort('connectionreset');
  await spend(page, '120', 'Lost');
  await done(page);
  await expect(send).toBeVisible();
  await expect(unclear).toHaveCount(0);
  held();
  await send.focus();
  await page.keyboard.press('Enter');
  await expect(waits(page, '120 THB')).toContainText('Sending');
  await expect(send).toHaveAttribute('aria-busy', 'true');
  await expect(send).toBeFocused();
  answer();
  await expect(unclear).toBeVisible();
  await expect(send).toHaveAttribute('aria-busy', 'false');
  await expect(send).toBeFocused();
  // Without a session nothing was tried.
  await page.route('**/api/session', route => route.abort('connectionreset'), {times: 1});
  await page.keyboard.press('Enter');
  await expect(spoken(page)).toHaveText('Offline. You can still add expenses and income.');
  await expect(unclear).toHaveCount(0);
  await expect(group(page).getByRole('heading')).toBeFocused();
});

test('online again, what could not be loaded is no failure until a try of its own has failed', {tag: '@desktop-iphone'}, async ({page}) => {
  test.slow();
  const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'});
  await setSuper(alex, true);
  for (const each of [alex, sam]) await seed(each, async at => {const bank = await at.account('Bank', {opening: 1_000_000}); await at.spend(bank, 18_000, today(), {merchant: 'Lunch'})});
  await open(page, alex, 'overview', [sam]);
  const line = await wire(page), main = page.getByRole('main'), problem = main.getByRole('alert');
  /** Opens a part without a connection. Then the connection is back, but the first answer for that part is a failure, and slow. */
  const part = async (path: string, away: string, failed: string, there: string, show: () => Promise<unknown>) => {
    await show();
    await expect(main.getByText(away)).toBeVisible();
    let fail = () => {};
    const wait = new Promise<void>(resolve => {fail = resolve});
    await page.route(path, async route => {await wait; await route.abort('connectionreset')}, {times: 1});
    const asked = page.waitForRequest(path);
    await line.back();
    await asked;
    await expect(pill(page)).toHaveCount(0);
    await expect(main.getByText(away)).toBeVisible();
    await expect(problem).toHaveCount(0);
    fail();
    await expect(problem).toContainText(failed);
    await expect(main.getByText(away)).toHaveCount(0);
    await problem.getByRole('button', {name: 'Try Again'}).click();
    await expect(main).toContainText(there);
    await expect(problem).toHaveCount(0);
  };
  const HERE = 'This appears when you are online.', tab = (name: Parameters<typeof goTo>[1]) => async () => {await line.lose(); await goTo(page, name); await expect(title(page)).toHaveText(name)};
  // This cannot be opened offline, so the connection goes as it opens. The app may find that out before the browser says so.
  const theirs = (openIt: () => Promise<unknown>) => async () => {line.mode = 'down'; await openIt(); await expect(problem.first().or(main.getByText(HERE)).first()).toBeVisible(); await line.lose()};
  await part('**/api/transactions?*', HERE, 'Unable to load', 'Lunch', tab('Transactions'));
  await part('**/api/month?*', HERE, 'Unable to load this month.', '180 THB', tab('Overview'));
  await goTo(page, 'Settings');
  await part('**/api/accounts?as=*', HERE, 'Unable to load', '9,820', theirs(() => openWallet(page, sam)));
  await part('**/api/transactions?*', HERE, 'Unable to load', 'Lunch', tab('Transactions'));
});

test('Back asks before it closes a changed form, whatever form it is, and just goes when nothing was changed', async ({page, person}) => {
  test.slow();
  const name = unique('Errand');
  await seed(person, async at => {const bank = await at.account('Bank', {opening: 1_000_000}); await at.account('Empty'); await at.spend(bank, 4_000, today(), {merchant: 'Tea'}); await at.category(name)});
  await open(page, person, 'overview');
  const line = await wire(page), box = (label: string) => sheet(page).getByRole('textbox', {name: label, exact: true}), here = async () => page.evaluate(() => location.hash), discard = page.getByRole('button', {name: 'Discard Changes'});
  await expect.poll(async () => (await kept(page)).form?.accounts.length).toBe(2);
  const link = (label: Parameters<typeof goTo>[1]) => goTo(page, label), main = page.getByRole('main');
  const forms: [string, () => Promise<unknown>, string, string][] = [
    ['a new expense', async () => {await link('Transactions'); await add(page).click()}, 'Note', 'x'],
    ['a transaction', async () => {await link('Transactions'); await row(page, 'Tea').getByRole('button').click()}, 'Note', 'x'],
    ['an account', async () => {await link('Accounts'); await row(page, 'Empty').getByRole('link').click(); await page.getByRole('button', {name: 'Edit'}).click()}, 'Name', 'x'],
    ['a balance', async () => {await link('Accounts'); await row(page, 'Bank').getByRole('link').click(); await main.getByRole('button', {name: 'Correct Balance'}).click()}, 'Note', 'x'],
    ['a category', async () => {await link('Overview'); await link('Categories'); await page.getByRole('button', {name: 'Add Category'}).click()}, 'English Name', 'x'],
    ['a rate', async () => {await link('Overview'); await link('Settings'); await page.getByRole('link', {name: 'Exchange Rates'}).click(); await page.getByRole('button', {name: 'Add Rate'}).first().click()}, 'Equals in Baht', '7'],
    ['one that waits', async () => {await line.lose(); await link('Transactions'); await spend(page, '30', 'Later'); await done(page); await waits(page, '30 THB').getByRole('button').click()}, 'Note', 'x'],
  ];
  for (const [kind, openForm, label, text] of forms) await test.step(kind, async () => {
    await openForm();
    const address = await here(), entries = await page.evaluate(() => history.length);
    await box(label).pressSequentially(text);
    const typed = await box(label).inputValue();
    for (const answer of ['Keep Editing', 'Discard Changes']) {
      await page.evaluate(() => {history.back()});
      await expect(discard).toBeVisible();
      expect([await here(), await page.evaluate(() => history.length)]).toEqual([address, entries]);
      await expect(box(label)).toHaveValue(typed);
      await tap(page.getByRole('button', {name: answer}));
      await expect(discard).toHaveCount(0);
    }
    await done(page);
    expect(await here()).toBe(address);
  });
  // Unchanged, and without a connection, which is no change.
  await goTo(page, 'Accounts');
  await goTo(page, 'Overview');
  await add(page).click();
  await expect(sheet(page)).toBeVisible();
  await page.evaluate(() => {history.back()});
  await done(page);
  await expect(discard).toHaveCount(0);
  // The screen before.
  await expect(title(page)).toHaveText('Accounts');
});

test('a form that has just been saved does not hold up the next step, however soon it comes', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const code = await addCurrency();
  await open(page, person, 'rates', [], [code]);
  await page.getByRole('button', {name: 'Add Rate'}).first().click();
  await sheet(page).getByRole('combobox', {name: 'Currency'}).selectOption(code);
  await sheet(page).getByLabel(`Amount in ${code}`).fill('1');
  await sheet(page).getByLabel('Equals in Baht').fill('1');
  // In the same moment as the form goes, before the page has been drawn without it.
  await page.evaluate(() => new MutationObserver((_, watch) => {
    if (document.querySelector('dialog')) return;
    watch.disconnect();
    const oldURL = location.href;
    history.pushState(null, '', '#accounts');
    dispatchEvent(new HashChangeEvent('hashchange', {oldURL}));
  }).observe(document.body, {childList: true, subtree: true}));
  await tap(sheet(page).locator('[type=submit]'));
  await expect(title(page)).toHaveText('Accounts');
  expect(await page.evaluate(() => location.hash)).toBe('#accounts');
});

for (const [language, scheme] of [['en', 'light'], ['th', 'dark']] as const) test(`everything fits without a connection, on a small phone with the largest text, in ${language}`, async ({page}) => {
  test.slow();
  const person = await addPerson(language), line = await start(page, person, 'transactions'), main = page.getByRole('main'), say = (en: string, th: string) => language === 'en' ? en : th;
  await page.emulateMedia({colorScheme: scheme});
  await line.lose();
  const waitsOne = async (note: string) => {
    await page.getByRole('button', {name: say('Add Expense', 'เพิ่มรายจ่าย')}).first().click();
    await page.keyboard.type('1234567');
    await tap(sheet(page).getByRole('radio').nth(3));
    await sheet(page).getByRole('textbox', {name: say('Note', 'บันทึกช่วยจำ'), exact: true}).fill(note);
  };
  const check = async (what: string) => {
    for (const [width, height] of [[320, 568], [820, 1106]]) for (const size of ['100%', '200%']) {
      await page.setViewportSize({width, height});
      await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
      expect(await misfits(page), `${what}, ${width} px, ${size}`).toEqual({wide: false, cut: []});
      expect((await brokenAmounts(page)).broken, `${what}, ${width} px, ${size}`).toEqual([]);
    }
    await page.setViewportSize({width: 440, height: 956});
    await page.evaluate(() => {document.documentElement.style.fontSize = ''});
  };
  await waitsOne('A long note that needs more than one line');
  await check('the form');
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  await waitsOne('Refused');
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  await waitsOne('Third');
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  // One in each state.
  line.command = async (route, _, turn) => turn === 1 ? route.fulfill({status: 400, json: {code: 'invalid_request', field: 'occurredOn', requestId: 'x'}, headers: {'access-control-allow-origin': '*'}}) : route.abort('connectionreset');
  await line.back();
  await expect(group(page).locator('.row-note')).toBeVisible();
  await expect(group(page).locator('.row-error')).toBeVisible();
  await check('the group');
  await line.lose();
  for (const screen of ['overview', 'more', 'accounts', 'settings']) {
    await page.evaluate(to => {location.hash = to}, screen);
    await expect(main).toBeVisible();
    await check(screen);
  }
  await main.getByRole('button', {name: say('Sign Out', 'ออกจากระบบ')}).click();
  await expect(sheet(page)).toBeVisible();
  await check('signing out');
  await press(page, say('Cancel', 'ยกเลิก'));
  await page.reload();
  for (const screen of ['overview', 'transactions', 'more', 'accounts', 'settings', 'rates']) {
    await page.evaluate(to => {location.hash = to}, screen);
    await expect(pill(page)).toBeVisible();
    await check(`${screen}, from the device`);
  }
});
