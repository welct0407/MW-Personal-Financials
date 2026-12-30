// The copy of the figures that the app opens with, and a sign-in that has not answered yet.
import type {Page} from '@playwright/test';
import type {Copy} from '../../apps/pwa/src/waiting.ts';
import {leaveOut} from './ledger.ts';
import {expect, type Person} from './people.ts';
import {kept, type Wire, wire} from './wire.ts';

export const updating = (page: Page) => page.locator('.updating-pill');
/** The copy, once it is there: the app keeps it when everything has come to a rest. */
export async function copied(page: Page, holds: (copy: Copy) => boolean = () => true): Promise<Copy> {
  let copy: Copy | undefined;
  await expect.poll(async () => {copy = (await kept(page)).form?.copy; return copy !== undefined && holds(copy)}, {timeout: 10_000}).toBe(true);
  return copy as Copy;
}
/** Changes the copy where it is kept. Without anything to change it, it goes. */
export const rewrite = (page: Page, change: Partial<Copy> | null) => page.evaluate(async change => {
  const request = indexedDB.open('mw-wallet');
  const database = await new Promise<IDBDatabase>(resolve => {request.onsuccess = () => resolve(request.result)}), work = database.transaction('form', 'readwrite'), forms = work.objectStore('form'), all = forms.getAll();
  all.onsuccess = () => {
    for (const {copy, ...form} of all.result) forms.put(change ? {...form, copy: {...copy, ...change}} : form);
  };
  await new Promise(resolve => {work.oncomplete = resolve});
  database.close();
}, change);
/** As if the app had last heard something that long ago. */
export const age = async (page: Page, hours: number) => {await copied(page); await rewrite(page, {answeredAt: new Date(Date.now() - hours * 3_600_000).toISOString()})};
/** The app after everything was closed, while the sign-in is still asking who is there. With `as` it remembers that person. */
export async function reopen(page: Page, screen: string, others: Person[] = [], as?: string | null): Promise<[Page, Wire]> {
  const opened = await page.context().newPage();
  await page.close();
  await opened.addInitScript(as => {
    if (as === null) localStorage.removeItem('test-sign-in');
    else if (as !== undefined) localStorage.setItem('test-sign-in', as);
    const {promise, resolve, reject} = Promise.withResolvers<void>();
    Object.assign(window, {signInHeld: promise, answer: resolve, refuse: reject});
  }, as);
  await leaveOut(opened, others);
  const line = await wire(opened);
  await opened.goto(`/#${screen}`);
  return [opened, line];
}
type Held = {answer: () => void; refuse: (error: Error) => void};
/** The sign-in says who is there: the person it remembered, another one, or nobody. */
export const answer = (page: Page, as?: string | null) => page.evaluate(as => {
  if (as === null) localStorage.removeItem('test-sign-in');
  else if (as !== undefined) localStorage.setItem('test-sign-in', as);
  (window as unknown as Held).answer();
}, as);
/** It cannot find out. */
export const refuse = (page: Page) => page.evaluate(() => {(window as unknown as Held).refuse(new Error('No answer'))});
