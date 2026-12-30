import {DEV_APP} from './addresses.ts';
import {expect, test} from './people.ts';

// The DEV build as CI makes it: without web settings, so it opens on a message and nobody can sign in.
test.use({baseURL: DEV_APP});
const NOT_SET_UP = 'Sign-In Is Not Set Up';

test('a build without web settings says so and offers no sign-in', {tag: '@desktop-iphone'}, async ({page}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', {level: 1})).toHaveText(NOT_SET_UP);
  await expect(page).toHaveTitle(`${NOT_SET_UP} · MW Wallet DEV`);
  await expect(page.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('navigation')).toHaveCount(0);
});

test('the installed app opens without a connection', async ({page, context, browserName}) => {
  test.skip(browserName !== 'chromium', 'Playwright supports offline service workers in Chromium only');
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', {level: 1})).toHaveText(NOT_SET_UP);
});
