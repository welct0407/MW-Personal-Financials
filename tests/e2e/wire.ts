// The connection between the app and the API, and what the app keeps on the device.
import type {Page, Route} from '@playwright/test';
import type {Command} from '../../apps/pwa/src/records.ts';
import type {FormRecord, Waiting} from '../../apps/pwa/src/waiting.ts';
import type {Person} from './people.ts';
import {seed} from './seed.ts';

export type Wire = {
  /** `down`: refused at once. `hang`: no answer ever comes. */
  mode: 'up' | 'down' | 'hang';
  /** What to do with a command instead of passing it on. */
  command: ((route: Route, command: Command, turn: number) => Promise<unknown>) | null;
  /** Every command that left the app. */
  sent: Command[];
  /** The connection goes, or comes back, and the browser says so. */
  lose: () => Promise<void>; back: () => Promise<void>;
};
/** Stands between the app and the API. */
export async function wire(page: Page, mode: Wire['mode'] = 'up'): Promise<Wire> {
  const say = (event: string) => page.evaluate(event => {dispatchEvent(new Event(event))}, event);
  const line: Wire = {mode, command: null, sent: [], lose: async () => {line.mode = 'down'; await say('offline')}, back: async () => {line.mode = 'up'; await say('online')}};
  await page.route('**/api/**', async route => {
    if (line.mode === 'down') return route.abort('internetdisconnected');
    if (line.mode === 'hang') return;
    if (!route.request().url().endsWith('/api/commands') || route.request().method() !== 'POST') return route.fallback();
    const command = route.request().postDataJSON();
    line.sent.push(command);
    return line.command ? line.command(route, command, line.sent.length) : route.fallback();
  });
  return line;
}
/** What this app has on the device. */
export const kept = (page: Page) => page.evaluate(async () => {
  const request = indexedDB.open('mw-wallet');
  const database = await new Promise<IDBDatabase>((resolve, reject) => {request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error)});
  const all = (store: string) => new Promise<unknown[]>((resolve, reject) => {
    if (!database.objectStoreNames.contains(store)) return resolve([]);
    const asked = database.transaction(store).objectStore(store).getAll();
    asked.onsuccess = () => resolve(asked.result);
    asked.onerror = () => reject(asked.error);
  });
  const [forms, waiting] = [await all('form'), await all('waiting')];
  database.close();
  return {form: (forms[0] ?? null) as FormRecord | null, waiting: waiting as Waiting[]};
});
export const states = async (page: Page) => (await kept(page)).waiting.map(({state}) => state).sort();
export const pill = (page: Page) => page.locator('.offline-pill');
export const group = (page: Page) => page.locator('section.waiting');
export const waits = (page: Page, text: string) => group(page).getByRole('listitem').filter({hasText: text});
export const today = (later = 0) => {const now = new Date(), day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + later); return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`};
export const stored = (person: Person) => seed(person, at => at.entries());
