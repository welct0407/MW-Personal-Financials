import type {Page, Route} from '@playwright/test';
import {brokenAmounts, done, drawn, goTo, misfits, open, openWallet, row, sheet, tap, title} from './ledger.ts';
import {addCurrency, addPerson, expect, type Person, test} from './people.ts';
import {month, seed} from './seed.ts';

// The service worker would hide the requests from page.route.
test.use({serviceWorkers: 'block'});
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

/** The API of these tests has no loan app to ask, so its answers are made up here. */
type Owed = {status: 'ok'; amount: number} | {status: 'none' | 'missing'};
type Said = ({status: 'ok'; unsettled: number} | {status: 'none' | 'off' | 'missing'}) & {owed?: Owed} | 'fails' | 'waits';
const headers = {'access-control-allow-origin': '*'};
async function loans(page: Page, first: Said, theirs: Said = first) {
  const now = {own: first, theirs}, asked: string[] = [], held: (() => Promise<void>)[] = [];
  const reply = (route: Route, said: Exclude<Said, 'waits'>, as: string | null) => said === 'fails' ? route.fulfill({status: 503, json: {code: 'loan_unavailable', requestId: 'x'}, headers})
    : route.fulfill({json: {...said, ...(as && {viewing: {userId: as, displayName: 'x'}})}, headers});
  await page.route('**/api/loan-profit*', route => {
    const as = new URL(route.request().url()).searchParams.get('as'), said = as ? now.theirs : now.own;
    asked.push(as ?? 'own');
    if (said !== 'waits') return reply(route, said, as);
    held.push(() => reply(route, {status: 'ok', unsettled: 99_900_000}, as));
  });
  return {now, asked, held};
}
const card = (page: Page) => page.locator('.leads'), way = (page: Page) => card(page).getByRole('link', {name: 'Net Worth'}), main = (page: Page) => page.getByRole('main'), again = (page: Page) => page.getByRole('button', {name: 'Try Again'});
/** Opens the page through the card. */
const enter = async (page: Page) => {await way(page).click(); await expect(title(page)).toHaveText('Net Worth')};
/** As the browser says them. */
const GREEN = 'rgb(20, 108, 46)', RED = 'rgb(179, 38, 30)', BLACK = 'rgb(28, 28, 30)', GREY = 'rgb(95, 95, 100)';
const refresh = (page: Page) => page.evaluate(() => {dispatchEvent(new Event('online'))});
/** 1,000.20 THB in the bank, 100.40 THB owed on the card. */
const simple = (person: Person) => seed(person, async at => {const bank = await at.account('Bank', {opening: 100_020}); await at.account('Card', {type: 'card', opening: -10_040}); return bank});

test('the card counts the loan profit, says so, and leads to the list of what is in it and back', async ({page, person}) => {
  const code = await addCurrency();
  await seed(person, async at => {
    const bank = await at.account('Bank', {opening: 100_050}); await at.account('Savings', {opening: 200_050}); await at.account('Card', {type: 'card', opening: -10_000});
    await at.account('Purse', {type: 'cash', currency: code, opening: 45_300}); await at.account('Empty purse', {type: 'cash', currency: code});
    await at.rate(code, `${month(-1)}-01`, 1_000, 23_500); await at.prefer(bank);
  });
  await loans(page, {status: 'ok', unsettled: 1_234_560});
  await open(page, person, 'overview', [], [code]);
  // 1,000.50 + 2,000.50 − 100 + 10,645.50 + 12,345.60 = 25,892.10
  await expect(card(page)).toContainText('25,892 THB');
  // The default account comes first and is the larger one, in green. Nothing is explained here.
  await expect(card(page).locator('p, small')).toHaveCount(2);
  await expect(card(page).locator('h2')).toHaveText(['Default Account · Bank', 'Net Worth']);
  const figures = card(page).locator('.main');
  await expect(figures).toHaveText([/^1,001 THB/, /^25,892 THB/]);
  const [first, second] = await figures.evaluateAll(all => all.map(one => {const {fontSize, color} = getComputedStyle(one); return {size: Number.parseFloat(fontSize), color}}));
  expect(first.size).toBeGreaterThan(second.size * 1.2);
  expect([first.color, second.color]).toEqual([GREEN, BLACK]);
  // Not only the title: the whole card can be tapped.
  await card(page).click({position: {x: 40, y: 60}});
  await expect(title(page)).toHaveText('Net Worth');
  await expect(page).toHaveURL(/#net-worth$/);
  await expect(main(page).locator('.summary')).toContainText('25,892 THB');
  await expect(main(page).locator('.summary')).toContainText('Accounts minus debts. Oldest rate:');
  await expect(main(page).locator('.summary')).not.toContainText(/Includes|loan/i);
  await expect(main(page).locator('h2')).toHaveText(['Total', 'Cash', 'Bank', 'Card', 'Loan Business']);
  const value = (name: string) => row(page, name).locator('.row-value');
  await expect(value('Savings')).toContainText('2,001 THB');
  await expect(value('Card')).toContainText('−100 THB');
  await expect(value('Card')).toContainText('Owed');
  const purse = main(page).locator('.row').filter({has: page.getByText('Purse', {exact: true})});
  await expect(purse).toContainText('10,646 THB');
  await expect(purse).toContainText(`45,300 ${code}`);
  await expect(purse).toContainText(`1,000 ${code} = 235 THB`);
  await expect(value('Empty purse')).toHaveText(new RegExp(`^0 ${code}`));
  await expect(row(page, 'Empty purse')).not.toContainText('No rate');
  await expect(main(page).locator('.row').last()).toHaveText(/^Loan profit not yet settled12,346 THB/);
  // With the icon of the loan app, which is really there.
  await expect.poll(() => main(page).locator('.row').last().locator('.logo img').evaluate((image: HTMLImageElement) => [new URL(image.src).pathname, image.naturalWidth])).toEqual(['/icons/loan.png', 144]);
  // 1,001 + 2,001 − 100 + 10,646 + 12,346 = 25,894, so it is explained.
  await expect(main(page)).toContainText('Amounts are rounded, so they may not add up exactly.');
  await page.getByRole('link', {name: 'Back'}).click();
  await expect(title(page)).toHaveText('Overview');
  await expect(way(page)).toBeFocused();
  // By keyboard, too.
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Net Worth');
});

test('a total without the loan profit says so: while it loads, when it fails, and after a refresh that fails', async ({page, person}) => {
  await simple(person);
  const {now, asked, held} = await loans(page, 'waits');
  await open(page, person, 'overview');
  // The rest does not wait for it.
  await expect(card(page)).toContainText('900 THB');
  await expect(card(page).locator('h2')).toHaveText('Net Worth · Loading');
  // Until then the amount is not final, and grey. The card has its size.
  await expect(card(page).locator('.main')).toHaveCSS('color', GREY);
  const size = async () => {const box = await card(page).boundingBox(); return [box?.y, box?.width, box?.height]}, before = await size();
  await expect(card(page)).not.toContainText('Incomplete');
  await expect(again(page)).toHaveCount(0);
  now.own = {status: 'ok', unsettled: 5_000_000};
  await refresh(page);
  await expect(card(page)).toContainText('50,900 THB');
  await expect(card(page).locator('h2')).toHaveText('Net Worth');
  await expect(card(page).locator('.main')).toHaveCSS('color', BLACK);
  expect(await size()).toEqual(before);
  // A late answer to an earlier question changes nothing.
  for (const answer of held) await answer();
  await page.waitForTimeout(300);
  await expect(card(page)).toContainText('50,900 THB');

  now.own = 'fails';
  await refresh(page);
  await expect(card(page)).toContainText('900 THB');
  await expect(card(page)).not.toContainText('50,900');
  await expect(card(page).locator('h2 .old')).toHaveText(' · Incomplete');
  expect(await size()).toEqual(before);
  await expect(card(page).locator('.main')).toHaveCSS('color', BLACK);
  await expect(card(page).getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  // What is missing stands on the page behind it, with the way to ask again.
  await enter(page);
  await expect(main(page).locator('.summary')).toContainText('Loan profit unavailable. Not included.');
  await expect(main(page).locator('.group').last().getByRole('heading')).toHaveText('Loan Business');
  await expect(main(page).locator('.row').last()).toContainText('Loan profit unavailable. Not included.');
  await expect(again(page)).toHaveAccessibleDescription('Loan profit unavailable. Not included.');
  const count = asked.length, spoken = page.locator('p.visually-hidden[role=status]');
  await again(page).click();
  await expect.poll(() => asked.length).toBe(count + 1);
  await expect(again(page)).toBeVisible();
  now.own = {status: 'ok', unsettled: -300_000};
  await again(page).click();
  await expect(spoken).toHaveText('Includes minus 3,000 Thai baht loan profit not yet settled.');
  await expect(main(page).locator('.summary')).toContainText('−2,100 THB');
  await expect(main(page).locator('.row').last()).toContainText('−3,000 THB');
  await expect(again(page)).toHaveCount(0);
  await expect(title(page)).toBeFocused();
  await page.getByRole('link', {name: 'Back'}).click();
  await expect(card(page)).toContainText('−2,100 THB');
  await expect(card(page)).not.toContainText('Incomplete');
});

for (const language of ['en', 'th'] as const) test(`with two accounts, too, the card has one size while it loads, with everything in it and without, on every width (${language})`, async ({page}) => {
  const person = await addPerson(language), words = language === 'en' ? ['Loading', 'Incomplete'] : ['กำลังโหลด', 'ยังไม่ครบ'];
  await simple(person);
  await seed(person, async at => at.prefer(await at.named('Bank')));
  const {now} = await loans(page, 'waits'), sizes = async () => {
    const found: unknown[] = [];
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({width, height: 800});
      await drawn(page);
      const box = await card(page).boundingBox();
      found.push([width, box?.width, box?.height]);
    }
    return found;
  };
  await open(page, person, 'overview');
  const label = card(page).locator('h2').last();
  await expect(label).toContainText(` · ${words[0]}`);
  const loading = await sizes();
  for (const [said, word] of [[{status: 'ok', unsettled: 100_000}, null], ['fails', words[1]], [{status: 'none'}, null]] as const) {
    now.own = said;
    await refresh(page);
    if (word) await expect(label).toContainText(` · ${word}`); else await expect(label).not.toContainText('·');
    expect(await sizes()).toEqual(loading);
  }
});

test('on the page the total is grey until the loan part is there, only its row says so, and nothing above that row moves', async ({page, person}) => {
  await simple(person);
  const {now} = await loans(page, 'waits'), summary = main(page).locator('.summary'), last = main(page).locator('.row').last(), places = () => main(page).locator('.summary, h2, .row').evaluateAll(all => all.slice(0, -1).map(one => {const {y, height} = one.getBoundingClientRect(); return [y, height]}));
  await open(page, person, 'net-worth');
  await expect(last).toContainText('Loading loan profit. Not included yet.');
  await expect(summary).toHaveText(/^Total900 THB900 Thai bahtAccounts minus debts\.$/);
  await expect(summary.locator('.main')).toHaveCSS('color', GREY);
  const before = await places();
  now.own = {status: 'ok', unsettled: 100_000};
  await refresh(page);
  await expect(last).toContainText('1,000 THB');
  await expect(summary.locator('.main')).toHaveCSS('color', BLACK);
  expect(await places()).toEqual(before);
});

test('what the loan business owes is a row of its own, in the total, and what is missing is asked for with one button', async ({page, person}) => {
  await simple(person);
  const MISSING = 'Amount owed by the loan business unavailable. Not included.', NO_PROFIT = 'Loan profit unavailable. Not included.', block = main(page).locator('.group').last(), rows = block.locator('.row'), heading = block.getByRole('heading', {level: 2, name: 'Loan Business', exact: true}), summary = main(page).locator('.summary'), spoken = page.locator('p.visually-hidden[role=status]');
  const {now, asked} = await loans(page, {status: 'ok', unsettled: 100_000, owed: {status: 'ok', amount: 250_040}});
  await open(page, person, 'overview');
  // 900 − 0.20 + 1,000 + 2,500.40 = 4,400.20
  await expect(card(page)).toContainText('4,400 THB');
  await expect(card(page)).not.toContainText('Incomplete');
  await enter(page);
  await expect(summary).toContainText('4,400 THB');
  // The rows say what is in it.
  await expect(summary).toHaveText(/^Total4,400 THB4,400 Thai bahtAccounts minus debts\.$/);
  await expect(rows).toHaveText([/^Loan profit not yet settled1,000 THB/, /^Owed by the loan business2,500 THB/]);
  await expect(rows.locator('.logo img[src="/icons/loan.png"]')).toHaveCount(2);
  await expect(heading).toBeVisible();
  // Only that is missing: the profit stays in the total.
  now.own = {status: 'ok', unsettled: 100_000, owed: {status: 'missing'}};
  await refresh(page);
  await expect(summary).toContainText('1,900 THB');
  await expect(summary).toContainText(MISSING);
  await expect(rows).toHaveText([/^Loan profit not yet settled1,000 THB/, `${MISSING}Try Again`]);
  await expect(again(page)).toHaveAccessibleDescription(MISSING);
  await page.getByRole('link', {name: 'Back'}).click();
  await expect(card(page)).toContainText('1,900 THB');
  await expect(card(page).locator('h2 .old')).toHaveText(' · Incomplete');
  await enter(page);
  // Both, and still one button.
  now.own = {status: 'missing', owed: {status: 'missing'}};
  await refresh(page);
  await expect(rows).toHaveText([NO_PROFIT, `${MISSING}Try Again`]);
  await expect(again(page)).toHaveCount(1);
  await expect(heading).toBeVisible();
  await expect(again(page)).toHaveAccessibleDescription(`${NO_PROFIT} ${MISSING}`);
  // Without any answer the app still knows that something belongs here.
  now.own = 'fails';
  await refresh(page);
  await expect.poll(() => asked.length).toBe(4);
  await expect(rows).toHaveText([NO_PROFIT, `${MISSING}Try Again`]);
  now.own = {status: 'missing', owed: {status: 'ok', amount: 300_000}};
  await again(page).click();
  await expect(spoken).toHaveText('Includes 3,000 Thai baht owed by the loan business.');
  await expect(rows).toHaveText([`${NO_PROFIT}Try Again`, /^Owed by the loan business3,000 THB/]);
  await expect(title(page)).toBeFocused();
  now.own = {status: 'ok', unsettled: 100_000, owed: {status: 'ok', amount: 300_000}};
  await again(page).click();
  await expect(spoken).toHaveText('Includes 1,000 Thai baht loan profit not yet settled.');
  await expect(summary).toContainText('4,900 THB');
  await expect(again(page)).toHaveCount(0);
  // Paid back, it is not mentioned any more. An odd figure is none.
  for (const [owed, count] of [[{status: 'ok', amount: -5}, 1], [{status: 'none'}, 0]] as const) {
    now.own = {status: 'ok', unsettled: 100_000, owed};
    await refresh(page);
    await expect(summary).toContainText('1,900 THB');
    await expect(again(page)).toHaveCount(count);
  }
  await expect(main(page)).not.toContainText(/owed by/i);
  await page.goto('/#overview');
  await expect(card(page)).not.toContainText('Incomplete');
});

for (const status of ['none', 'off'] as const) test(`without loan profit nothing is said about it (${status})`, {tag: '@desktop-iphone'}, async ({page, person}) => {
  await simple(person);
  await loans(page, {status});
  await open(page, person, 'overview');
  await expect(card(page)).toContainText('900 THB');
  await expect(card(page)).not.toContainText(/loan|incomplete/i);
  await enter(page);
  await expect(main(page).locator('.summary')).toContainText('900 THB');
  // 1,000 and −100 are 900: nothing to explain.
  await expect(main(page)).not.toContainText(/loan|rounded/i);
});

test('the API of this app is asked, and without a loan app it says that there is nothing', {tag: '@desktop'}, async ({page, person}) => {
  await simple(person);
  const answer = page.waitForResponse(/\/api\/loan-profit$/);
  await open(page, person, 'overview');
  expect(await (await answer).json()).toEqual({status: 'off', owed: {status: 'none'}});
  await expect(card(page)).not.toContainText(/loan|incomplete/i);
});

test('offline the figure stays with its day, nothing is asked, and it is nowhere on the device', {tag: '@desktop-iphone'}, async ({page, context, person}) => {
  await simple(person);
  const {asked} = await loans(page, {status: 'ok', unsettled: 7_654_300}), said: string[] = [];
  page.on('console', message => said.push(message.text()));
  await open(page, person, 'overview');
  await expect(card(page)).toContainText('77,443 THB');
  const before = asked.length;
  await context.setOffline(true);
  await expect(page.locator('.offline-pill')).toBeVisible();
  await expect(card(page)).toContainText('77,443 THB');
  await expect(main(page)).toContainText(/Figures from/);
  await enter(page);
  await expect(main(page)).toContainText(/Figures from/);
  await expect(main(page).locator('.row').last()).toContainText('76,543 THB');
  expect(asked).toHaveLength(before);
  const everything = await page.evaluate(async () => {
    const found: unknown[] = [Object.entries(localStorage), Object.entries(sessionStorage), location.href];
    for (const {name} of await indexedDB.databases()) if (name) found.push(await new Promise((resolve, reject) => {
      const asking = indexedDB.open(name);
      asking.onerror = () => reject(asking.error);
      asking.onsuccess = () => {
        const base = asking.result, stores = [...base.objectStoreNames];
        if (!stores.length) {base.close(); resolve([]); return}
        const reading = base.transaction(stores), all = stores.map(store => reading.objectStore(store).getAll());
        reading.oncomplete = () => {base.close(); resolve(all.map(({result}) => result))};
      };
    }));
    return JSON.stringify(found);
  });
  expect(everything).not.toMatch(/7654300|76,?543|unsettled/);
  expect(said.join('\n')).not.toMatch(/7654300|76,?543|unsettled/);
  await context.setOffline(false);
  await expect.poll(() => asked.length).toBeGreaterThan(before);
});

test('an answer that was on its way when the connection went does not say that it is back', {tag: '@desktop-iphone'}, async ({page, context, person}) => {
  await simple(person);
  await loans(page, {status: 'ok', unsettled: 1_000_000});
  await open(page, person, 'overview');
  await expect(card(page)).toContainText('10,900 THB');
  const slow = Promise.withResolvers<void>(), asked = Promise.withResolvers<void>(), sent = Promise.withResolvers<void>();
  await page.route('**/api/accounts', async route => {const response = await route.fetch(); asked.resolve(); await slow.promise; await route.fulfill({response}); sent.resolve()});
  await refresh(page);
  await asked.promise;
  await context.setOffline(true);
  await expect(page.locator('.offline-pill')).toBeVisible();
  slow.resolve();
  await sent.promise;
  await page.waitForTimeout(500);
  await expect(page.locator('.offline-pill')).toBeVisible();
  await context.setOffline(false);
  await expect(page.locator('.offline-pill')).toHaveCount(0);
});

test('in the view it is the loan profit of the other person, and one’s own afterwards', {tag: '@desktop-iphone'}, async ({page}) => {
  const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'});
  await simple(alex);
  await simple(sam);
  const {now, asked} = await loans(page, {status: 'ok', unsettled: 1_000_000}, 'waits');
  await open(page, alex, 'overview', [sam]);
  await expect(card(page)).toContainText('10,900 THB');
  await openWallet(page, sam);
  // It is said there as in one's own app.
  await expect(card(page).locator('h2')).toHaveText('Net Worth · Loading');
  now.theirs = {status: 'ok', unsettled: 2_000_000};
  await refresh(page);
  await expect(card(page)).toContainText('20,900 THB');
  await expect(card(page).locator('h2')).toHaveText('Net Worth');
  await expect(way(page)).toHaveAttribute('href', '#view/net-worth');
  expect(asked.at(-1)).toBe(sam.userId);
  // That it cannot be had is no reason to leave the view.
  now.theirs = 'fails';
  await refresh(page);
  await expect(card(page)).toContainText('Incomplete');
  await expect(card(page)).not.toContainText('10,900');
  await enter(page);
  await expect(page).toHaveURL(/#view\/net-worth$/);
  await expect(main(page).locator('.row').last()).toContainText('Loan profit unavailable. Not included.');
  await page.locator('.view-exit').click();
  await goTo(page, 'Overview');
  await expect(card(page)).toContainText('10,900 THB');
});

test('what has no rate is not counted, says so, and gets one from here; archived accounts count while they hold something', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const code = await addCurrency();
  const {full, empty} = await seed(person, async at => {await at.account('Bank', {opening: 100_000}); await at.account('Purse', {type: 'cash', currency: code, opening: 1_000}); return {full: await at.account('Old full', {opening: 5_000}), empty: await at.account('Old empty')}});
  // Archived on another device, with money in one of them.
  await page.route('**/api/accounts', async route => {
    const response = await route.fetch(), body = await response.json();
    for (const account of body.accounts ?? []) if ([full, empty].includes(account.accountId)) account.archivedAt = '2026-12-01T00:00:00.000Z';
    await route.fulfill({response, json: body});
  });
  await loans(page, {status: 'none'});
  await open(page, person, 'net-worth', [], [code]);
  await expect(main(page).locator('.summary')).toContainText('1,050 THB');
  await expect(main(page).locator('.summary')).toContainText('Not included: Purse');
  await expect(row(page, 'Purse')).toContainText('No rate. Not included.');
  await expect(row(page, 'Purse').locator('.row-value')).toHaveText(new RegExp(`^1,000 ${code}`));
  await expect(row(page, 'Old full')).toContainText('Archived');
  await expect(row(page, 'Old full')).toContainText('50 THB');
  await expect(row(page, 'Old empty')).toHaveCount(0);
  await row(page, 'Purse').getByRole('button', {name: `Add ${code} Rate`}).click();
  await sheet(page).getByLabel(`Amount in ${code}`).fill('100');
  await sheet(page).getByLabel('Equals in Baht').fill('25');
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  await expect(row(page, 'Purse')).toContainText('250 THB');
  await expect(main(page).locator('.summary')).toContainText('1,300 THB');
  await expect(row(page, 'Purse')).not.toContainText('No rate');
});

test('the default account comes first on the card: a foreign one with its value, and without a choice the net worth is the large one', async ({page, person}) => {
  const code = await addCurrency();
  const {bank, purse} = await seed(person, async at => {const bank = await at.account('Bank', {opening: 100_000}), purse = await at.account('Purse', {type: 'cash', currency: code, opening: 45_300}); await at.rate(code, `${month()}-01`, 1_000, 23_500); return {bank, purse}});
  await open(page, person, 'overview', [], [code]);
  await expect(card(page)).toContainText('11,646 THB');
  const size = (figure: ReturnType<Page['locator']>) => figure.evaluate(one => getComputedStyle(one).fontSize), figures = card(page).locator('.main'), line = card(page);
  await expect(card(page).locator('h2')).toHaveText(['Net Worth']);
  await expect(figures).toHaveCount(1);
  const large = await size(figures);
  await seed(person, at => at.prefer(purse));
  await page.reload();
  await expect(line).toContainText('Default Account · Purse');
  await expect(line).toContainText(`45,300 ${code}`);
  await expect(line).not.toContainText('About');
  await expect(figures).toHaveText([new RegExp(`^45,300 ${code}`), /^11,646 THB/]);
  expect(await size(figures.first())).toBe(large);
  await seed(person, at => at.prefer(bank));
  await page.reload();
  await expect(line).toContainText('Default Account · Bank');
  await expect(line).not.toContainText('About');
});

test('the default account is green with money in it, red below zero, and neither at zero; a debt also says so', async ({page, person}) => {
  const {full, minus, empty, debt} = await seed(person, async at => ({full: await at.account('Full', {opening: 100}), minus: await at.account('Minus', {opening: -200_000}), empty: await at.account('Empty'), debt: await at.account('Card', {type: 'card', opening: -300_000})}));
  await open(page, person, 'overview');
  for (const [account, text, color] of [[full, /^1 THB/, GREEN], [minus, /^−2,000 THB/, RED], [empty, /^0 THB/, BLACK], [debt, /^3,000 THB.*Owed$/, RED]] as const) {
    await seed(person, at => at.prefer(account));
    await page.reload();
    await expect(card(page).locator('.main').first()).toHaveText(text);
    await expect(card(page).locator('.main').first()).toHaveCSS('color', color);
    await expect(card(page).locator('.main').last()).toHaveCSS('color', BLACK);
  }
});

for (const language of ['en', 'th'] as const) test(`the card and the page fit at any text size, also in a wide font (${language})`, async ({page}) => {
  test.setTimeout(120_000);
  const person = await addPerson(language), code = await addCurrency(), missing = await addCurrency();
  await seed(person, async at => {
    await at.account('Household savings account', {opening: 999_999_999_950}); await at.account('Card of the household', {type: 'card', opening: -999_999_999_950});
    const purse = await at.account('Household travel account', {type: 'cash', currency: code, opening: 999_999_999}); await at.account('Coins from everywhere', {type: 'cash', currency: missing, opening: 999_999_999});
    await at.rate(code, `${month(-1)}-01`, 1_000, 23_500); await at.prefer(purse);
  });
  const {now} = await loans(page, {status: 'ok', unsettled: -99_999_999_999_950, owed: {status: 'ok', amount: 99_999_999_999_950}});
  await open(page, person, 'overview', [], [code, missing]);
  const fits = async (where: string) => {
    await page.evaluate(() => {document.documentElement.style.fontFamily = '"DejaVu Sans"'});
    for (const [width, size] of [[320, ''], [320, '212.5%'], [375, '212.5%'], [440, '150%'], [820, ''], [820, '212.5%'], [1180, '212.5%'], [1280, '']] as const) {
      await page.setViewportSize({width, height: 750});
      await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
      await drawn(page);
      const at = `${where}, ${width} px, text ${size || '100%'}`;
      expect(await brokenAmounts(page, [code, missing]), at).toEqual({found: true, broken: []});
      expect(await misfits(page), at).toEqual({wide: false, cut: []});
      expect(await page.evaluate(() => [...document.querySelectorAll('main button')].filter(node => node.checkVisibility() && node.getBoundingClientRect().height < 43.9).map(node => node.textContent)), at).toEqual([]);
    }
  };
  await expect(card(page).locator('.main')).toHaveCount(2);
  await fits('card');
  await page.goto('/#net-worth');
  await expect(main(page).locator('.row').last()).toContainText('1,000,000,000,000');
  await fits('page');
  now.own = 'fails';
  await refresh(page);
  await expect(main(page).locator('.row').last().getByRole('button')).toBeVisible();
  await fits('page without loan profit');
  await page.goto('/#overview');
  await expect(card(page).locator('h2 .old')).toHaveText(language === 'en' ? ' · Incomplete' : ' · ยังไม่ครบ');
  await fits('card without loan profit');
});
