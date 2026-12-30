import type {Page} from '@playwright/test';
import {add, done, misfits, open, other, press, row, sheet, tap} from './ledger.ts';
import {addPerson, expect, test, unique} from './people.ts';
import {month, seed} from './seed.ts';

// The service worker would hide the requests from page.route.
test.use({serviceWorkers: 'block'});
test.afterEach(({page}) => page.unrouteAll({behavior: 'ignoreErrors'}));

/** Every change that the page sends. */
function sent(page: Page) {
  const all: {data: Record<string, unknown>}[] = [];
  page.on('request', request => {if (request.url().endsWith('/api/commands') && request.method() === 'POST') all.push(request.postDataJSON())});
  return all;
}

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
  await press(page, 'Save');
  await done(page);
  expect(commands[0].data).toMatchObject({nameEn: pets, icon: 'pet'});
  const pet = await drawing(row(page, pets));
  expect([none, meals]).not.toContain(pet);
  // A change of the name alone leaves the icon out, so it stays what it is.
  await row(page, pets).getByRole('button').click();
  await expect(sheet(page).getByRole('radio', {name: 'Pet', exact: true})).toBeChecked();
  await sheet(page).getByLabel('Thai Name').fill(`${pets} ไทย`);
  await press(page, 'Save');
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
    await press(phone, 'Save');
    await done(phone);
  });
  await press(page, 'Save');
  await expect(sheet(page).getByRole('alert')).toContainText('Changed on another device.');
  await press(page, 'Load Latest');
  await expect(sheet(page).getByRole('radio', {name: 'Books', exact: true})).toBeChecked();
  await press(page, 'Cancel');
  await done(page);
  const books = await drawing(row(page, plain));
  // In the list, in the form, and on Overview. A transfer or a correction has another tile.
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
  await page.goto('/#overview');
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

for (const language of ['en', 'th'] as const) {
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
    await page.goto('/#overview');
    await expect(main.locator('.empty-state')).toBeVisible();
    await fits('a month without an entry');
  });
}
