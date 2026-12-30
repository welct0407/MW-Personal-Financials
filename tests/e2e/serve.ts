// Serves a build as Firebase Hosting does, with the headers and the security policy that are published:
//   node tests/e2e/serve.ts <mode> <address>
// A browser with the cookie "next-build" gets the worker of another build, which is called what the cookie says.
// The worker of a build called slow… takes its time.
import {preview} from 'vite';
import {hostingConfig} from '../../scripts/publish-hosting.mjs';
import {API_ORIGIN} from './addresses.ts';

const [mode, address] = process.argv.slice(2), {headers} = hostingConfig(API_ORIGIN);
await preview({mode, preview: {host: '127.0.0.1', port: Number(new URL(address).port), strictPort: true}, plugins: [{name: 'hosting-headers', configurePreviewServer({middlewares}) {
  middlewares.use(async (request, response, next) => {
    // The server's own headers would come last, so they are kept from replacing these.
    const values = new Map<string, string>();
    for (const {glob, headers: more} of headers) if (glob === '**' || request.url?.startsWith(glob.replace('**', ''))) for (const [name, value] of Object.entries(more)) values.set(name.toLowerCase(), String(value));
    response.setHeaders(values);
    const set = response.setHeader.bind(response);
    response.setHeader = (name, value) => values.has(name.toLowerCase()) ? response : set(name, value);
    const build = request.url === '/sw.js' && request.headers.cookie?.match(/next-build=(\w+)/)?.[1];
    if (!build) return next();
    const worker = await (await fetch(`${address}/sw.js`)).text();
    if (build.startsWith('slow')) await new Promise(resolve => {setTimeout(resolve, 3_000)});
    response.setHeader('Content-Type', 'text/javascript');
    response.end(worker.replace(/VERSION = '\w+'/, `VERSION = '${build}'`));
  });
}}]});
