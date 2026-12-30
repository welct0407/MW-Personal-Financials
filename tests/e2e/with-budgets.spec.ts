import {connectOwner} from '../db/connections.ts';
import {age} from './copy.ts';
import {BUDGETS_APP} from './addresses.ts';
import {add, atEnd, brokenAmounts, done, goTo, misfits, open, openWallet, press, row, satang, sheet, status, tap, title} from './ledger.ts';
import {addPerson, expect, signIn, test, unique} from './people.ts';
import {month, seed} from './seed.ts';
import {pill, wire} from './wire.ts';

// What the rest of the app does in a build with budgets. The budgets themselves are in budgets.spec.ts.
test.use({baseURL: BUDGETS_APP, serviceWorkers: 'block'});
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

test('Budgets are in the navigation, and keep the tab they were opened from', async ({page, person}) => {
  let bank = '';
  await seed(person, async at => {bank = await at.account('Bank', {opening: 1_000_000}); await at.spend(bank, 5_000, `${month()}-01`); await at.budget(month(), 50_000)});
  const main = page.getByRole('main'), bar = page.getByRole('navigation');
  await page.setViewportSize({width: 440, height: 850});
  await page.goto('/');
  await signIn(page, person.email);
  // The present month's, above the month by category.
  await expect(main.locator('.summary')).toHaveCount(2);
  await expect(main.locator('.part')).toHaveCount(2);
  const tab = page.locator('nav a[aria-current]'), to = (hash: string) => page.evaluate(next => {location.hash = next}, hash), category = await seed(person, at => at.idOf('Food & dining'));
  for (const screen of ['budgets', `budget/${category}/${month()}`]) for (const [from, name, lit] of [['overview', 'Overview', 'Overview'], ['transactions', 'Transactions', 'More'], ['more', 'More', 'More']]) {
    await to(from);
    await expect(tab).toHaveText(name);
    await to(screen);
    await expect(page.getByRole('link', {name: 'Back'})).toBeVisible();
    await expect(tab, `${screen} from ${from}`).toHaveText(lit);
  }
  await to('more');
  await expect(main.locator('.rows').first().locator('.row')).toHaveText(['Budgets', 'Accounts', 'Categories', 'Transfer']);
  await main.getByRole('link', {name: 'Budgets'}).click();
  await expect(title(page)).toHaveText('Budgets');
  await expect(page).toHaveTitle('Budgets · MW Wallet TEST');
  // Nothing is behind the buttons and tabs at the end of the screen.
  for (const [width, height, size] of [[320, 568, '212.5%'], [375, 667, ''], [844, 390, ''], [820, 1106, '212.5%'], [1180, 746, '212.5%']] as const) {
    await page.setViewportSize({width, height});
    await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
    await expect.poll(() => atEnd(page), `${width} px, text ${size || '100%'}`).toEqual({behind: false, cut: false});
  }
  await expect(bar.locator('a, button')).toHaveText(['Overview', 'Transactions', 'Income', 'Budgets', 'Accounts', 'Categories', 'Transfer', 'Settings']);
  await expect(bar.getByRole('link', {name: 'Budgets'})).toHaveAttribute('aria-current', 'page');
});

for (const language of ['en', 'th'] as const) test(`baht is whole in the budgets too, seen and heard (${language})`, async ({page}) => {
  const alex = await addPerson(language, {called: 'Alex', isSuper: true}), sam = await addPerson(language, {called: 'Sam'}), main = page.getByRole('main');
  await seed(alex, async at => {const bank = await at.account('Bank', {opening: 123_460}); await at.spend(bank, 12_050, `${month()}-01`); await at.spend(bank, 5_033, `${month()}-01`, {category: 'Transport'}); await at.spend(bank, 30, `${month()}-01`)});
  await seed(sam, async at => {const jar = await at.account('Jar', {opening: 7_777}); await at.budget(month(-1), 12_300); await at.spend(jar, 4_567, `${month()}-01`)});
  const whole = async (where: string) => expect(await satang(page), where).toEqual({baht: true, wrong: []});
  await open(page, alex, 'budgets', [sam]);
  await main.locator('.primary-button').click();
  await sheet(page).locator('.budget-field input').first().fill('200');
  await sheet(page).locator('.budget-field input').nth(2).fill('90');
  await whole('several budgets');
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  await expect(main.locator('.budget-row').first()).toContainText('200 THB');
  await whole('budgets with figures');
  const summary = main.locator('.summary'), thisMonth = await summary.textContent() ?? '';
  await page.locator('.months button').last().click();
  await expect(summary).toContainText('290 THB');
  await expect(summary).not.toHaveText(thisMonth);
  await whole('next month');
  await page.locator('.months button').first().click();
  // The rows of the other month look the same, and lead to that month, where nothing was spent.
  await expect(summary).toHaveText(thisMonth);
  await main.locator('.budget-row').first().click();
  // The figures and the list are two answers, and only this screen has the row with the budget.
  await expect(main.locator('.fact')).toBeVisible();
  await expect(main.locator('.money').first()).toBeVisible();
  await whole('one category');
  await main.locator('.row-action').click();
  await whole('one budget');
  await tap(sheet(page).locator('.sheet-cancel'));
  await page.goto('/#overview');
  await expect(main.locator('.summary').last()).toContainText('290 THB');
  await whole('overview with figures');
  await openWallet(page, sam);
  await expect(main.locator('.summary').first()).toContainText('32 THB');
  await expect(main.locator('.summary').last()).toContainText('46 THB');
  await whole('overview in the view');
  await main.locator('a.summary').click();
  // Overview has two of them.
  await expect(main.locator('.summary')).toHaveCount(1);
  await whole('budgets in the view');
});

test('without a connection: every screen says what is missing, figures stay with their time, and what is typed is not lost', async ({page, person}) => {
  test.slow();
  await seed(person, async at => {const bank = await at.account('Bank', {opening: 1_000_000}); await at.spend(bank, 18_000, `${month()}-01`); await at.budget(month(), 500_000)});
  await open(page, person, 'overview');
  await goTo(page, 'Budgets');
  const line = await wire(page), main = page.getByRole('main'), from = page.getByText(/^Figures from \d\d:\d\d\.$/), problem = main.getByRole('alert'), budget = sheet(page).getByLabel('Food & dining');
  await expect(main).toContainText('5,000 THB');
  await page.getByRole('button', {name: 'Edit Budgets'}).click();
  // Back asks before a changed form closes, and leaves the person where they are.
  await budget.fill('6000');
  for (const answer of ['Keep Editing', 'Discard Changes']) {
    await page.evaluate(() => {history.back()});
    await expect(budget).toHaveValue('6,000');
    await tap(page.getByRole('button', {name: answer}));
  }
  await done(page);
  expect(await page.evaluate(() => location.hash)).toBe('#budgets');
  await page.getByRole('button', {name: 'Edit Budgets'}).click();
  await budget.fill('6000');
  await line.lose();
  await expect(sheet(page)).toContainText('You’re offline. Keep this open and save when you are online.');
  await expect(budget).toHaveValue('6,000');
  // The try does no harm.
  await tap(sheet(page).getByRole('button', {name: 'Save', exact: true}));
  await expect(sheet(page).getByRole('alert')).toContainText('No reply');
  await line.back();
  await expect(sheet(page)).not.toContainText('You’re offline.');
  await press(page, 'Try Again');
  await done(page);
  await expect(main).toContainText('6,000 THB');
  await expect(from).toHaveCount(0);
  await add(page).click();
  await page.keyboard.type('30');
  await line.lose();
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await press(page, 'Save 30 THB');
  await expect(from).toHaveCount(1);
  await expect(main).toContainText('6,000 THB');
  await expect(main.getByText('1 entry waiting to send is not included.')).toBeVisible();
  // Another month was never loaded, and nothing is said about figures that are not there.
  await page.evaluate(to => {location.hash = to}, `budgets/${month(-1)}`);
  await expect(main.getByText('This appears when you are online.')).toHaveCount(1);
  await expect(from).toHaveCount(0);
  await expect(main.getByText('waiting to send')).toHaveCount(0);
  // What waited goes first: its answer brings figures, too.
  await line.back();
  await expect(status(page, '1 entry sent')).toBeVisible();
  // Online again, what could not be loaded is no failure until a try of its own has failed.
  for (const [screen, waiting] of [['Budgets', 'This appears when you are online.'], ['Overview', 'Budgets appear when you are online.']] as const) {
    await line.back();
    // Without figures of the screen from before.
    await goTo(page, 'Accounts');
    await expect(pill(page)).toHaveCount(0);
    await expect(from).toHaveCount(0);
    await line.lose();
    await goTo(page, screen);
    await expect(title(page)).toHaveText(screen);
    await expect(main.getByText(waiting)).toBeVisible();
    const slow = Promise.withResolvers<void>();
    await page.route('**/api/budget?*', async route => {await slow.promise; await route.abort('connectionreset')}, {times: 1});
    const asked = page.waitForRequest('**/api/budget?*');
    await line.back();
    await asked;
    await expect(pill(page)).toHaveCount(0);
    await expect(main.getByText(waiting)).toBeVisible();
    await expect(problem).toHaveCount(0);
    slow.resolve();
    await expect(problem).toContainText('Unable to load budgets.');
    await problem.getByRole('button', {name: 'Try Again'}).click();
    await expect(main).toContainText('210 THB of 6,000 THB spent');
    await expect(problem).toHaveCount(0);
  }
  // Opened without an answer, and without the figures of the last time.
  await age(page, 25);
  line.mode = 'down';
  await page.reload();
  for (const [name, text] of [['Overview', 'Net worth and budgets appear when you are online.'], ['Budgets', 'Budgets appear when you are online.']] as const) {
    await goTo(page, name);
    await expect(main.getByRole('heading', {name: 'You’re Offline'})).toBeVisible();
    await expect(main).toContainText(text);
    await expect(main).not.toContainText(/\d THB|Unable|could not|Try Again|Figures from/i);
  }
  await page.setViewportSize({width: 320, height: 568});
  await page.evaluate(() => {document.documentElement.style.fontSize = '200%'});
  expect(await misfits(page)).toEqual({wide: false, cut: []});
  expect((await brokenAmounts(page)).broken).toEqual([]);
});

test('the budgets of the other person can be read, and set with full control', {tag: '@desktop-iphone'}, async ({page}) => {
  const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'}), main = page.getByRole('main');
  await seed(alex, at => at.account('Own bank'));
  await seed(sam, async at => {const purse = await at.account('Purse', {opening: 75_000}); await at.spend(purse, 5_000, `${month()}-01`); await at.budget(month(), 60_000)});
  await open(page, alex, 'accounts', [sam]);
  await openWallet(page, sam);
  await page.goto('/#view/budgets');
  await expect(main).toContainText('600 THB');
  await expect(page.locator('main button:not(.months button)')).toHaveCount(0);
  await page.locator('.view-exit').click();
  await openWallet(page, sam, true);
  await page.goto('/#view/budgets');
  await page.getByRole('button', {name: 'Edit Budgets'}).click();
  await sheet(page).getByLabel('Groceries').fill('900');
  await press(page, `Save for ${sam.name}`);
  await done(page);
  await expect(status(page, `For ${sam.name}: Budgets saved`)).toBeVisible();
  const owner = await connectOwner();
  try {
    const {rows} = await owner.query('SELECT u.user_id, count(b.*)::int AS budgets FROM app.users u LEFT JOIN app.budgets b ON b.owner_user_id = u.user_id WHERE u.user_id = ANY($1) GROUP BY 1', [[alex.userId, sam.userId]]);
    expect(Object.fromEntries(rows.map(({user_id, budgets}) => [user_id, budgets]))).toEqual({[alex.userId]: 0, [sam.userId]: 2});
  } finally { await owner.end(); }
});

test('no budget is kept on the device, in an address or in the console', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const name = unique('Secret'), said: string[] = [], addresses: string[] = [];
  page.on('console', message => said.push(message.text()));
  page.on('framenavigated', frame => addresses.push(frame.url()));
  page.on('request', request => addresses.push(request.url()));
  await seed(person, async at => {await at.spend(await at.account(name), 4_321, `${month()}-01`)});
  await open(page, person, 'budgets');
  await page.getByRole('button', {name: 'Set Budgets'}).click();
  await page.keyboard.type('56789');
  await press(page, 'Save');
  await row(page, 'Food & dining').getByRole('link').click();
  await expect(row(page, '43 THB')).toBeVisible();
  await expect(page.locator('.summary')).toContainText('56,789 THB');
  await page.goto('/#overview');
  await expect(page.locator('.summary').last()).toContainText('56,789 THB');
  const kept = JSON.stringify([said, addresses, await page.evaluate(async () => [{...localStorage}, {...sessionStorage}, await caches.keys(), document.title, history.state])]);
  for (const secret of [name, '56789', '56,789', '5678900', 'dining']) expect(kept).not.toContain(secret);
});
