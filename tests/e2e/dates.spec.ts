import type {Locator, Page} from '@playwright/test';
import {add, begin, brokenAmounts, contrast, done, goTo, misfits, open, openWallet, press, remove, row, sheet, status, tap, title} from './ledger.ts';
import {addPerson, expect, type Person, test} from './people.ts';
import {month, monthName, seed} from './seed.ts';
import {group, today, waits, wire} from './wire.ts';

test.use({serviceWorkers: 'block'});
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

/** The last month, whose days are all over. */
const LAST = month(-1), on = (day: number) => `${LAST}-${String(day).padStart(2, '0')}`;
const dates = (page: Page) => page.getByRole('main').getByRole('button', {name: /^Dates/}), calendar = (page: Page) => sheet(page).getByRole('grid');
/** What a screen reader says for a day. Browsers do not agree on a comma after the weekday. */
const called = (day: string, word: string) => new RegExp(`^${new Intl.DateTimeFormat('en-GB', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}).format(new Date(`${day}T00:00:00Z`)).replace(/,? /, ',? ')}, ${word}$`);
const at = (page: Page, day: string) => sheet(page).locator(`[data-day="${day}"]`), marked = (page: Page) => calendar(page).locator('button[class]').evaluateAll(all => all.map(one => `${one.textContent} ${one.className}`).join(', '));
/** The large amounts in the list, from its top. */
const amounts = (page: Page) => page.getByRole('main').locator('.group:not(.waiting) .row-value > span:first-child > [aria-hidden]').allTextContents();
const GREEN = 'rgb(20, 108, 46)', RED = 'rgb(179, 38, 30)', BLACK = 'rgb(28, 28, 30)';
const colour = (page: Page, name: string) => row(page, name).first().locator('.row-value > span').first().evaluate(node => getComputedStyle(node).color);

test('money that came in is green, money that went out red, and everything else as text is, in every list', async ({page, person}) => {
  await seed(person, async at => {
    const bank = await at.account('Bank', {opening: 100_000}); await at.account('Cash');
    await at.spend(bank, 12_300, `${month()}-01`, {merchant: 'Shop'}); await at.refund(bank, 4_500, {day: `${month()}-01`}); await at.work(bank, 70_000, on(3), {category: await at.category(`Work one ${person.userId.slice(0, 8)}`, {work: true}), paid: [70_000, 70_000]});
  });
  await open(page, person, 'transactions');
  await begin(page);
  // More than the refund, so that the day is red on the first of a month, too, when both are on it.
  await page.keyboard.type('60');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await press(page, 'Save 60 THB');
  await done(page);
  const colours = async (names: string[]) => Promise.all(names.map(name => colour(page, name)));
  await expect(row(page, '−123 THB')).toBeVisible();
  expect(await colours(['−123 THB', '−60 THB', '+45 THB', '+700 THB', '+1,000 THB'])).toEqual([RED, RED, GREEN, GREEN, BLACK]);
  // In an account and behind the figure of a category they look the same.
  await page.goto('/#accounts');
  await row(page, 'Bank').getByRole('link').click();
  await expect(row(page, '−123 THB')).toBeVisible();
  expect(await colours(['−123 THB', '+45 THB', '+1,000 THB'])).toEqual([RED, GREEN, BLACK]);
  await page.goto('/#overview');
  await row(page, 'Food & dining').getByRole('link').click();
  await expect(row(page, '−123 THB')).toBeVisible();
  expect(await colours(['−123 THB', '+45 THB'])).toEqual([RED, GREEN]);
  // What was deleted did not move anything.
  await row(page, '−123 THB').getByRole('button').click();
  await remove(page, 'expense');
  await done(page);
  await goTo(page, 'Transactions');
  await page.getByLabel('Show').selectOption('Deleted');
  await expect(row(page, '−123 THB')).toBeVisible();
  expect(await colours(['−123 THB'])).toEqual([BLACK]);
  // Both colours can be read on the ground they stand on, in the light, the dark and with more contrast.
  await page.getByLabel('Show').selectOption('All Accounts');
  await expect(row(page, '−60 THB')).toBeVisible();
  for (const colorScheme of ['light', 'dark'] as const) for (const contrastWanted of ['no-preference', 'more'] as const) {
    await page.emulateMedia({colorScheme, contrast: contrastWanted});
    for (const kind of ['in', 'out']) for (const [where, ground] of [['.rows', '.rows'], ['.day-line', `.money-${kind}`]] as const) expect(await contrast(page.locator(`${where} .money-${kind}`).first(), ground), `${where}, ${kind}, ${colorScheme}, ${contrastWanted}`).toBeGreaterThan(4.5);
  }
});

test('the list is by day and then by when it was entered, also just after something was added, moved, deleted or sent', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await seed(person, async at => {const bank = await at.account('Bank'); for (const [amount, day] of [[100, 5], [200, 20], [300, 5], [400, 1]]) await at.spend(bank, amount * 100, on(day))});
  await open(page, person, 'transactions');
  const order = (...names: number[]) => expect.poll(() => amounts(page)).toEqual(names.map(name => `−${name} THB`));
  await order(200, 300, 100, 400);
  const enter = async (amount: string, day: string) => {
    await begin(page);
    await page.keyboard.type(amount);
    await tap(sheet(page).getByRole('radio', {name: 'Food'}));
    await sheet(page).getByLabel('Date', {exact: true}).fill(day);
    await press(page, `Save ${amount} THB`);
    await done(page);
  };
  await enter('500', on(5));
  await order(200, 500, 300, 100, 400);
  // Moved to another day, it stands there by when it was first entered, and stays where it is when something else is changed.
  await row(page, '−100 THB').getByRole('button').click();
  await sheet(page).getByLabel('Date', {exact: true}).fill(on(20));
  await press(page, 'Save 100 THB');
  await done(page);
  await order(200, 100, 500, 300, 400);
  await row(page, '−300 THB').getByRole('button').click();
  await remove(page, 'expense');
  await done(page);
  await order(200, 100, 500, 400);
  await page.getByRole('button', {name: 'Undo'}).click();
  await order(200, 100, 500, 300, 400);
  // What waits is by day, too, whenever it was typed.
  const line = await wire(page);
  await line.lose();
  for (const [amount, day] of [['600', on(10)], ['700', on(25)], ['800', on(10)]]) await enter(amount, day);
  await expect.poll(() => group(page).locator('.row-value > span > [aria-hidden]').allTextContents()).toEqual(['−700 THB', '−800 THB', '−600 THB']);
  await line.back();
  await expect(group(page)).toHaveCount(0);
  await order(700, 200, 100, 800, 600, 500, 300, 400);
  await page.reload();
  await order(700, 200, 100, 800, 600, 500, 300, 400);
});

/** Two accounts, with something on the 2nd, 5th, 10th and 20th of the last month and on the first of this one. */
const spread = (person: Person) => seed(person, async at => {
  const bank = await at.account('Bank'), cash = await at.account('Cash');
  for (const day of [2, 5, 10, 20]) await at.spend(bank, day * 10_000, on(day));
  await at.spend(cash, 77_700, on(5));
  await at.spend(bank, 99_900, `${month()}-01`);
});
test('a period is chosen with two taps, works with Show, stays while the app is open, and is cleared', async ({page, person}) => {
  await spread(person);
  await open(page, person, 'transactions');
  await expect(dates(page)).toHaveText('DatesAll Dates');
  const look = (what: Locator) => what.evaluate(node => {const {color, fontWeight} = getComputedStyle(node); return `${color} ${fontWeight}`}), value = dates(page).locator('.row-value'), show = page.getByLabel('Show'), plain = `${BLACK} 400`, narrowed = 'rgb(79, 70, 229) 600';
  expect([await look(value), await look(show)]).toEqual([plain, plain]);
  await expect.poll(() => amounts(page)).toHaveLength(6);
  await dates(page).click();
  await expect(sheet(page).getByRole('heading', {name: 'Dates'})).toBeFocused();
  await expect(sheet(page).getByRole('button', {name: 'Done'})).toBeDisabled();
  await expect(sheet(page).locator('.fact')).toHaveText(['FromAny', 'ToAny']);
  await expect(sheet(page).getByRole('button', {name: 'All Dates'})).toHaveCount(0);
  // No day is after today, and none of the next month is there.
  await expect(sheet(page).locator('button[aria-current=date]')).toHaveAttribute('data-day', today());
  await expect(sheet(page).getByRole('button', {name: 'Next Month'})).toHaveAttribute('aria-disabled', 'true');
  expect(await calendar(page).locator('button:enabled').last().getAttribute('data-day') as string <= today(1)).toBe(true);
  await sheet(page).getByRole('button', {name: 'Previous Month'}).click();
  await expect(calendar(page)).toHaveAccessibleName(monthName(LAST));
  await tap(at(page, on(10)));
  expect(await marked(page)).toBe('10 only');
  await expect(at(page, on(10))).toHaveAccessibleName(called(on(10), 'start and end'));
  // The last day can still be another one, so it is as pale as when there was none. It can be the only day as well.
  const tones = () => sheet(page).locator('.fact .row-value').evaluateAll(all => all.map(node => getComputedStyle(node).color)), [pale] = await sheet(page).locator('.fact .row-value').last().evaluateAll(all => all.map(node => getComputedStyle(node).color));
  expect(await tones()).toEqual([BLACK, pale]);
  expect(pale).not.toBe(BLACK);
  await expect(sheet(page).getByRole('button', {name: 'Done'})).toBeEnabled();
  // One before it is the new first day.
  await tap(at(page, on(5)));
  await tap(at(page, on(8)));
  expect(await marked(page)).toBe('5 start, 6 inside, 7 inside, 8 end');
  expect(await tones()).toEqual([BLACK, BLACK]);
  for (const [day, word] of [[5, 'start'], [7, 'in range'], [8, 'end']] as const) await expect(at(page, on(day))).toHaveAccessibleName(called(on(day), word));
  await expect(sheet(page).locator('.fact').first()).toHaveText(/^From5 /);
  await expect(sheet(page).locator('.fact').last()).toHaveText(/^To8 /);
  // Another tap begins again.
  await tap(at(page, on(5)));
  await tap(at(page, on(10)));
  await press(page, 'Done');
  await done(page);
  await expect(dates(page)).toBeFocused();
  await expect(dates(page)).toHaveText(/^Dates5\s?–\s?10 /);
  await expect(dates(page)).toHaveAccessibleName(/^Dates 5 \w+( \d{4})? to 10 \w+( \d{4})?$/);
  await expect.poll(() => amounts(page)).toEqual(['−1,000 THB', '−777 THB', '−500 THB']);
  expect([await look(value), await look(show)]).toEqual([narrowed, plain]);
  await page.getByLabel('Show').selectOption('Bank');
  await expect.poll(() => amounts(page)).toEqual(['−1,000 THB', '−500 THB']);
  expect([await look(value), await look(show)]).toEqual([narrowed, narrowed]);
  // Both stay while another screen is open.
  await goTo(page, 'Overview');
  await expect(title(page)).toHaveText('Overview');
  await goTo(page, 'Transactions');
  await expect(page.getByLabel('Show').locator('option:checked')).toHaveText('Bank');
  await expect(dates(page)).toHaveText(/5\s?–\s?10/);
  await expect.poll(() => amounts(page)).toEqual(['−1,000 THB', '−500 THB']);
  await page.getByLabel('Show').selectOption('Deleted');
  await expect(page.getByRole('heading', {name: 'Nothing to Show'})).toBeVisible();
  // Something new outside of it is not shown, and one that is moved out of it goes.
  await page.getByLabel('Show').selectOption('All Accounts');
  await row(page, '−500 THB').getByRole('button').click();
  await sheet(page).getByLabel('Date', {exact: true}).fill(on(20));
  await press(page, 'Save 500 THB');
  await done(page);
  await expect.poll(() => amounts(page)).toEqual(['−1,000 THB', '−777 THB']);
  // One day alone, and Cancel changes nothing.
  await dates(page).click();
  await expect(calendar(page)).toHaveAccessibleName(monthName(LAST));
  await tap(at(page, on(2)));
  await press(page, 'Cancel');
  await done(page);
  await expect(dates(page)).toHaveText(/5\s?–\s?10/);
  await dates(page).click();
  await tap(at(page, on(2)));
  await press(page, 'Done');
  await done(page);
  await expect.poll(() => amounts(page)).toEqual(['−200 THB']);
  // Nothing in it: that is said, with the way out, and the focus stays near.
  await dates(page).click();
  await tap(at(page, on(3)));
  await press(page, 'Done');
  await done(page);
  await expect(page.getByRole('heading', {name: 'Nothing to Show'})).toBeVisible();
  await page.getByRole('main').getByRole('button', {name: 'All Dates', exact: true}).click();
  await expect(dates(page)).toBeFocused();
  await expect(dates(page)).toHaveText('DatesAll Dates');
  await expect.poll(() => amounts(page)).toHaveLength(6);
  await dates(page).click();
  await tap(at(page, `${month()}-01`));
  await press(page, 'Done');
  await done(page);
  await expect.poll(() => amounts(page)).toEqual(['−999 THB']);
  // The way out is seen without scrolling, in a low window and on a small phone.
  await dates(page).click();
  for (const [width, height] of [[1280, 720], [320, 568]]) {
    await page.setViewportSize({width, height});
    await expect(sheet(page).getByRole('button', {name: 'All Dates'})).toBeInViewport({ratio: .99});
  }
  await press(page, 'All Dates');
  await done(page);
  await expect(dates(page)).toHaveText('DatesAll Dates');
  await expect.poll(() => amounts(page)).toHaveLength(6);
});

test('what was saved and is not in the list shown says so, and the list stays as it is', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const name = `Work one ${person.userId.slice(0, 8)}`;
  await spread(person);
  await seed(person, async at => {await at.category(name, {work: true})});
  await open(page, person, 'transactions');
  const spend = async (amount: string, day?: string) => {
    await add(page).click();
    await page.keyboard.type(amount);
    await tap(sheet(page).getByRole('radio', {name: 'Food'}));
    if (day) await sheet(page).getByLabel('Date', {exact: true}).fill(day);
    await press(page, `Save ${amount} THB`);
    await done(page);
  };
  const says = (text: string) => expect(page.locator('.notice')).toHaveText(text);
  await spend('60');
  await says('Saved 60 THB');
  await dates(page).click();
  await sheet(page).getByRole('button', {name: 'Previous Month'}).click();
  await tap(at(page, on(5)));
  await press(page, 'Done');
  await done(page);
  await spend('61', on(5));
  await says('Saved 61 THB');
  await spend('62');
  await says('Saved 62 THB. Not in the list shown.');
  await expect(dates(page)).toHaveText(/^Dates5 /);
  await expect(row(page, '−62 THB')).toHaveCount(0);
  // Work that is not paid is in no list of transactions. Paid, it counts by the day of the money, not by that of the work.
  const work = async (amount: string, paid = false) => {
    await add(page, 'Work').click();
    await page.keyboard.type(amount);
    await tap(sheet(page).getByRole('radio', {name}));
    await sheet(page).getByLabel('Work Day').fill(on(5));
    if (paid) await tap(sheet(page).getByRole('switch', {name: 'Already Paid'}));
    await press(page, `Save ${amount} THB`);
    await done(page);
  };
  await work('63');
  await says('Saved 63 THB');
  await work('64', true);
  await says('Saved 64 THB');
  await row(page, '+64 THB').getByRole('button').click();
  await sheet(page).getByLabel('Paid On').fill(on(6));
  await press(page, 'Save 64 THB');
  await done(page);
  await says('Saved 64 THB. Not in the list shown.');
  // It is about this list, so it goes with it.
  await dates(page).click();
  await press(page, 'All Dates');
  await done(page);
  await expect(page.locator('.notice')).toHaveCount(0);
  await expect(row(page, '−62 THB')).toBeVisible();
  await page.getByLabel('Show').selectOption('Cash');
  await expect.poll(() => amounts(page)).toEqual(['−777 THB']);
  await row(page, '−777 THB').getByRole('button').click();
  await sheet(page).getByLabel('Account').selectOption('Bank · THB');
  await press(page, 'Save 777 THB');
  await done(page);
  await says('Saved 777 THB. Not in the list shown.');
  await expect(page.getByRole('heading', {name: 'Nothing to Show'})).toBeVisible();
  // On another screen nothing is narrowed down.
  await goTo(page, 'Overview');
  await spend('65');
  await says('Saved 65 THB');
});

test('a calendar has one stop for Tab, and arrows, Home, End, Page Up and Page Down go through it', async ({page, person, browserName}) => {
  test.skip(browserName !== 'chromium', 'Safari leaves buttons out of the Tab order unless the person changes a setting');
  await spread(person);
  await open(page, person, 'transactions');
  await dates(page).press('Enter');
  const focused = () => page.evaluate(() => (document.activeElement as HTMLElement).dataset.day);
  await calendar(page).locator('button[tabindex="0"]').focus();
  expect(await focused()).toBe(today());
  // Nothing after today, and no trap: Tab leaves it.
  await page.keyboard.press('ArrowRight');
  expect(await focused() as string <= today(1)).toBe(true);
  await page.keyboard.press('PageUp');
  await expect(calendar(page)).toHaveAccessibleName(monthName(LAST));
  // A click begins the period on a Wednesday. From there: the week, and a week up.
  const monday = 15 - (new Date(`${on(15)}T00:00:00Z`).getUTCDay() + 6) % 7, week = [...Array(7)].map((_, index) => on(monday + index));
  await at(page, week[2]).click();
  for (const [key, day] of [['Home', week[0]], ['End', week[6]], ['ArrowUp', on(Number(week[6].slice(8)) - 7)], ['ArrowDown', week[6]], ['ArrowLeft', week[5]], ['ArrowRight', week[6]]]) {
    await page.keyboard.press(key);
    expect(await focused(), key).toBe(day);
  }
  await page.keyboard.press('Enter');
  expect(await marked(page)).toBe(`${monday + 2} start, ${[3, 4, 5].map(later => `${monday + later} inside, `).join('')}${monday + 6} end`);
  await expect(calendar(page).locator('button[tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('Tab');
  expect(await focused()).toBeUndefined();
  await sheet(page).getByRole('button', {name: 'Done'}).press('Enter');
  await done(page);
  await expect(dates(page)).toBeFocused();
});

test('what waits on the device is there whatever period is shown, and without a connection the window still opens', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await spread(person);
  await open(page, person, 'transactions');
  const line = await wire(page);
  await line.lose();
  await begin(page);
  await page.keyboard.type('55');
  await tap(sheet(page).getByRole('radio', {name: 'Food'}));
  await press(page, 'Save 55 THB');
  await done(page);
  await dates(page).click();
  await expect(sheet(page)).not.toContainText(/offline/i);
  await sheet(page).getByRole('button', {name: 'Previous Month'}).click();
  await tap(at(page, on(2)));
  await press(page, 'Done');
  await done(page);
  await expect(waits(page, '55 THB')).toBeVisible();
  await expect(page.getByRole('main')).toContainText('This appears when you are online.');
  await line.back();
  await expect(status(page, 'sent')).toBeVisible();
  await expect(group(page)).toHaveCount(0);
  await expect.poll(() => amounts(page)).toEqual(['−200 THB']);
});

test('in the app of the other person the period is about their list, and one’s own stays apart', {tag: '@desktop-iphone'}, async ({page}) => {
  const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'});
  await spread(alex);
  await seed(sam, async at => {const bank = await at.account('Bank'); await at.spend(bank, 12_300, on(5)); await at.spend(bank, 45_600, on(9))});
  await open(page, alex, 'transactions', [sam]);
  for (const control of [false, true]) {
    await openWallet(page, sam, control);
    await goTo(page, 'Transactions');
    await expect.poll(() => amounts(page)).toEqual(['−456 THB', '−123 THB']);
    await dates(page).click();
    await expect(sheet(page).locator('.for-person')).toHaveCount(0);
    await sheet(page).getByRole('button', {name: 'Previous Month'}).click();
    await tap(at(page, on(5)));
    await press(page, 'Done');
    await done(page);
    await expect.poll(() => amounts(page)).toEqual(['−123 THB']);
    await page.locator('.view-exit, .strip-exit').first().click();
    await expect(page.locator('.view-strip')).toHaveCount(0);
  }
  await goTo(page, 'Transactions');
  await expect(dates(page)).toHaveText('DatesAll Dates');
});

for (const language of ['en', 'th'] as const) test(`the period and its window fit at any text size, also in a wide font (${language})`, async ({page}) => {
  test.slow();
  const person = await addPerson(language), words = language === 'en' ? ['Dates', 'Previous Month', 'Done', 'Mon', '20'] : ['ช่วงวันที่', 'เดือนก่อน', 'เสร็จ', 'อา', '25'];
  await spread(person);
  await open(page, person, 'transactions');
  await page.locator('#dates').click();
  await expect(calendar(page).getByRole('columnheader').first()).toHaveText(words[3]);
  // In Thai with the Buddhist year.
  await expect(calendar(page)).toHaveAccessibleName(new RegExp(` ${words[4]}\\d\\d$`));
  const sizes = [[320, ''], [320, '212.5%'], [375, '150%'], [390, ''], [820, '212.5%'], [1280, '']] as const;
  const fits = async (where: string) => {
    await page.evaluate(() => {document.documentElement.style.fontFamily = '"DejaVu Sans"'});
    for (const [width, size] of sizes) {
      await page.setViewportSize({width, height: 750});
      await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
      const here = `${where}, ${width} px, text ${size || '100%'}`;
      expect(await misfits(page), here).toEqual({wide: false, cut: []});
      expect(await page.evaluate(() => [...document.querySelectorAll('.calendar :is(th, button > span), .dates .row-value')].filter(node => node.scrollWidth > node.clientWidth + 1).map(node => node.textContent)), here).toEqual([]);
      // Narrower than a finger only where seven do not fit at 44.
      if (where === 'window') {
        const day = await page.locator('.calendar button').first().boundingBox();
        expect(day?.width, here).toBeGreaterThan(width < 375 ? 40 : 43.9);
        expect(day?.height, here).toBeGreaterThan(43.9);
      }
    }
  };
  // Over two years, which is the longest there is.
  for (let turn = 0; turn < 13; turn++) await sheet(page).getByRole('button', {name: words[1]}).click();
  const [first] = await calendar(page).locator('button').evaluateAll(all => all.map(one => (one as HTMLElement).dataset.day as string));
  await tap(at(page, first));
  await expect(sheet(page).locator('.fact').first()).toHaveText(new RegExp(`${words[4]}\\d\\d$`));
  await fits('window');
  await page.setViewportSize({width: 390, height: 844});
  await page.evaluate(() => {document.documentElement.style.fontSize = ''});
  for (let turn = 0; turn < 12; turn++) await sheet(page).getByRole('button', {name: language === 'en' ? 'Next Month' : 'เดือนถัดไป'}).click();
  await tap(at(page, on(28)));
  await tap(sheet(page).getByRole('button', {name: words[2]}));
  await done(page);
  await expect(page.locator('#dates')).toContainText(words[0]);
  await fits('row');
  expect((await brokenAmounts(page)).broken).toEqual([]);
  await expect(add(page)).toHaveCount(language === 'en' ? 1 : 0);
});
