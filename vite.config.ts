import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {defineConfig} from 'vite';

const PUBLIC_FILES = ['offline.html', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

/** Builds are always for a named environment, so a DEV build can never pass for PROD. */
export default defineConfig(({mode, command}) => {
  if (mode !== 'dev' && mode !== 'prod') throw new Error('Choose an explicit build mode: dev or prod');
  const appName = mode === 'prod' ? 'MW Financials' : 'MW Financials DEV';
  // The name under the Home Screen icon, short enough not to be cut off.
  const shortName = mode === 'prod' ? 'Financials' : 'Fin DEV';
  const release = process.env.MW_RELEASE_NUMBER ?? 'dev';
  if (release !== 'dev' && !/^F\d{3}$/.test(release)) throw new Error('MW_RELEASE_NUMBER must look like F001');
  if (command === 'build' && mode === 'prod' && release === 'dev') throw new Error('A prod build requires MW_RELEASE_NUMBER (for example F001)');
  return {
    define: {__APP_NAME__: JSON.stringify(appName), __RELEASE_NUMBER__: JSON.stringify(release)},
    publicDir: 'apps/pwa/pwa',
    build: {outDir: mode === 'prod' ? 'dist-prod' : 'dist', copyPublicDir: false},
    plugins: [{
      name: 'pwa-files',
      transformIndexHtml: {order: 'pre', handler: (html: string) => html.replace('%APP_NAME%', appName).replace('%APP_SHORT_NAME%', shortName)},
      // 'post' runs after Vite has added index.html, so every shipped file counts towards the version.
      generateBundle: {order: 'post', handler(_options, bundle) {
        const assets = Object.keys(bundle).filter(name => name.startsWith('assets/')).map(name => `/${name}`);
        for (const fileName of PUBLIC_FILES) this.emitFile({type: 'asset', fileName, source: readFileSync(`apps/pwa/pwa/${fileName}`)});
        this.emitFile({type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify({
          id: '/', start_url: '/', scope: '/', name: appName, short_name: shortName, display: 'standalone',
          theme_color: '#0f766e', background_color: '#ffffff',
          icons: [192, 512].map(size => ({src: `/icons/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any'})),
        })});
        const worker = readFileSync('apps/pwa/pwa/sw.js', 'utf8');
        const hash = createHash('sha256').update(worker);
        for (const name of Object.keys(bundle).sort()) {
          const entry = bundle[name];
          hash.update(name).update(entry.type === 'chunk' ? entry.code : entry.source);
        }
        const version = hash.digest('hex').slice(0, 24);
        this.emitFile({type: 'asset', fileName: 'sw.js', source: worker.replace('__BUILD_VERSION__', version).replace('/*APP_ASSETS*/[]', JSON.stringify(assets))});
        this.emitFile({type: 'asset', fileName: 'build-version.json', source: JSON.stringify({schemaVersion: 1, mode, release, version})});
      }},
    }],
  };
});
