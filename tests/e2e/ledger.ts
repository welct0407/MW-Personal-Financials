// Steps that the tests on accounts, transactions and rates share.
import type {Locator, Page} from '@playwright/test';
import {BUDGETS_APP} from './addresses.ts';
import {expect, type Person, signIn, test} from './people.ts';

export const title = (page: Page) => page.getByRole('heading', {level: 1});
export const sheet = (page: Page) => page.getByRole('dialog');
export const row = (page: Page, name: string | RegExp) => page.getByRole('main').getByRole('listitem').filter({hasText: name});
export const done = (page: Page) => expect(page.locator('dialog')).toHaveCount(0);
export const status = (page: Page, text: string) => page.getByRole('status').filter({hasText: text});
export const balance = (page: Page, account: string) => expect(row(page, account).getByRole('link'));
/** The button for something new. That for income is only on its own screen (`begin`). */
export const add = (page: Page, kind: 'Expense' | 'Work' | 'Income' = 'Expense') => page.getByRole('button', {name: `Add ${kind}`, exact: true}).first();
/** Whether there is a sidebar, with everything that is under More on a phone. */
const wide = (page: Page) => (page.viewportSize()?.width ?? 0) > 1050;
/** Opens a screen by its name: a tab, a row of the sidebar or, on a phone, a row under More. */
export async function goTo(page: Page, screen: 'Overview' | 'Transactions' | 'Income' | 'More' | 'Budgets' | 'Accounts' | 'Categories' | 'Settings') {
  const bar = page.getByRole('navigation'), link = bar.getByRole('link', {name: screen, exact: true});
  await expect(bar).toBeVisible();
  if (wide(page) || ['Overview', 'Transactions', 'Income', 'More'].includes(screen)) return link.click();
  await bar.getByRole('link', {name: 'More', exact: true}).click();
  await page.getByRole('main').getByRole('link', {name: screen, exact: true}).click();
}
/** Opens the form for something new. For income that is done on its screen, where the person then stays. */
export async function begin(page: Page, kind: 'Expense' | 'Work' | 'Income' = 'Expense') {
  if (kind === 'Income' && !(await add(page, kind).count())) {
    await goTo(page, kind);
    await expect(title(page)).toHaveText(kind);
  }
  await add(page, kind).click();
}
/** Opens the form for a transfer, on a phone from More. */
export async function addTransfer(page: Page, transfer = 'Transfer', more = 'More') {
  if (wide(page)) return page.getByRole('navigation').getByRole('button', {name: transfer, exact: true}).click();
  await page.getByRole('navigation').getByRole('link', {name: more, exact: true}).click();
  await page.getByRole('main').getByRole('button', {name: transfer, exact: true}).click();
}
/** Opens another person's app, to look at it or with full control. */
export async function openWallet(page: Page, {userId}: Person, control = false) {
  const way = page.locator(`#view-${userId}`);
  // Beside a wide screen the row is in Settings.
  await page.evaluate(to => {location.hash = to}, wide(page) ? 'settings' : 'more');
  await way.click();
  await tap(sheet(page).getByRole('button').nth(control ? 1 : 0));
  await expect(page.locator('.view-strip')).toBeVisible();
}
/** Chooses a category on the form, or behind its More. */
export async function choose(page: Page, category: string) {
  const here = sheet(page).getByRole('radio', {name: category});
  if (await here.count()) return here.click();
  await tap(sheet(page).getByRole('button', {name: /^More/}));
  await tap(sheet(page).last().getByRole('button', {name: category}));
}

/**
 * Opens the app. The database is shared by all tests, so everyone else on the list is left out, except these. The rates
 * are everybody's, so of those only the ones for these currencies are there.
 */
export async function open(page: Page, person: Person, screen = 'accounts', others: Person[] = [], currencies: string[] = []) {
  await leaveOut(page, others, currencies);
  await page.goto(`/#${screen}`);
  await signIn(page, person.email);
  await expect(page.getByRole('navigation')).toBeVisible();
}
export async function leaveOut(page: Page, others: Person[] = [], currencies: string[] = []) {
  // Also as someone else asks for them.
  for (const path of ['**/api/rates', '**/api/rates?as=*']) await page.route(path, async route => {
    const response = await route.fetch(), {rates, gold, ...rest} = await response.json(), kept = (list?: {currency: string}[]) => list?.filter(({currency}) => currencies.includes(currency));
    await route.fulfill({response, json: {...rest, rates: kept(rates), gold: kept(gold)}});
  });
  await page.route('**/api/session', async route => {
    const response = await route.fetch(), body = await response.json();
    if (body.people) body.people = body.people.filter((item: {userId: string}) => others.some(other => other.userId === item.userId));
    if (body.viewers) body.viewers = body.viewers.filter((item: {displayName: string}) => others.some(other => other.name === item.displayName));
    await route.fulfill({response, json: body});
  });
}
export async function addAccount(page: Page, name: string, {type = 'Bank', currency = 'THB', opening = ''} = {}) {
  await page.getByRole('button', {name: 'Add Account', exact: true}).first().click();
  await sheet(page).getByLabel('Name', {exact: true}).fill(name);
  await sheet(page).getByLabel('Type').selectOption(type);
  await sheet(page).getByRole('combobox', {name: 'Currency'}).selectOption(currency);
  if (opening) await sheet(page).getByLabel('Opening Balance').pressSequentially(opening);
  await tap(sheet(page).getByRole('button', {name: 'Save', exact: true}));
  await done(page);
}
/**
 * Clicks in a sheet as a person does who has read it. What is clicked within half a second of the click that opened a sheet,
 * and close to it, is the end of a double tap to the app, which ignores it (useModal in dialogs.tsx).
 */
export async function tap(what: Locator) {
  await what.evaluate(() => new Promise(done => {const now = performance.now(); setTimeout(done, Math.min(550, ((window as {lastClick?: number}).lastClick ?? now) + 550 - now))}));
  await what.click();
}
export const press = (page: Page, name: string) => tap(sheet(page).getByRole('button', {name, exact: true}));
/** Deletes what is open. That is asked about first, by what it is. */
export async function remove(page: Page, kind: 'expense' | 'income' | 'refund' | 'transfer' | 'opening balance' | 'correction' | 'purchase' | 'sale', name = 'Delete Transaction') {
  await press(page, name);
  await expect(sheet(page).last()).toHaveAccessibleName(`Delete this ${kind}?`);
  await press(page, 'Delete');
}
/** Nothing can be saved or deleted any more, and the keyboard is still in the sheet. */
export async function onlyCancel(page: Page) {
  await expect(sheet(page).getByRole('button', {name: /^Save|^Delete/})).toHaveCount(0);
  await expect(sheet(page).getByRole('button', {name: 'Cancel', exact: true})).toBeEnabled();
  await expect(sheet(page).locator(':focus')).toHaveCount(1);
}
export async function other<T>(page: Page, use: (page: Page) => Promise<T>): Promise<T> {
  const context = await page.context().browser()?.newContext({baseURL: page.url().startsWith(BUDGETS_APP) ? BUDGETS_APP : test.info().project.use.baseURL, serviceWorkers: 'block'});
  if (!context) throw new Error('No browser');
  const opened = await context.newPage();
  try { return await use(opened); } finally { await opened.unrouteAll({behavior: 'ignoreErrors'}); await context.close(); }
}

/**
 * Amounts on the screen that are split over two lines, or do not fit what they stand in. It measures at once, so first
 * wait for the amounts. The code of a test's own currency is random and takes room beside the amount: while measuring,
 * the given codes are WWW, the widest one, so the result is the same every time.
 */
export const brokenAmounts = (page: Page, codes: string[] = []) => page.evaluate(codes => {
  const front = document.querySelector('dialog.action-sheet:modal') ?? document.querySelector('dialog:modal') ?? document.body, broken: string[] = [];
  let found = 0;
  const texts = document.createTreeWalker(front, NodeFilter.SHOW_TEXT), swapped: [Text, string][] = [];
  for (const code of codes) {
    for (texts.currentNode = front; texts.nextNode();) {
      const node = texts.currentNode as Text;
      if (node.data.includes(code)) {swapped.push([node, node.data]); node.data = node.data.replaceAll(code, 'WWW')}
    }
  }
  texts.currentNode = front;
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const text = node.nodeValue ?? '', parent = node.parentElement;
    if (!parent?.checkVisibility() || parent.closest('.visually-hidden, option')) continue;
    for (const {0: amount, index} of text.matchAll(/[+\u2212]?\d{1,3}(?:,\d{3})+(?:\.\d+)?/g)) {
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + amount.length);
      const boxes = [...range.getClientRects()], card = (parent.closest('.card, .rows, .action-sheet-group, .sheet-body') ?? document.documentElement).getBoundingClientRect();
      found++;
      if (new Set(boxes.map(box => Math.round(box.top))).size > 1 || boxes.some(box => box.left < card.left - .5 || box.right > card.right + .5)) broken.push(`${amount} in ${parent.className || parent.tagName}`);
    }
  }
  for (const input of front.querySelectorAll('input')) {
    if (!/\d,\d/.test(input.value) || !input.checkVisibility()) continue;
    found++;
    if (input.scrollWidth > input.clientWidth) broken.push(`${input.value} in a field, ${input.scrollWidth} in ${input.clientWidth} px`);
  }
  for (const [node, data] of swapped.reverse()) node.data = data;
  return {found: found > 0, broken};
}, codes);

/** Another width can mean other tabs, or none beside a sidebar. The app draws them once it has heard of it. */
export const drawn = (page: Page) => expect(page.locator('nav a')).toHaveCount(!wide(page) ? 4 : page.url().startsWith(BUDGETS_APP) ? 7 : 6);
/** Whether the page or the sheet in front is wider than the screen, and texts that end outside of what they stand in. */
export const misfits = async (page: Page) => {await drawn(page); return page.evaluate(() => {
  const front = document.querySelector('dialog:modal') ?? document.body;
  const wide = [document.documentElement, front].some(node => node.scrollWidth > node.clientWidth);
  const cut = [...front.querySelectorAll('.row-text, .row-value, .choices span, .choices button, .segments span, .note, .view-strip span, .for-person, .adder, nav a, label, .summary p, .summary button, .months select, .part h2 > span, .budget-row, .primary-button, .not-paid, .is-paid, .pay, .pay-ticked button, .subtotal > *, .total > :not(.visually-hidden), .day-line > *')].filter(node => node.checkVisibility() && node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== 'inline').map(node => node.textContent);
  return {wide, cut};
})};
/** How well the text of something can be told from the ground of what is around it. */
export const contrast = (what: Locator, ground: string) => what.evaluate((node, ground) => {
  const light = (colour: string) => {const [r, g, b] = (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map(part => part / 255).map(part => part <= .03928 ? part / 12.92 : ((part + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b};
  const [one, other] = [getComputedStyle(node).color, getComputedStyle(node.closest(ground) as Element).backgroundColor].map(light).sort((a, b) => b - a);
  return (one + .05) / (other + .05);
}, ground);
/** Whether the end of the screen is behind the buttons and tabs, and the title in the bar is cut. */
export const atEnd = (page: Page) => page.evaluate(async () => {
  const main = document.querySelector('main') as HTMLElement;
  for (const node of [document.documentElement, main]) node.scrollTop = node.scrollHeight;
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  const last = [...main.querySelectorAll('.content > *')].filter(node => node.checkVisibility() && node.getBoundingClientRect().height > 1).at(-1)?.getBoundingClientRect().bottom ?? 0;
  const bars = getComputedStyle(main).overflowY === 'auto' ? [] : [...document.querySelectorAll('nav, .adders')].map(bar => bar.getBoundingClientRect().top), name = document.querySelector('.topbar h1') as HTMLElement;
  return {behind: last > Math.min(innerHeight, ...bars), cut: name.scrollWidth > name.clientWidth + 1};
});
/** Texts with satang where there should be none, and whether there is baht at all: with what only a screen reader hears, the names of controls, and what stands in fields. */
export async function satang(page: Page, allowed: string[] = []) {
  // A form that has just closed shows for a moment what was typed in it.
  await expect(page.locator('.leaving')).toHaveCount(0);
  const texts = await page.evaluate(() => {
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), found: string[] = [];
    for (let node = texts.nextNode(); node; node = texts.nextNode()) found.push(node.nodeValue ?? '');
    for (const node of document.querySelectorAll('[aria-label], [placeholder], [title], input')) found.push(node.getAttribute('aria-label') ?? '', node.getAttribute('placeholder') ?? '', node.getAttribute('title') ?? '', node instanceof HTMLInputElement ? node.value : '');
    return [...found, document.title];
  });
  // In a field the currency stands beside the digits; no other amount in these screens has decimals when nothing foreign is typed.
  const wrong = texts.filter(text => /\d[.,]\d{1,2}(?!\d)\s?(THB|Thai baht|บาท|$)/.test(text) && !allowed.includes(text) && !/^\d+\.\d+\.\d+$/.test(text));
  return {baht: texts.some(text => /\d\s?(THB|Thai baht|บาท)/.test(text)), wrong};
}
