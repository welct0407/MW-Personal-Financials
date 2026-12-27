import {randomUUID} from 'node:crypto';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {buildInfo} from '../lib/build-info.ts';
import {type Database, failureCode, isOutage} from '../lib/database.ts';
import type {Verify} from '../lib/firebase-claims.ts';
import {log} from '../lib/log.ts';
import {invalid, Refusal} from '../lib/refusal.ts';
import {parseCommand, runCommand} from './commands.ts';
import {isUuid} from './formats.ts';
import {signedInUser, type User} from './people.ts';
import {otherPerson, type Read, readAccounts, readBudget, readCategories, readOtherAccounts, readRateHint, readRates, readSession, readTransactions} from './reads.ts';

const METHODS = ['GET', 'POST'];
const HEADERS = ['authorization', 'content-type'];
const MAX_BODY_BYTES = 16 * 1024;
export type ApiOptions = {origins: readonly string[]; verify: Verify; database: Database};

const READS = new Map<string, Read>(Object.entries({
  '/api/session': readSession, '/api/accounts': readAccounts, '/api/categories': readCategories, '/api/transactions': readTransactions, '/api/budget': readBudget, '/api/rates': readRates, '/api/rate-hint': readRateHint, '/api/other-accounts': readOtherAccounts,
}));
/** What a super user may open for another person, with ?as=<their id>. */
const VIEWABLE = ['/api/accounts', '/api/categories', '/api/transactions', '/api/budget', '/api/rates'];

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
async function answer(req: IncomingMessage, {verify, database}: ApiOptions, note: (fields: object) => void): Promise<object | null> {
  // Not new URL(): it throws on a request target such as '//'.
  const [pathname, ...rest] = (req.url ?? '/').split('?');
  if (pathname === '/health' && req.method === 'GET') return {status: 'ok', ...buildInfo()};
  if (!pathname.startsWith('/api/')) throw new Refusal(404, 'not_found');
  const user = await signedInUser(database, verify, req.headers.authorization, req.method !== 'GET');
  const query = new URLSearchParams(rest.join('?')), read = req.method === 'GET' ? READS.get(pathname) : undefined;
  if (read) {
    if (query.has('as') && VIEWABLE.includes(pathname)) return view(database, user, read, query, note);
    return database.read(user, client => read(client, user, query));
  }
  if (req.method === 'POST' && pathname === '/api/commands') {
    // A change is always one's own, so nobody can be named here.
    if (query.size) throw invalid('query');
    return runCommand(database, user, parseCommand(await readJson(req)));
  }
  throw new Refusal(404, 'not_found');
}
/** The same read of another person's data. Anyone but a super user gets the answer for a person who does not exist. */
async function view(database: Database, user: User, read: Read, query: URLSearchParams, note: (fields: object) => void): Promise<object> {
  const [viewUserId, ...more] = query.getAll('as');
  if (!user.isSuper || !isUuid(viewUserId) || more.length) throw new Refusal(404, 'not_found');
  query.delete('as');
  return database.read({userId: user.userId, viewUserId}, async client => {
    const viewing = await otherPerson(client, user, viewUserId);
    if (!viewing) throw new Refusal(404, 'not_found');
    note({viewerId: user.userId, viewedId: viewUserId});
    return {viewing, ...await read(client, user, query)};
  });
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
    let code: string | undefined, noted = {};
    res.on('finish', () => log(res.statusCode >= 500 ? 'WARNING' : 'INFO', 'http_request', {requestId, method: req.method, status: res.statusCode, code, ...noted, durationMs: Math.round(performance.now() - started)}));
    res.setHeader('X-Request-ID', requestId);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Origin');
    const send = (status: number, body: object | null) => {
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
      send(200, await answer(req, options, fields => {noted = fields}));
    } catch (error) {
      const refusal = refusalFor(error, requestId);
      code = refusal.code;
      // Do not keep a connection open for the rest of an oversized body.
      if (refusal.status === 413) res.setHeader('Connection', 'close');
      send(refusal.status, {...refusal.details, code, requestId});
    }
  };
}
