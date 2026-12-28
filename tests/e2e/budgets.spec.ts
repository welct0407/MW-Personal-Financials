import type {Page} from '@playwright/test';
import {add, addAccount, brokenAmounts, choose, done, goTo, misfits, open, openWallet, other, press, row, sheet, status, tap, title} from './ledger.ts';
import {addCurrency, addPerson, expect, type Person, test, unique} from './people.ts';
import {month, monthName, seed} from './seed.ts';

// The service worker would hide the requests from page.route.
test.use({serviceWorkers: 'block'});
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

const headers = {'access-control-allow-origin': '*'};
const field = (page: Page, name: string) => sheet(page).getByRole('textbox', {name, exact: true}), saveAll = (page: Page) => press(page, 'Save');
const card = (page: Page) => page.getByRole('main').locator('.summary').last(), link = (page: Page, name: string) => row(page, name).getByRole('link');
/** Waits until the figures of the month on the screen are there. */
const ready = (page: Page) => expect(page.locator('main [aria-busy=true], main .connecting')).toHaveCount(0);
async function spend(page: Page, amount: string, category: string, {note = ''} = {}) {
  await add(page).click();
  await page.keyboard.type(amount);
  await choose(page, category);
  if (note) await sheet(page).getByLabel('Note').fill(note);
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
}
/** Every change that the page sends, as "category amount" or "budget id amount", with its request id. */
function sent(page: Page) {
  const all: {requestId: string; operation: string; data: Record<string, string | number | null>; expectedVersion?: number}[] = [];
  page.on('request', request => {if (request.url().endsWith('/api/commands') && request.method() === 'POST') all.push(request.postDataJSON())});
  return all;
}

test('a month from the first budget to the next one, with net worth and the icons', async ({page, person}) => {
  test.setTimeout(60_000);
  const code = await addCurrency(), dollars = await addCurrency(2), bank = unique('Bank'), purse = unique('Purse'), stash = unique('Stash'), now = month(), next = month(1);
  // Before the first account there is nothing to sum up.
  await open(page, person, 'overview', [], [code, dollars]);
  await expect(page.getByText('Add an account to start.')).toBeVisible();
  await addAccount(page, bank, {opening: '1000.50'});
  await expect(page.locator('.summary').first()).toContainText('1,001 THB');
  await expect(card(page)).toContainText('No budget for this month');
  await expect(card(page)).toContainText('0 THB');

  // The first budget. The first field has the focus, and the digits are grouped as they are typed.
  await goTo(page, 'Budgets');
  await expect(page.getByRole('heading', {name: 'No Budgets'})).toBeVisible();
  await page.getByRole('button', {name: 'Set Budgets'}).click();
  await expect(sheet(page)).toContainText(`Applies from ${monthName(now)} until you change it.`);
  await expect(field(page, 'Food & dining')).toBeFocused();
  await expect(field(page, 'Food & dining')).toHaveAttribute('inputmode', 'numeric');
  await page.keyboard.type('6000');
  await expect(field(page, 'Food & dining')).toHaveValue('6,000');
  await expect(sheet(page).locator('.fact')).toContainText('6,000 THB');
  await saveAll(page);
  await done(page);
  await expect(status(page, `Budgets saved from ${monthName(now)}`)).toBeVisible();
  await expect(card(page)).toContainText('6,000 THB');

  // An expense, a refund, and an expense without a budget.
  await spend(page, '4600.50', 'Food');
  // Money that came back before the app stopped taking it in.
  await seed(person, async at => at.refund(await at.named(bank), 30_000));
  await page.reload();
  await spend(page, '250', 'Groceries');
  await expect(link(page, 'Food')).toHaveAccessibleName('Food & dining, 4,301 of 6,000 Thai baht spent, 1,699 Thai baht left');
  await expect(card(page)).toHaveText(/^1,699 THB1,699 Thai baht Left/);
  await expect(card(page)).toContainText('250 THB more without a budget');
  await expect(page.getByRole('heading', {name: 'Without a Budget'})).toBeVisible();
  await expect(link(page, 'Groceries')).toContainText('250 THB');

  // The next month has the same budget and nothing spent. A change there leaves this month alone.
  // With the keyboard, because Safari gives a button no focus when it is tapped.
  await page.getByRole('button', {name: 'Next Month'}).press('Enter');
  await expect(page).toHaveURL(new RegExp(`#budgets/${next}$`));
  await expect(link(page, 'Food')).toHaveAccessibleName('Food & dining, 0 of 6,000 Thai baht spent, 6,000 Thai baht left');
  await expect(page.locator('.months [role=status]')).toHaveText(`${monthName(next)}, 6,000 Thai baht Left`);
  await expect(page.getByRole('button', {name: 'Next Month'})).toBeFocused();
  await expect(page.getByLabel('Month', {exact: true})).toHaveValue(next);
  await link(page, 'Food').click();
  await expect(title(page)).toHaveText('Food & dining');
  await expect(page).toHaveTitle('Budget · MW Wallet TEST');
  await expect(page.getByText(`No transactions in this category in ${monthName(next)}.`)).toBeVisible();
  // The form of the last expense may still be moving out.
  await expect(page.locator('.leaving')).toHaveCount(0);
  await expect(page.locator('.fact')).toContainText(`6,000 THB since ${monthName(now, true)}`);
  await page.getByRole('button', {name: 'Edit Budget'}).click();
  await expect(field(page, 'Budget per Month')).toBeFocused();
  await expect(sheet(page).getByRole('heading', {level: 2}).nth(1)).toHaveText('Food & dining');
  // The month before, as a guide.
  await expect(sheet(page)).toContainText('4,301 THB');
  await page.keyboard.type('7000');
  await saveAll(page);
  await done(page);
  await expect(page.locator('.fact')).toContainText(`7,000 THB since ${monthName(next, true)}`);
  await page.getByRole('link', {name: 'Back'}).click();
  await expect(page).toHaveURL(new RegExp(`#budgets/${next}$`));
  await page.getByRole('button', {name: 'Previous Month'}).click();
  await expect(link(page, 'Food')).toHaveAccessibleName(/^Food & dining, 4,301 of 6,000 /);
  await link(page, 'Food').click();
  await expect(page.locator('.fact')).toContainText(`Changes in ${monthName(next, true)}`);

  // The transactions behind the figure are those of this category. Changing one changes both.
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(2);
  await row(page, '4,601 THB').getByRole('button').click();
  await sheet(page).getByLabel('Amount', {exact: true}).fill('6500');
  await press(page, 'Save 6,500 THB');
  await done(page);
  await expect(card(page)).toHaveText(new RegExp(`^${monthName(now)}200 THB200 Thai baht Over`));
  await expect(row(page, '−6,500 THB')).toBeVisible();

  // Ending it here says that the later change stays, and can be undone.
  await page.getByRole('button', {name: 'Edit Budget'}).click();
  await expect(sheet(page)).toContainText(`The change already set for ${monthName(next)} stays.`);
  await press(page, `End Budget from ${monthName(now)}`);
  await done(page);
  await expect(status(page, `Budget ended from ${monthName(now)}`)).toBeVisible();
  await expect(page.getByRole('button', {name: 'Set Budget'})).toBeVisible();
  await seed(person, async at => expect((await at.budgets())['Food & dining']).toEqual([`${now} none`, `${next} 700000`]));
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(status(page, 'Budget restored')).toBeVisible();
  await expect(card(page)).toContainText('6,200 THB of 6,000 THB spent');
  await seed(person, async at => expect((await at.budgets())['Food & dining']).toEqual([`${now} 600000`, `${next} 700000`]));

  // On Overview: over budget first, net worth with a rate, and an account without one is named.
  await seed(person, async at => {
    await at.account(purse, {type: 'cash', currency: code, opening: 45_300});
    await at.account(stash, {type: 'cash', currency: dollars, opening: 12_000});
    await at.rate(code, `${month(-1)}-01`, 1_000, 23_500);
  });
  await page.goto('/#overview');
  await expect(title(page)).toHaveText('Overview');
  await page.reload();
  const worth = page.locator('.summary').first();
  // 1,000.50 − 4,600.50 … in full: 1,000.50 − 6,500 + 300 − 250 + 10,645.50.
  await expect(worth).toContainText('5,196 THB');
  await expect(worth).toContainText('Incomplete');
  await expect(page.getByRole('heading', {name: 'Over or Close to Budget'})).toBeVisible();
  await expect(link(page, 'Food')).toHaveAccessibleName('Food & dining, 6,200 of 6,000 Thai baht spent, 200 Thai baht over budget');
  await expect(page.getByRole('link', {name: new RegExp(`^Budgets for ${monthName(now)}`)})).toHaveAccessibleName(/200 Thai baht Over 6,200 Thai baht of 6,000 Thai baht spent 250 Thai baht more without a budget$/);
  await worth.getByRole('link').click();
  await expect(title(page)).toHaveText('Net Worth');
  await expect(worth).toContainText(/Accounts minus debts\. Oldest rate: 1 \w+( \d+)?(, \d+ days ago)?\./);
  await expect(worth).toContainText(`Not included: ${stash}.`);
  await page.getByRole('button', {name: `Add ${dollars} Rate`}).click();
  await expect(sheet(page).getByRole('combobox', {name: 'Currency'})).toHaveValue(dollars);
  await sheet(page).getByLabel(`Amount in ${dollars}`).fill('100');
  await sheet(page).getByLabel('Equals in Baht').fill('3600');
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  await expect(worth).toContainText('9,516 THB');
  await expect(worth).not.toContainText('Not included');
  await page.getByRole('link', {name: 'Back'}).click();
  await expect(worth).toContainText('9,516 THB');
  await expect(worth).not.toContainText('Incomplete');
});

test('several budgets: what is wrong is said at its field, and only what was changed is sent', async ({page, person}) => {
  const pets = unique('Pets'), old = unique('Old'), gone = unique('Gone'), now = month(), later = month(2);
  await seed(person, async at => {
    const account = await at.account('Bank');
    await at.category(pets); await at.category(old, {archived: true}); await at.category(gone, {archived: true});
    await at.budget(month(-1), 800_000); await at.budget(later, 900_000); await at.budget(month(-1), 100_000, old); await at.budget(month(-1), 300_000, 'Transport');
    await at.spend(account, 123_450, `${month(-1)}-10`); await at.spend(account, -51_000, `${now}-01`, {category: 'Transport'});
  });
  await open(page, person, 'budgets');
  // An archived one with a budget is there, and says so.
  await expect(link(page, old)).toContainText('Archived');
  await expect(link(page, 'Transport')).toHaveAccessibleName('Transport, minus 510 of 3,000 Thai baht spent, 3,510 Thai baht left');
  const commands = sent(page);
  await page.getByRole('button', {name: 'Edit Budgets'}).click();
  await expect(sheet(page).getByRole('heading', {name: 'Edit Budgets'})).toBeFocused();
  await expect(field(page, old)).toHaveValue('1,000');
  await expect(field(page, gone)).toHaveCount(0);
  await expect(field(page, 'Salary')).toHaveCount(0);
  await expect(sheet(page).locator('.budget-field').first()).toContainText('1,235 THB');
  const save = sheet(page).getByRole('button', {name: 'Save', exact: true}), total = sheet(page).locator('.fact');
  await expect(total).toContainText('12,000 THB');
  await field(page, pets).fill('12.50');
  await expect(sheet(page).getByRole('alert')).toHaveText('Whole baht only.');
  await expect(field(page, pets)).toHaveAccessibleDescription(/^Whole baht only\./);
  await expect(save).toBeDisabled();
  await field(page, pets).fill('0');
  await expect(sheet(page).getByRole('alert')).toHaveText('Enter 1 THB or more, or leave empty.');
  await expect(save).toBeDisabled();
  await field(page, pets).fill('1500');
  await field(page, old).fill('');
  await expect(sheet(page)).not.toContainText('already set');
  await field(page, 'Food & dining').fill('8500');
  await expect(sheet(page)).toContainText(`The change already set for ${monthName(later)} stays.`);
  await expect(total).toContainText('13,000 THB');
  await save.click();
  await done(page);
  await expect(status(page, `Budgets saved from ${monthName(now)}`)).toBeVisible();
  expect(commands.map(({operation, data}) => [operation, data.amount, data.month]).sort()).toEqual([['budget.create', 150_000, now], ['budget.create', 850_000, now], ['budget.create', null, now]].sort());
  await seed(person, async at => expect(await at.budgets()).toEqual({'Food & dining': [`${month(-1)} 800000`, `${now} 850000`, `${later} 900000`], [pets]: [`${now} 150000`], [old]: [`${month(-1)} 100000`, `${now} none`], Transport: [`${month(-1)} 300000`]}));
  // The one that has ended is out of the month, and nothing changed sends nothing.
  await expect(link(page, old)).toHaveCount(0);
  await page.getByRole('button', {name: 'Edit Budgets'}).click();
  await save.click();
  await done(page);
  expect(commands).toHaveLength(3);
  // A change asks before it is lost.
  await page.getByRole('button', {name: 'Edit Budgets'}).click();
  await field(page, pets).fill('1');
  await press(page, 'Cancel');
  await tap(page.getByRole('button', {name: 'Discard Changes'}));
  await done(page);
  expect(commands).toHaveLength(3);
});

test.describe('while several budgets are saved', () => {
  /** Three budgets to change, in this order. */
  const THREE = ['Food & dining', 'Groceries', 'Transport'];
  const start = async (page: Page, person: Person) => {
    await seed(person, async at => {await at.account('Bank'); for (const name of THREE) await at.budget(month(), 100_000, name)});
    await open(page, person, 'budgets');
    await page.getByRole('button', {name: 'Edit Budgets'}).click();
    for (const [index, name] of THREE.entries()) await field(page, name).fill(String(2_000 + index));
  };
  const saved = (person: Person) => seed(person, async at => {const budgets = await at.budgets(); return THREE.map(name => budgets[name].join(', ').replaceAll(`${month()} `, ''))});
  const complete = (page: Page) => status(page, 'Budgets saved from');

  test('a lost answer: the same request goes again, then the others, and each is saved once', async ({page, person}) => {
    await start(page, person);
    const commands = sent(page);
    let turn = 0;
    await page.route('**/api/commands', async route => {
      if (++turn !== 2) return route.continue();
      await route.fetch();
      await route.abort('connectionreset');
    });
    await saveAll(page);
    await expect(sheet(page).locator('.budget-field').filter({hasText: 'Groceries'}).getByRole('alert')).toContainText('No reply. Try again: it will not be saved twice.');
    await expect(sheet(page)).toContainText('Some budgets were saved. Check the ones marked.');
    await expect(complete(page)).toHaveCount(0);
    await expect(sheet(page).getByRole('button', {name: 'Save', exact: true})).toBeDisabled();
    // While it is not known what was saved, nothing on the screen changes.
    await field(page, 'Groceries').fill('9999');
    await expect(field(page, 'Groceries')).toHaveValue('2,001');
    await field(page, 'Transport').fill('9999');
    await expect(field(page, 'Transport')).toHaveValue('2,002');
    await sheet(page).getByRole('button', {name: 'Try Again'}).dblclick();
    await done(page);
    await expect(complete(page)).toBeVisible();
    expect(commands.map(({data}) => data.amount)).toEqual([200_000, 200_100, 200_100, 200_200]);
    expect(commands[2]).toEqual(commands[1]);
    expect(await saved(person)).toEqual(['200000', '200100', '200200']);
  });

  test('a refusal in the middle: the first is saved, the rest waits, and the present amount is shown before it is changed', async ({page, person}) => {
    await start(page, person);
    // Meanwhile on another device of the same person.
    await other(page, async phone => {
      await open(phone, person, 'budgets');
      await link(phone, 'Groceries').click();
      await phone.getByRole('button', {name: 'Edit Budget'}).click();
      await field(phone, 'Budget per Month').fill('5000');
      await saveAll(phone);
      await done(phone);
    });
    const commands = sent(page);
    await saveAll(page);
    const line = sheet(page).locator('.budget-field').filter({hasText: 'Groceries'});
    await expect(line.getByRole('alert')).toContainText('Changed on another device.');
    await expect(sheet(page)).toContainText('Some budgets were saved. Check the ones marked.');
    await expect(sheet(page).getByRole('button', {name: 'Save', exact: true})).toBeDisabled();
    expect(await saved(person)).toEqual(['200000', '500000', '100000']);
    await line.getByRole('button', {name: 'Load Latest'}).click();
    await expect(field(page, 'Groceries')).toHaveValue('5,000');
    // What else was typed is still there, and so is what was saved.
    await expect(field(page, 'Food & dining')).toHaveValue('2,000');
    await expect(field(page, 'Transport')).toHaveValue('2,002');
    await field(page, 'Groceries').fill('5500');
    await saveAll(page);
    await done(page);
    await expect(complete(page)).toBeVisible();
    expect(commands.map(({data}) => data.amount)).toEqual([200_000, 200_100, 550_000, 200_200]);
    expect(await saved(person)).toEqual(['200000', '550000', '200200']);
  });

  test('a budget that another device set for the same month first is shown, not replaced unseen', async ({page, person}) => {
    await seed(person, async at => {await at.account('Bank'); await at.budget(month(-1), 100_000)});
    await open(page, person, 'budgets');
    await page.getByRole('button', {name: 'Edit Budgets'}).click();
    await field(page, 'Food & dining').fill('2000');
    await seed(person, at => at.budget(month(), 700_000));
    await saveAll(page);
    await expect(sheet(page).locator('.budget-field').first().getByRole('alert')).toContainText('Changed on another device.');
    await expect(complete(page)).toHaveCount(0);
    // Without a connection nothing is loaded, and saving is refused again.
    await page.route('**/api/budget?*', route => route.abort('connectionreset'));
    await press(page, 'Load Latest');
    await expect(sheet(page)).toContainText('Unable to load budgets.');
    await saveAll(page);
    await expect(sheet(page).locator('.budget-field').first().getByRole('alert')).toContainText('Changed on another device.');
    await page.unroute('**/api/budget?*');
    await press(page, 'Load Latest');
    await expect(field(page, 'Food & dining')).toHaveValue('7,000');
    await field(page, 'Food & dining').fill('6500');
    await saveAll(page);
    await done(page);
    await seed(person, async at => expect((await at.budgets())['Food & dining']).toEqual([`${month(-1)} 100000`, `${month()} 650000`]));
  });

  test('two taps on Save send each change once, and neither typing nor closing gets between them', async ({page, person}) => {
    await start(page, person);
    const commands = sent(page), slow = Promise.withResolvers<void>();
    await page.route('**/api/commands', async route => {await slow.promise; await route.continue()});
    // Both before the button can show that it is busy.
    await sheet(page).getByRole('button', {name: 'Save', exact: true}).evaluate((button: HTMLElement) => {button.click(); button.click()});
    await expect(sheet(page).getByRole('button', {name: 'Cancel'})).toBeDisabled();
    await page.keyboard.press('Escape');
    await field(page, 'Transport').fill('9999');
    await expect(field(page, 'Transport')).toHaveValue('2,002');
    await expect(sheet(page)).toBeVisible();
    await expect(complete(page)).toHaveCount(0);
    slow.resolve();
    await done(page);
    await expect(complete(page)).toBeVisible();
    expect(commands.map(({data}) => data.amount)).toEqual([200_000, 200_100, 200_200]);
    expect(await saved(person)).toEqual(['200000', '200100', '200200']);
  });

  test('Back while they are sent changes nothing: the form stays, and all are saved', async ({page, person}) => {
    await start(page, person);
    const commands = sent(page), slow = Promise.withResolvers<void>();
    await page.route('**/api/commands', async route => {await slow.promise; await route.continue()});
    await saveAll(page);
    await expect.poll(() => commands.length).toBe(1);
    await page.evaluate(() => {location.hash = '#accounts'});
    await expect(page).toHaveURL(/#budgets/);
    await expect(sheet(page)).toBeVisible();
    slow.resolve();
    await done(page);
    await expect(complete(page)).toBeVisible();
    expect(commands).toHaveLength(3);
    expect(await saved(person)).toEqual(['200000', '200100', '200200']);
  });

  test('ending a budget without an answer: trying again ends it, once', async ({page, person}) => {
    await seed(person, async at => {await at.account('Bank'); await at.budget(month(-1), 100_000)});
    await open(page, person, 'budgets');
    await link(page, 'Food').click();
    await page.getByRole('button', {name: 'Edit Budget'}).click();
    const commands = sent(page);
    let lost = false;
    await page.route('**/api/commands', async route => {
      if (lost) return route.continue();
      lost = true;
      await route.fetch();
      await route.abort('connectionreset');
    });
    await press(page, `End Budget from ${monthName(month())}`);
    await expect(sheet(page).getByRole('alert')).toContainText('No reply');
    await expect(status(page, 'Budget ended')).toHaveCount(0);
    await tap(sheet(page).getByRole('button', {name: 'Try Again'}));
    await done(page);
    await expect(status(page, `Budget ended from ${monthName(month())}`)).toBeVisible();
    await expect(complete(page)).toHaveCount(0);
    expect(commands[1]).toEqual(commands[0]);
    expect(commands).toHaveLength(2);
    await seed(person, async at => expect((await at.budgets())['Food & dining']).toEqual([`${month(-1)} 100000`, `${month()} none`]));
  });
});

test('figures that do not load are not shown, and net worth stands without them', async ({page, person}) => {
  await seed(person, async at => {const account = await at.account('Bank', {opening: 5_000_000}); await at.budget(month(-1), 600_000); await at.spend(account, 100_000, `${month(-1)}-05`)});
  await page.route('**/api/budget?*', route => route.abort('connectionreset'));
  await open(page, person, 'overview');
  await expect(page.getByRole('alert')).toContainText('Unable to load budgets.');
  await expect(page.locator('.summary')).toHaveCount(1);
  await expect(page.locator('.summary')).toContainText('49,000 THB');
  await page.unroute('**/api/budget?*');
  await page.getByRole('button', {name: 'Try Again'}).click();
  await expect(card(page)).toContainText('6,000 THB');
  await goTo(page, 'Budgets');
  await expect(link(page, 'Food')).toBeVisible();
  // While the next month loads, what is there cannot be changed under its name. Then it fails, and the old figures go.
  const slow = Promise.withResolvers<void>();
  await page.route('**/api/budget?*', async route => {await slow.promise; await route.abort('connectionreset')});
  await page.getByRole('button', {name: 'Previous Month'}).click();
  await expect(page.getByRole('button', {name: 'Edit Budgets'})).toBeDisabled();
  slow.resolve();
  await expect(page.getByRole('alert')).toContainText('Unable to load budgets.');
  await expect(page.locator('.summary, .budget-row')).toHaveCount(0);
  await page.unroute('**/api/budget?*');
  await page.getByRole('button', {name: 'Try Again'}).click();
  await expect(link(page, 'Food')).toHaveAccessibleName('Food & dining, 1,000 of 6,000 Thai baht spent, 5,000 Thai baht left');
  // A slow answer for a month that was left again changes nothing.
  const late = Promise.withResolvers<void>(), before = month(-2);
  await page.route(`**/api/budget?month=${before}`, async route => {await late.promise; await route.continue()});
  await page.getByRole('button', {name: 'Previous Month'}).click();
  await page.getByRole('button', {name: 'Next Month'}).click();
  await ready(page);
  const answer = page.waitForResponse(`**/api/budget?month=${before}`);
  late.resolve();
  await answer;
  await expect(link(page, 'Food')).toHaveAccessibleName(/^Food & dining, 1,000 of 6,000 /);
  // Back and a reload keep the month. One that does not exist, or a category that does not, leads to this month.
  await link(page, 'Food').click();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`#budgets/${month(-1)}$`));
  await page.reload();
  await expect(page.getByLabel('Month', {exact: true})).toHaveValue(month(-1));
  for (const address of ['budgets/2026-13', 'budgets/1999-12', 'budgets/2999-01', `budget/${crypto.randomUUID()}/${month()}`, 'budget/x']) {
    await page.goto(`/#${address}`);
    await expect(page).toHaveURL(/#budgets$/);
    await expect(page.getByLabel('Month', {exact: true})).toHaveValue(month());
  }
  // The same address again before the app has heard that it was corrected.
  await page.evaluate(() => {
    let turn = 0;
    addEventListener('hashchange', () => {if (location.hash === '#budgets' && !turn++) location.hash = 'budgets/1999-12'}, true);
    location.hash = 'budgets/1999-12';
  });
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/#budgets$/);
});

/** The next frame comes before anything is drawn anew, as on a slow device. */
const slowDevice = (page: Page) => page.evaluate(() => {window.requestAnimationFrame = draw => {queueMicrotask(() => draw(performance.now())); return 0}});

test('the focus is not lost with Try Again or with Undo, also on a slow device', async ({page, person}) => {
  const old = unique('Old');
  await seed(person, async at => {await at.account('Bank'); await at.account(old); await at.budget(month(-1), 600_000)});
  await page.route('**/api/budget?*', route => route.abort('connectionreset'));
  await open(page, person, 'budgets');
  await slowDevice(page);
  const again = page.getByRole('button', {name: 'Try Again'}), undo = page.getByRole('button', {name: 'Undo'});
  await again.press('Enter');
  await expect(again).toHaveAttribute('aria-busy', 'false');
  await expect(again).toBeFocused();
  await page.unroute('**/api/budget?*');
  await again.press('Enter');
  await expect(link(page, 'Food')).toBeVisible();
  await expect(title(page)).toBeFocused();
  await link(page, 'Food').click();
  await page.getByRole('button', {name: 'Edit Budget'}).click();
  await press(page, `End Budget from ${monthName(month())}`);
  await done(page);
  await undo.press('Enter');
  await expect(status(page, 'Budget restored')).toBeVisible();
  await expect(undo).toHaveCount(0);
  await expect(title(page)).toBeFocused();
  // The same for what was archived.
  await page.goto('/#accounts');
  await link(page, old).click();
  await page.getByRole('button', {name: 'Edit', exact: true}).click();
  await press(page, 'Archive Account');
  await done(page);
  await undo.press('Enter');
  await expect(row(page, old)).toBeVisible();
  await expect(undo).toHaveCount(0);
  await expect(title(page)).toBeFocused();
});

test('back from a category the person is at its row again, once the figures are there', async ({page}) => {
  const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'}), names = ['Food & dining', 'Groceries', 'Transport', 'Housing', 'Utilities', 'Phone & internet', 'Health', 'Shopping', 'Entertainment', 'Travel'];
  for (const person of [alex, sam]) await seed(person, async at => {await at.account('Bank'); for (const name of names) await at.budget(month(), 100_000, name)});
  await page.setViewportSize({width: 440, height: 700});
  await open(page, alex, 'budgets', [sam]);
  /** Opens the row, holds the figures back on the way back, and gives them when asked. */
  const thereAndBack = async (name: string) => {
    await link(page, name).click();
    await expect(page.locator('main .summary')).toBeVisible();
    const figures = Promise.withResolvers<void>();
    await page.route('**/api/budget?*', async route => {await figures.promise; await route.continue()});
    await page.getByRole('link', {name: 'Back'}).click();
    await expect(title(page)).toHaveText('Budgets');
    await expect(title(page)).toBeFocused();
    return async () => {figures.resolve(); await ready(page); await page.unroute('**/api/budget?*')};
  };
  const seen = async (name: string) => {
    await expect(link(page, name)).toBeFocused();
    const box = await link(page, name).boundingBox();
    expect(box?.y).toBeGreaterThan(70);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThan(700 - 130);
  };
  await (await thereAndBack('Entertainment'))();
  await seen('Entertainment');
  // Once only: another month starts at the top, and whoever has gone on is not called back.
  await page.getByRole('button', {name: 'Next Month'}).press('Enter');
  // The line of the last month reads the same, so first it has to be the next one.
  await expect(page.getByLabel('Month', {exact: true})).toHaveValue(month(1));
  await expect(page.locator('.months [role=status]')).toHaveText(/ Left$/);
  await expect(page.getByRole('button', {name: 'Next Month'})).toBeFocused();
  // A tap leaves no focus on a button in Safari.
  await page.getByRole('button', {name: 'Previous Month'}).evaluate((button: HTMLElement) => {(document.activeElement as HTMLElement).blur(); button.click()});
  await expect(page.getByLabel('Month', {exact: true})).toHaveValue(month());
  await ready(page);
  await expect(page.locator('body')).toBeFocused();
  const give = await thereAndBack('Travel'), settings = page.getByRole('navigation').getByRole('link', {name: 'More'});
  await settings.focus();
  await give();
  await expect(link(page, 'Travel')).toBeVisible();
  await expect(settings).toBeFocused();
  // The same in the view of the other person.
  await openWallet(page, sam);
  await page.locator('a.summary').click();
  await (await thereAndBack('Shopping'))();
  await seen('Shopping');
});

test('on the screen of a category each fact has its own line, and an archived one says so', async ({page, person}) => {
  const old = unique('Old');
  await seed(person, async at => {await at.account('Bank'); await at.category(old, {archived: true}); await at.budget(month(-1), 800_000, old); await at.budget(month(2), 900_000, old)});
  await open(page, person, 'budgets');
  await link(page, old).click();
  await expect(page.locator('main .summary')).toContainText('Archived');
  const figure = page.locator('.fact .figure');
  await expect(figure).toContainText(`8,000 THB since ${monthName(month(-1), true)}`);
  await expect(figure).toContainText(`Changes in ${monthName(month(2), true)}`);
  for (const width of [320, 440]) {
    await page.setViewportSize({width, height: 750});
    const [first, second, outer] = await figure.evaluate(node => [node.querySelector('[aria-hidden]'), node.querySelector('small'), node].map(part => {
      const range = document.createRange();
      range.selectNodeContents(part ?? node);
      const {top, bottom, right} = part === node ? node.getBoundingClientRect() : range.getBoundingClientRect();
      return {top, bottom, right};
    }));
    expect(second.top).toBeGreaterThanOrEqual(first.bottom - 4);
    for (const line of [first, second]) expect(Math.abs(line.right - outer.right)).toBeLessThan(1);
  }
});

test.describe('on a device in another time zone', () => {
  test.use({timezoneId: 'Pacific/Kiritimati'});
  test('this month is the one of the device, and follows it at midnight at the turn of the year', async ({page, person}) => {
    await seed(person, async at => {
      const account = await at.account('Bank');
      await at.budget('2024-06', 600_000);
      await at.spend(account, 100_000, '2024-12-31', {merchant: 'Last'}); await at.spend(account, 250_000, '2025-01-01', {merchant: 'First'});
    });
    // Half a minute before midnight on this island. In Bangkok, and at the API, it is still the afternoon.
    await page.clock.install({time: new Date('2024-12-31T09:59:30Z')});
    await open(page, person, 'overview');
    await expect(card(page)).toContainText('December 2024');
    await expect(card(page)).toContainText('1,000 THB of 6,000 THB spent');
    await page.clock.runFor(40_000);
    await expect(card(page)).toContainText('January 2025');
    await expect(card(page)).toContainText('2,500 THB of 6,000 THB spent');
    await card(page).click();
    await expect(page).toHaveURL(/#budgets\/2025-01$/);
    await page.getByRole('button', {name: 'Previous Month'}).click();
    await expect(page).toHaveURL(/#budgets\/2024-12$/);
    await link(page, 'Food').click();
    await expect(row(page, 'Last')).toBeVisible();
    await expect(row(page, 'First')).toHaveCount(0);
    await page.getByRole('link', {name: 'Back'}).click();
    // A year ahead at most.
    await page.getByLabel('Month', {exact: true}).selectOption({label: 'January 2026'});
    await expect(page).toHaveURL(/#budgets\/2026-01$/);
    const next = page.getByRole('button', {name: 'Next Month'});
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await next.click({force: true});
    await expect(page).toHaveURL(/#budgets\/2026-01$/);
  });
});

test('an icon is chosen for a category and seen wherever the category is', async ({page, person}) => {
  const pets = unique('Pets'), plain = unique('Plain');
  await seed(person, async at => {const account = await at.account('Bank', {opening: 100_000}); await at.category(plain); await at.spend(account, 5_000, `${month()}-01`, {category: plain}); await at.spend(account, 6_000, `${month()}-01`)});
  await open(page, person, 'categories');
  /** The drawings of the two, to know them again elsewhere. */
  const drawing = (within: ReturnType<typeof row>) => within.locator('.icon:not(.icon-next) path').first().getAttribute('d');
  const none = await drawing(row(page, plain)), meals = await drawing(row(page, 'Food & dining'));
  expect(none).not.toBe(meals);
  const commands = sent(page);
  await page.getByRole('button', {name: 'Add Category'}).click();
  await sheet(page).getByLabel('English Name').fill(pets);
  await expect(sheet(page)).toContainText('Not Chosen');
  await expect(sheet(page).getByRole('group', {name: 'Icon'}).getByRole('radio')).toHaveCount(45);
  await tap(sheet(page).getByRole('radio', {name: 'Pet', exact: true}));
  await expect(sheet(page).locator('.row-value')).toHaveText('Pet');
  await saveAll(page);
  await done(page);
  expect(commands[0].data).toMatchObject({nameEn: pets, icon: 'pet'});
  const pet = await drawing(row(page, pets));
  expect([none, meals]).not.toContain(pet);
  // A change of the name alone leaves the icon out, so it stays what it is.
  await row(page, pets).getByRole('button').click();
  await expect(sheet(page).getByRole('radio', {name: 'Pet', exact: true})).toBeChecked();
  await sheet(page).getByLabel('Thai Name').fill(`${pets} ไทย`);
  await saveAll(page);
  await done(page);
  expect(commands[1].data).not.toHaveProperty('icon');
  await expect(row(page, `${pets} ไทย`)).toBeVisible();
  expect(await drawing(row(page, pets))).toBe(pet);
  // An icon alone is a change, too: it is asked about, and someone else's choice is loaded first.
  await row(page, plain).getByRole('button').click();
  await tap(sheet(page).getByRole('radio', {name: 'Gift', exact: true}));
  await press(page, 'Cancel');
  await tap(page.getByRole('button', {name: 'Keep Editing'}));
  await other(page, async phone => {
    await open(phone, await addPerson(), 'categories');
    await row(phone, plain).getByRole('button').click();
    await tap(sheet(phone).getByRole('radio', {name: 'Books', exact: true}));
    await saveAll(phone);
    await done(phone);
  });
  await saveAll(page);
  await expect(sheet(page).getByRole('alert')).toContainText('Changed on another device.');
  await press(page, 'Load Latest');
  await expect(sheet(page).getByRole('radio', {name: 'Books', exact: true})).toBeChecked();
  await press(page, 'Cancel');
  await done(page);
  const books = await drawing(row(page, plain));
  // In the list, in the form, and in the budgets. A transfer or a correction has another tile.
  await page.goto('/#transactions');
  expect(await drawing(row(page, plain))).toBe(books);
  expect(await drawing(row(page, 'Food & dining'))).toBe(meals);
  await expect(row(page, 'Opening Balance').locator('.tile-plain')).toBeVisible();
  await add(page).click();
  await tap(sheet(page).getByRole('button', {name: 'More categories'}));
  expect(await drawing(sheet(page).last().getByRole('button', {name: pets}))).toBe(pet);
  await tap(sheet(page).last().getByRole('button', {name: pets}));
  expect(await drawing(sheet(page).getByRole('button', {name: `${pets}, more categories`}))).toBe(pet);
  await press(page, 'Cancel');
  await tap(page.getByRole('button', {name: 'Discard Changes'}));
  await page.goto('/#budgets');
  expect(await drawing(row(page, plain))).toBe(books);
});

test('an icon is chosen with the keyboard alone', async ({page, person, browserName}) => {
  test.skip(browserName !== 'chromium', 'Safari leaves buttons out of the Tab order unless the person changes a setting');
  await open(page, person, 'categories');
  await page.getByRole('button', {name: 'Add Category'}).click();
  await page.keyboard.type(unique('Keys'));
  for (let step = 0; step < 6 && !await sheet(page).getByRole('radio', {name: 'Meals'}).evaluate(node => node === document.activeElement); step++) await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowRight');
  await expect(sheet(page).getByRole('radio', {name: 'Groceries'})).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await expect(sheet(page).locator('.row-value')).toHaveText('Coffee');
  await page.keyboard.press('Enter');
  await done(page);
});

test('the month of the other person is for reading only', async ({page}) => {
  const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'}), own = unique('Own'), code = await addCurrency();
  await seed(alex, async at => {const account = await at.account(own, {opening: 77_700}); await at.budget(month(), 123_400, 'Groceries'); await at.spend(account, 45_600, `${month()}-01`)});
  await seed(sam, async at => {
    const account = await at.account('Wallet', {opening: 1_000_000});
    await at.account('Foreign', {currency: code, opening: 500});
    await at.budget(month(-1), 500_000); await at.spend(account, 480_000, `${month()}-01`, {merchant: 'Ramen'}); await at.spend(account, 150_000, `${month(-1)}-02`, {category: 'Family'});
  });
  await open(page, alex, 'settings', [sam]);
  const commands = sent(page), asked: string[] = [];
  page.on('request', request => {if (request.url().includes('/api/budget?')) asked.push(new URL(request.url()).search)});
  await openWallet(page, sam);
  await expect(page).toHaveURL(/#view\/overview$/);
  await expect(title(page)).toHaveText('Overview');
  const worth = page.locator('.summary').first(), nothing = async () => {
    await expect(page.locator('main button, main [role=switch]').filter({hasNotText: /^$/})).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(/Edit Budget|Set Budget|Add \w+ Rate|777 T|1,234|456 T/);
  };
  await expect(worth).toContainText('3,700 THB');
  await expect(worth).toContainText('Incomplete');
  await expect(link(page, 'Food')).toHaveAccessibleName('Food & dining, 4,800 of 5,000 Thai baht spent, 200 Thai baht left');
  await nothing();
  await card(page).click();
  await expect(title(page)).toHaveText('Budgets');
  await expect(page).toHaveURL(new RegExp(`#view/budgets/${month()}$`));
  await nothing();
  await page.getByRole('button', {name: 'Previous Month'}).click();
  await expect(link(page, 'Family')).toContainText('1,500 THB');
  await link(page, 'Family').click();
  await expect(title(page)).toHaveText('Family');
  await expect(page.getByRole('main').getByRole('listitem')).toHaveText(/Family.*Wallet.*−1,500 THB/);
  // The record is all that can be opened, and only to be read.
  await page.getByRole('main').getByRole('button').click();
  await expect(sheet(page).getByRole('button')).toHaveText(['Close', 'Exit']);
  await press(page, 'Close');
  await page.getByRole('link', {name: 'Back'}).click();
  await expect(page).toHaveURL(new RegExp(`#view/budgets/${month(-1)}$`));
  await page.getByRole('button', {name: 'Previous Month'}).click();
  await expect(page.getByText(`${sam.name} has no budgets for this month.`)).toBeVisible();
  await page.getByRole('navigation').getByRole('link', {name: 'Overview'}).click();
  await expect(page).toHaveURL(/#view\/overview$/);
  await expect(link(page, 'Food')).toBeVisible();
  expect(commands).toEqual([]);
  expect(new Set(asked.map(search => new URLSearchParams(search).get('as')))).toEqual(new Set([sam.userId]));
  // An answer about someone else is no answer.
  await page.route('**/api/budget?*', async route => {const response = await route.fetch(), body = await response.json(); await route.fulfill({response, json: {...body, viewing: {userId: alex.userId}}})});
  await link(page, 'Food').click();
  await expect(page.getByRole('alert')).toContainText('Unable to load budgets.');
  await expect(page.locator('.summary')).toHaveCount(0);
  // The role goes with the next question.
  await page.unroute('**/api/budget?*');
  await page.route('**/api/budget?*', route => route.fulfill({status: 404, json: {code: 'not_found', requestId: 'x'}, headers}));
  await page.getByRole('button', {name: 'Try Again'}).click();
  await expect(status(page, `You can no longer open ${sam.name}’s wallet.`)).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Ramen');
});

test('what net worth cannot say, it says in words, never as nothing', async ({page, person}) => {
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

test('Overview shows three budgets at most, and an entry with the old mark is counted without a word', async ({page, person}) => {
  await seed(person, async at => {const account = await at.account('Bank'); await at.spend(account, 10_000, `${month()}-01`, {estimate: true}); await at.budget(month(), 50_000, 'Transport'); for (const name of ['Groceries', 'Housing', 'Health', 'Travel']) {await at.budget(month(), 10_000, name); await at.spend(account, 9_500, `${month()}-01`, {category: name})}});
  await open(page, person, 'overview');
  // Three at most, then the way to all of them.
  await expect(page.locator('.budget-row')).toHaveCount(3);
  await expect(page.getByRole('link', {name: 'Show All in Budgets'})).toHaveAttribute('href', `#budgets/${month()}`);
  await expect(page.locator('body')).not.toContainText(/estimate|confirm/i);
  await goTo(page, 'Budgets');
  await expect(title(page)).toHaveText('Budgets');
  await expect(page.locator('.summary')).toContainText('380 THB of 900 THB spent');
  await expect(page.locator('.summary')).toContainText('100 THB more without a budget');
  await expect(page.locator('body')).not.toContainText(/estimate|confirm/i);
});

for (const language of ['en', 'th'] as const) {
  test(`the largest figures fit at any text size, also in a wide font (${language})`, async ({page}) => {
    test.setTimeout(120_000);
    const LARGE = 999_999_999_900, alex = await addPerson(language, {called: 'Alex', isSuper: true}), sam = await addPerson(language, {called: 'Sam'}), main = page.getByRole('main'), code = await addCurrency();
    for (const person of [alex, sam]) await seed(person, async at => {
      const account = await at.account('Household savings account');
      await at.account('Household travel account', {currency: code, opening: 100});
      for (const name of ['Food & dining', 'Groceries', 'Phone & internet', 'Transport']) await at.budget(month(-1), LARGE, name);
      await at.budget(month(1), LARGE - 100);
      for (const day of [`${month(-1)}-01`, `${month()}-01`]) for (const [category, times] of [['Food & dining', 3], ['Groceries', 1], ['Phone & internet', 2], ['Family', 1]] as const) for (let turn = 0; turn < times; turn++) await at.spend(account, LARGE + 99, day, {category});
      await at.spend(account, -LARGE, `${month()}-01`, {category: 'Transport'});
    });
    // More than the accounts of a test can hold, as far as a figure can go.
    await page.route('**/api/accounts*', async route => {
      const response = await route.fetch(), body = await response.json();
      await route.fulfill({response, json: {...body, netWorth: {...body.netWorth, total: -Number.MAX_SAFE_INTEGER}}});
    });
    const fits = async (where: string) => {
      await page.evaluate(() => {document.documentElement.style.fontFamily = '"DejaVu Sans"'});
      for (const [width, size] of [[320, ''], [320, '212.5%'], [375, ''], [375, '212.5%'], [440, '150%'], [440, '212.5%'], [820, '212.5%'], [1180, '212.5%']] as const) {
        await page.setViewportSize({width, height: 750});
        await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
        const at = `${where}, ${width} px, text ${size || '100%'}`;
        expect(await brokenAmounts(page), at).toEqual({found: true, broken: []});
        expect(await misfits(page), at).toEqual({wide: false, cut: []});
      }
    };
    await open(page, alex, 'overview', [sam]);
    await expect(main.locator('.summary').first()).toContainText('−90,071,992,547,410 THB');
    await expect(main.locator('.budget-row')).toHaveCount(3);
    await fits('overview');
    await page.goto('/#budgets');
    await expect(main.locator('.budget-row').first()).toContainText('9,999,999,999 THB');
    await fits('budgets');
    await main.locator('.row-action').click();
    await expect(sheet(page).locator('small').filter({hasText: '30,000,000,000 THB'})).toBeVisible();
    await sheet(page).locator('.budget-field input').first().fill('9999999999');
    await fits('several budgets');
    await tap(sheet(page).locator('.sheet-cancel'));
    await main.locator('.budget-row').first().click();
    await expect(main.locator('li button.money').first()).toContainText('THB');
    await fits('one category');
    await main.locator('.row-action').click();
    await expect(sheet(page).locator('small').filter({hasText: '30,000,000,000 THB'})).toBeVisible();
    await fits('one budget');
    await tap(sheet(page).locator('.sheet-cancel'));
    await openWallet(page, sam);
    await expect(main.locator('.budget-row')).toHaveCount(3);
    await fits('overview in the view');
    await main.locator('a.summary').click();
    await expect(main.locator('.months')).toBeVisible();
    await expect(main.locator('.budget-row').first()).toBeVisible();
    await fits('budgets in the view');
    await main.locator('.budget-row').first().click();
    await expect(main.locator('li button.money').first()).toContainText('THB');
    await fits('one category in the view');
  });

  test(`the icon grid and the empty screens fit at any text size, also in a wide font (${language})`, async ({page}) => {
    const alex = await addPerson(language), main = page.getByRole('main');
    await seed(alex, at => at.account('Bank'));
    await open(page, alex, 'categories');
    const fits = async (where: string) => {
      await page.evaluate(() => {document.documentElement.style.fontFamily = '"DejaVu Sans"'});
      for (const [width, size] of [[320, ''], [320, '212.5%'], [440, '150%'], [440, '212.5%'], [820, '212.5%'], [1180, '212.5%']] as const) {
        await page.setViewportSize({width, height: 750});
        await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
        expect(await misfits(page), `${where}, ${width} px, text ${size || '100%'}`).toEqual({wide: false, cut: []});
        // Each icon can be hit with a finger.
        const small = await page.evaluate(() => [...document.querySelectorAll('dialog .icon-choices label')].map(node => node.getBoundingClientRect()).filter(({width, height}) => Math.min(width, height) < 43.5).length);
        expect(small, `${where}, ${width} px`).toBe(0);
      }
    };
    await expect(main.locator('.tile').first()).toBeVisible();
    await fits('categories');
    await row(page, 'Food & dining').getByRole('button').click();
    await fits('edit category');
    await tap(sheet(page).locator('.sheet-cancel'));
    await page.goto('/#budgets');
    await expect(main.locator('.primary-button')).toBeVisible();
    await fits('no budgets');
    await page.goto('/#overview');
    await expect(main.locator('.summary')).toHaveCount(2);
    await fits('overview without budgets');
  });
}
