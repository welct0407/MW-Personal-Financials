import type {Page} from '@playwright/test';
import {age, answer, copied, refuse, reopen, rewrite, updating} from './copy.ts';
import {add, addTransfer, atEnd, balance, brokenAmounts, done, goTo, leaveOut, misfits, open, openWallet, other, press, row, sheet, status, tap, title} from './ledger.ts';
import {addPerson, expect, type Person, setSuper, test, unique} from './people.ts';
import {month, monthName, seed} from './seed.ts';
import {kept, pill, states, stored, today, waits} from './wire.ts';

// The app opens with the figures of the last time, before the sign-in has said who is there.
test.use({serviceWorkers: 'block'});
test.afterEach(async ({page}) => {for (const opened of page.context().pages()) await opened.unrouteAll({behavior: 'ignoreErrors'})});

const EMAIL = /@example\.test/, SEEN = {status: 'ok', unsettled: 555_500};
/** Alex has 9,950 THB in the vault and 300 THB in cash, and has bought noodles. */
async function alex(page: Page, person: Person, more: (at: Parameters<Parameters<typeof seed>[1]>[0], vault: string) => Promise<unknown> = async () => {}) {
  await seed(person, async at => {
    const vault = await at.account('Vault', {opening: 1_000_000});
    await at.account('Purse', {type: 'cash', opening: 30_000});
    await at.prefer(vault);
    await at.spend(vault, 5_000, today(), {merchant: 'Noodles', note: 'Secret note'});
    await more(at, vault);
  });
  await open(page, person, 'overview');
  await copied(page, ({transactions, netWorth}) => transactions.some(({merchant}) => merchant === 'Noodles') && netWorth.total === 1_025_000);
}
/** What a control says that is shut until the new figures are there. */
const soon = (page: Page) => page.getByRole('status').getByText('Available in a moment', {exact: true});
/** Every text that has been on the page from now on, at each change and each frame. */
const listen = (page: Page) => page.evaluate(() => {
  const texts: string[] = [], look = () => {texts.push(document.body.textContent ?? '')};
  Object.assign(window, {texts});
  new MutationObserver(look).observe(document, {subtree: true, childList: true, characterData: true});
  const frame = () => {look(); requestAnimationFrame(frame)};
  requestAnimationFrame(frame);
});
const heard = (page: Page) => page.evaluate(() => [...new Set((window as unknown as {texts: string[]}).texts)].join('\n'));
/** Whatever of the first person could show. */
const ALEX = /Vault|Purse|Noodles|9,950|10,250/;

test('before the sign-in has answered, the figures of the last time are there, "Updating" is all that is said, and nothing is asked', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await alex(page, person);
  const [opened] = await reopen(page, 'overview'), main = opened.getByRole('main'), asked: string[] = [];
  opened.on('request', request => {if (request.url().includes('/api/')) asked.push(request.url())});
  await expect(updating(opened)).toHaveText('Updating');
  await expect(main).toContainText('10,250 THB');
  await expect(main).toContainText('9,950 THB');
  await expect(main).toContainText(monthName(month()));
  await expect(row(opened, 'Food')).toContainText('50 THB');
  await expect(row(opened, 'Food')).toHaveCount(1);
  // What comes from loans is not known, and is on its way.
  await expect(main).toContainText('Loading');
  await goTo(opened, 'Transactions');
  await expect(row(opened, 'Noodles')).toContainText('−50 THB');
  await expect(row(opened, 'Noodles').locator('.icon-next')).toBeHidden();
  await expect(main.getByRole('searchbox')).toBeDisabled();
  await goTo(opened, 'Accounts');
  await balance(opened, 'Vault').toContainText('9,950 THB');
  await balance(opened, 'Purse').toContainText('300 THB');
  await row(opened, 'Vault').getByRole('link').click();
  await expect(title(opened)).toHaveText('Vault');
  await expect(main).toContainText('9,950 THB');
  await expect(main.getByText('Loading')).toBeVisible();
  for (const screen of ['more', 'settings', 'categories', 'income', 'net-worth', 'rates']) {
    await opened.evaluate(to => {location.hash = to}, screen);
    await expect(updating(opened)).toBeVisible();
    await expect(main).not.toContainText(/offline|when you are online|Unable|could not|Figures from/i);
    await expect(main.getByRole('alert')).toHaveCount(0);
  }
  await expect(pill(opened)).toHaveCount(0);
  await expect(opened.getByText('Connecting')).toHaveCount(0);
  expect(asked).toEqual([]);
});

test('what the device keeps has no email, no token, no note, nothing from loans and nothing of anybody else’s app', {tag: '@desktop-iphone'}, async ({page}) => {
  const me = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'});
  await seed(sam, async at => {await at.spend(await at.account('Jar', {opening: 777_700}), 3_300, today(), {merchant: 'Secret shop'})});
  await page.route('**/api/loan-profit*', route => route.fulfill({json: {...SEEN, owed: {status: 'ok', amount: 444_400}}, headers: {'access-control-allow-origin': '*'}}));
  await alex(page, me);
  await expect(page.getByRole('main')).toContainText('20,249 THB');
  await page.unroute('**/api/session');
  await leaveOut(page, [sam]);
  await page.reload();
  await openWallet(page, sam, true);
  for (const screen of ['overview', 'accounts', 'transactions', 'income']) {
    await page.evaluate(to => {location.hash = to}, `view/${screen}`);
    await expect(title(page)).toHaveText(screen, {ignoreCase: true});
    await expect(page.locator('.connecting')).toHaveCount(0);
  }
  await expect(row(page, 'Jar')).toHaveCount(0);
  await add(page).click();
  await page.keyboard.type('12');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await press(page, `Save 12 THB for ${sam.name}`);
  await done(page);
  // Longer than the copy takes.
  await page.waitForTimeout(3_000);
  const device = await kept(page), text = JSON.stringify(device), copy = await copied(page);
  expect(text).not.toMatch(/555500|444400|Secret|Jar|777700|synthetic|token|viewers|loan/i);
  expect(text.replaceAll(me.email, '')).not.toMatch(EMAIL);
  expect(JSON.stringify(copy)).not.toMatch(EMAIL);
  expect(copy.accounts.map(({name}) => name).sort()).toEqual(['Purse', 'Vault']);
  expect(copy.netWorth.total).toBe(1_025_000);
  expect(Object.keys(copy).sort()).toEqual(['accounts', 'answeredAt', 'categories', 'currencies', 'format', 'month', 'netWorth', 'order', 'people', 'transactions', 'user']);
  // Nor is anything of it anywhere else.
  expect(await page.evaluate(() => JSON.stringify({...localStorage, ...sessionStorage}))).not.toMatch(/Vault|Noodles|1025000|995000|555500/);
  expect(await page.evaluate(async () => (await indexedDB.databases()).map(({name}) => name))).toEqual(['mw-wallet']);
});

test('the same person is confirmed: the new figures replace the old ones in place, everything opens, and nothing moves', async ({page, person}) => {
  await alex(page, person, async (at, vault) => {for (let count = 1; count <= 30; count++) await at.spend(vault, 100 * count, today(-count % 20), {category: 'Travel', merchant: `Shop ${count}`}); await at.spend(vault, -46_500, today(), {category: 'Travel'})});
  const [opened, line] = await reopen(page, 'transactions'), food = row(opened, 'Noodles');
  await expect(row(opened, 'Shop 30')).toHaveCount(1);
  await atEnd(opened);
  const scrolled = () => opened.evaluate(() => Math.max(scrollY, document.querySelector('main')?.scrollTop ?? 0)), at = await scrolled();
  expect(at).toBeGreaterThan(300);
  const last = opened.getByRole('main').getByRole('listitem').last(), before = await last.boundingBox(), text = await last.innerText();
  await answer(opened);
  await expect(updating(opened)).toHaveCount(0);
  await expect(food.locator('.icon-next')).toBeVisible();
  expect([await scrolled(), await last.innerText(), await last.boundingBox()]).toEqual([at, text, before]);
  await food.getByRole('button').click();
  await expect(sheet(opened).getByRole('heading', {name: 'Edit Expense'})).toBeVisible();
  // The note was never on the device, and is there now.
  await expect(sheet(opened).getByLabel('Note', {exact: true})).toHaveValue('Secret note');
  await press(opened, 'Cancel');
  expect(line.sent).toEqual([]);
});

test('what was changed elsewhere since is there after the load, and gone where it was deleted', async ({page, person}) => {
  await alex(page, person);
  await page.goto('about:blank');
  await seed(person, async at => {await at.spend(await at.named('Vault'), 20_000, today(), {merchant: 'Market'})});
  const [opened] = await reopen(page, 'overview'), main = opened.getByRole('main'), link = opened.locator('#net-worth-card');
  await expect(main).toContainText('9,950 THB');
  await link.focus();
  await answer(opened);
  await expect(main).toContainText('9,750 THB');
  await expect(row(opened, 'Food')).toContainText('250 THB');
  await expect(main).not.toContainText('9,950 THB');
  await expect(link).toBeFocused();
  await expect(updating(opened)).toHaveCount(0);
  await copied(opened, ({transactions}) => transactions.some(({merchant}) => merchant === 'Market'));
});

/** Where everything on the screen is that stays: rows, cards, titles and what can be pressed. */
const places = (page: Page) => page.evaluate(() => [...document.querySelectorAll('main .row, main .card, main h2, main select, main input, main [role=radio], .topbar .round-button, .topbar .secondary-button, nav a')].filter(item => item.checkVisibility()).map(item => {
  const {x, y, width, height} = item.getBoundingClientRect();
  // Whose it is, and not the email, which comes later into its own line.
  return `${(item.textContent ?? '').toLowerCase().replace('loading ', '').slice(0, 8)} ${[x, y, width, height].map(value => Math.round(value * 2) / 2).join(' ')}`;
}));
test('a control that opens, or a row that gets its arrow, keeps its place and its size on every screen', async ({page}) => {
  test.slow();
  const me = await addPerson('en', {isSuper: true}), sam = await addPerson('en', {called: 'Sam'});
  // The list of categories is everyone's, and other tests add to it meanwhile. Here it stays as it was at first.
  let categories: unknown;
  await page.context().route('**/api/categories', async route => {const response = await route.fetch(); categories ??= await response.json(); await route.fulfill({response, json: categories})});
  await alex(page, me);
  const food = await seed(me, at => at.idOf('Food & dining'));
  let from = page;
  for (const screen of ['overview', 'transactions', 'accounts', 'more', 'settings', 'categories', 'net-worth', `category/${food}/${month()}`]) {
    const [opened] = await reopen(from, screen, [sam]);
    from = opened;
    // An email as people have it, on one line. Until it comes its line is empty.
    await opened.route('**/api/session', async route => {
      const response = await route.fetch(), {user, people, ...rest} = await response.json();
      await route.fulfill({response, json: {...rest, viewers: [], people: people.filter(({userId}: Person) => userId === sam.userId), user: {...user, email: 'pat@example.test'}}});
    });
    // Where there are loans, too, their row was there from the start.
    await opened.route('**/api/loan-profit*', route => route.fulfill({json: {status: 'ok', unsettled: 0}, headers: {'access-control-allow-origin': '*'}}));
    await expect(updating(opened)).toBeVisible();
    await expect(opened.getByRole('main').locator('.row, .card').first()).toBeVisible();
    // Behind a category the entries are asked for, so only what is above them stays.
    const own = (found: string[]) => screen.startsWith('category') ? found.slice(0, 1) : found, before = own(await places(opened));
    await answer(opened);
    await expect(updating(opened)).toHaveCount(0);
    await expect(opened.locator('.spinner')).toHaveCount(0);
    await expect.poll(async () => own(await places(opened)), screen).toEqual(before);
    // The other person's name comes with the copy only when it was known, so it is there from the second time.
    await copied(opened, ({people}) => people.length === 1);
  }
});

test('an expense added at once waits and is sent once after the sign-in, and everything else waits for it', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await alex(page, person);
  const [opened, line] = await reopen(page, 'transactions');
  await add(opened).click();
  await opened.keyboard.type('77');
  await expect(sheet(opened)).not.toContainText(/offline|online/i);
  await tap(sheet(opened).getByRole('radio', {name: 'Food'}));
  await press(opened, 'Save 77 THB');
  await done(opened);
  await expect(waits(opened, '77 THB')).toBeVisible();
  expect([await states(opened), line.sent, await stored(person)]).toEqual([['waiting'], [], [`${today()} 5000 THB 5000 Secret note`]]);
  await addTransfer(opened);
  await expect(soon(opened)).toBeVisible();
  await expect(opened.locator('dialog')).toHaveCount(0);
  await opened.evaluate(() => {location.hash = 'settings'});
  await expect(title(opened)).toHaveText('Settings');
  await expect(opened.getByRole('combobox', {name: 'Default Currency'})).toBeDisabled();
  await expect(opened.getByRole('radio', {name: 'ไทย'})).toBeDisabled();
  await expect(opened.getByRole('main').getByRole('button').filter({hasNotText: 'Sign Out'})).toHaveCount(0);
  for (const [screen, name] of [['accounts', 'Add Account'], ['categories', 'Add Category']] as const) {
    await opened.evaluate(to => {location.hash = to}, screen);
    await expect(opened.getByRole('button', {name, exact: true}).first()).toBeDisabled();
  }
  await opened.evaluate(() => {location.hash = 'transactions'});
  await answer(opened);
  await expect(status(opened, '1 entry sent')).toBeVisible();
  await expect(row(opened, '77 THB')).toHaveCount(1);
  await expect(row(opened, '77 THB').locator('.icon-next')).toBeVisible();
  expect(line.sent).toHaveLength(1);
  expect(await stored(person)).toEqual([`${today()} 5000 THB 5000 Secret note`, `${today()} 7700 THB 7700`]);
});

test('"Updating" is said only when it takes more than a second, and nothing makes room for it', async ({page, person}) => {
  await alex(page, person);
  const [opened] = await reopen(page, 'accounts'), main = opened.getByRole('main'), add = opened.getByRole('button', {name: 'Add Account', exact: true}).first();
  // From here on time goes only as the test says. A clock that changes while the app starts would make the copy too old.
  await expect(updating(opened)).toBeVisible();
  const from = new Date();
  await opened.clock.install({time: from});
  const start = async () => {await opened.reload(); await balance(opened, 'Vault').toContainText('9,950 THB')};
  await opened.clock.pauseAt(new Date(from.getTime() + 60_000));
  await start();
  await opened.clock.runFor(900);
  // Everything is shut from the start, all the same.
  await expect(add).toBeDisabled();
  await expect(updating(opened)).toHaveCount(0);
  await expect(opened.locator('.topbar')).not.toContainText('Updating');
  const before = [await add.boundingBox(), await title(opened).boundingBox(), await main.boundingBox()];
  await answer(opened);
  await expect(add).toBeEnabled();
  await opened.clock.runFor(5_000);
  await expect(updating(opened)).toHaveCount(0);

  await start();
  await opened.clock.runFor(900);
  await expect(updating(opened)).toHaveCount(0);
  await opened.clock.runFor(200);
  await expect(updating(opened)).toHaveText('Updating');
  expect(await add.boundingBox()).toEqual(before[0]);
  expect(await main.boundingBox()).toEqual(before[2]);
  // Without a connection it is said at once.
  await opened.evaluate(() => {dispatchEvent(new Event('offline'))});
  await expect(pill(opened)).toBeVisible();
  await expect(updating(opened)).toHaveCount(0);
});

test('Categories and Exchange Rates can be looked at while it is updating, and not without a connection', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await seed(person, at => at.rate('JPY', '2020-01-01', 100, 2_500).catch(() => {/* Another test has put it there. */}));
  await alex(page, person);
  const [opened] = await reopen(page, 'overview'), main = opened.getByRole('main');
  await expect(updating(opened)).toBeVisible();
  await goTo(opened, 'Categories');
  await expect(title(opened)).toHaveText('Categories');
  await expect(row(opened, 'Food & dining')).toBeVisible();
  // One can look at the other kinds, and change nothing.
  await main.getByRole('radio', {name: 'Income'}).click();
  await expect(row(opened, 'Salary')).toBeVisible();
  await expect(main.getByRole('listitem').getByRole('button')).toHaveCount(0);
  for (const name of ['Add Category', 'Edit order']) await expect(opened.getByRole('button', {name, exact: true}).first()).toBeDisabled();
  await goTo(opened, 'Settings');
  await main.getByRole('link', {name: 'Exchange Rates'}).click();
  await expect(title(opened)).toHaveText('Exchange Rates');
  await expect(main.getByRole('listitem').locator('button:not(.row-action)')).toHaveCount(0);
  await expect(opened.getByRole('button', {name: 'Add Rate', exact: true}).first()).toBeDisabled();
  await opened.evaluate(() => {dispatchEvent(new Event('offline'))});
  await expect(pill(opened)).toBeVisible();
  await opened.evaluate(() => {location.hash = 'settings'});
  await expect(title(opened)).toHaveText('Settings');
  await expect(main.getByRole('link', {name: 'Exchange Rates'})).toHaveCount(0);
});

test('a row that is tapped while it is updating says when it can be opened, and nothing moves', async ({page, person}) => {
  await alex(page, person);
  const [opened] = await reopen(page, 'transactions'), button = row(opened, 'Noodles').getByRole('button'), said = soon(opened);
  await expect(updating(opened)).toBeVisible();
  const before = await button.boundingBox();
  await button.click();
  await expect(said).toBeVisible();
  expect(await button.boundingBox()).toEqual(before);
  await expect(opened.locator('dialog')).toHaveCount(0);
  await expect(button.locator('.icon-next')).toBeHidden();
  await button.focus();
  await answer(opened);
  await expect(button.locator('.icon-next')).toBeVisible();
  // It can be opened now, so that is not said any more, the search is there again, and the focus has stayed.
  await expect(said).toHaveCount(0);
  await expect(opened.getByRole('searchbox')).toBeEnabled();
  await expect(button).toBeFocused();
  expect(await button.boundingBox()).toEqual(before);
  await button.click();
  await expect(sheet(opened).getByRole('heading', {name: 'Edit Expense'})).toBeVisible();
});

test('until the first figures are there, Income waits where Not Paid Yet will stand', async ({page, person}) => {
  await alex(page, person, async (at, vault) => {await at.work(vault, 150_000, today(), {category: await at.category(unique('Work one'), {work: true})})});
  const [opened] = await reopen(page, 'income'), main = opened.getByRole('main'), loader = main.locator('.connecting'), months = main.locator('.months');
  // Before it the app itself was on its way.
  await expect(months).toBeVisible();
  await expect(loader).toHaveCount(1);
  const [above, below] = [await loader.boundingBox(), await months.boundingBox()];
  expect(above?.y).toBeLessThan(below?.y ?? 0);
  await answer(opened);
  await expect(main.locator('.due')).toBeVisible();
  await expect(loader).toHaveCount(0);
  expect((await main.locator('.due').boundingBox())?.y).toBe(above?.y);
});

test('a form that was opened before the sign-in answered stays as it is, and is saved straight away', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await alex(page, person);
  const [opened, line] = await reopen(page, 'overview');
  await add(opened).click();
  await opened.keyboard.type('45');
  await answer(opened);
  await expect(updating(opened)).toHaveCount(0);
  await expect(sheet(opened).getByLabel('Amount', {exact: true})).toHaveValue('45');
  await tap(sheet(opened).getByRole('radio', {name: 'Food'}));
  await press(opened, 'Save 45 THB');
  await expect(status(opened, 'Saved 45 THB')).toBeVisible();
  expect([line.sent.length, await states(opened)]).toEqual([1, []]);
});

for (const who of ['another person', 'nobody'] as const) test(`the sign-in says that it is ${who}: nothing of the first person is seen again, and it is gone from the device`, {tag: '@desktop-iphone'}, async ({page, person}) => {
  const sam = await addPerson('en', {called: 'Sam'});
  await seed(sam, async at => {await at.account('Jar', {opening: 200_000})});
  await alex(page, person);
  const [opened] = await reopen(page, 'accounts');
  await balance(opened, 'Vault').toContainText('9,950 THB');
  await add(opened).click();
  await opened.keyboard.type('31');
  await tap(sheet(opened).getByRole('radio', {name: 'Food'}));
  await press(opened, 'Save 31 THB');
  await done(opened);
  await listen(opened);
  // From the first change on. The one that takes the app away is a single one.
  await answer(opened, who === 'nobody' ? null : sam.email);
  if (who === 'nobody') await expect(opened.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
  else await balance(opened, 'Jar').toContainText('2,000 THB');
  const texts = (await heard(opened)).split('\n'), changed = texts.findIndex(text => !ALEX.test(text));
  expect(texts.slice(0, changed).length).toBeLessThanOrEqual(1);
  expect(texts.slice(changed).join('\n')).not.toMatch(ALEX);
  const {form, waiting} = await kept(opened);
  expect(form?.uid).toBe(who === 'nobody' ? undefined : sam.email);
  expect(JSON.stringify(form)).not.toMatch(ALEX);
  // What was typed is Alex's, stays for Alex, and is sent for nobody else.
  expect(waiting.map(({uid}) => uid)).toEqual([person.email]);
  expect([await stored(sam), (await stored(person)).length]).toEqual([[], 1]);
});

for (const who of ['another person', 'nobody'] as const) test(`where the sign-in remembers ${who}, the copy is never shown`, {tag: '@desktop-iphone'}, async ({page, person}) => {
  const sam = await addPerson('en', {called: 'Sam'});
  await alex(page, person);
  await page.context().addInitScript(() => {
    const texts: string[] = [];
    Object.assign(window, {texts});
    new MutationObserver(() => {texts.push(document.body?.textContent ?? '')}).observe(document, {subtree: true, childList: true, characterData: true});
  });
  const [opened] = await reopen(page, 'accounts', [], who === 'nobody' ? null : sam.email);
  await expect(opened.getByText('Connecting')).toBeVisible();
  // Also not when the app stops waiting and opens the forms.
  await expect(opened.getByRole('navigation')).toBeVisible({timeout: 8_000});
  await expect(updating(opened)).toHaveCount(0);
  await answer(opened);
  await expect(opened.getByRole('button', {name: who === 'nobody' ? 'Sign in with Google' : 'Add Account'}).first()).toBeVisible();
  expect(await heard(opened)).not.toMatch(/9,950|10,250|Noodles/);
  expect(JSON.stringify((await kept(opened)).form)).not.toMatch(ALEX);
});

for (const [what, code, button] of [['without access any more', 403, 'Sign Out'], ['with a sign-in that has ended', 401, 'Sign in with Google']] as const) test(`${what}: the copy leaves the screen and the device`, {tag: '@desktop-iphone'}, async ({page, person}) => {
  await alex(page, person);
  const [opened] = await reopen(page, 'accounts');
  await balance(opened, 'Vault').toContainText('9,950 THB');
  await opened.route('**/api/session', route => route.fulfill({status: code, json: {code: code === 403 ? 'not_allowed' : 'unauthorized', requestId: 'x'}, headers: {'access-control-allow-origin': '*'}}));
  await answer(opened);
  await expect(opened.getByRole('button', {name: button})).toBeVisible();
  await expect(opened.locator('body')).not.toContainText(ALEX);
  await expect.poll(async () => (await kept(opened)).form).toBeNull();
  // Longer than a copy takes to be written.
  await opened.waitForTimeout(2_500);
  expect((await kept(opened)).form).toBeNull();
});

test('signing out before the sign-in has answered works, and leaves nothing', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await alex(page, person);
  const [opened] = await reopen(page, 'settings');
  await opened.getByRole('main').getByRole('button', {name: 'Sign Out'}).click();
  await press(opened, 'Sign Out');
  await expect(opened.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
  await answer(opened);
  await opened.waitForTimeout(500);
  await expect(opened.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
  expect([await kept(opened), await opened.evaluate(() => localStorage.getItem('test-sign-in'))]).toEqual([{form: null, waiting: []}, null]);
});

test('where the device deletes nothing at a sign-out, the next start does, and the copy is never seen again', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await alex(page, person);
  await page.context().addInitScript(() => {
    const texts: string[] = [];
    Object.assign(window, {texts});
    new MutationObserver(() => {texts.push(document.body?.textContent ?? '')}).observe(document, {subtree: true, childList: true, characterData: true});
  });
  await goTo(page, 'Settings');
  await page.evaluate(() => {IDBObjectStore.prototype.clear = () => {throw new DOMException('No', 'UnknownError')}});
  await page.getByRole('main').getByRole('button', {name: 'Sign Out'}).click();
  await press(page, 'Sign Out');
  await expect(page.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
  await page.waitForTimeout(500);
  expect((await kept(page)).form?.copy).toBeDefined();
  const [opened] = await reopen(page, 'accounts');
  await expect(opened.getByText('Connecting')).toBeVisible();
  await answer(opened);
  await expect(opened.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
  await expect.poll(async () => (await kept(opened)).form).toBeNull();
  expect(await heard(opened)).not.toMatch(ALEX);
});

test('signing out in one tab takes the figures out of the other, which writes none', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await alex(page, person);
  const other = await page.context().newPage();
  await other.goto('/#accounts');
  await balance(other, 'Vault').toContainText('9,950 THB');
  // Its own copy is about to be written.
  await goTo(page, 'Settings');
  await page.getByRole('main').getByRole('button', {name: 'Sign Out'}).click();
  await press(page, 'Sign Out');
  await expect(other.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
  await expect(other.locator('body')).not.toContainText(ALEX);
  // Longer than a copy waits until it is written.
  await other.waitForTimeout(3_000);
  for (const tab of [page, other]) expect(await kept(tab)).toEqual({form: null, waiting: []});
});

test('Language is shut like everything else in Settings until the sign-in has answered', async ({page, person}) => {
  await alex(page, person);
  const [opened] = await reopen(page, 'settings'), thai = opened.getByRole('radio', {name: 'ไทย'}), currency = opened.getByLabel('Default Currency'), look = () => Promise.all([thai.locator('+ span'), currency].map(shown => shown.evaluate(shown => getComputedStyle(shown).color)));
  await expect(updating(opened)).toBeVisible();
  await expect(thai).toBeDisabled();
  await expect(currency).toBeDisabled();
  const shut = await look();
  expect(shut[0]).toBe(shut[1]);
  await answer(opened);
  await expect(thai).toBeEnabled();
  expect((await look())[0]).not.toBe(shut[0]);
});

test('a copy of more than a day ago, of tomorrow, of another form or a damaged one is not shown, and goes', {tag: '@desktop-iphone'}, async ({page, person}) => {
  test.slow();
  await alex(page, person);
  let from = page;
  for (const change of [{answeredAt: new Date(Date.now() - 24 * 3_600_000 - 5_000).toISOString()}, {answeredAt: new Date(Date.now() + 3_600_000).toISOString()}, {format: 2}, {accounts: [null]}, {transactions: 'x'}] as unknown as Parameters<typeof rewrite>[1][]) {
    await copied(from);
    await rewrite(from, change);
    const [opened] = await reopen(from, 'accounts');
    from = opened;
    await expect(opened.getByText('Connecting')).toBeVisible();
    await expect.poll(async () => {const {form} = await kept(opened); return [form?.uid, form?.accounts.length, form && 'copy' in form]}, JSON.stringify(change)).toEqual([person.email, 2, false]);
    await expect(opened.locator('body')).not.toContainText('9,950');
    await answer(opened);
    await balance(opened, 'Vault').toContainText('9,950 THB');
  }
});

test('in another month the copy opens without its month, which is never shown under the name of this one', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await alex(page, person);
  const {month: then} = await copied(page);
  await rewrite(page, {month: {...then, month: month(-1)}});
  const [opened] = await reopen(page, 'overview'), main = opened.getByRole('main');
  await expect(main).toContainText('9,950 THB');
  await expect(main.locator('.connecting')).toBeVisible();
  await expect(row(opened, 'Food')).toHaveCount(0);
  await answer(opened);
  await expect(row(opened, 'Food')).toContainText('50 THB');
});

test('without a connection the figures are there with their time, and online again they are new', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await alex(page, person);
  await age(page, 23);
  const [opened, line] = await reopen(page, 'overview'), main = opened.getByRole('main');
  await expect(updating(opened)).toBeVisible();
  await line.lose();
  await expect(pill(opened)).toHaveText('Offline');
  await expect(updating(opened)).toHaveCount(0);
  await expect(main).toContainText('9,950 THB');
  await expect(main).toContainText('Figures from');
  // Nothing says what comes from loans, so the sum is not called complete.
  await expect(main).toContainText('Incomplete');
  await goTo(opened, 'Transactions');
  await expect(row(opened, 'Noodles')).toContainText('−50 THB');
  await expect(row(opened, 'Noodles').getByRole('button')).toHaveCount(0);
  await add(opened).click();
  await opened.keyboard.type('12');
  await tap(sheet(opened).getByRole('radio', {name: 'Food'}));
  await press(opened, 'Save 12 THB');
  await done(opened);
  await expect(waits(opened, '12 THB')).toBeVisible();
  await goTo(opened, 'Income');
  await expect(main).toContainText('Income appears when you are online.');
  await line.back();
  await expect(updating(opened)).toBeVisible();
  await answer(opened);
  await expect(updating(opened)).toHaveCount(0);
  await expect(pill(opened)).toHaveCount(0);
  await expect.poll(async () => (await stored(person)).length).toBe(2);
});

test('after fifteen seconds without an answer, or when the sign-in or the load fails, it says Offline and goes on trying', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await alex(page, person);
  await page.clock.install();
  const [late] = await reopen(page, 'overview');
  await expect(updating(late)).toBeVisible();
  await late.clock.install();
  await late.reload();
  await expect(updating(late)).toBeVisible();
  await late.clock.fastForward(11_000);
  await expect(updating(late)).toBeVisible();
  await late.clock.fastForward(4_500);
  await expect(pill(late)).toBeVisible();
  await expect(late.getByRole('main')).toContainText('Figures from');
  await answer(late);
  await expect(pill(late)).toHaveCount(0);
  await expect(late.getByRole('main')).not.toContainText('Figures from');
  const [failing] = await reopen(late, 'overview');
  await expect(updating(failing)).toBeVisible();
  await refuse(failing);
  await expect(pill(failing)).toBeVisible();
  await expect(failing.getByRole('main')).toContainText('9,950 THB');
  const [third, line] = await reopen(failing, 'overview');
  await expect(updating(third)).toBeVisible();
  line.mode = 'down';
  await answer(third);
  await expect(pill(third)).toBeVisible();
  await expect(third.getByRole('main')).toContainText('9,950 THB');
  await line.back();
  await expect(pill(third)).toHaveCount(0);
});

test('where the copy cannot be written, everything else is as it was: the forms, and what waits', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await alex(page, person);
  await rewrite(page, null);
  await page.context().addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (item, ...key) {if ('copy' in item) throw new DOMException('Full', 'QuotaExceededError'); return put.call(this, item, ...key)};
  });
  const [opened, line] = await reopen(page, 'transactions');
  await expect(opened.getByText('Connecting')).toBeVisible();
  await answer(opened);
  await expect(row(opened, 'Noodles')).toBeVisible();
  await opened.waitForTimeout(2_500);
  expect((await kept(opened)).form).not.toHaveProperty('copy');
  await line.lose();
  await add(opened).click();
  await opened.keyboard.type('19');
  await tap(sheet(opened).getByRole('radio', {name: 'Food'}));
  await press(opened, 'Save 19 THB');
  await done(opened);
  expect(await states(opened)).toEqual(['waiting']);
  await line.back();
  await expect(status(opened, '1 entry sent')).toBeVisible();
});

test('the other person on a device of their own has their own copy', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const sam = await addPerson('en', {called: 'Sam'});
  await seed(sam, async at => {await at.account('Jar', {opening: 200_000})});
  await setSuper(person, true);
  await alex(page, person);
  await other(page, async theirs => {
    await open(theirs, sam, 'accounts', [person]);
    const copy = await copied(theirs);
    expect(copy.accounts.map(({name}) => name)).toEqual(['Jar']);
    expect(JSON.stringify(copy)).not.toMatch(ALEX);
  });
});

for (const [language, scheme] of [['en', 'light'], ['th', 'dark']] as const) test(`everything fits while it is updating, on a small phone with the largest text, in ${language}`, async ({page}) => {
  test.slow();
  const person = await addPerson(language);
  await alex(page, person);
  const [opened] = await reopen(page, 'overview');
  await opened.emulateMedia({colorScheme: scheme});
  await expect(updating(opened)).toHaveText(language === 'en' ? 'Updating' : 'กำลังอัปเดต');
  for (const screen of ['overview', 'transactions', 'income', 'more', 'accounts', 'settings', 'categories', 'net-worth']) {
    await opened.evaluate(to => {location.hash = to}, screen);
    await expect(updating(opened)).toBeVisible();
    for (const [width, height] of [[320, 568], [820, 1106]]) for (const size of ['100%', '200%']) {
      await opened.setViewportSize({width, height});
      await opened.evaluate(value => {document.documentElement.style.fontSize = value}, size);
      expect(await misfits(opened), `${screen}, ${width} px, ${size}`).toEqual({wide: false, cut: []});
      expect((await brokenAmounts(opened)).broken, `${screen}, ${width} px, ${size}`).toEqual([]);
    }
  }
});

/** The answer to the first question about who this is gets lost. Everything else comes, and so does every later answer. */
const loseFirst = async (page: Page) => {
  const asked: number[] = [];
  await page.route('**/api/session', route => {asked.push(Date.now()); return asked.length === 1 ? route.abort('connectionreset') : route.fallback()});
  return asked;
};
test('one lost answer at the opening: what the copy holds stays, nothing is said to be missing, and it is asked again soon', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await alex(page, person);
  await page.goto('/#transactions');
  const asked = await loseFirst(page);
  await page.reload();
  await expect(pill(page)).toBeVisible();
  await expect(row(page, 'Noodles')).toBeVisible();
  await expect(pill(page)).toHaveCount(0, {timeout: 8_000});
  await expect(row(page, 'Noodles')).toBeVisible();
  expect(asked.length).toBe(2);
  expect(asked[1] - asked[0]).toBeLessThan(6_000);
});
test('a copy from before there was anything says so of nothing: what is not loaded is only not there yet', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await open(page, person, 'overview');
  await copied(page, ({accounts, transactions}) => !accounts.length && !transactions.length);
  // Entered elsewhere since.
  await seed(person, async at => {const vault = await at.account('Vault', {opening: 1_000_000}); await at.spend(vault, 5_000, today(), {merchant: 'Noodles'})});
  for (const [screen, there] of [['transactions', 'Noodles'], ['accounts', 'Vault'], ['overview', 'Net Worth']] as const) {
    await page.evaluate(to => {location.hash = to}, screen);
    await rewrite(page, {accounts: [], transactions: [], month: {month: month(), expenses: [], income: []}});
    const asked = await loseFirst(page);
    await page.reload();
    await expect(pill(page)).toBeVisible();
    await listen(page);
    await expect(page.getByRole('main')).toContainText('This appears when you are online.');
    await expect(page.getByRole('main')).toContainText(there, {timeout: 8_000});
    expect(asked.length).toBe(2);
    expect(await heard(page)).not.toMatch(/No Transactions|No Accounts|Add an account|Nothing in/);
    await page.unroute('**/api/session');
    await leaveOut(page);
    await copied(page, ({transactions}) => transactions.length > 0);
  }
});
test('without a copy a lost answer is made up for after two seconds, then five, and not while the device says that it is offline', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await alex(page, person);
  await page.goto('/#transactions');
  await copied(page);
  await rewrite(page, null);
  await page.clock.install();
  let asked = 0;
  await page.route('**/api/session', route => {asked++; return route.abort('connectionreset')});
  await page.reload();
  await expect(page.getByRole('heading', {name: 'You’re Offline'})).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('No Transactions');
  expect(asked).toBe(1);
  for (const [wait, times] of [[2_500, 2], [5_500, 3]] as const) {await page.clock.runFor(wait); await expect.poll(() => asked).toBe(times); await expect(pill(page)).toBeVisible(); await page.waitForTimeout(300)}
  // From then on only every thirty seconds.
  await page.clock.runFor(15_000);
  await page.waitForTimeout(300);
  expect(asked).toBe(3);
  await page.clock.runFor(16_000);
  await expect.poll(() => asked).toBe(4);
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', {get: () => false}));
  asked = 0;
  await page.reload();
  await expect(page.getByRole('heading', {name: 'You’re Offline'})).toBeVisible();
  await expect.poll(() => asked).toBe(1);
  await page.waitForTimeout(300);
  await page.clock.runFor(12_000);
  await page.waitForTimeout(300);
  expect(asked).toBe(1);
});
