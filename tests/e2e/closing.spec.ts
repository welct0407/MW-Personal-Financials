import type {Page} from '@playwright/test';
import {add, done, goTo, open, press, row, sheet, tap, title} from './ledger.ts';
import {expect, test} from './people.ts';
import {month, seed} from './seed.ts';

test.use({serviceWorkers: 'block'});

type Picture = {text: string; values: string[]; scroll: number; from: number; to: number; hidden: boolean; inert: boolean; ids: number; under: boolean; start: number};
/** Notes what each closed window left on the screen for a moment, as it was when it began to move. */
const watch = (page: Page) => page.addInitScript(() => {
  const seen: Picture[] = [];
  /** How much of its way it has gone after the first sixtieth of a second. */
  const startOf = (picture: HTMLElement) => {
    const [animation] = picture.getAnimations(), {top} = picture.getBoundingClientRect(), way = Number.parseFloat(picture.style.getPropertyValue('--to')) - Number.parseFloat(picture.style.getPropertyValue('--from')), {currentTime} = animation;
    animation.currentTime = 1_000 / 60;
    const gone = (picture.getBoundingClientRect().top - top) / way;
    animation.currentTime = currentTime;
    return gone;
  };
  Object.assign(window, {seen});
  new MutationObserver(changes => {
    for (const {target} of changes) {
      if (!(target instanceof HTMLElement) || !target.matches('.leaving[data-moving]')) continue;
      const {left, right, bottom} = target.getBoundingClientRect(), under = document.elementFromPoint((left + right) / 2, Math.min(bottom, innerHeight) - 30);
      seen.push({text: target.innerText, values: [...target.querySelectorAll('input')].map(({value}) => value), scroll: target.scrollTop, from: Number.parseFloat(target.style.getPropertyValue('--from')), to: Number.parseFloat(target.style.getPropertyValue('--to')),
        hidden: target.ariaHidden === 'true', inert: target.inert && !target.contains(document.activeElement), ids: target.querySelectorAll('[id], [name], [role=status], [role=alert]').length, under: !under || !target.contains(under), start: startOf(target)});
    }
  }).observe(document, {attributes: true, attributeFilter: ['data-moving'], subtree: true});
});
const left = (page: Page) => page.evaluate(() => (window as unknown as {seen: Picture[]}).seen.splice(0));

test('a window moves out on every way out of it, as it was, and nothing waits for that', async ({page, person}) => {
  await watch(page);
  await seed(person, async at => {const bank = await at.account('Bank', {opening: 1_000_000}); await at.spend(bank, 5_000, `${month()}-01`, {merchant: 'Cafe', note: 'Tea'})});
  await open(page, person, 'transactions');
  await page.setViewportSize({width: page.viewportSize()?.width ?? 1280, height: 600});
  const one = async (what: string, contains: string) => {
    await done(page);
    const pictures = await left(page);
    expect(pictures, what).toHaveLength(1);
    expect(pictures[0], what).toMatchObject({hidden: true, inert: true, ids: 0, under: true});
    expect(pictures[0].start, what).toBeLessThan(.05);
    expect(pictures[0].text, what).toContain(contains);
    expect(pictures[0].to, what).toBeGreaterThan(pictures[0].from);
    await expect(page.locator('.leaving')).toHaveCount(0);
    return pictures[0];
  };
  const edit = async () => {await row(page, 'Cafe').getByRole('button').click(); await expect(sheet(page)).toBeVisible()};
  // Typed and scrolled, it is still both.
  await edit();
  await sheet(page).getByLabel('Amount', {exact: true}).fill('61');
  await sheet(page).getByLabel('Note', {exact: true}).fill('Two teas');
  const scrolled = await sheet(page).evaluate(node => {node.scrollTo(0, 120); return node.scrollTop});
  expect(scrolled).toBeGreaterThan(50);
  await press(page, 'Save 61 THB');
  const saved = await one('Save', 'Edit Expense');
  expect(saved.values).toContain('61');
  expect(Math.abs(saved.scroll - scrolled)).toBeLessThan(2);
  await expect(row(page, 'Cafe').getByRole('button')).toBeFocused();

  await edit();
  await press(page, 'Cancel');
  await one('Cancel', 'Edit Expense');
  await edit();
  await page.keyboard.press('Escape');
  await one('Escape', 'Edit Expense');
  // A window over the form, and the form stays.
  await edit();
  await tap(sheet(page).getByRole('button', {name: /^More/}));
  await tap(sheet(page).last().getByRole('button', {name: 'Travel'}));
  await expect(sheet(page)).toHaveCount(1);
  await expect(page.locator('.leaving')).toHaveCount(0);
  expect((await left(page)).map(({text, under}) => [text.includes('Travel'), under])).toEqual([[true, true]]);
  // A tap outside of a question, and then its answer, which closes the form, too.
  await press(page, 'Cancel');
  await tap(sheet(page).last().locator('p'));
  expect(await left(page)).toEqual([]);
  await page.mouse.click(5, 5);
  await expect(sheet(page)).toHaveCount(1);
  expect((await left(page)).map(({text}) => text.includes('not saved'))).toEqual([true]);
  await press(page, 'Cancel');
  await tap(page.getByRole('button', {name: 'Discard Changes'}));
  await done(page);
  expect((await left(page)).map(({text}) => text.includes('not saved') ? 'question' : text.includes('Edit Expense') ? 'form' : text).sort()).toEqual(['form', 'question']);
  // Back, with the screen under it.
  await page.getByRole('link', {name: 'Overview'}).click();
  await page.getByRole('link', {name: 'Transactions'}).click();
  await edit();
  await page.goBack();
  await expect(title(page)).toHaveText('Overview');
  await one('Back', 'Edit Expense');
  // What is behind takes the next tap at once.
  await add(page).click();
  await expect(sheet(page)).toBeVisible();
  await page.evaluate(() => {
    document.querySelector<HTMLElement>('.sheet-cancel')?.click();
    requestAnimationFrame(() => document.querySelector<HTMLElement>('nav a[href="#transactions"]')?.click());
  });
  await expect(title(page)).toHaveText('Transactions');
  await one('Cancel, and another screen', 'Add Expense');
});

test('where less motion is wanted a window is gone at once, and so it is when all around it goes', async ({page, person}) => {
  await watch(page);
  await page.emulateMedia({reducedMotion: 'reduce'});
  await seed(person, async at => {await at.account('Bank')});
  await open(page, person, 'transactions');
  await add(page).click();
  await press(page, 'Cancel');
  await done(page);
  await page.emulateMedia({reducedMotion: 'no-preference'});
  await goTo(page, 'Settings');
  await page.getByRole('main').getByRole('button', {name: 'Sign Out'}).click();
  await tap(sheet(page).getByRole('button', {name: 'Sign Out'}));
  await expect(page.getByRole('navigation')).toHaveCount(0);
  expect((await left(page)).length).toBeLessThan(2);
  await expect(page.locator('.leaving')).toHaveCount(0);
});

test.describe('with a finger', () => {
  test.use({hasTouch: true, viewport: {width: 440, height: 900}});
  test('after a swipe a window goes on from where it was let go', async ({page, person, browserName}) => {
    test.skip(browserName !== 'chromium', 'Playwright can swipe in Chromium only');
    await watch(page);
    await seed(person, async at => {await at.account('Bank')});
    await open(page, person, 'transactions');
    await add(page).tap();
    await expect(sheet(page)).toBeVisible();
    await page.waitForTimeout(550);
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: 220, y: 45}]});
    for (let y = 45; y <= 445; y += 20) await touch.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: 220, y}]});
    const at = await sheet(page).evaluate(node => new Promise<number>(done => {setTimeout(() => done(node.getBoundingClientRect().top), 400)}));
    await touch.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    await done(page);
    const [picture] = await left(page), top = 900 - picture.to;
    expect(Math.abs(top + picture.from - at)).toBeLessThan(2);
    expect(picture.from).toBeGreaterThan(300);
    // It was moving, so it goes on at once. Others start gently.
    expect(picture.start).toBeGreaterThan(.1);
  });
});
