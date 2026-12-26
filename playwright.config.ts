import {defineConfig, devices} from '@playwright/test';

const ci = Boolean(process.env.CI);
// The device profiles match the loan app: iPhone 17 Pro Max, and iPad in both orientations (Safari bars take 74 px).
const ipadSafari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Safari/605.1.15';
const ipad = (width: number, height: number) => ({browserName: 'webkit' as const, userAgent: ipadSafari, viewport: {width, height: height - 74}, screen: {width, height}, deviceScaleFactor: 2, isMobile: true, hasTouch: true});
export default defineConfig({
  testDir: 'tests/e2e',
  retries: ci ? 1 : 0,
  use: {baseURL: 'http://127.0.0.1:4174', trace: 'on-first-retry'},
  // Tests run on the built app, so the service worker is covered too. Never reuse a running server: it could serve an older build.
  webServer: {command: 'npx vite build --mode dev && npx vite preview --mode dev --host 127.0.0.1 --port 4174 --strictPort', url: 'http://127.0.0.1:4174', reuseExistingServer: false},
  projects: [
    {name: 'desktop-chromium', use: {...devices['Desktop Chrome']}},
    ...(process.env.PLAYWRIGHT_WEBKIT === '1' ? [
      {name: 'mobile-webkit', use: {...devices['iPhone 17 Pro Max']}},
      {name: 'tablet-webkit-portrait', use: ipad(820, 1180)},
      {name: 'tablet-webkit-landscape', use: ipad(1180, 820)},
    ] : []),
  ],
});
