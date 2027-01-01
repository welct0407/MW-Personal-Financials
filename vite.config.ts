import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {defineConfig, loadEnv} from 'vite';
import {hasBudgets, readWebConfig} from './apps/pwa/web-config.ts';
import {appVersion} from './services/lib/build-info.ts';

/** Of this app, and `loan.png` of the loan app of the same environment. */
const ICONS = ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'loan.png'];

/** Builds are always for a named environment, so a DEV build can never pass for PROD. `test` is the DEV look with test sign-in, for the browser tests. */
export default defineConfig(({mode}) => {
  if (mode !== 'dev' && mode !== 'prod' && mode !== 'test') throw new Error('Choose an explicit build mode: dev, prod or test');
  const env = loadEnv(mode, process.cwd(), 'VITE_'), webConfig = readWebConfig(mode, env), budgets = hasBudgets(env);
  if (!webConfig) console.warn(`No VITE_ settings: this ${mode} build cannot sign anyone in`);
  const appName = {dev: 'MW Wallet DEV', prod: 'MW Wallet', test: 'MW Wallet TEST'}[mode];
  // The name under the Home Screen icon, short enough not to be cut off.
  const shortName = mode === 'prod' ? 'MW Wallet' : 'Wallet DEV';
  const tint = mode === 'prod' ? '#0f766e' : '#4f46e5'; // --tint in tokens.css
  const iconFolder = mode === 'prod' ? 'icons-prod' : 'icons';
  const fillNames = (html: string) => html.replaceAll('%APP_ENV%', mode === 'prod' ? 'prod' : 'dev').replaceAll('%APP_NAME%', appName).replaceAll('%APP_SHORT_NAME%', shortName);
  return {
    define: {__APP_NAME__: JSON.stringify(appName), __APP_VERSION__: JSON.stringify(appVersion), __WEB_CONFIG__: JSON.stringify(webConfig), __BUDGETS__: JSON.stringify(budgets)},
    publicDir: 'apps/pwa/pwa',
    // The browser tests need the test build without budgets and with them, side by side.
    build: {outDir: {dev: 'dist', prod: 'dist-prod', test: budgets ? 'dist-test-budgets' : 'dist-test'}[mode], copyPublicDir: false},
    plugins: [{
      name: 'pwa-files',
      transformIndexHtml: {order: 'pre', handler: fillNames},
      // 'post' runs after Vite has added index.html, so every shipped file counts towards the build hash.
      generateBundle: {order: 'post', handler(_options, bundle) {
        const assets = Object.keys(bundle).filter(name => name.startsWith('assets/')).map(name => `/${name}`);
        this.emitFile({type: 'asset', fileName: 'offline.html', source: fillNames(readFileSync('apps/pwa/pwa/offline.html', 'utf8'))});
        this.emitFile({type: 'asset', fileName: 'licences.txt', source: readFileSync('apps/pwa/pwa/licences.txt', 'utf8')});
        for (const icon of ICONS) this.emitFile({type: 'asset', fileName: `icons/${icon}`, source: readFileSync(`apps/pwa/pwa/${iconFolder}/${icon}`)});
        this.emitFile({type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify({
          id: '/', start_url: '/', scope: '/', name: appName, short_name: shortName, display: 'standalone',
          theme_color: tint, background_color: '#ffffff',
          icons: [192, 512].map(size => ({src: `/icons/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any'})),
        })});
        const worker = readFileSync('apps/pwa/pwa/sw.js', 'utf8');
        const hash = createHash('sha256').update(worker);
        for (const name of Object.keys(bundle).sort()) {
          const entry = bundle[name];
          hash.update(name).update(entry.type === 'chunk' ? entry.code : entry.source);
        }
        const build = hash.digest('hex').slice(0, 24);
        this.emitFile({type: 'asset', fileName: 'sw.js', source: worker.replace('__BUILD_VERSION__', build).replace('/*APP_ASSETS*/[]', JSON.stringify(assets))});
        this.emitFile({type: 'asset', fileName: 'build-version.json', source: JSON.stringify({schemaVersion: 1, mode, version: appVersion, build})});
      }},
    }],
  };
});
