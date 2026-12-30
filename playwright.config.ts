import {defineConfig, devices} from '@playwright/test';
import {apiSettings} from './tests/db/connections.ts';
import {API_ORIGIN, BUDGETS_APP, DEV_APP, TEST_APP} from './tests/e2e/addresses.ts';

const ci = Boolean(process.env.CI);
// The device profiles match the loan app: iPhone 17 Pro Max, and iPad in both orientations (Safari bars take 74 px).
const ipadSafari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Safari/605.1.15';
const ipad = (width: number, height: number) => ({browserName: 'webkit' as const, userAgent: ipadSafari, viewport: {width, height: height - 74}, screen: {width, height}, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
/** Where a test runs. Without a tag it runs on every screen: that is right for whatever depends on the size, touch, scrolling, a sheet, the
    focus, colours or the tabs, and in doubt. `@desktop-iphone` leaves out both iPads, `@desktop` every screen but the computer. There
    is no other tag (tests/unit/browser-test-part.test.ts). */
const NOT_IPAD = /@desktop(-iphone)?(?![\w-])/, NOT_IPHONE = /@desktop(?![\w-])/;
/** Tests run on the built app, so the service worker is covered too. Never reuse a running server: it could serve an older build. */
const app = (mode: string, address: string, env: Record<string, string> = {}) =>
  ({command: `npx vite build --mode ${mode} && node tests/e2e/serve.ts ${mode} ${address}`, url: address, env, reuseExistingServer: false});

/** Run through scripts/db-test.sh (npm run test:e2e), which provides the throwaway database. */
export default defineConfig({
  testDir: 'tests/e2e',
  retries: ci ? 1 : 0,
  reporter: 'list', // with the seconds of each test, from which scripts/browser-test-part.ts makes parts of one length
  use: {baseURL: TEST_APP, trace: 'on-first-retry', locale: 'en-US'},
  webServer: [
    app('dev', DEV_APP),
    app('test', TEST_APP, {VITE_API_ORIGIN: API_ORIGIN, VITE_BUDGETS: 'off'}),
    app('test', BUDGETS_APP, {VITE_API_ORIGIN: API_ORIGIN, VITE_BUDGETS: 'on'}),
    {command: 'node services/api/server.ts', url: `${API_ORIGIN}/health`, reuseExistingServer: false, env: {
      APP_ENV: 'test', AUTH_MODE: 'synthetic', FIREBASE_PROJECT_ID: 'synthetic-project', WEB_ORIGINS: `${TEST_APP},${BUDGETS_APP}`, PORT: new URL(API_ORIGIN).port,
      DB_HOST: apiSettings.host, DB_PORT: String(apiSettings.port), DB_NAME: apiSettings.database, DB_USER: apiSettings.user, DB_PASSWORD: apiSettings.password}},
  ],
  projects: [
    {name: 'desktop-chromium', use: {...devices['Desktop Chrome']}},
    ...(process.env.PLAYWRIGHT_WEBKIT === '1' ? [
      {name: 'mobile-webkit', grepInvert: NOT_IPHONE, use: {...devices['iPhone 17 Pro Max']}},
      {name: 'tablet-webkit-portrait', grepInvert: NOT_IPAD, use: ipad(820, 1180)},
      {name: 'tablet-webkit-landscape', grepInvert: NOT_IPAD, use: ipad(1180, 820)},
    ] : []),
  ],
});
