import {randomInt, randomUUID} from 'node:crypto';
import {expect, type Page, test as base} from '@playwright/test';
import {connectOwner} from '../db/connections.ts';
import {API_ORIGIN, TEST_APP} from './addresses.ts';

export type Person = {email: string; name: string; userId: string};
/** A new person for every test, so tests and devices never share settings and can run side by side. */
export async function addPerson(language: 'en' | 'th' = 'en', {isSuper = false, called = 'Pat'} = {}): Promise<Person> {
  const owner = await connectOwner();
  try {
    const key = randomUUID(), email = `${key}@example.test`, name = `${called} ${key.slice(0, 8)}`;
    const {rows} = await owner.query('INSERT INTO app.users (user_id, email, display_name, language, is_super) VALUES ($1, $2, $3, $4, $5) RETURNING user_id', [randomUUID(), email, name, language, isSuper]);
    return {email, name, userId: rows[0].user_id};
  } finally { await owner.end(); }
}
/** Gives or takes the role as the owner does, at the database. */
export async function setSuper({userId}: Person, isSuper: boolean): Promise<void> {
  const owner = await connectOwner();
  try { await owner.query('UPDATE app.users SET is_super = $2, version = version + 1 WHERE user_id = $1', [userId, isSuper]); } finally { await owner.end(); }
}
const asPerson = ({email}: Person) => ({Authorization: `Bearer synthetic:${email}`, 'Content-Type': 'application/json', Origin: TEST_APP});
/** What the API answers a person. */
export const read = async <T>(person: Person, path: string): Promise<T> => (await fetch(`${API_ORIGIN}${path}`, {headers: asPerson(person)})).json();
/**
 * One change as a person makes it at the API, for another one when `forWhom` is given. For what the app itself has no way to
 * enter any more, such as a refund, or for what is there before a test begins.
 */
export async function command(person: Person, operation: string, data: object, {expectedVersion, forWhom}: {expectedVersion?: number; forWhom?: Person} = {}) {
  const response = await fetch(`${API_ORIGIN}/api/commands${forWhom ? `?for=${forWhom.userId}` : ''}`, {method: 'POST', headers: asPerson(person), body: JSON.stringify({requestId: randomUUID(), operation, data, ...(expectedVersion !== undefined && {expectedVersion})})});
  const answer = await response.json();
  if (response.status !== 200) throw new Error(`${operation}: ${response.status} ${answer.code} ${answer.field ?? ''}`);
  return answer.record;
}
/** A currency that no other test has a rate for: rates are everybody's, and there is one a day. */
export async function addCurrency(exponent = 0): Promise<string> {
  const owner = await connectOwner(), letter = () => String.fromCharCode(65 + randomInt(26));
  try {
    for (;;) {
      const {rows: [added]} = await owner.query(`INSERT INTO app.currencies (code, exponent, name_en, name_th, sort_order) VALUES ($1::text, $2, 'Test ' || $1::text, 'ทดสอบ ' || $1::text, 999) ON CONFLICT DO NOTHING RETURNING code`, [letter() + letter() + letter(), exponent]);
      if (added) return added.code;
    }
  } finally { await owner.end(); }
}
/** Categories are shared by everyone, and accounts are counted in the database, so each test uses its own names. */
export const unique = (name: string) => `${name} ${randomUUID().slice(0, 8)}`;

export async function signIn(page: Page, email: string) {
  page.once('dialog', dialog => dialog.accept(email));
  await page.getByRole('button', {name: 'Sign in with Google'}).click();
}
export const test = base.extend<{person: Person; blocked: string[]}>({
  /** What the browser blocked because of the published security policy (serve.ts). Anything left here fails the test. And when it was last clicked, for `tap` in ledger.ts. */
  blocked: [async ({context}, use) => {
    const blocked: string[] = [];
    context.on('console', message => {if (/Content[- ]Security[- ]Policy/i.test(message.text())) blocked.push(message.text())});
    await context.addInitScript(() => addEventListener('click', () => {(window as {lastClick?: number}).lastClick = performance.now()}, true));
    await use(blocked);
    expect(blocked).toEqual([]);
  }, {auto: true}],
  // biome-ignore lint/correctness/noEmptyPattern: Playwright needs the braces
  person: async ({}, use) => use(await addPerson()),
});
export {expect};
