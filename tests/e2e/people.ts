import {randomUUID} from 'node:crypto';
import {expect, type Page, test as base} from '@playwright/test';
import {connectOwner} from '../db/connections.ts';

export type Person = {email: string; name: string; userId: string};
/** A new person for every test, so tests and devices never share settings and can run side by side. */
export async function addPerson(language: 'en' | 'th' = 'en'): Promise<Person> {
  const owner = await connectOwner();
  try {
    const key = randomUUID(), email = `${key}@example.test`, name = `Pat ${key.slice(0, 8)}`;
    const {rows} = await owner.query('INSERT INTO app.users (user_id, email, display_name, language) VALUES ($1, $2, $3, $4) RETURNING user_id', [randomUUID(), email, name, language]);
    return {email, name, userId: rows[0].user_id};
  } finally { await owner.end(); }
}
/** Accounts and categories are shared by everyone, so each test uses its own names. */
export const unique = (name: string) => `${name} ${randomUUID().slice(0, 8)}`;

export async function signIn(page: Page, email: string) {
  page.once('dialog', dialog => dialog.accept(email));
  await page.getByRole('button', {name: 'Sign in with Google'}).click();
}
export const test = base.extend<{person: Person}>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright needs the braces
  person: async ({}, use) => use(await addPerson()),
});
export {expect};
