import {expect, signIn, test} from './people.ts';

test('the four screens open from the main navigation', async ({page, person}) => {
  await page.goto('/');
  await signIn(page, person.email);
  await expect(page.getByRole('heading', {level: 1})).toHaveText('Overview');
  for (const name of ['Transactions', 'Budgets', 'Accounts', 'Overview']) {
    await page.getByRole('navigation').getByRole('link', {name}).click();
    await expect(page.getByRole('heading', {level: 1})).toHaveText(name);
    await expect(page.getByRole('link', {name})).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveTitle(`${name} · MW Wallet TEST`);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('phones and an upright iPad have a floating tab bar, wider screens a sidebar', async ({page, person}) => {
  const nav = page.getByRole('navigation');
  await page.setViewportSize({width: 440, height: 850});
  await page.goto('/');
  await signIn(page, person.email);
  expect(await nav.boundingBox()).toMatchObject({x: 12, width: 416 - 70, height: 62, y: 850 - 12 - 62});
  // The highlight is as far from the left end on the first tab as from the right end on the last one.
  await page.emulateMedia({reducedMotion: 'reduce'});
  const gap = (end: 'left' | 'right') => nav.evaluate((bar, side) => {
    const mark = getComputedStyle(bar, '::before'), px = (value: string) => Number.parseFloat(value) || 0;
    const outer = px(mark.width) + (mark.boxSizing === 'border-box' ? 0 : px(mark.borderLeftWidth) + px(mark.borderRightWidth));
    const start = bar.clientLeft + px(mark.left) + new DOMMatrix(mark.transform).m41;
    return side === 'left' ? start : bar.getBoundingClientRect().width - start - outer;
  }, end);
  const first = await gap('left');
  await nav.getByRole('link', {name: 'Accounts'}).click();
  await expect(nav.getByRole('link', {name: 'Accounts'})).toHaveAttribute('aria-current', 'page');
  await expect.poll(() => gap('right')).toBeCloseTo(first, 1);
  await page.setViewportSize({width: 820, height: 1106});
  expect(await nav.boundingBox()).toMatchObject({x: 130, width: 560, height: 62, y: 1106 - 16 - 62});
  await page.setViewportSize({width: 1180, height: 746});
  expect(await nav.boundingBox()).toMatchObject({x: 10, y: 70, width: 232, height: 746 - 70 - 10});
});

test('the bar title appears when the large title scrolls under the bar', async ({page, person}) => {
  await page.setViewportSize({width: 440, height: 850});
  await page.goto('/');
  await signIn(page, person.email);
  const heading = page.getByRole('heading', {level: 1}), large = page.locator('.large-title');
  await expect(heading).toHaveCSS('opacity', '0');
  await expect(large).toHaveCSS('opacity', '1');
  // The empty screens are too short to scroll.
  await page.addStyleTag({content: 'main { min-height: 200vh }'});
  await page.evaluate(() => scrollTo(0, 60));
  await expect(heading).toHaveCSS('opacity', '1');
  await expect(large).toHaveCSS('opacity', '0');
  await page.evaluate(() => scrollTo(0, 0));
  await expect(heading).toHaveCSS('opacity', '0');
});
