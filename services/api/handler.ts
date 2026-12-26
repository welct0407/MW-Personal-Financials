import {randomUUID} from 'node:crypto';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {buildInfo} from '../lib/build-info.ts';
import {failureCode, isOutage, type Pool} from '../lib/database.ts';
import type {Verify} from '../lib/firebase-claims.ts';
import {log} from '../lib/log.ts';
import {invalid, Refusal} from '../lib/refusal.ts';
import {parseCommand, runCommand} from './commands.ts';
import {signedInUser, type User} from './people.ts';
import {readAccounts, readCategories, readSession} from './reads.ts';

const METHODS = ['GET', 'POST'];
const HEADERS = ['authorization', 'content-type'];
const MAX_BODY_BYTES = 16 * 1024;
export type ApiOptions = {origins: readonly string[]; verify: Verify; pool: Pool};

const READS = new Map<string, (pool: Pool, user: User) => Promise<object>>([
  ['/api/session', readSession],
  ['/api/accounts', readAccounts],
  ['/api/categories', readCategories],
]);

async function readJson(req: IncomingMessage): Promise<unknown> {
  if (!/^application\/json\s*(?:;|$)/i.test(req.headers['content-type'] ?? '')) throw new Refusal(415, 'unsupported_media_type');
  const body = await new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) reject(new Refusal(413, 'body_too_large'));
      else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', () => reject(invalid('body')));
  });
  try { return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(body)); } catch { throw invalid('body'); }
}

/** Every /api route needs a signed-in person on the allowed list, before anything else about the request is looked at. */
async function answer(req: IncomingMessage, pathname: string, {verify, pool}: ApiOptions): Promise<object> {
  if (pathname === '/health' && req.method === 'GET') return {status: 'ok', ...buildInfo()};
  if (!pathname.startsWith('/api/')) throw new Refusal(404, 'not_found');
  const user = await signedInUser(pool, verify, req.headers.authorization, req.method !== 'GET');
  const read = req.method === 'GET' ? READS.get(pathname) : undefined;
  if (read) return read(pool, user);
  if (req.method === 'POST' && pathname === '/api/commands') return runCommand(pool, user, parseCommand(await readJson(req)));
  throw new Refusal(404, 'not_found');
}

/** Turns any failure into an answer. An unexpected one is logged by its kind only: messages can carry people's data. */
function refusalFor(error: unknown, requestId: string): Refusal {
  if (error instanceof Refusal) return error;
  const outage = isOutage(error);
  log('ERROR', outage ? 'service_unavailable' : 'internal_error', {requestId, error: error instanceof Error ? error.name : typeof error, code: failureCode(error)});
  return outage ? new Refusal(503, 'service_unavailable') : new Refusal(500, 'internal_error');
}

export function createHandler(options: ApiOptions) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const requestId = randomUUID(), started = performance.now();
    let code: string | undefined;
    res.on('finish', () => log(res.statusCode >= 500 ? 'WARNING' : 'INFO', 'http_request', {requestId, method: req.method, status: res.statusCode, code, durationMs: Math.round(performance.now() - started)}));
    res.setHeader('X-Request-ID', requestId);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Origin');
    const send = (status: number, body: object) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    };
    try {
      const {origin} = req.headers;
      if (origin !== undefined) {
        if (!options.origins.includes(origin)) throw new Refusal(403, 'origin_denied');
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Expose-Headers', 'X-Request-ID');
      }
      if (req.method === 'OPTIONS') {
        const method = req.headers['access-control-request-method'];
        const asked = String(req.headers['access-control-request-headers'] ?? '').split(',').map(name => name.trim().toLowerCase()).filter(Boolean);
        if (origin === undefined || !method || !METHODS.includes(method) || asked.some(name => !HEADERS.includes(name))) throw new Refusal(403, 'preflight_denied');
        res.setHeader('Access-Control-Allow-Methods', METHODS.join(', '));
        res.setHeader('Access-Control-Allow-Headers', HEADERS.join(', '));
        res.statusCode = 204;
        res.end();
        return;
      }
      // Not new URL(): it throws on a request target such as '//'.
      const [pathname] = (req.url ?? '/').split('?');
      send(200, await answer(req, pathname, options));
    } catch (error) {
      const refusal = refusalFor(error, requestId);
      code = refusal.code;
      // Do not keep a connection open for the rest of an oversized body.
      if (refusal.status === 413) res.setHeader('Connection', 'close');
      send(refusal.status, {...refusal.details, code, requestId});
    }
  };
}
