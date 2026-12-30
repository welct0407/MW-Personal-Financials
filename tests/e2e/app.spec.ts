import {API_ORIGIN} from './addresses.ts';
import {connectOwner} from '../db/connections.ts';
import {goTo, press, tap} from './ledger.ts';
import {addPerson, expect, signIn, test, unique} from './people.ts';
import type {Page} from '@playwright/test';

const title = (page: Page) => page.getByRole('heading', {level: 1});
const sheet = (page: Page) => page.getByRole('dialog');
const save = (page: Page) => press(page, 'Save');
const row = (page: Page, name: string) => page.getByRole('listitem').filter({hasText: name});
async function open(page: Page, email: string, screen = '') {
  await page.goto(`/#${screen}`);
  await signIn(page, email);
  await expect(page.getByRole('navigation')).toBeVisible();
}
const addButton = (page: Page) => page.getByRole('button', {name: 'Add Account', exact: true}).first();
/** From the list of accounts to the sheet with an account's details. */
async function edit(page: Page, name: string) {
  await row(page, name).getByRole('link').click();
  await expect(title(page)).toHaveText(name);
  await page.getByRole('button', {name: 'Edit', exact: true}).click();
}
async function addAccount(page: Page, name: string) {
  await addButton(page).click();
  await sheet(page).getByLabel('Name', {exact: true}).fill(name);
  await save(page);
  await expect(sheet(page)).toHaveCount(0);
}
const rowsNamed = async (name: string): Promise<number> => {
  const owner = await connectOwner();
  try { return Number((await owner.query('SELECT count(*) AS n FROM app.accounts WHERE name = $1', [name])).rows[0].n); } finally { await owner.end(); }
};

test('accounts, categories and settings are kept', async ({page, person}) => {
  const wallet = unique('Wallet'), purse = unique('Purse'), pets = unique('Pets');
  await open(page, person.email, 'accounts');
  // Add: the name has the focus, and the person's currency is filled in.
  await page.getByRole('main').getByRole('button', {name: 'Add Account'}).click();
  await expect(sheet(page).getByLabel('Name', {exact: true})).toBeFocused();
  await expect(sheet(page).getByRole('button', {name: 'Save', exact: true})).toBeDisabled();
  await expect(sheet(page).getByLabel('Currency')).toHaveValue('THB');
  await sheet(page).getByLabel('Name', {exact: true}).fill(wallet);
  await sheet(page).getByLabel('Type').selectOption('Cash');
  await sheet(page).getByLabel('Currency').selectOption('JPY');
  await save(page);
  // The button that opened the sheet went with the empty list.
  await expect(title(page)).toBeFocused();
  await expect(row(page, wallet)).toContainText(`${wallet}0 JPY`);
  // Edit: the currency is fixed.
  await edit(page, wallet);
  await expect(sheet(page).getByRole('heading', {name: 'Edit Account'})).toBeFocused();
  await expect(sheet(page)).toContainText('Currency can’t be changed.');
  await expect(sheet(page).getByRole('combobox', {name: 'Currency'})).toHaveCount(0);
  await sheet(page).getByLabel('Name', {exact: true}).fill(purse);
  await save(page);
  await expect(title(page)).toHaveText(purse);
  await page.getByRole('link', {name: 'Back'}).click();
  await expect(row(page, purse)).toContainText(`${purse}0 JPY`);
  // Archive, undo, archive again and restore from the archived list.
  for (const back of ['Undo', 'Restore']) {
    await edit(page, purse);
    await tap(sheet(page).getByRole('button', {name: 'Archive Account'}));
    await expect(page.getByRole('status').filter({hasText: 'Account archived'})).toBeVisible();
    await expect(row(page, purse)).toHaveCount(0);
    if (back === 'Restore') {
      await page.getByRole('switch', {name: 'Show Archived'}).check();
      await row(page, purse).getByRole('button', {name: `Restore ${purse}`}).click();
      await expect(row(page, purse).getByRole('button', {name: /Restore/})).toHaveCount(0);
    } else await page.getByRole('button', {name: 'Undo'}).click();
    await expect(row(page, purse).getByRole('link')).toBeVisible();
  }
  // Settings and categories.
  await goTo(page, 'Settings');
  await expect(title(page)).toHaveText('Settings');
  // On the title, or still on the link of the sidebar that led here.
  await expect(page.locator('h1:focus, nav a[aria-current]:focus')).toHaveCount(1);
  await page.getByLabel('Default Currency').selectOption('EUR');
  await expect(page.getByLabel('Default Currency')).toBeEnabled();
  await goTo(page, 'Categories');
  await page.getByRole('radio', {name: 'Income'}).click();
  await expect(row(page, 'Salary')).toBeVisible();
  await page.getByRole('button', {name: 'Add Category'}).click();
  await sheet(page).getByLabel('English Name').fill(pets);
  await save(page);
  await expect(row(page, pets)).toBeVisible();
  await expect(page.getByRole('listitem').last()).toContainText('Other income');
  await goTo(page, 'Settings');
  // Thai applies at once and is there after opening the app again.
  await page.getByRole('radio', {name: 'ไทย'}).click();
  await expect(title(page)).toHaveText('การตั้งค่า');
  await page.reload();
  await expect(title(page)).toHaveText('การตั้งค่า');
  await expect(page.locator('html')).toHaveAttribute('lang', 'th');
  await expect(page.getByLabel('สกุลเงินเริ่มต้น')).toHaveValue('EUR');
  await page.goto('/#accounts');
  await expect(row(page, purse)).toContainText('JPY');
});

test('nobody sees what another person has entered', {tag: '@desktop-iphone'}, async ({page, person, browser}) => {
  const name = unique('Private');
  await open(page, person.email, 'accounts');
  await addAccount(page, name);
  await expect(row(page, name)).toBeVisible();
  const other = await (await browser.newContext({baseURL: test.info().project.use.baseURL})).newPage();
  await open(other, (await addPerson()).email, 'accounts');
  await expect(other.getByRole('heading', {name: 'No Accounts'})).toBeVisible();
  await expect(other.getByText(name)).toHaveCount(0);
  await other.context().close();
});

test('the archived notice is in view after archiving from the end of a long list', async ({page, person}) => {
  const name = unique('Zz last');
  await page.setViewportSize({width: 440, height: 500});
  await open(page, person.email, 'accounts');
  await addButton(page).click();
  await sheet(page).getByLabel('Name', {exact: true}).fill(name);
  await sheet(page).getByLabel('Type').selectOption('Other');
  await save(page);
  for (const [width, height] of [[440, 500], [1180, 500]]) {
    await page.setViewportSize({width, height});
    // Long enough to scroll, however many accounts other tests have made.
    await page.addStyleTag({content: '.group { margin-top: 700px }'});
    await edit(page, name);
    await tap(sheet(page).getByRole('button', {name: 'Archive Account'}));
    const undo = page.getByRole('button', {name: 'Undo'});
    await expect(undo).toBeInViewport({ratio: 1});
    // Not under the top bar.
    expect((await undo.boundingBox())?.y).toBeGreaterThan(50);
    await undo.click();
    await expect(row(page, name)).toBeVisible();
  }
});

test('nothing personal stays on the device, and signing out clears the screen', async ({page, person}) => {
  const name = unique('Private');
  await open(page, person.email, 'accounts');
  await addAccount(page, name);
  await page.evaluate(() => navigator.serviceWorker?.ready);
  await page.reload();
  await expect(row(page, name)).toBeVisible();
  const kept = await page.evaluate(async () => {
    const cached = [];
    for (const key of await caches.keys()) for (const request of await (await caches.open(key)).keys()) cached.push(request.url);
    return {cached, local: {...localStorage}, session: {...sessionStorage}, databases: (await indexedDB.databases()).map(({name}) => name)};
  });
  expect(kept.cached.filter(url => url.startsWith(API_ORIGIN))).toEqual([]);
  // The test sign-in's own entry stands in for Google's.
  expect({local: kept.local, session: kept.session, databases: kept.databases}).toEqual({local: {'test-sign-in': person.email}, session: {}, databases: ['mw-wallet']});
  await goTo(page, 'Settings');
  await page.getByRole('button', {name: 'Sign Out'}).click();
  await expect(sheet(page).getByRole('button', {name: 'Cancel'})).toBeFocused();
  await tap(sheet(page).getByRole('button', {name: 'Sign Out'}));
  await expect(page.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
  await expect(page.locator('body')).not.toContainText(person.name);
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test('a changed form asks before it is left', async ({page, person}) => {
  await open(page, person.email, 'accounts');
  const add = addButton(page), form = page.getByRole('dialog', {name: 'Add Account'});
  await add.click();
  await page.keyboard.press('Escape');
  await expect(form).toHaveCount(0);
  await expect(add).toBeFocused();
  await add.click();
  await form.getByLabel('Name', {exact: true}).fill('Half');
  await page.keyboard.press('Escape');
  await tap(page.getByRole('button', {name: 'Keep Editing'}));
  await expect(form.getByLabel('Name', {exact: true})).toHaveValue('Half');
  await tap(form.getByRole('button', {name: 'Cancel'}));
  await tap(page.getByRole('button', {name: 'Discard Changes'}));
  await expect(page.locator('dialog')).toHaveCount(0);
});

test.describe('by touch', () => {
  test.use({hasTouch: true});
  test('swiping a sheet down closes it, or asks when something was changed', async ({page, person, browserName}) => {
    test.skip(browserName !== 'chromium', 'Playwright can swipe in Chromium only');
    await page.setViewportSize({width: 440, height: 850});
    await open(page, person.email, 'accounts');
    const touch = await page.context().newCDPSession(page), form = page.getByRole('dialog', {name: 'Add Account'});
    const swipe = async (to: number) => {
      await expect.poll(async () => (await form.boundingBox())?.y).toBe(12);
      await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: 220, y: 45}]});
      for (let y = 45; y <= to; y += 20) await touch.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: 220, y}]});
      await touch.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
    };
    await addButton(page).click();
    await swipe(80);
    await expect(form).toBeVisible();
    await form.getByLabel('Name', {exact: true}).fill('Half');
    await swipe(500);
    await tap(page.getByRole('button', {name: 'Keep Editing'}));
    await form.getByLabel('Name', {exact: true}).fill('');
    await swipe(500);
    await expect(page.locator('dialog')).toHaveCount(0);
  });
});

test.describe('with a broken connection or a change elsewhere', () => {
  // The service worker would hide the requests from page.route.
  test.use({serviceWorkers: 'block'});

  test('a lost answer is asked for again with the same request, and saved once', async ({page, person}) => {
    const name = unique('Once'), sent: string[] = [];
    await open(page, person.email, 'accounts');
    await page.route('**/api/commands', async route => {
      sent.push(route.request().postDataJSON().requestId);
      if (sent.length > 1) return route.continue();
      await route.fetch();
      await route.abort('connectionreset');
    });
    await addButton(page).click();
    await sheet(page).getByLabel('Name', {exact: true}).fill(name);
    await save(page);
    await expect(sheet(page).getByRole('alert')).toContainText('No reply');
    await expect(sheet(page).getByRole('button', {name: 'Try Again'})).toBeFocused();
    await expect(sheet(page).getByRole('button', {name: 'Save', exact: true})).toBeDisabled();
    await tap(sheet(page).getByRole('button', {name: 'Try Again'}));
    await expect(sheet(page)).toHaveCount(0);
    await expect(row(page, name)).toBeVisible();
    expect(sent).toHaveLength(2);
    expect(sent[1]).toBe(sent[0]);
    expect(await rowsNamed(name)).toBe(1);
  });

  test('a form left without an answer shows what was really saved', {tag: '@desktop-iphone'}, async ({page, person}) => {
    const name = unique('Left');
    await open(page, person.email, 'accounts');
    await page.route('**/api/commands', async route => {await route.fetch(); await route.abort('connectionreset')});
    await addButton(page).click();
    await sheet(page).getByLabel('Name', {exact: true}).fill(name);
    await save(page);
    await tap(sheet(page).getByRole('button', {name: 'Cancel'}));
    await expect(row(page, name)).toBeVisible();
  });

  test('a change on another device is shown before the person changes it again', {tag: '@desktop-iphone'}, async ({page, person, browser}) => {
    const name = unique('Shared'), theirs = unique('Theirs'), mine = unique('Mine');
    await open(page, person.email, 'accounts');
    await addAccount(page, name);
    await edit(page, name);
    const other = await (await browser.newContext({baseURL: test.info().project.use.baseURL})).newPage();
    await open(other, person.email, 'accounts');
    await edit(other, name);
    await sheet(other).getByLabel('Name', {exact: true}).fill(theirs);
    await save(other);
    await expect(title(other)).toHaveText(theirs);
    await other.context().close();
    const field = sheet(page).getByLabel('Name', {exact: true});
    await field.fill(mine);
    await save(page);
    await expect(sheet(page).getByRole('alert')).toContainText('Changed on another device.');
    await expect(field).toHaveValue(mine);
    await tap(sheet(page).getByRole('button', {name: 'Load Latest'}));
    await expect(field).toHaveValue(theirs);
    await field.fill(mine);
    await save(page);
    await expect(title(page)).toHaveText(mine);
  });

  test('a name in use is explained at the field, and a failed setting goes back', async ({page, person}) => {
    const name = unique('Taken');
    await open(page, person.email, 'accounts');
    await addAccount(page, name);
    await addButton(page).click();
    const field = sheet(page).getByLabel('Name', {exact: true});
    // A character nobody can see is left out by the app, or else refused by the API: either way it never makes a second name.
    await field.fill(`${name}\uFE0F`);
    await save(page);
    await expect(field).toHaveAccessibleDescription('Use only letters, numbers and common symbols.');
    await field.fill(`\u00AD${name.toUpperCase()}`);
    await save(page);
    await expect(field).toHaveAccessibleDescription('Choose a name not already in use.');
    await expect(field).toBeFocused();
    await field.fill(unique('Free'));
    await save(page);
    await expect(sheet(page)).toHaveCount(0);

    await goTo(page, 'Settings');
    let lost = true;
    await page.route('**/api/commands', route => lost ? route.abort('connectionreset') : route.continue());
    const currency = page.getByLabel('Default Currency');
    await currency.selectOption('USD');
    await expect(page.getByRole('alert')).toContainText('No reply');
    await expect(currency).toHaveValue('THB');
    lost = false;
    await page.getByRole('button', {name: 'Try Again'}).click();
    await expect(currency).toHaveValue('USD');
  });

  test('a setting that fails after leaving Settings is reported, and tried again', {tag: '@desktop-iphone'}, async ({page, person}) => {
    await open(page, person.email, 'settings');
    let gate = Promise.withResolvers<void>(), answer: 'lost' | 'refused' | 'saved' = 'lost';
    await page.route('**/api/commands', async route => {
      await gate.promise;
      if (answer === 'lost') return route.abort('connectionreset');
      if (answer === 'saved') return route.continue();
      await route.fulfill({status: 409, json: {code: 'request_id_reused', requestId: 'x'}, headers: {'access-control-allow-origin': '*'}});
    });
    const currency = page.getByLabel('Default Currency'), notice = page.getByRole('status').filter({hasText: 'Settings not saved.'}), again = notice.getByRole('button', {name: 'Try Again'});
    const chooseAndLeave = async (code: string) => {
      gate = Promise.withResolvers<void>();
      const asked = page.waitForRequest('**/api/commands');
      await currency.selectOption(code);
      await asked;
      await goTo(page, 'Accounts');
      await expect(title(page)).toHaveText('Accounts');
      await expect(notice).toHaveCount(0);
      gate.resolve();
      await expect(notice).toBeVisible();
    };
    await chooseAndLeave('USD');
    // Without an answer it stays, on every screen, until it is settled.
    await page.getByRole('link', {name: 'Overview'}).click();
    answer = 'saved';
    await again.click();
    await expect(notice).toHaveCount(0);
    await goTo(page, 'Settings');
    await expect(currency).toHaveValue('USD');
    // A refusal has nothing to try again, and goes once it has been read.
    answer = 'refused';
    await chooseAndLeave('EUR');
    await expect(again).toHaveCount(0);
    await goTo(page, 'Settings');
    await expect(currency).toHaveValue('USD');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('a setting that saves clears the error of the other one', {tag: '@desktop-iphone'}, async ({page, person}) => {
    await open(page, person.email, 'settings');
    let refuse = true;
    await page.route('**/api/commands', route => refuse ? route.fulfill({status: 409, json: {code: 'request_id_reused', requestId: 'x'}, headers: {'access-control-allow-origin': '*'}}) : route.continue());
    await page.getByLabel('Default Currency').selectOption('USD');
    await expect(page.getByRole('alert')).toBeVisible();
    refuse = false;
    await page.getByRole('radio', {name: 'ไทย'}).click();
    await expect(title(page)).toHaveText('การตั้งค่า');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('an outage keeps the sign-in, and an ended sign-in asks for a new one', async ({page, person}) => {
    let answer: {status: number; code: string} | null = {status: 503, code: 'session_check_unavailable'};
    await page.route('**/api/*', route => answer ? route.fulfill({status: answer.status, json: {code: answer.code, requestId: 'x'}, headers: {'access-control-allow-origin': '*'}}) : route.continue());
    await page.goto('/');
    await signIn(page, person.email);
    await expect(title(page)).toHaveText('Unable to Check Sign-In');
    await expect(title(page)).toBeFocused();
    answer = null;
    await page.getByRole('button', {name: 'Try Again'}).click();
    await expect(title(page)).toHaveText('Overview');
    answer = {status: 401, code: 'session_invalid'};
    await goTo(page, 'Settings');
    await page.getByLabel('Default Currency').selectOption('USD');
    await expect(page.getByRole('status').filter({hasText: 'Your sign-in has ended.'})).toBeVisible();
    await expect(page.locator('body')).not.toContainText(person.name);
  });
});

test('someone who is not on the list gets no further', {tag: '@desktop-iphone'}, async ({page}) => {
  await page.goto('/');
  // Closing the Google window is explained.
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', {name: 'Sign in with Google'}).click();
  await expect(page.getByRole('alert')).toContainText('Google window was closed');
  await signIn(page, 'stranger@example.test');
  await expect(title(page)).toHaveText('This Account Has No Access');
  await expect(page.locator('main')).toContainText('stranger@example.test');
  await page.getByRole('button', {name: 'Sign Out'}).click();
  await expect(page.getByRole('button', {name: 'Sign in with Google'})).toBeVisible();
});

test.describe('on a device in Thai', () => {
  test.use({locale: 'th-TH'});
  test('the sign-in is in Thai', {tag: '@desktop-iphone'}, async ({page}) => {
    await page.goto('/');
    await expect(page.getByRole('button', {name: 'ลงชื่อเข้าใช้ด้วย Google'})).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'th');
  });
});

for (const language of ['en', 'th'] as const) {
  test(`the labels of the navigation and of the buttons over it fit with room to spare, also at twice the text size (${language})`, async ({page}) => {
    await open(page, (await addPerson(language)).email);
    for (const size of ['', '212.5%']) for (const [width, height] of [[320, 690], [375, 750], [390, 760], [402, 790], [440, 850], [820, 1106], [1180, 746], [1440, 900]]) {
      await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
      await page.setViewportSize({width, height});
      await expect(page.getByRole('navigation').getByRole('link')).toHaveCount(width > 1050 ? 6 : 4);
      // With room to spare, because the font of a real iPhone has other widths.
      const tight = await page.locator('nav :is(a, button) > span, .adder > span').evaluateAll(labels => labels.map(label => {
        const range = document.createRange();
        range.selectNodeContents(label);
        const {left, right} = (label.parentElement as HTMLElement).getBoundingClientRect(), text = range.getBoundingClientRect();
        const beside = label.previousElementSibling as Element, room = beside.getBoundingClientRect().right <= text.left ? right - text.left : right - left;
        return {label: label.textContent, spare: room / text.width - 1};
      }).filter(({spare}) => spare < .06));
      expect(tight, `${width} px`).toEqual([]);
    }
  });

  test(`every control is at least 44 px and nothing is wider than the screen (${language})`, async ({page}) => {
    const name = unique('Size');
    await open(page, (await addPerson(language)).email, 'accounts');
    const small = async (where: string) => {
      const found = await page.evaluate(() => [...document.querySelectorAll('button, a, select, input[type=text], input[type=search], label:has(input)')].filter(node => node.checkVisibility() && !node.closest('footer')).flatMap(node => {
        const {width, height} = node.getBoundingClientRect();
        return width < 43.9 || height < 43.9 ? [`${node.tagName} ${node.textContent} ${width}x${height}`] : [];
      }));
      expect(found, where).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), where).toBe(true);
    };
    await page.getByRole('main').getByRole('button').click();
    await page.locator('dialog input[type=text]').first().fill(name);
    await small('sheet');
    await tap(page.locator('dialog [type=submit]'));
    await expect(page.locator('dialog')).toHaveCount(0);
    await small('accounts');
    await page.locator('.adder').first().click();
    await small('entry sheet');
    await page.keyboard.press('Escape');
    await page.getByRole('listitem').filter({hasText: name}).getByRole('link').click();
    await small('account');
    for (const [hash, title] of [['settings', /Settings|การตั้งค่า/], ['categories', /Categories|หมวดหมู่/]] as const) {
      await page.goto(`/#${hash}`);
      await expect(page.getByRole('heading', {level: 1})).toHaveText(title);
      await small(hash);
    }
  });
}

test('an address that changes while the app is being drawn is followed', {tag: '@desktop-iphone'}, async ({page, person}) => {
  // The moment before the app listens for the next one. Nothing says that it changed.
  await page.addInitScript(() => {
    const listen = window.addEventListener.bind(window);
    let early = true;
    window.addEventListener = (type: string, ...rest: [EventListenerOrEventListenerObject]) => {
      if (type === 'hashchange' && early) {early = false; history.replaceState(null, '', '#settings')}
      listen(type, ...rest);
    };
  });
  await page.goto('/#transactions');
  await signIn(page, person.email);
  await expect(title(page)).toHaveText('Settings');
});
