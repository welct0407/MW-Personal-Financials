import {goTo, misfits, open, openWallet, title} from './ledger.ts';
import {addPerson, expect, signIn, test} from './people.ts';
import {month, seed} from './seed.ts';

test('every screen opens from the main navigation, and what is not in it from More', async ({page, person}) => {
  const heading = page.getByRole('heading', {level: 1}), nav = page.getByRole('navigation'), narrow = page.viewportSize()?.width as number <= 1050;
  await page.goto('/');
  await signIn(page, person.email);
  await expect(heading).toHaveText('Overview');
  for (const name of narrow ? ['Transactions', 'Income', 'More', 'Overview'] : ['Transactions', 'Income', 'Budgets', 'Accounts', 'Categories', 'Settings', 'Overview']) {
    await nav.getByRole('link', {name}).click();
    await expect(heading).toHaveText(name);
    await expect(nav.getByRole('link', {name})).toHaveAttribute('aria-current', 'page');
    await expect(page).toHaveTitle(`${name} · MW Wallet TEST`);
  }
  await expect(nav.getByRole('link')).toHaveText(narrow ? ['Overview', 'Transactions', 'Income', 'More'] : ['Overview', 'Transactions', 'Income', 'Budgets', 'Accounts', 'Categories', 'Settings']);
  if (narrow) for (const name of ['Budgets', 'Accounts', 'Categories', 'Settings']) {
    await goTo(page, name as 'Budgets');
    await expect(heading).toHaveText(name);
    await expect(page).toHaveTitle(`${name} · MW Wallet TEST`);
    // They are under More, and Back leads there.
    await expect(nav.getByRole('link', {name: 'More'})).toHaveAttribute('aria-current', 'true');
    await page.getByRole('link', {name: 'Back'}).click();
    await expect(heading).toHaveText('More');
  } else {
    await page.goto('/#more');
    await expect(heading).toHaveText('Overview');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('phones and an upright iPad have the buttons over a floating tab bar, wider screens a sidebar', async ({page, person}) => {
  const nav = page.getByRole('navigation');
  await page.setViewportSize({width: 440, height: 850});
  await page.goto('/');
  await signIn(page, person.email);
  const [expense, work] = ['Add Expense', 'Add Work'].map(name => page.getByRole('button', {name}));
  // Two rows: what is added above, where one goes below.
  expect(await nav.boundingBox()).toMatchObject({x: 12, width: 416, height: 56, y: 850 - 12 - 56});
  expect(await expense.boundingBox()).toMatchObject({x: 12, width: 205, height: 48, y: 850 - 12 - 56 - 6 - 48});
  expect(await work.boundingBox()).toMatchObject({x: 12 + 205 + 6, width: 205, height: 48});
  // The highlight is as far from the left end on the first tab as from the right end on the last one.
  await page.emulateMedia({reducedMotion: 'reduce'});
  const gap = (end: 'left' | 'right') => nav.evaluate((bar, side) => {
    const mark = getComputedStyle(bar, '::before'), px = (value: string) => Number.parseFloat(value) || 0;
    const outer = px(mark.width) + (mark.boxSizing === 'border-box' ? 0 : px(mark.borderLeftWidth) + px(mark.borderRightWidth));
    const start = bar.clientLeft + px(mark.left) + new DOMMatrix(mark.transform).m41;
    return side === 'left' ? start : bar.getBoundingClientRect().width - start - outer;
  }, end);
  const first = await gap('left');
  await nav.getByRole('link', {name: 'More'}).click();
  await expect(nav.getByRole('link', {name: 'More'})).toHaveAttribute('aria-current', 'page');
  await expect.poll(() => gap('right')).toBeCloseTo(first, 1);
  await page.setViewportSize({width: 820, height: 1106});
  expect(await nav.boundingBox()).toMatchObject({x: 130, width: 560, height: 56, y: 1106 - 16 - 56});
  expect(await expense.boundingBox()).toMatchObject({x: 130, width: 277, height: 48, y: 1106 - 16 - 56 - 6 - 48});
  await page.setViewportSize({width: 1180, height: 746});
  expect(await nav.boundingBox()).toMatchObject({x: 10, width: 232});
  // Beside a wide screen they are at the top of the sidebar, one above the other.
  const [upper, lower, bar] = await Promise.all([expense, work, nav].map(async item => await item.boundingBox() as {x: number; y: number; width: number; height: number}));
  expect([upper, lower].map(({x, width}) => ({x, width}))).toEqual([{x: 10, width: 232}, {x: 10, width: 232}]);
  expect(upper.y).toBeGreaterThanOrEqual(60);
  expect(lower.y).toBeGreaterThanOrEqual(upper.y + upper.height);
  expect(bar.y).toBeGreaterThanOrEqual(lower.y + lower.height);
  expect(bar.y + bar.height).toBeCloseTo(746 - 10, 0);
  // An iPhone on its side has one row: the tabs on the left, the buttons on the right.
  await page.setViewportSize({width: 844, height: 390});
  const [low, high] = [await nav.boundingBox(), await expense.boundingBox()] as {x: number; y: number; width: number}[];
  expect(Math.abs(low.y - high.y)).toBeLessThanOrEqual(1);
  expect(high.x).toBeGreaterThanOrEqual(low.x + low.width);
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

for (const language of ['en', 'th'] as const) test(`at the end of every screen nothing is behind the buttons and tabs, and no title in the bar is cut (${language})`, async ({page}) => {
  test.slow();
  const person = await addPerson(language), main = page.getByRole('main');
  await seed(person, async at => {const bank = await at.account('Bank', {opening: 1_000_000}); await at.account('Cash'); for (let turn = 0; turn < 12; turn++) await at.spend(bank, 10_000, `${month()}-01`); await at.budget(month(), 50_000)});
  await page.goto('/');
  await signIn(page, person.email);
  await expect(main.locator('.summary')).toHaveCount(2);
  for (const [width, height, size] of [[320, 568, '212.5%'], [375, 667, ''], [844, 390, ''], [820, 1106, '212.5%'], [1180, 746, '212.5%']] as const) {
    await page.setViewportSize({width, height});
    await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
    for (const screen of ['overview', 'transactions', 'income', 'more', 'budgets', 'accounts', 'settings', 'categories', 'rates', 'net-worth']) {
      if (screen === 'more' && width > 1050) continue;
      await page.evaluate(to => {location.hash = to}, screen);
      await expect(page.locator('.connecting, [aria-busy=true]')).toHaveCount(0);
      await expect(main.locator('.content > :not(.large-title, [role=status])').first()).toBeVisible();
      const look = () => page.evaluate(async () => {
        const main = document.querySelector('main') as HTMLElement;
        for (const node of [document.documentElement, main]) node.scrollTop = node.scrollHeight;
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        const last = [...main.querySelectorAll('.content > *')].filter(node => node.checkVisibility() && node.getBoundingClientRect().height > 1).at(-1)?.getBoundingClientRect().bottom ?? 0;
        const bars = getComputedStyle(main).overflowY === 'auto' ? [] : [...document.querySelectorAll('nav, .adders')].map(bar => bar.getBoundingClientRect().top), name = document.querySelector('.topbar h1') as HTMLElement;
        return {behind: last > Math.min(innerHeight, ...bars), cut: name.scrollWidth > name.clientWidth + 1};
      });
      // What is still loading makes a screen longer.
      await expect.poll(look, `${screen}, ${width} px, text ${size || '100%'}`).toEqual({behind: false, cut: false});
    }
  }
});

for (const language of ['en', 'th'] as const) test(`the names of the tabs stay whole and apart in a wide font, on a small phone and an iPad (${language})`, async ({page}) => {
  const person = await addPerson(language);
  await page.goto('/');
  await signIn(page, person.email);
  await expect(page.locator('nav a').first()).toBeVisible();
  // The longest name, in the heavier type of the current tab.
  await page.evaluate(() => {location.hash = 'transactions'; document.documentElement.style.fontFamily = '"DejaVu Sans"'});
  await expect(title(page)).toHaveText(language === 'en' ? 'Transactions' : 'รายการ');
  for (const [width, height] of [[320, 667], [375, 667], [768, 1024], [820, 1106]] as const) for (const size of ['', '212.5%']) {
    await page.setViewportSize({width, height});
    await expect(page.locator('nav a')).toHaveCount(4);
    await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
    const found = await page.evaluate(() => {
      const bar = (document.querySelector('nav') as HTMLElement).getBoundingClientRect(), names = [...document.querySelectorAll('nav a > span')].map(node => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return {lines: new Set([...range.getClientRects()].map(({top}) => Math.round(top))).size, left: range.getBoundingClientRect().left, right: range.getBoundingClientRect().right};
      });
      return {lines: names.map(({lines}) => lines), apart: names.every(({left, right}, at) => left >= (names[at - 1]?.right ?? bar.left) + 2 && right <= bar.right - 2)};
    });
    expect(found, `${width} px, text ${size || '100%'}`).toEqual({lines: [1, 1, 1, 1], apart: true});
    if (width > 700) expect((await misfits(page)).cut, `${width} px, text ${size || '100%'}`).toEqual([]);
  }
});

test('budgets keep the tab they were opened from, net worth is always under Overview, accounts are always under More', async ({page, person}) => {
  let bank = '';
  await seed(person, async at => {bank = await at.account('Bank', {opening: 1_000_000}); await at.spend(bank, 5_000, `${month()}-01`); await at.budget(month(), 50_000)});
  await page.setViewportSize({width: 440, height: 850});
  await page.goto('/');
  await signIn(page, person.email);
  await expect(page.locator('.summary')).toHaveCount(2);
  const tab = page.locator('nav a[aria-current]'), to = (hash: string) => page.evaluate(next => {location.hash = next}, hash), category = await seed(person, at => at.idOf('Food & dining'));
  for (const [screen, fromOverview, otherwise] of [['budgets', 'Overview', 'More'], [`budget/${category}/${month()}`, 'Overview', 'More'], ['net-worth', 'Overview', 'Overview'], ['accounts', 'More', 'More'], [`account/${bank}`, 'More', 'More'], ['settings', 'More', 'More']]) {
    for (const [from, lit] of [['overview', fromOverview], ['transactions', otherwise], ['more', otherwise]]) {
      await to(from);
      await expect(tab).toHaveText(from === 'overview' ? 'Overview' : from === 'more' ? 'More' : 'Transactions');
      await to(screen);
      await expect(page.getByRole('link', {name: 'Back'})).toBeVisible();
      await expect(tab, `${screen} from ${from}`).toHaveText(lit);
    }
  }
});

test('Categories are under More or in the sidebar, no longer in Settings, and an address that is gone leads there', async ({page, context, person}) => {
  await seed(person, async at => {await at.account('Bank')});
  const main = page.getByRole('main'), bar = page.getByRole('navigation'), back = page.getByRole('banner').getByRole('link', {name: 'Back'});
  await page.setViewportSize({width: 440, height: 900});
  await open(page, person, 'more');
  await expect(main.locator('.rows').first().locator('.row')).toHaveText(['Budgets', 'Accounts', 'Categories', 'Transfer']);
  await expect(main.locator('.row').filter({hasText: 'Categories'}).locator('.icon-categories')).toHaveCount(1);
  await main.getByRole('link', {name: 'Categories'}).click();
  await expect(title(page)).toHaveText('Categories');
  await expect(bar.getByRole('link', {name: 'More'})).toHaveAttribute('aria-current', 'true');
  await back.click();
  await expect(title(page)).toHaveText('More');
  await context.setOffline(true);
  await expect(page.locator('.offline-pill')).toBeVisible();
  await expect(main.locator('.row').filter({hasText: 'Categories'})).toBeVisible();
  await expect(main.getByRole('link', {name: 'Categories'})).toHaveCount(0);
  await expect(main.locator('.note').first()).toHaveText('Categories and transfers are available when you are online.');
  await context.setOffline(false);
  await expect(main.getByRole('link', {name: 'Categories'})).toBeVisible();
  await page.setViewportSize({width: 1180, height: 820});
  await expect(bar.locator('a, button')).toHaveText(['Overview', 'Transactions', 'Income', 'Budgets', 'Accounts', 'Categories', 'Transfer', 'Settings']);
  await bar.getByRole('link', {name: 'Categories'}).click();
  await expect(bar.getByRole('link', {name: 'Categories'})).toHaveAttribute('aria-current', 'page');
  await expect(back).toHaveCount(0);
  await page.goto('/#manage');
  await expect(page).toHaveURL(/#settings$/);
  await expect(title(page)).toHaveText('Settings');
  await expect(main.getByRole('link', {name: 'Exchange Rates'})).toBeVisible();
  await expect(main).not.toContainText(/Categories|Manage/);
  // The list of estimates was part of Transactions. Back does not lead to the old address again.
  await page.goto('/#estimates');
  await expect(page).toHaveURL(/#transactions$/);
  await expect(title(page)).toHaveText('Transactions');
  await expect(page.getByText('No Transactions')).toBeVisible();
});

for (const language of ['en', 'th'] as const) test(`the logo stands at the start of the bar, as in the loan app, and everything in the bar fits beside it (${language})`, async ({page, context}) => {
  test.slow();
  const alex = await addPerson(language, {called: 'Alex', isSuper: true}), sam = await addPerson(language, {called: 'Sam'}), bank = await seed(alex, async at => {await at.account('Cash'); return at.account('Household savings account', {opening: 1_000_000})}), theirs = await seed(sam, async at => {await at.account('Purse'); return at.account('Household savings account', {opening: 1_000_000})});
  const logo = page.locator('.topbar .app-icon');
  /** What is wrong in the bar with its title in it: too far left or right, over one another, or cut. Offline and in the other person's app, too. */
  const look = () => page.evaluate(() => {
    // The title is in the bar once the large one has gone under it, and the pill is short then on the smallest screens.
    document.querySelector('.app')?.setAttribute('data-title-collapsed', '');
    const bar = document.querySelector('.topbar') as HTMLElement, name = bar.querySelector('h1') as HTMLElement, wrong: string[] = [];
    const parts = [...bar.querySelectorAll(':scope > :not(.view-strip, .topbar-actions), .topbar-actions > *')].filter(node => node.checkVisibility()).map(node => ({what: node.className || node.tagName, box: node.getBoundingClientRect()}));
    parts.forEach(({what, box}, index) => {
      if (box.left < 11.5 || box.right > innerWidth - 11.5) wrong.push(`${what} is at the edge`);
      if (index && box.left < parts[index - 1].box.right - .5) wrong.push(`${what} is over ${parts[index - 1].what}`);
      if (Math.abs(box.top + box.height / 2 - (parts[0].box.top + parts[0].box.height / 2)) > 2) wrong.push(`${what} is in another line`);
    });
    if (name.scrollWidth > name.clientWidth + 1) wrong.push(`cut: ${name.textContent}`);
    return wrong;
  });
  await open(page, alex, 'overview', [sam]);
  for (const mode of ['own', 'offline', 'read only', 'full control', 'full control, offline']) {
    await context.setOffline(false);
    await expect(page.locator('.offline-pill')).toHaveCount(0);
    if (mode === 'read only' || mode === 'full control') {
      await page.setViewportSize({width: 1280, height: 800});
      await page.evaluate(() => {document.documentElement.style.fontSize = ''; document.documentElement.style.fontFamily = ''});
      if (mode === 'full control') {await page.locator('.view-exit').click(); await expect(page.locator('.view-strip')).toHaveCount(0)}
      await openWallet(page, sam, mode === 'full control');
    }
    if (mode.endsWith('offline')) {await context.setOffline(true); await expect(page.locator('.offline-pill')).toHaveCount(1)}
    const base = mode === 'own' || mode === 'offline' ? '' : 'view/', account = base ? theirs : bank;
    // Each screen is opened once, because WebKit stops answering to many changes of the address in a short time.
    for (const screen of ['overview', 'transactions', 'income', 'more', 'accounts', `account/${account}`]) {
      await page.setViewportSize({width: 320, height: 667});
      await page.evaluate(to => {location.hash = to}, base + screen);
      for (const font of ['', '"DejaVu Sans"']) for (const [width, size] of [[320, ''], [320, '212.5%'], [375, ''], [375, '212.5%'], [390, '212.5%'], [430, '212.5%'], [820, ''], [1280, '']] as const) {
        if (screen === 'more' && width > 1050) continue;
        await page.setViewportSize({width, height: 667});
        await page.evaluate(([size, font]) => {document.documentElement.style.fontSize = size; document.documentElement.style.fontFamily = font}, [size, font]);
        const where = `${mode}, ${screen.split('/')[0]}, ${width} px, text ${size || '100%'} ${font}`, inside = !['overview', 'transactions', 'income', 'more'].includes(screen) && width <= 1050;
        await expect(page.locator('.topbar > .round-button'), where).toHaveCount(inside || screen.startsWith('account/') ? 1 : 0);
        if (inside) await expect(logo, where).toBeHidden();
        else {
          const side = width > 1050 ? 36 : 32;
          await expect(logo, where).toBeVisible();
          // It comes with the wide layout, a moment after the window has changed.
          await expect(logo, where).toBeVisible();
          await expect.poll(() => logo.boundingBox(), where).toMatchObject({width: side, height: side, ...(!screen.startsWith('account/') && {x: width > 1050 ? 16 : 12})});
        }
        // The name of an account can be longer than any bar.
        const found = async () => (await look()).filter(what => !(screen.startsWith('account/') && what.startsWith('cut')));
        await expect.poll(found, where).toEqual([]);
      }
    }
  }
});
