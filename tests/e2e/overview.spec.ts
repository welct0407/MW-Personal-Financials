import type {Locator, Page} from '@playwright/test';
import {copied} from './copy.ts';
import {add, brokenAmounts, choose, done, goTo, misfits, open, openWallet, press, row, sheet, status, tap, title} from './ledger.ts';
import {addCurrency, addPerson, expect, test, unique} from './people.ts';
import {month, monthName, seed} from './seed.ts';
import {pill, wire} from './wire.ts';

// The service worker would hide the requests from page.route.
test.use({serviceWorkers: 'block'});
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

const headers = {'access-control-allow-origin': '*'};
const part = (page: Page, name: 'Expenses' | 'Income') => page.locator('.part').filter({has: page.getByRole('heading', {name: new RegExp(`^${name}`)})});
const line = (page: Page, name: string) => page.locator('.part .row').filter({hasText: name}), names = (of: Locator) => of.locator('.row').evaluateAll(rows => rows.map(row => [...row.querySelectorAll('.row-text > *, .row-value [aria-hidden]')].map(node => (node.querySelector('[aria-hidden]') ?? node).textContent).join(' ')));
const colour = (what: Locator) => what.evaluate(node => getComputedStyle(node).color), GREEN = 'rgb(20, 108, 46)', RED = 'rgb(179, 38, 30)', BLACK = 'rgb(28, 28, 30)';
const chosen = (page: Page) => page.getByLabel('Month', {exact: true});
/** Waits until the figures of the month on the screen are there. */
const ready = (page: Page) => expect(page.locator('main [aria-busy=true], main .connecting')).toHaveCount(0);

for (const language of ['en', 'th'] as const) test(`nothing is said about budgets, on any screen (${language})`, async ({page}) => {
  test.slow();
  const alex = await addPerson(language, {called: 'Alex', isSuper: true}), sam = await addPerson(language, {called: 'Sam'}), main = page.getByRole('main'), asked: string[] = [];
  let bank = '', food = '';
  // Both have some from before, and are over them.
  for (const person of [sam, alex]) await seed(person, async at => {bank = await at.account('Bank', {opening: 1_000_000}); food = await at.idOf('Food & dining'); await at.budget(month(-1), 10_000); await at.budget(month(1), null); await at.spend(bank, 20_000, `${month()}-01`)});
  page.on('request', request => asked.push(request.url()));
  const nothing = async (where: string) => {
    const texts = await page.evaluate(() => [document.body.textContent, document.title, ...[...document.querySelectorAll('*')].flatMap(node => ['aria-label', 'title', 'placeholder', 'aria-description', 'href'].map(name => node.getAttribute(name)))].filter(text => text));
    // In "ของบัญชี" the three letters belong to two other words.
    expect(texts.filter(text => /budget/i.test(text ?? '') || /งบ(?!ัญ)/.test(text ?? '')), where).toEqual([]);
  };
  await page.goto('/');
  await expect(page.getByRole('button', {name: 'Sign in with Google'}).or(page.locator('main button')).first()).toBeVisible();
  await nothing('signed out');
  await open(page, alex, 'overview', [sam]);
  const screens = ['overview', `overview/${month(-1)}`, `category/${food}/${month()}`, 'transactions', 'income', 'more', 'accounts', `account/${bank}`, 'categories', 'settings', 'rates', 'net-worth'], show = (hash: string) => page.evaluate(to => {location.hash = to}, hash);
  const all = async (before: string) => {
    for (const screen of screens) {
      if (screen === `account/${bank}` && before) continue;
      await show(`${before}${screen}`);
      await expect(page.locator('main .connecting')).toHaveCount(0);
      await nothing(before + screen);
    }
    // An address from before leads to Overview, and Back not to it again.
    for (const old of ['budgets', `budgets/${month(-1)}`, `budget/${food}/${month()}`]) {
      await show(`${before}settings`);
      await expect(title(page)).toHaveText(language === 'en' ? 'Settings' : 'การตั้งค่า');
      const entries = await page.evaluate(() => history.length);
      await show(before + old);
      await expect(page).toHaveURL(new RegExp(`#${before}overview$`));
      await expect(main.locator('.part').first()).toBeVisible();
      expect(await page.evaluate(() => history.length)).toBeLessThanOrEqual(entries + 1);
      await page.goBack();
      await expect(page).toHaveURL(new RegExp(`#${before}settings$`));
    }
  };
  await all('');
  await page.setViewportSize({width: 1280, height: 800});
  await expect(page.locator('nav a')).toHaveCount(6);
  await nothing('sidebar');
  await page.setViewportSize({width: 440, height: 900});
  await expect(page.locator('nav a')).toHaveCount(4);
  for (const control of [false, true]) {
    await openWallet(page, sam, control);
    await all('view/');
    await page.locator('.view-exit, .strip-exit').click();
    await expect(page.locator('.view-strip')).toHaveCount(0);
  }
  // Without a connection, with what was loaded and then with what is on the device.
  const connection = await wire(page);
  await connection.lose();
  for (const turn of ['offline', 'from the device']) {
    for (const screen of screens) {await show(screen); await expect(pill(page)).toBeVisible(); await nothing(`${turn}, ${screen}`)}
    await page.reload();
  }
  expect(asked.filter(url => /budget/i.test(url))).toEqual([]);
});

test('a month by category: the largest first, with its share, in red and green, and only what has an entry', async ({page, person}) => {
  test.slow();
  const [work, unpaid, trips, small, tie] = ['Work one', 'Work two', 'Trips', 'Small', 'Tie'].map(unique), day = `${month()}-01`, before = `${month(-1)}-10`, main = page.getByRole('main');
  await seed(person, async at => {
    const bank = await at.account('Bank', {opening: 9_000_000});
    for (const name of [trips, small, tie]) await at.category(name);
    // 7,505.50 of 10,000 and something, a tie with Transport, less than half a percent, and more refunds than spending.
    await at.spend(bank, 800_550, day); await at.spend(bank, -50_000, day); await at.spend(bank, 124_000, day, {category: tie}); await at.spend(bank, 124_000, day, {category: 'Transport'});
    await at.spend(bank, 3_000, day, {category: small}); await at.spend(bank, 10_000, day, {category: trips}); await at.spend(bank, -45_000, day, {category: trips}); await at.spend(bank, 60_000, before, {category: 'Groceries'});
    await at.earn(bank, 5_000_000, day, {merchant: 'Employer'});
    // Income counts in the month in which it was paid.
    await at.work(bank, 250_000, day, {category: await at.category(work, {work: true, kind: 'income'}), paid: [250_000, 250_000]}); await at.work(bank, 770_000, day, {category: await at.category(unpaid, {work: true, kind: 'income'})});
  });
  await open(page, person, 'overview');
  await expect(page.locator('.summary')).toHaveCount(1);
  await expect(page.locator('.part')).toHaveCount(2);
  expect(await page.locator('.summary, .months, .part').evaluateAll(all => all.map(node => node.className.split(' ')[1]))).toEqual(['summary', 'months-large', 'part', 'part']);
  await expect(page.locator('.months-large .chooses > span')).toHaveText(monthName(month()));
  expect(await names(part(page, 'Expenses'))).toEqual(['Food & dining 75% −7,506 THB', 'Transport 12% −1,240 THB', `${tie} 12% −1,240 THB`, `${small} <1% −30 THB`, `${trips} +350 THB`]);
  expect(await names(part(page, 'Income'))).toEqual(['Salary 95% +50,000 THB', `${work} 5% +2,500 THB`]);
  // 7,505.50 + 2,480 + 30 − 350, rounded once.
  await expect(part(page, 'Expenses').getByRole('heading')).toHaveAccessibleName('Expenses Out, 9,666 Thai baht');
  await expect(part(page, 'Income').getByRole('heading')).toHaveAccessibleName('Income In, 52,500 Thai baht');
  await expect(line(page, small)).toHaveAccessibleName(/Less than 1%/);
  for (const [what, is] of [[line(page, 'Food'), RED], [line(page, trips), GREEN], [line(page, 'Salary'), GREEN], [part(page, 'Expenses').locator('h2'), RED], [part(page, 'Income').locator('h2'), GREEN]] as const) expect(await colour(what.locator('.money-in, .money-out'))).toBe(is);

  // The month stands closer to its figures than to the net worth.
  expect(await page.locator('.months').evaluate(node => {const {top, bottom} = node.getBoundingClientRect(), above = node.previousElementSibling as Element, below = document.querySelector('.part') as Element; return [top - above.getBoundingClientRect().bottom, below.getBoundingClientRect().top - bottom].map(Math.round)})).toEqual([24, 16]);

  // A category of what was spent, one where more came back, and one of income, each with what is behind it.
  await line(page, trips).click();
  await expect(title(page)).toHaveText(trips);
  await expect(page).toHaveTitle('Category · MW Wallet TEST');
  await expect(main.locator('.summary')).toContainText(`${monthName(month())}+350 THB`);
  // The colour says it.
  await expect(main.locator('.summary')).not.toContainText('Refunds');
  expect(await colour(main.locator('.summary .main'))).toBe(GREEN);
  await expect(main.locator('li .money')).toHaveCount(2);
  await page.getByRole('link', {name: 'Back'}).click();
  await line(page, work).click();
  await expect(title(page)).toHaveText(work);
  await expect(main.locator('.summary')).toContainText('+2,500 THB');
  await expect(main.locator('li .money')).toHaveCount(1);
  // Work opens as work. Not paid any more, it is in no figure.
  await main.locator('li button.money').click();
  await press(page, 'Mark as Not Paid');
  await done(page);
  await expect(main.locator('.summary .main')).toHaveText(/^0 THB/);
  expect(await colour(main.locator('.summary .main'))).toBe(BLACK);
  await expect(main).toContainText(`No transactions in this category in ${monthName(month())}.`);
  await page.getByRole('link', {name: 'Back'}).click();
  await expect(part(page, 'Income').locator('.row')).toHaveCount(1);
  await expect(part(page, 'Income').getByRole('heading')).toContainText('+50,000 THB');
  // An entry from here is in the figures at once.
  await add(page).click();
  await page.keyboard.type('99.5');
  await choose(page, small);
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  await expect(line(page, small)).toContainText('−130 THB');

  // The month before, back and on. The present one is the last.
  const next = page.getByRole('button', {name: 'Next Month'});
  await expect(next).toHaveAttribute('aria-disabled', 'true');
  await page.getByRole('button', {name: 'Previous Month'}).press('Enter');
  await expect(page).toHaveURL(new RegExp(`#overview/${month(-1)}$`));
  await expect(page.locator('.months [role=status]')).toHaveText(`${monthName(month(-1))}. Expenses: Out, 600 Thai baht. Income: 0 Thai baht`);
  await expect(part(page, 'Income').getByRole('heading')).toHaveText(/^Income 0 THB/);
  await expect(part(page, 'Income').locator('.rows')).toHaveCount(0);
  await line(page, 'Groceries').click();
  await expect(main.locator('li .money')).toHaveCount(1);
  await page.getByRole('link', {name: 'Back'}).click();
  await expect(page).toHaveURL(new RegExp(`#overview/${month(-1)}$`));
  await expect(line(page, 'Groceries')).toBeFocused();
  await page.reload();
  await expect(line(page, 'Groceries')).toBeVisible();
  await page.getByRole('button', {name: 'Previous Month'}).click();
  await expect(main.locator('.empty-state')).toHaveText(`Nothing in ${monthName(month(-2))}.`);
  await expect(main.locator('.part')).toHaveCount(0);
  await chosen(page).selectOption(month(-1));
  await next.click();
  await expect(page).toHaveURL(/#overview$/);
  // The tab leads to the present month, and so does an address that is not one of the months there are.
  await chosen(page).selectOption(month(-2));
  await goTo(page, 'Overview');
  await expect(page).toHaveURL(/#overview$/);
  for (const address of [`overview/${month(1)}`, 'overview/2026-13', `category/${crypto.randomUUID()}/${month()}`, 'category/x']) {
    await page.goto(`/#${address}`);
    await expect(page).toHaveURL(/#overview$/);
    await expect(chosen(page)).toHaveValue(month());
  }
});

test('a month that does not load says so by itself, and a late answer changes nothing', async ({page, person}) => {
  await seed(person, async at => {const account = await at.account('Bank', {opening: 5_000_000}); await at.spend(account, 100_000, `${month(-1)}-05`); await at.spend(account, 40_000, `${month()}-01`)});
  const path = '**/api/month?*', again = page.getByRole('button', {name: 'Try Again'});
  await page.route(path, route => route.abort('connectionreset'));
  await open(page, person, 'overview');
  await expect(page.getByRole('alert')).toContainText('Unable to load this month.');
  await expect(page.locator('.summary')).toContainText('48,600 THB');
  await page.unroute(path);
  await again.click();
  await expect(line(page, 'Food')).toContainText('−400 THB');
  // While the month before loads, what is there is dimmed. Then it fails, and the old figures go.
  const slow = Promise.withResolvers<void>();
  await page.route(path, async route => {await slow.promise; await route.abort('connectionreset')});
  await page.getByRole('button', {name: 'Previous Month'}).click();
  await expect(page.locator('main [aria-busy=true]')).toContainText('−400 THB');
  await expect(page.locator('main .stale')).toContainText('−400 THB');
  await expect(page.locator('main .stale')).toHaveCSS('opacity', '0.4');
  slow.resolve();
  await expect(page.getByRole('alert')).toContainText('Unable to load this month.');
  await expect(page.locator('.part')).toHaveCount(0);
  await page.unroute(path);
  await again.click();
  await expect(line(page, 'Food')).toContainText('−1,000 THB');
  const late = Promise.withResolvers<void>(), before = month(-2);
  await page.route(`**/api/month?month=${before}`, async route => {await late.promise; await route.continue()});
  await page.getByRole('button', {name: 'Previous Month'}).click();
  await page.getByRole('button', {name: 'Next Month'}).click();
  await ready(page);
  const answer = page.waitForResponse(`**/api/month?month=${before}`);
  late.resolve();
  await answer;
  await expect(line(page, 'Food')).toContainText('−1,000 THB');
  // The figures of this month are its own, also while they are asked for again.
  await page.getByRole('button', {name: 'Next Month'}).click();
  await expect(line(page, 'Food')).toContainText('−400 THB');
  await expect(page.locator('.stale')).toHaveCount(0);
  const after = Promise.withResolvers<void>();
  await page.route(path, async route => {await after.promise; await route.fallback()});
  await add(page).click();
  await page.keyboard.type('60');
  await choose(page, 'Food');
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  await expect(page.locator('main [aria-busy=true]')).toContainText('−400 THB');
  await expect(page.locator('.stale')).toHaveCount(0);
  after.resolve();
  await expect(line(page, 'Food')).toContainText('−460 THB');
});

test('the focus is not lost with Try Again or with Undo, also on a slow device', async ({page, person}) => {
  const old = unique('Old');
  await seed(person, async at => {await at.spend(await at.account('Bank'), 10_000, `${month()}-01`); await at.account(old)});
  await page.route('**/api/month?*', route => route.abort('connectionreset'));
  await open(page, person, 'overview');
  // The next frame comes before anything is drawn anew.
  await page.evaluate(() => {window.requestAnimationFrame = draw => {queueMicrotask(() => draw(performance.now())); return 0}});
  const again = page.getByRole('button', {name: 'Try Again'}), undo = page.getByRole('button', {name: 'Undo'});
  await again.press('Enter');
  await expect(again).toHaveAttribute('aria-busy', 'false');
  await expect(again).toBeFocused();
  await page.unroute('**/api/month?*');
  await again.press('Enter');
  await expect(line(page, 'Food')).toBeVisible();
  await expect(title(page)).toBeFocused();
  await page.goto('/#accounts');
  await row(page, old).getByRole('link').click();
  await page.getByRole('button', {name: 'Edit', exact: true}).click();
  await press(page, 'Archive Account');
  await done(page);
  await undo.press('Enter');
  await expect(row(page, old)).toBeVisible();
  await expect(undo).toHaveCount(0);
  await expect(title(page)).toBeFocused();
});

test.describe('on a device in another time zone', () => {
  test.use({timezoneId: 'Pacific/Kiritimati'});
  test('this month is the one of the device, and follows it at midnight at the turn of the year', {tag: '@desktop-iphone'}, async ({page, person}) => {
    await seed(person, async at => {const account = await at.account('Bank'); await at.spend(account, 100_000, '2024-12-31', {merchant: 'Last'}); await at.spend(account, 250_000, '2025-01-01', {merchant: 'First'})});
    // Half a minute before midnight on this island. In Bangkok, and at the API, it is still the afternoon.
    await page.clock.install({time: new Date('2024-12-31T09:59:30Z')});
    await open(page, person, 'overview');
    const name = page.locator('.months .chooses > span');
    await expect(name).toHaveText('December 2024');
    await expect(line(page, 'Food')).toContainText('−1,000 THB');
    await page.clock.runFor(40_000);
    await expect(name).toHaveText('January 2025');
    await expect(line(page, 'Food')).toContainText('−2,500 THB');
    await page.getByRole('button', {name: 'Previous Month'}).click();
    await expect(page).toHaveURL(/#overview\/2024-12$/);
    await line(page, 'Food').click();
    await expect(row(page, 'Last')).toBeVisible();
    await expect(row(page, 'First')).toHaveCount(0);
    await page.getByRole('link', {name: 'Back'}).click();
    await page.getByRole('button', {name: 'Next Month'}).click();
    await expect(page).toHaveURL(/#overview$/);
    await expect(page.getByRole('button', {name: 'Next Month'})).toHaveAttribute('aria-disabled', 'true');
  });
});

test('the month of the other person is their own, and goes with the role', async ({page}) => {
  const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'}), asked: string[] = [], path = '**/api/month?*';
  await seed(alex, async at => {await at.spend(await at.account('Own'), 45_600, `${month()}-01`)});
  await seed(sam, async at => {const account = await at.account('Wallet', {opening: 1_000_000}); await at.spend(account, 480_000, `${month()}-01`, {merchant: 'Ramen'}); await at.earn(account, 700_000, `${month(-1)}-02`)});
  await open(page, alex, 'settings', [sam]);
  // The app asks for one's own month for the copy that it keeps, too. That is over then.
  await copied(page);
  page.on('request', request => {if (request.url().includes('/api/month?')) asked.push(new URL(request.url()).search)});
  await openWallet(page, sam);
  await expect(line(page, 'Food')).toContainText('−4,800 THB');
  await page.getByRole('button', {name: 'Previous Month'}).click();
  await expect(page).toHaveURL(new RegExp(`#view/overview/${month(-1)}$`));
  await line(page, 'Salary').click();
  await expect(title(page)).toHaveText('Salary');
  await page.getByRole('main').locator('li button.money').click();
  // The record is all that can be opened, and only to be read.
  await expect(sheet(page).getByRole('button')).toHaveText(['Close', 'Exit']);
  await press(page, 'Close');
  await page.getByRole('link', {name: 'Back'}).click();
  await expect(line(page, 'Salary')).toBeFocused();
  await expect(page.locator('body')).not.toContainText('456 T');
  expect(new Set(asked.map(search => new URLSearchParams(search).get('as')))).toEqual(new Set([sam.userId]));
  // An answer about someone else is no answer.
  await page.route(path, async route => {const response = await route.fetch(), body = await response.json(); await route.fulfill({response, json: {...body, viewing: {userId: alex.userId}}})});
  await page.getByRole('button', {name: 'Next Month'}).click();
  await expect(page.getByRole('alert')).toContainText('Unable to load this month.');
  await expect(page.locator('.part')).toHaveCount(0);
  // The role goes with the next question.
  await page.unroute(path);
  await page.route(path, route => route.fulfill({status: 404, json: {code: 'not_found', requestId: 'x'}, headers}));
  await page.getByRole('button', {name: 'Try Again'}).click();
  await expect(status(page, `You can no longer open ${sam.name}’s wallet.`)).toBeVisible();
});

test('what net worth cannot say, it says in words, never as nothing', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const names = ['One', 'Two', 'Three'].map(unique), code = await addCurrency();
  await seed(person, async at => {for (const name of names) await at.account(name, {currency: code, opening: 100})});
  await open(page, person, 'overview');
  const worth = page.locator('.summary').first();
  await expect(worth).toContainText('No account has a rate yet.');
  await expect(worth).not.toContainText(/\d THB/);
  await worth.getByRole('link').click();
  await expect(title(page)).toHaveText('Net Worth');
  await expect(worth).toContainText('No account has a rate yet.');
  await expect(worth).toContainText(/Not included: \S+ \S+, \S+ \S+ and 1 more\./);
  await expect(worth).not.toContainText(/\d THB/);
  await expect(page.getByRole('button', {name: `Add ${code} Rate`})).toHaveCount(3);
  await page.getByRole('link', {name: 'Back'}).click();
  await page.route('**/api/accounts', async route => {const response = await route.fetch(), body = await response.json(); await route.fulfill({response, json: {...body, netWorth: {total: null, rateOn: null, withoutRate: []}}})});
  await page.reload();
  await expect(worth).toContainText('Too large to show.');
});

for (const language of ['en', 'th'] as const) test(`the largest figures of a month fit at any text size, also in a wide font (${language})`, async ({page}) => {
  test.slow();
  const LARGE = 999_999_999_999, alex = await addPerson(language, {called: 'Alex', isSuper: true}), sam = await addPerson(language, {called: 'Sam'}), main = page.getByRole('main'), day = `${month()}-01`;
  for (const person of [alex, sam]) await seed(person, async at => {
    const account = await at.account('Household savings account');
    for (const [category, times] of [['Food & dining', 3], ['Phone & internet', 2], ['Family', 1]] as const) for (let turn = 0; turn < times; turn++) await at.spend(account, LARGE, day, {category});
    await at.spend(account, -LARGE, day, {category: 'Transport'}); await at.spend(account, 100, day, {category: 'Entertainment'});
    for (let turn = 0; turn < 5; turn++) await at.earn(account, LARGE, day);
  });
  const fits = async (where: string) => {
    await page.evaluate(() => {document.documentElement.style.fontFamily = '"DejaVu Sans"'});
    for (const [width, size] of [[320, ''], [320, '212.5%'], [375, ''], [375, '212.5%'], [440, '212.5%'], [820, '212.5%'], [1180, '212.5%']] as const) {
      await page.setViewportSize({width, height: 750});
      await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
      const at = `${where}, ${width} px, text ${size || '100%'}`;
      expect(await brokenAmounts(page), at).toEqual({found: true, broken: []});
      expect(await misfits(page), at).toEqual({wide: false, cut: []});
      // Beside a sidebar only the part beside it scrolls, however long it is.
      if (width > 1050) expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), at).toBeLessThanOrEqual(0);
    }
  };
  await open(page, alex, 'overview', [sam]);
  await expect(main.locator('.part').last()).toContainText('+50,000,000,000 THB');
  await fits('overview');
  await main.locator('.part .row').first().click();
  await expect(main.locator('li button.money').first()).toBeVisible();
  await expect(main.locator('.summary')).toContainText('−30,000,000,000 THB');
  await fits('one category');
  await openWallet(page, sam);
  await expect(main.locator('.part').last()).toContainText('+50,000,000,000 THB');
  await fits('overview in the view');
});
