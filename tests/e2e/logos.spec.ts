// The round logo of an account: chosen on the form, kept with the account, and seen wherever the account is. All pictures are made here.
import type {Locator, Page} from '@playwright/test';
import {address, type Colour, LOGO, png} from '../db/pictures.ts';
import {copied, reopen, rewrite, updating} from './copy.ts';
import {addAccount, done, goTo, misfits, open, openWallet, other, press, row, sheet, tap, title} from './ledger.ts';
import {addPerson, command, expect, test} from './people.ts';
import {seed} from './seed.ts';

// The service worker would hide the requests from page.route.
test.use({serviceWorkers: 'block'});
test.afterEach(async ({page}) => {for (const opened of page.context().pages()) await opened.unrouteAll({behavior: 'ignoreErrors'})});

const RED: Colour = [220, 20, 20], BLUE: Colour = [20, 40, 200], CLEAR: Colour = [0, 0, 0, 0];
const file = (buffer: Buffer, name = 'picture.png', mimeType = 'image/png') => ({name, mimeType, buffer});
/** The button, and what it opens: the device's own way to choose a file. */
async function choose(page: Page, ...picked: ReturnType<typeof file>[]) {
  const asked = page.waitForEvent('filechooser');
  await tap(sheet(page).getByRole('button', {name: 'Choose Picture'}));
  await (await asked).setFiles(picked);
}
const own = (within: Locator) => within.locator('.logo img');
/** The drawing of an account without a logo of its own. */
const drawn = (within: Locator) => within.locator('.logo svg').first().evaluate(node => node.innerHTML);
/** The size of the picture, and its colours at these places, from 0 to 1: "red", "blue", "white", or what it is instead. */
const colours = (picture: Locator, places: [x: number, y: number][]) => picture.evaluate(async (node, places) => {
  const image = node as HTMLImageElement, canvas = document.createElement('canvas'), pen = canvas.getContext('2d') as CanvasRenderingContext2D;
  await image.decode();
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  pen.drawImage(image, 0, 0);
  return [`${canvas.width} x ${canvas.height}`, ...places.map(([x, y]) => {
    const [red, green, blue, alpha] = pen.getImageData(Math.floor(x * canvas.width), Math.floor(y * canvas.height), 1, 1).data;
    return alpha < 255 ? 'clear' : red > 240 && green > 240 && blue > 240 ? 'white' : red > 180 && green < 70 && blue < 70 ? 'red' : blue > 160 && red < 70 && green < 90 ? 'blue' : `${red} ${green} ${blue}`;
  })];
}, places);
/** Every change that the page sends. */
function sent(page: Page) {
  const all: {operation: string; data: Record<string, unknown>}[] = [];
  page.on('request', request => {if (request.url().endsWith('/api/commands') && request.method() === 'POST') all.push(request.postDataJSON())});
  return all;
}
const edit = async (page: Page, name: string) => {
  await row(page, name).getByRole('link').click();
  await expect(title(page)).toHaveText(name);
  await page.getByRole('button', {name: 'Edit', exact: true}).click();
};

test('a picture is chosen for an account, seen wherever the account is, and taken away again', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const commands = sent(page), main = page.getByRole('main');
  await open(page, person);
  await page.getByRole('button', {name: 'Add Account'}).first().click();
  // Until there is one, the picture is that of the type.
  const types = new Map<string, string>();
  for (const type of ['Cash', 'Bank', 'Card', 'Loan', 'Other']) {
    await sheet(page).getByLabel('Type').selectOption(type);
    types.set(await drawn(sheet(page)), type);
  }
  expect([...types.values()]).toEqual(['Cash', 'Bank', 'Card', 'Loan', 'Other']);
  await expect(sheet(page).getByRole('button', {name: 'Remove Picture'})).toHaveCount(0);
  // Of a wide picture the middle counts, and below what is transparent it is white.
  await choose(page, file(png(300, 100, (x, y) => x < 100 || x >= 200 ? RED : y < 50 ? BLUE : CLEAR)));
  await expect(own(sheet(page))).toHaveAttribute('src', /^data:image\/png;base64,/);
  await expect(own(sheet(page))).toHaveAttribute('alt', '');
  expect(await colours(own(sheet(page)), [[.03, .1], [.97, .1], [.5, .3], [.5, .8], [.03, .97]])).toEqual(['144 x 144', 'blue', 'blue', 'blue', 'white', 'white']);
  await sheet(page).getByLabel('Type').selectOption('Bank');
  await expect(own(sheet(page))).toBeVisible();
  await sheet(page).getByLabel('Name', {exact: true}).fill('Vault');
  await press(page, 'Save');
  await done(page);
  const logo = String(commands[0].data.logo);
  expect(logo).toMatch(/^data:image\/png;base64,/);
  await expect(own(row(page, 'Vault'))).toHaveAttribute('src', logo);
  await addAccount(page, 'Purse', {type: 'Cash'});
  // One without a logo does not say so.
  expect(commands[1].data).not.toHaveProperty('logo');
  await page.reload();
  await expect(own(row(page, 'Vault'))).toHaveAttribute('src', logo);
  expect(types.get(await drawn(row(page, 'Purse')))).toBe('Cash');
  await page.evaluate(() => {location.hash = 'net-worth'});
  await expect(title(page)).toHaveText('Net Worth');
  await expect(own(row(page, 'Vault'))).toHaveAttribute('src', logo);
  expect(types.get(await drawn(row(page, 'Purse')))).toBe('Cash');
  await goTo(page, 'Accounts');
  await edit(page, 'Vault');
  await expect(own(main.locator('.balance'))).toHaveAttribute('src', logo);
  // A change of the name alone leaves the logo out, so it stays what it is.
  await sheet(page).getByLabel('Name', {exact: true}).fill('Vault two');
  await press(page, 'Save');
  await done(page);
  expect(commands[2].data).not.toHaveProperty('logo');
  await expect(own(main.locator('.balance'))).toHaveAttribute('src', logo);
  await page.getByRole('button', {name: 'Edit', exact: true}).click();
  await press(page, 'Remove Picture');
  await expect(sheet(page).getByRole('button', {name: 'Choose Picture'})).toBeFocused();
  await expect(sheet(page).getByRole('button', {name: 'Remove Picture'})).toHaveCount(0);
  expect(types.get(await drawn(sheet(page)))).toBe('Bank');
  // That is a change like any other: it is asked about.
  await press(page, 'Cancel');
  await tap(page.getByRole('button', {name: 'Keep Editing'}));
  await press(page, 'Save');
  await done(page);
  expect(commands[3].data.logo).toBe('');
  await expect(main.locator('.balance .logo svg')).toBeVisible();
  // An archived one has its picture, too.
  await command(person, 'account.update', {accountId: commands[0].data.accountId, name: 'Vault', accountType: 'bank', logo: LOGO}, {expectedVersion: 3});
  await command(person, 'account.archive', {accountId: commands[0].data.accountId}, {expectedVersion: 4});
  await page.reload();
  await goTo(page, 'Accounts');
  await page.getByRole('switch', {name: 'Show Archived'}).click();
  await expect(own(row(page, 'Vault'))).toHaveAttribute('src', LOGO);
});

test('a photo is turned as the camera says and made small enough, and what is no picture leaves everything as it was', {tag: '@desktop-iphone'}, async ({page, person, browserName}) => {
  await seed(person, at => at.account('Vault', {logo: LOGO}));
  await open(page, person);
  await edit(page, 'Vault');
  /** A picture as this browser writes it. */
  const written = async (type: string, noise = false) => Buffer.from((await page.evaluate(([type, noise]) => {
    const canvas = document.createElement('canvas'), pen = canvas.getContext('2d') as CanvasRenderingContext2D, side = 400;
    canvas.width = side;
    canvas.height = side;
    pen.fillStyle = '#dc1414';
    pen.fillRect(0, 0, side, side / 2);
    pen.fillStyle = '#1428c8';
    pen.fillRect(0, side / 2, side, side / 2);
    if (noise) for (let at = 0; at < side * side / 4; at++) {pen.fillStyle = `hsl(${at * 137 % 360} ${at % 100}% ${at * 7 % 100}%)`; pen.fillRect(at * 2 % side, Math.floor(at * 2 / side) * 2, 2, 2)}
    return canvas.toDataURL(type as string, .95).split(',')[1];
  }, [type, noise] as const)), 'base64');
  const photo = await written('image/jpeg'), tell = Buffer.from([0xff, 0xe1, 0, 34, ...Buffer.from('Exif\0\0MM\0*\0\0\0\x08\0\x01', 'latin1'), 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0]);
  // Held upright, the camera wrote it lying on its side: what was on top is on the right.
  await choose(page, file(Buffer.concat([photo.subarray(0, 2), tell, photo.subarray(2)]), 'photo.jpg', 'image/jpeg'));
  await expect(own(sheet(page))).not.toHaveAttribute('src', LOGO);
  expect(await colours(own(sheet(page)), [[.8, .2], [.8, .8], [.2, .2], [.2, .8]])).toEqual(['144 x 144', 'red', 'red', 'blue', 'blue']);
  // With much in it, it is a JPEG.
  await choose(page, file(await written('image/png', true)));
  await expect(own(sheet(page))).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
  const busy = await own(sheet(page)).getAttribute('src') as string;
  expect(busy.length).toBeGreaterThan(4_000);
  expect(busy.length).toBeLessThanOrEqual(16_384);
  if (browserName === 'chromium') {
    await choose(page, file(await written('image/webp'), 'picture.webp', 'image/webp'));
    await expect(own(sheet(page))).not.toHaveAttribute('src', busy);
    expect(await colours(own(sheet(page)), [[.5, .2], [.5, .8]])).toEqual(['144 x 144', 'red', 'blue']);
  }
  const before = await own(sheet(page)).getAttribute('src') as string, wrong = sheet(page).getByRole('alert');
  for (const bad of [file(Buffer.from('Not a picture')), file(png(40).subarray(0, 30)), file(Buffer.alloc(0))]) {
    await choose(page, bad);
    await expect(wrong).toHaveText('This picture can’t be used. Choose another.');
    await expect(sheet(page).getByRole('button', {name: 'Choose Picture'})).toHaveAccessibleDescription('This picture can’t be used. Choose another.');
    await expect(own(sheet(page))).toHaveAttribute('src', before);
  }
  // The same file can be chosen twice, and then the words are gone.
  const good = file(png(40, 40, () => BLUE));
  await choose(page, good);
  await expect(wrong).toHaveCount(0);
  await expect(own(sheet(page))).not.toHaveAttribute('src', before);
  const chosen = await own(sheet(page)).getAttribute('src') as string;
  await press(page, 'Remove Picture');
  await choose(page, good);
  await expect(own(sheet(page))).toHaveAttribute('src', chosen);
  // Leaving the device's own window without a file is said to the page as well. It is not about the form.
  await sheet(page).locator('input[type=file]').dispatchEvent('cancel', {bubbles: true});
  await expect(sheet(page)).toHaveCount(1);
  await expect(sheet(page)).toHaveAccessibleName('Edit Account');
  await press(page, 'Save');
  await done(page);
  await page.reload();
  await expect(own(page.getByRole('main').locator('.balance'))).toHaveAttribute('src', chosen);
});

test('Save waits for the picture, which waits for nothing that was typed, and while saving it is shut', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const commands = sent(page);
  await open(page, person);
  await page.getByRole('button', {name: 'Add Account'}).first().click();
  const save = sheet(page).getByRole('button', {name: 'Save', exact: true}), name = sheet(page).getByLabel('Name', {exact: true}), pick = sheet(page).getByRole('button', {name: 'Choose Picture'});
  await name.fill('Vau');
  await page.evaluate(() => {
    const {promise, resolve} = Promise.withResolvers<void>(), decode = window.createImageBitmap.bind(window);
    Object.assign(window, {ready: resolve, createImageBitmap: async (source: Blob) => {await promise; return decode(source)}});
  });
  await choose(page, file(png(40)));
  await expect(save).toBeDisabled();
  await name.fill('Vault');
  await page.evaluate(() => {(window as unknown as {ready: () => void}).ready()});
  await expect(save).toBeEnabled();
  await expect(name).toHaveValue('Vault');
  let go = () => {};
  const held = new Promise<void>(resolve => {go = resolve});
  await page.route('**/api/commands', async route => {await held; await route.continue()});
  await press(page, 'Save');
  await expect(pick).toBeDisabled();
  await expect(sheet(page).getByRole('button', {name: 'Remove Picture'})).toBeDisabled();
  go();
  await done(page);
  expect(commands.map(({data}) => [data.name, String(data.logo).slice(0, 22)])).toEqual([['Vault', 'data:image/png;base64,']]);
  await expect(own(row(page, 'Vault'))).toBeVisible();
});

test('when the account was changed elsewhere, the chosen picture stays until the latest is loaded', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const accountId = await seed(person, at => at.account('Vault'));
  await open(page, person);
  await edit(page, 'Vault');
  await choose(page, file(png(40)));
  const chosen = await own(sheet(page)).getAttribute('src') as string;
  await command(person, 'account.update', {accountId, name: 'Vault', accountType: 'bank', logo: LOGO}, {expectedVersion: 1});
  await press(page, 'Save');
  await expect(sheet(page).getByRole('alert')).toContainText('Changed on another device.');
  await expect(own(sheet(page))).toHaveAttribute('src', chosen);
  await press(page, 'Load Latest');
  await expect(own(sheet(page))).toHaveAttribute('src', LOGO);
  await choose(page, file(png(40)));
  await expect(own(sheet(page))).toHaveAttribute('src', chosen);
  await press(page, 'Save');
  await done(page);
  await expect(own(page.getByRole('main').locator('.balance'))).toHaveAttribute('src', chosen);
});

test('the logo is there when the app opens, and a copy from before there were any still opens', {tag: '@desktop-iphone'}, async ({page, person}) => {
  await seed(person, async at => {await at.account('Vault', {logo: LOGO, opening: 995_000}); await at.account('Purse', {type: 'cash', opening: 30_000})});
  await open(page, person);
  const {accounts} = await copied(page, copy => copy.netWorth.total === 1_025_000);
  expect(accounts.find(({name}) => name === 'Vault')?.logo).toBe(LOGO);
  const [opened] = await reopen(page, 'accounts');
  await expect(updating(opened)).toBeVisible();
  await expect(own(row(opened, 'Vault'))).toHaveAttribute('src', LOGO);
  await expect(row(opened, 'Purse').locator('.logo svg')).toBeVisible();
  await rewrite(opened, {accounts: accounts.map(({logo: _, ...account}) => account)});
  const [again] = await reopen(opened, 'accounts');
  await expect(updating(again)).toBeVisible();
  await expect(row(again, 'Vault')).toContainText('9,950 THB');
  await expect(row(again, 'Vault').locator('.logo svg')).toBeVisible();
});

test('whoever looks at the account sees its logo, and with full control changes it', {tag: '@desktop-iphone'}, async ({page, person}) => {
  const boss = await addPerson('en', {isSuper: true});
  await seed(person, at => at.account('Vault', {logo: LOGO}));
  await open(page, boss, 'overview', [person]);
  await openWallet(page, person);
  await goTo(page, 'Accounts');
  await expect(own(row(page, 'Vault'))).toHaveAttribute('src', LOGO);
  await page.getByRole('button', {name: /^Exit/}).click();
  await openWallet(page, person, true);
  await goTo(page, 'Accounts');
  await edit(page, 'Vault');
  await press(page, 'Remove Picture');
  await tap(sheet(page).getByRole('button', {name: /^Save/}));
  await done(page);
  await expect(page.getByRole('main').locator('.balance .logo svg')).toBeVisible();
  await other(page, async theirs => {
    await open(theirs, person);
    await expect(row(theirs, 'Vault').locator('.logo svg')).toBeVisible();
  });
});

for (const language of ['en', 'th'] as const) test(`logos are round and in line, and everything beside them fits at any text size, also in a wide font (${language})`, async ({page}) => {
  test.setTimeout(90_000);
  const person = await addPerson(language), main = page.getByRole('main');
  const vault = await seed(person, async at => {
    await at.account('Purse', {type: 'cash', opening: 32_000});
    await at.account('Card', {type: 'card', opening: -123_456_700});
    await at.account('Old', {logo: LOGO, archived: true, opening: 100});
    return at.account('A long name for a savings account', {logo: address(png(60, 60, () => [255, 255, 255])), opening: 12_345_678_900});
  });
  await page.route('**/api/loan-profit*', route => route.request().method() === 'OPTIONS' ? route.continue() : route.fulfill({headers: {'access-control-allow-origin': '*'}, json: {status: 'ok', unsettled: 1_234_500, owed: {status: 'ok', amount: 5_000_000}}}));
  await open(page, person);
  const fits = async (where: string) => {
    await page.evaluate(() => {document.documentElement.style.fontFamily = '"DejaVu Sans"'});
    for (const [width, size] of [[320, ''], [320, '212.5%'], [440, '150%'], [820, '212.5%'], [1180, '']] as const) {
      await page.setViewportSize({width, height: 750});
      await page.evaluate(value => {document.documentElement.style.fontSize = value}, size);
      expect(await misfits(page), `${where}, ${width} px, text ${size || '100%'}`).toEqual({wide: false, cut: []});
      const logos = await page.evaluate(() => [...document.querySelectorAll(document.querySelector('dialog:modal') ? 'dialog:modal .logo' : 'main .logo')].map(node => {
        const {width, height} = node.getBoundingClientRect(), text = node.parentElement?.querySelector('.row-text')?.getBoundingClientRect(), {borderRadius, overflow} = getComputedStyle(node);
        return {round: Math.abs(width - height) < .5 && borderRadius === '50%' && overflow === 'hidden', width: Math.round(width), beside: text ? Math.round(text.left - node.getBoundingClientRect().right) : null};
      }));
      expect(logos.length, where).toBeGreaterThan(0);
      for (const logo of logos) expect(logo, `${where}, ${width} px`).toEqual({round: true, width: where === 'form' ? 88 : size ? 44 : 36, beside: where === 'form' || where === 'account' ? null : 12});
    }
    await page.evaluate(() => {document.documentElement.style.fontSize = ''});
  };
  await expect(main.locator('.logo')).toHaveCount(3);
  await main.getByRole('switch').click();
  await expect(main.locator('.logo')).toHaveCount(4);
  await fits('accounts');
  await page.evaluate(id => {location.hash = `account/${id}`}, vault);
  await expect(main.locator('.balance .logo img')).toBeVisible();
  await fits('account');
  await page.locator('.topbar-actions button').click();
  await expect(sheet(page).locator('.logo-field button')).toHaveCount(2);
  await fits('form');
  await tap(sheet(page).locator('.sheet-cancel'));
  await page.evaluate(() => {location.hash = 'net-worth'});
  // Those of the loan business have a place of the same size.
  await expect(main.locator('.logo')).toHaveCount(6);
  await fits('net worth');
});
