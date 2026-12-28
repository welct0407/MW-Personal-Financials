// A new build of the app, and a browser that finds it. See serve.ts.
import type {BrowserContext, Page} from '@playwright/test';

export const publish = (context: BrowserContext, page: Page, build: string) => context.addCookies([{name: 'next-build', value: build, url: page.url()}]);
/** Coming back to the app after more than a minute. Needs `page.clock`. */
export async function lookFor(page: Page) {
  await page.clock.fastForward(61_000);
  await page.evaluate(() => {dispatchEvent(new Event('focus'))});
}
/** The builds that are on the device, the newest last. */
export const builds = (page: Page) => page.evaluate(async () => (await caches.keys()).map(name => name.replace('mw-financials-shell-', '')));
/** Resolves when the new build is complete on the device. */
export const ready = (page: Page, build: string) => page.waitForFunction(async build => {
  const [cache, registration] = [await caches.open(`mw-financials-shell-${build}`), await navigator.serviceWorker.getRegistration()];
  return Boolean(await cache.match('/icons/apple-touch-icon.png')) && !registration?.installing;
}, build);
/** Counts how often the page is loaded, from now on. */
export function loads(page: Page): {count: number} {
  const seen = {count: 0};
  page.on('load', () => {seen.count++});
  return seen;
}
/** As when another app or tab comes in front of it, and goes. */
export const hide = (page: Page, hidden: boolean) => page.evaluate(hidden => {
  Object.defineProperty(document, 'hidden', {configurable: true, value: hidden});
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
