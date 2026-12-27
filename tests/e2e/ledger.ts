// Steps that the tests on accounts, transactions and rates share.
import type {Page} from '@playwright/test';
import {expect, type Person, signIn, test} from './people.ts';

export const title = (page: Page) => page.getByRole('heading', {level: 1});
export const sheet = (page: Page) => page.getByRole('dialog');
export const row = (page: Page, name: string | RegExp) => page.getByRole('main').getByRole('listitem').filter({hasText: name});
export const done = (page: Page) => expect(page.locator('dialog')).toHaveCount(0);
export const status = (page: Page, text: string) => page.getByRole('status').filter({hasText: text});
export const balance = (page: Page, account: string) => expect(row(page, account).getByRole('link'));
export const add = (page: Page) => page.getByRole('button', {name: 'Add Transaction'}).first();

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
  await page.route('**/api/rates', async route => {
    const response = await route.fetch(), {rates} = await response.json();
    await route.fulfill({response, json: {rates: rates.filter((rate: {currency: string}) => currencies.includes(rate.currency))}});
  });
  await page.route('**/api/session', async route => {
    const response = await route.fetch(), body = await response.json();
    if (body.people) body.people = body.people.filter((item: {userId: string}) => others.some(other => other.userId === item.userId));
    if (body.viewers) body.viewers = body.viewers.filter((item: {displayName: string}) => others.some(other => other.name === item.displayName));
    await route.fulfill({response, json: body});
  });
}
export async function addAccount(page: Page, name: string, {type = 'Bank', currency = 'THB', opening = ''} = {}) {
  await page.getByRole('main').getByRole('button', {name: 'Add Account'}).click();
  await sheet(page).getByLabel('Name', {exact: true}).fill(name);
  await sheet(page).getByLabel('Type').selectOption(type);
  await sheet(page).getByRole('combobox', {name: 'Currency'}).selectOption(currency);
  if (opening) await sheet(page).getByLabel('Opening Balance').pressSequentially(opening);
  await sheet(page).getByRole('button', {name: 'Save', exact: true}).click();
  await done(page);
}
export const press = (page: Page, name: string) => sheet(page).getByRole('button', {name, exact: true}).click();
/** Nothing can be saved or deleted any more, and the keyboard is still in the sheet. */
export async function onlyCancel(page: Page) {
  await expect(sheet(page).getByRole('button', {name: /^Save|^Delete/})).toHaveCount(0);
  await expect(sheet(page).getByRole('button', {name: 'Cancel', exact: true})).toBeEnabled();
  await expect(sheet(page).locator(':focus')).toHaveCount(1);
}
export async function other<T>(page: Page, use: (page: Page) => Promise<T>): Promise<T> {
  const context = await page.context().browser()?.newContext({baseURL: test.info().project.use.baseURL, serviceWorkers: 'block'});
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
      const boxes = [...range.getClientRects()], card = (parent.closest('.card, .rows, .save-wide, .action-sheet-group, .sheet-body') ?? document.documentElement).getBoundingClientRect();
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

/** Whether the page or the sheet in front is wider than the screen, and texts that end outside of what they stand in. */
export const misfits = (page: Page) => page.evaluate(() => {
  const front = document.querySelector('dialog:modal') ?? document.body;
  const wide = [document.documentElement, front].some(node => node.scrollWidth > node.clientWidth);
  const cut = [...front.querySelectorAll('.row-text, .row-value, .choices span, .segments span, .save-wide, .note, .viewer p, label, .summary p, .summary button, .months select, .budget-row, .primary-button')].filter(node => node.checkVisibility() && node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== 'inline').map(node => node.textContent);
  return {wide, cut};
});
