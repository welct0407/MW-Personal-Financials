import type {Locator, Page} from '@playwright/test';
import {add, balance, brokenAmounts, choose, done, goTo, misfits, open, openWallet, other, press, row, sheet, status, tap, title} from './ledger.ts';
import {addPerson, expect, type Person, test, unique} from './people.ts';
import {month, monthName, seed} from './seed.ts';
import {group, kept, pill, stored, waits, wire} from './wire.ts';
import {begun, day, dayName, drag, faint, got, item, lastMonth, left, paid, shortDay, unpaid, works} from './work.ts';
import {workDay} from '../../apps/pwa/src/months.ts';

test.use({serviceWorkers: 'block'});
/* Work is done first and paid later, and Income shows both. All names and figures are made up. */

// What is on its way when a test ends is nobody's business any more.
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

test('work that is added waits to be paid and changes no figure, and marked as paid it is income', async ({page, person}) => {
  const name = await begun(person);
  await open(page, person, 'income');
  await expect(paid(page)).toHaveText(`Paid in ${lastMonth()}Nothing paid in ${lastMonth()}`);
  // Where nothing is unpaid, nothing is said about it.
  await expect(unpaid(page)).toHaveCount(0);
  await expect(page.getByRole('main')).not.toContainText('Not Paid');
  await add(page, 'Work').click();
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Add Work');
  // What is not for work is not among the categories, and the switch is off.
  await expect(sheet(page).getByRole('radio', {name: 'Salary'})).toHaveCount(0);
  await expect(sheet(page).getByRole('switch', {name: 'Already Paid'})).not.toBeChecked();
  await expect(sheet(page).getByLabel('Work Day')).toHaveValue(workDay());
  await page.keyboard.type('1500');
  await choose(page, name);
  await press(page, 'Save 1,500 THB');
  await done(page);
  await expect(status(page, 'Saved 1,500 THB')).toBeVisible();
  await expect(item(page, name)).toContainText(/1,500 THB.*Not Paid$/);
  await expect(unpaid(page).locator('.total')).toHaveText('1,500 THB1,500 Thai baht');
  await expect(paid(page).getByRole('listitem')).toHaveCount(0);
  expect(await stored(person)).toEqual([]);
  // Nothing of it is anywhere else.
  await goTo(page, 'Transactions');
  await expect(row(page, 'Opening balance')).toBeVisible();
  await expect(row(page, name)).toHaveCount(0);
  await goTo(page, 'Accounts');
  await balance(page, 'Bank').toContainText('1,000 THB');
  // It is opened, and marked as paid with one tap.
  await goTo(page, 'Income');
  await item(page, name).getByRole('button').click();
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Edit Work');
  await press(page, 'Mark as Paid');
  await done(page);
  await expect(status(page, 'Marked as paid')).toBeVisible();
  await expect(got(page, name)).toHaveText(`${name}+1,500 THBIn, 1,500 Thai baht`);
  await expect(got(page, name).locator('.money-in')).toHaveText(/^\+1,500 THB/);
  await expect(paid(page).locator('.total')).toHaveText('1,500 THB1,500 Thai baht');
  // It was the last one, so its block goes, and the focus is at the title.
  await expect(unpaid(page)).toHaveCount(0);
  await expect(title(page)).toBeFocused();
  expect(await works(person)).toEqual([`${workDay()} 150000 THB, paid ${workDay()} 150000`]);
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(unpaid(page).getByRole('heading')).toHaveText('Not Paid Yet');
  await expect(status(page, 'Marked as not paid')).toBeVisible();
  await expect(item(page, name)).toBeVisible();
  await expect(got(page, name)).toHaveCount(0);
  expect(await works(person)).toEqual([`${workDay()} 150000 THB`]);
});

test('the buttons for an expense and for work are coloured glass, unlike each other and the menu, and their text can be read whatever is below', async ({page, context}) => {
  const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'});
  await open(page, alex, 'overview', [sam]);
  // Pictures are read in a page without the app's security policy.
  const reader = await context.newPage(), adders = [add(page), add(page, 'Work')];
  /** The brightest spot behind the text of a button, as the contrast of white text with it. */
  const worst = async (button: Locator) => {
    const text = await button.evaluate(node => {
      const range = document.createRange(), {left, top, width: whole} = node.getBoundingClientRect();
      range.selectNodeContents(node);
      const part = range.getBoundingClientRect();
      return {left: part.left - left, top: part.top - top, width: part.width, height: part.height, whole};
    });
    const picture = (await button.screenshot({animations: 'disabled', style: '.adder > * {visibility: hidden}'})).toString('base64');
    return reader.evaluate(async ([picture, {left, top, width, height, whole}]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${picture}`;
      await image.decode();
      const canvas = document.createElement('canvas'), draw = canvas.getContext('2d') as CanvasRenderingContext2D, scale = image.width / whole;
      [canvas.width, canvas.height] = [image.width, image.height];
      draw.drawImage(image, 0, 0);
      const {data} = draw.getImageData(left * scale, top * scale, width * scale, height * scale), part = (value: number) => value / 255 <= .03928 ? value / 255 / 12.92 : ((value / 255 + .055) / 1.055) ** 2.4;
      let light = 0;
      for (let at = 0; at < data.length; at += 4) light = Math.max(light, .2126 * part(data[at]) + .7152 * part(data[at + 1]) + .0722 * part(data[at + 2]));
      return 1.05 / (light + .05);
    }, [picture, text] as const);
  };
  const looks = async (whose: string) => {
    for (const width of [390, 1280]) for (const colorScheme of ['light', 'dark'] as const) for (const contrast of ['no-preference', 'more'] as const) {
      await page.setViewportSize({width, height: 800});
      await page.emulateMedia({colorScheme, contrast});
      const at = `${whose}, ${width} px, ${colorScheme}, ${contrast}`, style = (what: Locator) => what.evaluate(node => {const {backgroundColor, color, backdropFilter} = getComputedStyle(node); return {ground: backgroundColor, color, blur: /blur/.test(backdropFilter)}});
      const [expense, work, bar, tab] = [await style(adders[0]), await style(adders[1]), await style(page.locator('nav')), await style(page.locator('nav a[aria-current=page]'))], solid = contrast === 'more';
      expect([expense.color, work.color], at).toEqual(['rgb(255, 255, 255)', 'rgb(255, 255, 255)']);
      expect([expense.blur, work.blur], at).toEqual([!solid, !solid]);
      expect([expense.ground, work.ground], at).toEqual(solid ? ['rgb(79, 70, 229)', 'rgb(47, 125, 18)'] : colorScheme === 'light' ? ['rgba(62, 50, 216, 0.78)', 'rgba(14, 92, 0, 0.78)'] : ['rgba(72, 62, 220, 0.82)', 'rgba(34, 98, 12, 0.82)']);
      expect(new Set([expense.ground, work.ground, bar.ground]).size, at).toBe(3);
      expect([expense.ground, work.ground], at).not.toContain(tab.ground);
      if (solid || width > 1050) for (const button of adders) expect(await worst(button), at).toBeGreaterThan(4.5);
    }
  };
  await looks('own');
  // What scrolls below: all white, a bright icon, green and red amounts, the ground in the dark. In the colours of the other build, too.
  await page.setViewportSize({width: 390, height: 800});
  await page.evaluate(() => {const below = document.body.appendChild(document.createElement('div')); below.id = 'below'; Object.assign(below.style, {position: 'fixed', inset: '0', zIndex: '44'})});
  for (const colorScheme of ['light', 'dark'] as const) for (const build of ['dev', 'prod']) {
    await page.emulateMedia({colorScheme, contrast: 'no-preference'});
    for (const colour of ['#fff', '#ffcc00', '#30d158', '#ff6961', '#000']) {
      await page.evaluate(([build, colour]) => {document.documentElement.dataset.env = build; (document.getElementById('below') as HTMLElement).style.background = colour}, [build, colour]);
      for (const [index, button] of adders.entries()) expect(await worst(button), `${colorScheme}, ${build}, over ${colour}, ${index}`).toBeGreaterThanOrEqual(4.5);
    }
  }
  await page.evaluate(() => {document.getElementById('below')?.remove(); document.documentElement.dataset.env = 'dev'});
  // Where the browser gives the colours, nothing shines through either.
  await page.emulateMedia({colorScheme: 'light', contrast: 'no-preference', forcedColors: 'active'});
  for (const button of adders) expect(await button.evaluate(node => {const {backgroundColor, backgroundImage, backdropFilter} = getComputedStyle(node); return [/^rgb\(/.test(backgroundColor), backgroundImage, backdropFilter]})).toEqual([true, 'none', 'none']);
  await page.emulateMedia({forcedColors: 'none'});
  await openWallet(page, sam, true);
  await looks('the other');
});

test('a button that is pressed lights up and gives a little, without moving anything, and only lights up where motion is reduced', async ({page, person}) => {
  await open(page, person, 'overview');
  const button = add(page), look = () => button.evaluate(node => {const {boxShadow, scale} = getComputedStyle(node); return {boxShadow, scale}});
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    await page.emulateMedia({reducedMotion});
    const before = await look(), beside = await add(page, 'Work').boundingBox(), {x, y, width, height} = await button.boundingBox() as {x: number; y: number; width: number; height: number};
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await expect.poll(async () => (await look()).scale).toBe(reducedMotion === 'reduce' ? 'none' : '0.97');
    await expect.poll(async () => (await look()).boxShadow).toContain('12px 2px');
    expect(before.boxShadow).not.toContain('12px 2px');
    expect(await add(page, 'Work').boundingBox()).toEqual(beside);
    // Let go beside it, so nothing opens.
    await page.mouse.move(5, 5);
    await page.mouse.up();
    await expect.poll(look).toEqual(before);
  }
  await expect(sheet(page)).toHaveCount(0);
});

test('work that was paid at once is in the account, among the transactions, and opens as work from there', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const name = await begun(person);
  await open(page, person, 'overview');
  await add(page, 'Work').click();
  await page.keyboard.type('800');
  await choose(page, name);
  await tap(sheet(page).getByRole('switch', {name: 'Already Paid'}));
  await sheet(page).getByLabel('Work Day').fill(day(3));
  await press(page, 'Save 800 THB');
  await done(page);
  expect(await works(person)).toEqual([`${day(3)} 80000 THB, paid ${day(3)} 80000`]);
  await goTo(page, 'Accounts');
  await balance(page, 'Bank').toContainText('1,800 THB');
  await goTo(page, 'Transactions');
  await row(page, name).getByRole('button').click();
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Edit Work');
  // The day of the money can be another one than that of the work.
  await sheet(page).getByLabel('Paid On').fill(day(1));
  await expect(sheet(page).getByRole('button', {name: 'Mark as Not Paid'})).toHaveCount(0);
  await press(page, 'Save 800 THB');
  await done(page);
  expect(await works(person)).toEqual([`${day(3)} 80000 THB, paid ${day(1)} 80000`]);
  // Not paid, it is no transaction any more, and is not among the deleted ones either.
  await row(page, name).getByRole('button').click();
  await press(page, 'Mark as Not Paid');
  await done(page);
  await expect(status(page, 'Marked as not paid')).toBeVisible();
  await expect(row(page, name)).toHaveCount(0);
  expect(await works(person)).toEqual([`${day(3)} 80000 THB`]);
  await goTo(page, 'Accounts');
  await balance(page, 'Bank').toContainText('1,000 THB');
});

test('deleting asks first, takes the work and its payment, and both come back', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const name = await begun(person, async (at, bank, category) => {await at.work(bank, 70_000, day(0), {category, paid: [70_000, 70_000]})});
  await open(page, person, 'income');
  await got(page, name).getByRole('button').click();
  await press(page, 'Delete Work');
  await expect(sheet(page).last()).toHaveAccessibleName('Delete this work entry?');
  await press(page, 'Delete');
  await done(page);
  await expect(status(page, 'Work deleted')).toBeVisible();
  await expect(got(page, name)).toHaveCount(0);
  await page.getByRole('button', {name: 'Undo'}).click();
  await expect(status(page, 'Work restored')).toBeVisible();
  await expect(got(page, name)).toBeVisible();
  expect(await works(person)).toEqual([`${day(0)} 70000 THB, paid ${day(0)} 70000`]);
});

test('income that is not for work is added on its screen, without the categories for work, and opens as income', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const name = await begun(person);
  await open(page, person, 'income');
  await add(page, 'Income').click();
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Add Income');
  await expect(sheet(page).getByRole('radio', {name: 'Salary'})).toBeVisible();
  await expect(sheet(page).getByRole('radio', {name})).toHaveCount(0);
  await expect(sheet(page).getByRole('switch')).toHaveCount(0);
  await page.keyboard.type('300');
  await choose(page, 'Salary');
  await press(page, 'Save 300 THB');
  await done(page);
  await got(page, 'Salary').getByRole('button').click();
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Edit Income');
});

test('a month has its own income, what is unpaid stays, and a month that has not begun is not there', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const before = `${month(-1)}-15`, name = await begun(person, async (at, bank, category) => {
    await at.work(bank, 20_000, before, {category, paid: [20_000, 20_000]});
    await at.work(bank, 30_000, before, {category});
  });
  await open(page, person, `income/${month(-1)}`);
  await expect(got(page, name)).toContainText('200 THB');
  await expect(item(page, name)).toContainText('300 THB');
  await page.getByRole('button', {name: 'Next Month'}).click();
  await expect(got(page, name)).toHaveCount(0);
  await expect(item(page, name)).toBeVisible();
  await page.evaluate(to => {location.hash = to}, `income/${month(3)}`);
  await expect(page).toHaveURL(/#income$/);
});

test.describe('a swipe', () => {
  const ready = async (page: Page, person: Person) => {
    const name = await begun(person, async (at, bank, category) => {await at.work(bank, 50_000, day(1), {category}); await at.work(bank, 60_000, day(0), {category})});
    await page.setViewportSize({width: 390, height: 844});
    await open(page, person, 'income');
    await expect(item(page, name)).toHaveCount(2);
    const line = await wire(page), first = item(page, '500 THB');
    return {name, line, first, front: first.locator('.swipe > .money'), action: first.locator('.pay')};
  };
  test('a short one shows what it can do, which a tap does, and a tap elsewhere or a scroll puts the row back', async ({page, person}) => {
    const {line, first, front, action, name} = await ready(page, person);
    await drag(front, left(12, 40, 90));
    await expect(action).toHaveText('Paid');
    await expect(action).toHaveAccessibleName('Mark as Paid');
    expect((await action.boundingBox())?.width).toBeCloseTo(88, 0);
    await title(page).dispatchEvent('pointerdown');
    await expect(action).toHaveCount(0);
    await drag(front, left(12, 40, 90));
    await expect(action).toBeVisible();
    await page.evaluate(() => {document.dispatchEvent(new Event('scroll'))});
    await expect(action).toHaveCount(0);
    // One row at a time.
    await drag(front, left(12, 40, 90));
    await drag(item(page, '600 THB').locator('.swipe > .money'), left(12, 40, 90));
    await expect(page.locator('.pay')).toHaveCount(1);
    await expect(action).toHaveCount(0);
    expect(line.sent).toEqual([]);
    await drag(front, left(12, 40, 90));
    await action.press('Enter');
    await expect(status(page, 'Marked as paid')).toBeVisible();
    await expect(first).toHaveCount(0);
    // The row took the focus with it, so it is at the heading of its block.
    await expect(unpaid(page).getByRole('heading')).toBeFocused();
    // The last one takes the block along, and the focus is at the title.
    const last = item(page, '600 THB');
    await drag(last.locator('.swipe > .money'), left(12, 40, 90));
    await last.locator('.pay').press('Enter');
    await expect(got(page, '600 THB')).toBeVisible();
    await expect(unpaid(page)).toHaveCount(0);
    await expect(title(page)).toBeFocused();
    await page.getByRole('button', {name: 'Undo'}).click();
    await expect(item(page, '600 THB')).toBeVisible();
    await expect(paid(page).getByRole('heading', {level: 3})).toHaveText([dayName(day(1))]);
    await expect(got(page, name)).toHaveText(`${name}Paid ${shortDay(day(0))}+500 THBIn, 500 Thai baht`);
    expect(await works(person)).toEqual([`${day(1)} 50000 THB, paid ${day(0)} 50000`, `${day(0)} 60000 THB`]);
  });
  test('a long one pays when the finger is lifted, and not when it goes back before', async ({page, person}) => {
    const {line, first, front, action} = await ready(page, person);
    await drag(front, left(12, 150, 280, 120, 20, 5));
    await expect(action).toHaveCount(0);
    await drag(front, left(12, 150, 280), false);
    await expect(first.locator('.swipe')).toHaveClass(/far/);
    await page.waitForTimeout(200);
    expect(line.sent).toEqual([]);
    await drag(front, left(12, 150, 280));
    await expect(status(page, 'Marked as paid')).toBeVisible();
    await expect(first).toHaveCount(0);
    expect(line.sent.map(({operation}) => operation)).toEqual(['work.pay']);
  });
  test('up or down, with the mouse or while something scrolls it is none', async ({page, person}) => {
    const {line, first, front, action} = await ready(page, person);
    await drag(front, [[-4, 14], [-60, 60], [-290, 80]]);
    await drag(front, [[14, 0], [-60, 0], [-290, 0]]);
    // Something else scrolls while the finger is down.
    await page.addStyleTag({content: 'main { min-height: 300vh }'});
    await drag(front, left(12, 150, 280), false);
    await page.evaluate(() => scrollTo(0, 80));
    await front.evaluate(node => node.dispatchEvent(new PointerEvent('pointerup', {bubbles: true, isPrimary: true, pointerId: 7, pointerType: 'touch', clientX: 0, clientY: 0})));
    await front.hover();
    await page.mouse.down();
    await page.mouse.move(20, 300, {steps: 5});
    await page.mouse.up();
    await page.waitForTimeout(300);
    await expect(action).toHaveCount(0);
    await expect(first).toBeVisible();
    expect(line.sent).toEqual([]);
  });
  test('pays once, however often and however slow, and without an answer asks again with the same request', async ({page, person}) => {
    const {line, first, front} = await ready(page, person), slow = Promise.withResolvers<void>();
    line.command = async (route, _, turn) => {if (turn > 1) return route.fallback(); await slow.promise; await route.fetch(); return route.abort('connectionreset')};
    await drag(front, left(12, 150, 280));
    await expect(front).toHaveAttribute('aria-busy', 'true');
    await drag(front, left(12, 150, 280));
    await drag(front, left(12, 90));
    await front.click();
    await expect(sheet(page)).toHaveCount(0);
    // Nothing is said to be paid before the server has.
    await expect(page.getByText('Marked as paid')).toHaveCount(0);
    slow.resolve();
    await expect(first.getByRole('button', {name: 'Try Again'})).toBeVisible();
    await expect(page.getByText('Marked as paid')).toHaveCount(0);
    await drag(front, left(12, 150, 280));
    expect(line.sent).toHaveLength(1);
    await first.getByRole('button', {name: 'Try Again'}).press('Enter');
    await expect(status(page, 'Marked as paid')).toBeVisible();
    expect(line.sent.map(({requestId}) => requestId)).toEqual([line.sent[0].requestId, line.sent[0].requestId]);
    expect(await works(person)).toEqual([`${day(1)} 50000 THB, paid ${day(0)} 50000`, `${day(0)} 60000 THB`]);
    await expect(title(page)).toBeFocused();
  });
  test('one that was changed on another device is not paid, and the latest can be loaded', async ({page, person}) => {
    const {front, line} = await ready(page, person), changed = item(page, '510 THB');
    await other(page, async second => {
      await open(second, person, 'income');
      await item(second, '500 THB').getByRole('button').click();
      await sheet(second).getByLabel('Amount', {exact: true}).fill('510');
      await press(second, 'Save 510 THB');
      await done(second);
    });
    await drag(front, left(12, 150, 280));
    // The list is up to date again by itself, and what is left is to be read.
    await expect(changed).toContainText('Changed on another device.');
    await changed.getByRole('button', {name: 'Load Latest'}).click();
    await expect(changed).not.toContainText('Changed on another device.');
    await expect(page.locator('.swipe')).toHaveCount(2);
    expect(line.sent).toHaveLength(1);
    expect((await works(person))[0]).toBe(`${day(1)} 51000 THB`);
  });
  test('without movement the action is there at once, and the row does not follow the finger', async ({page, person}) => {
    await page.emulateMedia({reducedMotion: 'reduce'});
    const {front, action} = await ready(page, person);
    await drag(front, left(12, 200), false);
    await expect(action).toBeVisible();
    expect(await front.evaluate(node => getComputedStyle(node).translate)).toMatch(/^-88px/);
    expect(await front.evaluate(node => getComputedStyle(node).transitionDuration)).toBe('0s');
  });
  test('a real finger scrolls the page over a row, and swipes it', async ({page, person, browserName, isMobile}) => {
    test.skip(browserName !== 'chromium' || isMobile, 'Only Chromium lets a test move a finger');
    const {line, first, front} = await ready(page, person), client = await page.context().newCDPSession(page);
    await client.send('Emulation.setTouchEmulationEnabled', {enabled: true});
    await page.addStyleTag({content: 'main { min-height: 300vh }'});
    const finger = async (steps: [number, number][]) => {
      const box = await front.boundingBox();
      if (!box) throw new Error('No row');
      const x = box.x + box.width - 20, y = box.y + box.height / 2;
      await client.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
      for (const [right, down] of steps) {await client.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: x + right, y: y + down}]}); await page.waitForTimeout(20)}
      await client.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    };
    await finger([[-2, -15], [-10, -40], [-120, -80], [-290, -90]]);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(20);
    await page.waitForTimeout(400);
    expect(line.sent).toEqual([]);
    await page.evaluate(() => scrollTo(0, 0));
    await finger([[-12, -1], [-60, -2], [-150, -4], [-240, -4], [-290, -4]]);
    await expect(first).toHaveCount(0);
    await expect(status(page, 'Marked as paid')).toBeVisible();
    expect(line.sent).toHaveLength(1);
  });
});

test('work in another currency is paid by the rate of the day, and without one the form asks what arrived', async ({page, person}) => {
  // The rates are everybody's, so these are only answered here.
  const today = workDay(), name = await begun(person, async (at, bank, category) => {await at.work(bank, 10_000, today, {category, currency: 'JPY'}); await at.work(bank, 5_000, today, {category, currency: 'USD'})});
  await open(page, person, 'income');
  const headers = {'access-control-allow-origin': '*'};
  await page.route('**/api/rates', route => route.fulfill({headers, json: {rates: [{rateId: '00000000-0000-4000-8000-000000000001', currency: 'JPY', rateOn: today, currencyAmount: 1_000, bahtAmount: 23_000, source: 'bot', removedAt: null, version: 1}]}}));
  await page.route('**/api/rates/find', route => route.request().method() === 'OPTIONS' ? route.fallback() : route.fulfill({headers, json: {rates: [], failed: []}}));
  await page.reload();
  await expect(unpaid(page).locator('.total')).toContainText('2,300 THB');
  await expect(unpaid(page).locator('.total')).toContainText('1 without a rate. Not included.');
  await drag(item(page, '10,000 JPY').locator('.swipe > .money'), left(12, 200, 2_000));
  await expect(status(page, 'Marked as paid')).toBeVisible();
  expect((await works(person))[0]).toBe(`${today} 10000 JPY, paid ${today} 230000`);
  await expect(got(page, name)).toContainText('10,000 JPY');
  // No rate: nothing is paid by itself.
  await drag(item(page, '50.00 USD').locator('.swipe > .money'), left(12, 200, 2_000));
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Mark as Paid');
  await expect(sheet(page).locator('[type=submit]')).toBeDisabled();
  await sheet(page).getByLabel('Paid into Bank').fill('1700');
  await press(page, 'Save 50.00 USD');
  await done(page);
  await expect(status(page, 'Marked as paid')).toBeVisible();
  expect((await works(person))[1]).toBe(`${today} 5000 USD, paid ${today} 170000`);
});

test('work that another device has marked as paid meanwhile is not paid again, and the latest is shown', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const name = await begun(person, async (at, bank, category) => {await at.work(bank, 50_000, day(0), {category})});
  await open(page, person, 'income');
  await item(page, name).getByRole('button').click();
  await other(page, async second => {
    await open(second, person, 'income');
    await item(second, name).getByRole('button').click();
    await press(second, 'Mark as Paid');
    await expect(status(second, 'Marked as paid')).toBeVisible();
  });
  await press(page, 'Mark as Paid');
  await expect(sheet(page)).toContainText(/Changed on another device|Already marked as paid/);
  await press(page, 'Load Latest');
  await expect(sheet(page).getByLabel('Paid On')).toHaveValue(day(0));
  await expect(sheet(page).getByRole('button', {name: 'Mark as Not Paid'})).toBeVisible();
  expect(await works(person)).toEqual([`${day(0)} 50000 THB, paid ${day(0)} 50000`]);
});

test('what was paid in a month stands under the day of the work, the latest first, and says the day on which it was paid only when that is another', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const [early, middle, late] = ['03', '05', '12'].map(date => `${month(-1)}-${date}`), name = await begun(person, async (at, bank, category) => {
    for (const [amount, on] of [[100, middle], [200, late], [300, middle]] as const) await at.work(bank, amount * 100, on, {category, paid: [amount * 100, amount * 100]});
    await at.earn(bank, 40_000, late);
    await at.work(bank, 50_000, early, {category});
    await at.work(bank, 60_000, early, {category});
  });
  await open(page, person, `income/${month(-1)}`);
  const rows = (text: string) => paid(page).locator('.day').filter({has: page.getByRole('heading', {level: 3, name: text, exact: true})}).getByRole('listitem');
  await expect(paid(page).getByRole('heading', {level: 2})).toHaveText(`Paid in ${monthName(month(-1))}`);
  await expect(paid(page).getByRole('heading', {level: 3})).toHaveText([shortDay(late), shortDay(middle)]);
  await expect(paid(page).locator('.total')).toHaveText('1,000 THB1,000 Thai baht');
  await expect(rows(shortDay(late))).toHaveCount(2);
  await expect(paid(page).locator('.day-line > p')).toHaveText(['+600 THBIn, 600 Thai baht', '+400 THBIn, 400 Thai baht']);
  await expect(rows(shortDay(middle))).toHaveText([/300 THB/, /100 THB/]);
  // Work and any other income alike: the heading has said the day.
  for (const [text, amount, title] of [['Salary', 400, 'Salary'], ['200 THB', 200, name]] as const) await expect(got(page, text)).toHaveText(`${title}+${amount} THBIn, ${amount} Thai baht`);
  // What is not paid yet is one list, as before, and says the day of the work.
  await expect(unpaid(page).getByRole('heading')).toHaveCount(1);
  await expect(item(page, '500 THB')).toContainText(shortDay(early));
  await item(page, '500 THB').getByRole('button').click();
  await press(page, 'Mark as Paid');
  await done(page);
  // Paid today, it is in this month. Then its day is changed to one of the last month.
  await page.evaluate(() => {location.hash = 'income'});
  await got(page, '500 THB').getByRole('button').click();
  await sheet(page).getByLabel('Paid On').fill(middle);
  await press(page, 'Save 500 THB');
  await done(page);
  await expect(got(page, '500 THB')).toHaveCount(0);
  await page.getByRole('button', {name: 'Previous Month'}).click();
  // It was paid on the day of the others, and stands under its own.
  await expect(rows(shortDay(middle))).toHaveText([/300 THB/, /100 THB/]);
  await expect(rows(shortDay(early))).toHaveText([`${name}Paid ${shortDay(middle)}+500 THBIn, 500 Thai baht`]);
  await expect(paid(page).getByRole('heading', {level: 3})).toHaveText([shortDay(late), shortDay(middle), shortDay(early)]);
});

test('both parts have the latest work first, of what was paid on one day, and a change of the day moves it', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const month_ = day(0).slice(0, 7), on = (date: number) => `${month_}-0${date}`;
  await begun(person, async (at, bank, category) => {
    for (const [amount, date] of [[100, 1], [200, 3], [300, 2], [400, 3]]) await at.work(bank, amount * 100, `2025-03-0${date}`, {category});
    for (const [amount, date] of [[500, 1], [600, 2]]) await at.work(bank, amount * 100, `2025-04-0${date}`, {category});
  });
  await open(page, person, 'income');
  const amounts = (part: Locator) => part.locator('.row-value span[aria-hidden]').allTextContents();
  await expect.poll(() => amounts(unpaid(page))).toEqual(['600', '500', '400', '200', '300', '100'].map(amount => `${amount} THB`));
  // Marked in another order, on days of this month that are in another order again.
  for (const [amount, date] of [['200', 1], ['600', 1], ['300', 1]] as const) {
    await item(page, `${amount} THB`).getByRole('button').click();
    await press(page, 'Mark as Paid');
    await done(page);
    await got(page, `${amount} THB`).getByRole('button').click();
    await sheet(page).getByLabel('Paid On').fill(on(date));
    await press(page, `Save ${amount} THB`);
    await done(page);
  }
  await expect.poll(() => amounts(paid(page))).toEqual(['+600 THB', '+200 THB', '+300 THB']);
  await item(page, '100 THB').getByRole('button').click();
  await sheet(page).getByLabel('Work Day').fill('2025-05-01');
  await press(page, 'Save 100 THB');
  await done(page);
  await expect.poll(() => amounts(unpaid(page))).toEqual(['100 THB', '500 THB', '400 THB']);
  await page.reload();
  await expect.poll(async () => [await amounts(unpaid(page)), await amounts(paid(page))]).toEqual([['100 THB', '500 THB', '400 THB'], ['+600 THB', '+200 THB', '+300 THB']]);
});

test('without a connection work is added and sent later, paid or not, and nothing can be marked', async ({page, person}) => {
  const name = await begun(person, async (at, bank, category) => {await at.work(bank, 50_000, day(0), {category})});
  await open(page, person, 'income');
  const line = await wire(page);
  await expect.poll(async () => (await kept(page)).form?.incomeCategories?.some(({nameEn, work}) => nameEn === name && work)).toBe(true);
  await expect(item(page, name)).toBeVisible();
  await line.lose();
  await expect(pill(page)).toBeVisible();
  await drag(item(page, name).locator('.swipe > .money'), left(12, 200, 2_000));
  await expect(page.locator('.pay')).toHaveCount(0);
  await item(page, name).getByRole('button').click();
  await expect(sheet(page).getByRole('button', {name: 'Mark as Paid'})).toBeDisabled();
  await press(page, 'Cancel');
  await done(page);
  for (const [amount, isPaid] of [['120', false], ['80', true]] as const) {
    await add(page, 'Work').click();
    await page.keyboard.type(amount);
    await choose(page, name);
    if (isPaid) await tap(sheet(page).getByRole('switch', {name: 'Already Paid'}));
    await press(page, `Save ${amount} THB`);
    await done(page);
    await expect(status(page, 'aved on this device. Waiting to send.')).toBeVisible();
  }
  await expect(waits(page, '120 THB')).toContainText('Not Paid');
  await expect(waits(page, '80 THB')).not.toContainText('Not Paid');
  expect((await kept(page)).waiting.map(({schema, operation}) => `${schema} ${operation}`)).toEqual(['2 work.create', '2 work.create']);
  // It is not among the transactions, but Overview leads to it.
  await goTo(page, 'Transactions');
  await expect(title(page)).toHaveText('Transactions');
  await expect(group(page)).toHaveCount(0);
  await goTo(page, 'Overview');
  await page.getByRole('main').getByRole('link', {name: /^Work · .*2/}).click();
  await expect(title(page)).toHaveText('Income');
  // One that waits is opened and changed here.
  await waits(page, '120 THB').getByRole('button').click();
  await expect(sheet(page).getByRole('button', {name: /^Mark as/})).toHaveCount(0);
  await sheet(page).getByLabel('Amount', {exact: true}).fill('130');
  await press(page, 'Save 130 THB');
  await done(page);
  // Opened again without a connection there is only what waits, and more can be added.
  await page.reload();
  await expect(page.getByRole('main')).toContainText('Income appears when you are online.');
  await expect(waits(page, '130 THB')).toContainText('Not Paid');
  await add(page, 'Work').click();
  await page.keyboard.type('60');
  await expect(sheet(page).getByRole('radio', {name: 'Salary'})).toHaveCount(0);
  await choose(page, name);
  await press(page, 'Save 60 THB');
  await done(page);
  await expect(waits(page, '60 THB')).toContainText('Not Paid');
  await line.back();
  await expect(status(page, '3 entries sent')).toBeVisible();
  await expect(group(page)).toHaveCount(0);
  await expect(item(page, '130 THB')).toBeVisible();
  await expect(got(page, '80 THB')).toBeVisible();
  expect((await works(person)).slice(1).sort()).toEqual([`${day(0)} 13000 THB`, `${day(0)} 6000 THB`, `${day(0)} 8000 THB, paid ${day(0)} 8000`]);
});

test('the work of the other person is only looked at, and with full control it is paid for them', async ({page}) => {
  const alex = await addPerson('en', {called: 'Alex', isSuper: true}), sam = await addPerson('en', {called: 'Sam'});
  await begun(alex);
  const name = await begun(sam, async (at, bank, category) => {await at.work(bank, 50_000, day(1), {category}); await at.work(bank, 20_000, day(0), {category, paid: [20_000, 20_000]})});
  await open(page, alex, 'overview', [sam]);
  await openWallet(page, sam);
  await goTo(page, 'Income');
  await expect(item(page, name)).toContainText(/500 THB.*Not Paid$/);
  await expect(got(page, name)).toContainText('200 THB');
  await expect(page.getByRole('button', {name: /Add|Mark/})).toHaveCount(0);
  await expect(page.locator('.swipe')).toHaveCount(0);
  await item(page, name).getByRole('button').click();
  await expect(sheet(page)).toContainText('Paid OnNot Paid');
  await expect(sheet(page).getByRole('button', {name: /Mark|Delete|Save/})).toHaveCount(0);
  await page.keyboard.press('Escape');
  await done(page);
  await page.locator('.adders .view-exit').click();
  await openWallet(page, sam, true);
  await goTo(page, 'Income');
  await drag(item(page, name).locator('.swipe > .money'), left(12, 200, 2_000));
  await expect(status(page, 'Marked as paid')).toBeVisible();
  expect(await works(sam)).toEqual([`${day(1)} 50000 THB, paid ${day(0)} 50000`, `${day(0)} 20000 THB, paid ${day(0)} 20000`]);
  expect(await works(alex)).toEqual([]);
});

test('categories for work have a part of their own, where one is added', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const name = unique('Work two');
  await seed(person, async at => {await at.account('Bank')});
  await open(page, person, 'categories');
  await expect(page.locator('.segments').getByRole('radio')).toHaveCount(3);
  await page.getByRole('radio', {name: 'Work', exact: true}).click();
  await page.getByRole('button', {name: 'Add Category'}).click();
  await expect(sheet(page).getByRole('heading', {level: 2})).toHaveText('Add Work Category');
  await sheet(page).getByLabel('English Name').fill(name);
  await press(page, 'Save');
  await done(page);
  await expect(row(page, name)).toBeVisible();
  await page.getByRole('radio', {name: 'Income', exact: true}).click();
  await expect(row(page, 'Salary')).toBeVisible();
  await expect(row(page, name)).toHaveCount(0);
  await add(page, 'Work').click();
  await choose(page, name);
});

test('work and other income are sorted apart and saved as one list, work first', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const [one, two] = [unique('Work one'), unique('Work two')], ids = await seed(person, async at => {await at.account('Bank'); return {one: await at.category(one, {work: true}), two: await at.category(two, {work: true}), salary: await at.idOf('Salary')}});
  await open(page, person, 'categories');
  const line = await wire(page), sent = () => (line.sent.at(-1)?.data.categoryIds ?? []) as string[], at = (id: string) => sent().indexOf(id);
  await page.getByRole('radio', {name: 'Work', exact: true}).click();
  await page.getByRole('button', {name: 'Edit Order'}).click();
  await page.getByRole('button', {name: `Move ${two}`}).click();
  await tap(sheet(page).getByRole('button', {name: 'Move to Top'}));
  await expect.poll(() => line.sent.length).toBe(1);
  expect(at(ids.two)).toBe(0);
  expect(at(ids.one)).toBeGreaterThan(0);
  expect(at(ids.salary)).toBeGreaterThan(at(ids.one));
  await page.getByRole('radio', {name: 'Income', exact: true}).click();
  await page.getByRole('button', {name: 'Move Salary'}).click();
  await tap(sheet(page).getByRole('button', {name: 'Move to Bottom'}));
  await expect.poll(() => line.sent.length).toBe(2);
  expect([at(ids.two), at(ids.salary)]).toEqual([0, sent().length - 1]);
});

test('a deleted payment is restored from the transactions, and its work with it', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const name = await begun(person, async (at, bank, category) => {await at.work(bank, 70_000, day(0), {category, paid: [70_000, 70_000]})});
  await open(page, person, 'transactions');
  await row(page, name).getByRole('button').click();
  await press(page, 'Delete Work');
  await press(page, 'Delete');
  await done(page);
  await expect(row(page, name)).toHaveCount(0);
  await page.getByLabel('Show').selectOption('Deleted');
  await row(page, name).getByRole('button', {name: /Restore/}).click();
  await expect(row(page, name)).toHaveCount(0);
  expect(await works(person)).toEqual([`${day(0)} 70000 THB, paid ${day(0)} 70000`]);
  await goTo(page, 'Income');
  await expect(got(page, name)).toBeVisible();
});

for (const language of ['en', 'th'] as const) test(`Income and the form for work fit at 320 px with the largest text in a wide font, and what is said is readable (${language})`, async ({page}) => {
  test.slow();
  const person = await addPerson(language), name = await begun(person, async (at, bank, category) => {
    await at.work(bank, 123_456_700, day(2), {category}); await at.work(bank, 50_000, day(0), {category, currency: 'USD'}); await at.work(bank, 98_765_400, day(0), {category, paid: [98_765_400, 98_765_400]});
  });
  await open(page, person, 'income');
  await expect(item(page, name)).toHaveCount(2);
  for (const font of ['', '"DejaVu Sans"']) for (const [width, size] of [[320, '212.5%'], [320, ''], [390, ''], [820, '212.5%'], [1180, '']] as const) {
    await page.setViewportSize({width, height: 700});
    await page.evaluate(([size, font]) => {document.documentElement.style.fontSize = size; document.documentElement.style.fontFamily = font}, [size, font]);
    const where = `${width} px, text ${size || '100%'} ${font}`;
    await expect.poll(() => misfits(page), where).toEqual({wide: false, cut: []});
    await expect.poll(() => brokenAmounts(page), where).toEqual({found: true, broken: []});
  }
  await page.setViewportSize({width: 320, height: 700});
  await page.evaluate(() => {document.documentElement.style.fontSize = '212.5%'});
  await page.locator('.adder-work').click();
  await tap(sheet(page).getByRole('switch'));
  await expect.poll(() => misfits(page), 'add work').toEqual({wide: false, cut: []});
  await tap(sheet(page).locator('.sheet-cancel'));
  if (await sheet(page).count()) await tap(page.locator('.action-sheet-destructive'));
  await done(page);
  for (const what of [item(page, name).first(), got(page, name).first()]) {
    await what.getByRole('button').click();
    await expect.poll(() => misfits(page), 'edit work').toEqual({wide: false, cut: []});
    await tap(sheet(page).locator('.sheet-cancel'));
    await done(page);
  }
  // Text on what is behind it, in light, dark and high contrast.
  for (const colorScheme of ['light', 'dark'] as const) for (const contrast of ['no-preference', 'more'] as const) {
    await page.emulateMedia({colorScheme, contrast});
    await drag(unpaid(page).locator('.swipe > .money').first(), left(12, 90));
    await expect(page.locator('.pay')).toBeVisible();
    const low = await faint(page, '.unpaid h2, .unpaid .total .main, .unpaid .total small, .not-paid, .unpaid .row-text > span, .unpaid .row-text small, .unpaid .row-value span, .pay span, .paid h2, .paid .money-in, .paid .row-text small');
    expect(low, `${colorScheme}, ${contrast}`).toEqual([]);
    await title(page).dispatchEvent('pointerdown');
    await expect(page.locator('.pay')).toHaveCount(0);
  }
});
