import {randomUUID} from 'node:crypto';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {buildInfo} from '../lib/build-info.ts';
import {log} from '../lib/log.ts';

const METHODS = ['GET', 'POST'];
const HEADERS = ['authorization', 'content-type'];
export type ApiOptions = {origins: readonly string[]};

/** Only exact https origins (or a loopback address for local work) may call the API from a browser. */
export function parseOrigins(value = ''): string[] {
  const origins = value.split(',').map(item => item.trim()).filter(Boolean);
  for (const origin of origins) {
    if (!URL.canParse(origin)) throw new Error('Invalid WEB_ORIGINS');
    const url = new URL(origin);
    if (url.origin !== origin || !(url.protocol === 'https:' || url.hostname === '127.0.0.1')) throw new Error('Invalid WEB_ORIGINS');
  }
  return origins;
}

/**
 * The API skeleton. /health is public. Every /api route answers 401 until Google sign-in and the
 * allowed-people list are built, so nothing can be exposed by accident in between.
 */
export function createHandler({origins}: ApiOptions) {
  return (req: IncomingMessage, res: ServerResponse): void => {
    const requestId = randomUUID(), started = performance.now();
    // Not new URL(): it throws on a request target such as '//', which would stop the server.
    const [pathname] = (req.url ?? '/').split('?');
    res.on('finish', () => log(res.statusCode >= 500 ? 'WARNING' : 'INFO', 'http_request', {requestId, method: req.method, status: res.statusCode, durationMs: Math.round(performance.now() - started)}));
    res.setHeader('X-Request-ID', requestId);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Origin');
    const send = (status: number, body: object) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    };
    const {origin} = req.headers;
    if (origin !== undefined) {
      if (!origins.includes(origin)) {send(403, {code: 'origin_denied', requestId}); return;}
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Expose-Headers', 'X-Request-ID');
    }
    if (req.method === 'OPTIONS') {
      const method = req.headers['access-control-request-method'];
      const asked = String(req.headers['access-control-request-headers'] ?? '').split(',').map(name => name.trim().toLowerCase()).filter(Boolean);
      if (origin === undefined || !method || !METHODS.includes(method) || asked.some(name => !HEADERS.includes(name))) {send(403, {code: 'preflight_denied', requestId}); return;}
      res.setHeader('Access-Control-Allow-Methods', METHODS.join(', '));
      res.setHeader('Access-Control-Allow-Headers', HEADERS.join(', '));
      res.statusCode = 204;
      res.end();
      return;
    }
    if (pathname === '/health' && req.method === 'GET') send(200, {status: 'ok', ...buildInfo()});
    else if (pathname.startsWith('/api/')) send(401, {code: 'sign_in_required', requestId});
    else send(404, {code: 'not_found', requestId});
  };
}
