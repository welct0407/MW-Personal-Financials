import type {Page} from '@playwright/test';
import {add, begin, brokenAmounts, contrast, done, goTo, misfits, open, openWallet, remove, row, sheet, tap, title} from './ledger.ts';
import {addPerson, expect, test} from './people.ts';
import {month, seed} from './seed.ts';
import {pill, today, wire} from './wire.ts';

// The service worker would hide the requests from page.route.
test.use({serviceWorkers: 'block'});
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

const field = (page: Page) => page.getByRole('searchbox', {name: 'Search', exact: true}), clear = (page: Page) => page.getByRole('button', {name: 'Clear Search', exact: true});
const rows = (page: Page) => page.getByRole('main').locator('.day li'), spoken = (page: Page) => page.locator('main .visually-hidden[role=status]').filter({hasText: /result/i}), PATH = '**/api/transactions/search*';
/** What was asked for, and every address that the page used. */
function asked(page: Page) {
  const all: {search: string; amount?: string; before?: string; limit?: string; show?: string; accountId?: string; from?: string}[] = [], addresses: string[] = [];
  page.on('request', request => {addresses.push(request.url()); if (request.url().includes('/api/transactions/search') && request.method() === 'POST') all.push(request.postDataJSON())});
  page.on('framenavigated', frame => addresses.push(frame.url()));
  return {all, addresses};
}

test('what is typed finds entries by merchant, note and amount, and the list stays until there is an answer', async ({page, person, isMobile}) => {
  test.slow();
  await seed(person, async at => {
    const bank = await at.account('Bank', {opening: 9_000_000}), cash = await at.account('Cash'), on = (days: number) => today(-days);
    await at.spend(bank, 189_000, on(1), {merchant: 'Green Garden'}); await at.spend(cash, 1_800, on(2), {merchant: 'Garden 100%_off'}); await at.spend(bank, 6_550, on(3), {merchant: '7-Eleven', note: 'Quiet lunch'}); await at.spend(bank, 700, on(400), {merchant: 'Garden'}); await at.spend(bank, 4_400, on(0), {merchant: 'Garden today'});
  });
  await open(page, person, 'transactions');
  const {all, addresses} = asked(page), main = page.getByRole('main');
  await expect(rows(page)).toHaveCount(6);
  expect(all).toEqual([]);
  // The field is above the other two ways to narrow the list, and large enough that an iPhone does not zoom in.
  expect(await main.evaluate(node => (node.querySelector('.search') as Element).compareDocumentPosition(node.querySelector('#dates') as Element) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
  expect(await field(page).evaluate(node => Number.parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(16);
  await expect(field(page)).toHaveAttribute('placeholder', 'Merchant, note or amount');
  await expect(field(page)).toHaveAttribute('enterkeyhint', 'search');
  await expect(clear(page)).toHaveCount(0);

  // One question for all that is typed without a pause. Until its answer the list stays as it is.
  const slow = Promise.withResolvers<void>();
  await page.route(PATH, async route => {await slow.promise; await route.fallback()});
  await field(page).pressSequentially('  GREEN   garden', {delay: 20});
  await expect.poll(() => all.length).toBe(1);
  await expect(main.locator('[aria-busy=true]')).toHaveCount(1);
  await expect(main.locator('.stale')).toHaveCSS('opacity', '0.4');
  await expect(rows(page)).toHaveCount(6);
  await expect(spoken(page)).toHaveCount(0);
  slow.resolve();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText('Green Garden');
  await expect(spoken(page)).toHaveText('1 result');
  await expect(main.locator('.stale')).toHaveCount(0);
  expect(all).toEqual([{limit: '50', search: 'GREEN garden'}]);
  // A keyboard on the screen goes with its Search key; on a computer the person types on. Nothing is asked again.
  await expect(field(page)).toBeFocused();
  await page.keyboard.press('Enter');
  if (isMobile) await expect(field(page)).not.toBeFocused(); else await expect(field(page)).toBeFocused();
  // Signs with a meaning elsewhere have none here. A number is one as the amounts are shown, also in a merchant.
  for (const [text, found, amount] of [['100%', 1], ['n_off', 0], ['quiet', 1], ['7', 2, '7'], ['18', 1, '18'], ['1,890', 1, '1890'], ['฿', 0], ['-65.50', 1, '65.50'], ['65.5', 1, '65.5'], ['65', 0, '65'], ['๖๖', 1, '66'], ['DINING', 5], ['garden', 4]] as [string, number, string?][]) {
    await field(page).fill(text);
    await expect.poll(() => all.at(-1)?.search, text).toBe(text);
    expect(all.at(-1)?.amount, text).toBe(amount);
    await expect(spoken(page), text).toHaveText(found === 0 ? 'No Results' : found === 1 ? '1 result' : `${found} results`);
    await expect(rows(page), text).toHaveCount(found);
    if (!found) await expect(main.locator('.empty-state')).toHaveText('No Results');
  }
  // Together with an account, with dates and with what was deleted.
  await page.getByLabel('Show').selectOption({label: 'Bank'});
  await expect(rows(page)).toHaveCount(3);
  await page.getByLabel('Show').selectOption('All Accounts');
  await page.getByRole('button', {name: /^Dates/}).click();
  await tap(sheet(page).locator(`[data-day="${today()}"]`));
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  await expect.poll(() => all.at(-1)?.from).toBe(today());
  await expect(field(page)).toHaveValue('garden');
  await expect(rows(page)).toHaveText([/Garden today/]);
  // It is kept while the person is elsewhere in the app, and goes with its own button only.
  await goTo(page, 'Overview');
  await goTo(page, 'Transactions');
  await expect(field(page)).toHaveValue('garden');
  await expect(rows(page)).toHaveText([/Garden today/]);
  await page.getByRole('button', {name: /^Dates/}).click();
  await tap(sheet(page).getByRole('button', {name: 'All Dates'}));
  await done(page);
  await expect(rows(page)).toHaveCount(4);
  // The answer to what stood there before comes too late.
  await field(page).fill('eleven');
  await expect(rows(page)).toHaveText([/7-Eleven/]);
  const late = Promise.withResolvers<void>();
  await page.route(PATH, async route => {await late.promise; await route.fallback()});
  await field(page).fill('garden');
  await expect.poll(() => all.at(-1)?.search).toBe('garden');
  // With its button or with Escape, which not every browser does by itself.
  await clear(page).click();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue('');
  await field(page).fill('garden');
  await page.keyboard.press('Escape');
  await expect(field(page)).toHaveValue('');
  await expect(field(page)).toBeFocused();
  await expect(rows(page).filter({hasText: 'Opening Balance'}).or(rows(page).filter({hasText: '7-Eleven'}))).not.toHaveCount(0);
  await expect(spoken(page)).toHaveCount(0);
  late.resolve();
  await page.waitForTimeout(300);
  await expect(rows(page).filter({hasText: '7-Eleven'})).toHaveCount(1);
  // Nothing of it is in an address, or stays on the device.
  const kept = JSON.stringify([addresses, await page.evaluate(() => [{...localStorage}, {...sessionStorage}, history.state, document.title])]);
  expect(kept).not.toMatch(/garden|eleven|quiet|1890|65\.5|%25_off/i);
});

test('what was changed is asked for again, however much of the list is there, and a page that fails is tried again', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await seed(person, async at => {const bank = await at.account('Bank'); for (let turn = 0; turn < 70; turn++) await at.spend(bank, 1_000 + turn * 100, today(-turn), {note: 'Shop'}); await at.spend(bank, 12_300, today(), {note: 'Else'})});
  await open(page, person, 'transactions');
  const {all} = asked(page), more = page.getByRole('button', {name: 'Show More'});
  await field(page).fill('shop');
  await expect(rows(page)).toHaveCount(50);
  await expect(spoken(page)).toHaveText('More than 50 results');
  await page.route(PATH, route => route.abort('connectionreset'), {times: 1});
  await more.click();
  await page.getByRole('button', {name: 'Try Again'}).click();
  await expect(rows(page)).toHaveCount(70);
  await expect(more).toHaveCount(0);
  await expect(spoken(page)).toHaveText('70 results');
  // One on the second page is called something else now, one is deleted, and a new one is found.
  // The list of the same search is not one of before while it is asked for again.
  await page.evaluate(() => {new MutationObserver(() => {if (document.querySelector('.stale')) document.documentElement.dataset.dimmed = ''}).observe(document.body, {subtree: true, attributes: true, childList: true})});
  await row(page, '−79 THB').getByRole('button').click();
  await sheet(page).getByLabel('Note').fill('Closed');
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  await expect(rows(page)).toHaveCount(69);
  await expect(row(page, '−79 THB')).toHaveCount(0);
  await expect(page.locator('html[data-dimmed]')).toHaveCount(0);
  await row(page, '−10 THB').getByRole('button').click();
  await remove(page, 'expense');
  await done(page);
  await expect(rows(page)).toHaveCount(68);
  await begin(page);
  await page.keyboard.type('3');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await sheet(page).getByLabel('Note').fill('New shop');
  await tap(sheet(page).locator('[type=submit]'));
  await done(page);
  await expect(row(page, '−3 THB')).toBeVisible();
  await expect(rows(page)).toHaveCount(69);
  await expect(row(page, '−123 THB')).toHaveCount(0);
  expect(new Set(all.map(({search}) => search))).toEqual(new Set(['shop']));
  // A search that fails leaves nothing of the last one.
  await page.route(PATH, route => route.abort('connectionreset'));
  await field(page).fill('closed');
  await expect(page.getByRole('alert')).toContainText('Unable to load');
  await expect(rows(page)).toHaveCount(0);
  await expect(page.locator('main .empty-state')).toHaveCount(0);
  await page.unroute(PATH);
  await page.getByRole('button', {name: 'Try Again'}).click();
  await expect(rows(page)).toHaveText([/−79 THB/]);
});

test('the entries of the other person are searched on their side, in both modes, and nothing else', {tag: '@desktop-iphone'}, async ({page}) => {
  const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'}), sent: string[] = [];
  await seed(alex, async at => {await at.spend(await at.account('Own', {opening: 100_000}), 5_000, today(), {merchant: 'Noodles own'})});
  await seed(sam, async at => {await at.spend(await at.account('Purse', {opening: 100_000}), 6_000, today(), {merchant: 'Noodles theirs'})});
  await open(page, alex, 'transactions', [sam]);
  page.on('request', request => {if (request.method() === 'POST') sent.push(`${new URL(request.url()).pathname}${new URL(request.url()).search}`)});
  await field(page).fill('noodles');
  await expect(rows(page)).toHaveText([/Noodles own/]);
  for (const control of [false, true]) {
    await openWallet(page, sam, control);
    await goTo(page, 'Transactions');
    await expect(field(page)).toHaveValue('');
    await expect(rows(page).filter({hasText: 'Noodles'})).toHaveText([/Noodles theirs/]);
    await field(page).fill('noodles');
    await expect(spoken(page)).toHaveText('1 result');
    await expect(rows(page)).toHaveText([/Noodles theirs/]);
    await page.locator('.view-exit, .strip-exit').click();
    await expect(page.locator('.view-strip')).toHaveCount(0);
  }
  expect([...new Set(sent)]).toEqual(['/api/transactions/search', `/api/transactions/search?as=${sam.userId}`]);
  // The right to look goes with the next question.
  await openWallet(page, sam);
  await goTo(page, 'Transactions');
  await expect(rows(page).filter({hasText: 'Noodles'})).toHaveCount(1);
  await page.route(PATH, route => route.fulfill({status: 404, json: {code: 'not_found', requestId: 'x'}, headers: {'access-control-allow-origin': '*'}}));
  await field(page).fill('noodles');
  await expect(page.locator('.view-strip')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('Noodles theirs');
});

test('without a connection the search waits, and goes on by itself', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await seed(person, async at => {const bank = await at.account('Bank'); await at.spend(bank, 5_000, today(), {merchant: 'Tea'}); await at.spend(bank, 6_000, today(), {merchant: 'Coffee'})});
  await open(page, person, 'transactions');
  const line = await wire(page);
  await expect(rows(page)).toHaveCount(2);
  await line.lose();
  await expect(pill(page)).toBeVisible();
  await field(page).fill('tea');
  await expect(page.getByText('This appears when you are online.')).toHaveCount(1);
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText('No Results')).toHaveCount(0);
  await line.back();
  await expect(rows(page)).toHaveText([/Tea/]);
  await expect(field(page)).toHaveValue('tea');
});

for (const [language, scheme] of [['en', 'light'], ['th', 'dark']] as const) test(`the search and what it finds fit, and can be read (${language}, ${scheme})`, async ({page}) => {
  const person = await addPerson(language), search = page.getByRole('searchbox'), main = page.getByRole('main');
  await seed(person, async at => {const bank = await at.account('Household savings account'); await at.spend(bank, 999_999_999_999, `${month()}-01`, {merchant: 'A shop with a long name, on the corner of the road'})});
  await page.emulateMedia({colorScheme: scheme});
  await open(page, person, 'transactions');
  await expect(title(page)).toHaveText(language === 'en' ? 'Transactions' : 'รายการ');
  const fits = async (where: string) => {
    for (const [width, size] of [[320, ''], [320, '212.5%'], [440, '212.5%'], [820, ''], [1180, '212.5%']] as const) {
      await page.setViewportSize({width, height: 750});
      await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
      const at = `${where}, ${width} px, text ${size || '100%'}`, box = await page.locator('.search').boundingBox();
      expect(await misfits(page), at).toEqual({wide: false, cut: []});
      expect((await brokenAmounts(page)).broken, at).toEqual([]);
      expect(box?.height, at).toBeGreaterThanOrEqual(44);
    }
  };
  for (const [text, count] of [['shop', 1], ['nowhere at all, with sixty letters in it, which is the most.', 0]] as const) {
    await search.fill(text);
    await expect(rows(page)).toHaveCount(count);
    const button = await main.locator('.search button').boundingBox();
    expect(Math.min(button?.width ?? 0, button?.height ?? 0)).toBeGreaterThanOrEqual(43.5);
    await fits(count ? 'found' : 'nothing found');
  }
  await search.fill(`${'a'.repeat(70)}`);
  expect((await search.inputValue()).length).toBeLessThanOrEqual(60);
  expect(await contrast(page.locator('.search input'), '.search')).toBeGreaterThan(4.5);
  await expect(add(page)).toHaveCount(language === 'en' ? 1 : 0);
  await expect(page.locator('dialog')).toHaveCount(0);
});
