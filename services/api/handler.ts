import {randomUUID} from 'node:crypto';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {buildInfo} from '../lib/build-info.ts';
import {type Database, failureCode, isOutage} from '../lib/database.ts';
import type {Verify} from '../lib/firebase-claims.ts';
import {log} from '../lib/log.ts';
import {invalid, Refusal} from '../lib/refusal.ts';
import {parseCommand, runCommand} from './commands.ts';
import {isUuid} from './formats.ts';
import {readGoldCost} from './gold.ts';
import {createGoldFinder, type GoldSource, parseNothing} from './gold-price.ts';
import type {LoanReader} from './loan-profit.ts';
import {createRateFinder, parseWanted, type RateSource} from './online-rates.ts';
import {signedInUser, type User} from './people.ts';
import {otherPerson, parseSearch, type Read, readAccounts, readBudget, readCategories, readIncome, readMerchants, readMonth, readOtherAccounts, readRateHint, readRates, readSession, readTransactions, readViewedSession} from './reads.ts';

const METHODS = ['GET', 'POST'];
const HEADERS = ['authorization', 'content-type'];
/** The longest is an order of 500 categories. */
const MAX_BODY_BYTES = 32 * 1024;
/** `rateSource` and `goldSource` are where rates and the price of gold come from online, and `readLoan` asks the loan app. None has a default, so no test asks a real one by mistake. */
export type ApiOptions = {origins: readonly string[]; verify: Verify; database: Database; rateSource: RateSource; goldSource: GoldSource; readLoan: LoanReader};
type Services = ApiOptions & {findRates: ReturnType<typeof createRateFinder>; findGold: ReturnType<typeof createGoldFinder>};

const READS = new Map<string, Read>(Object.entries({
  '/api/session': readSession, '/api/accounts': readAccounts, '/api/categories': readCategories, '/api/transactions': readTransactions, '/api/income': readIncome, '/api/budget': readBudget, '/api/month': readMonth, '/api/rates': readRates, '/api/rate-hint': readRateHint, '/api/merchants': readMerchants, '/api/gold-cost': readGoldCost, '/api/other-accounts': readOtherAccounts,
}));
/** What a super user may open for another person, with ?as=<their id>. */
const VIEWS = new Map<string, Read>(Object.entries({
  '/api/session': readViewedSession, '/api/accounts': readAccounts, '/api/categories': readCategories, '/api/transactions': readTransactions, '/api/income': readIncome, '/api/budget': readBudget, '/api/month': readMonth, '/api/rates': readRates, '/api/rate-hint': readRateHint, '/api/merchants': readMerchants, '/api/gold-cost': readGoldCost,
}));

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
async function answer(req: IncomingMessage, {verify, database, findRates, findGold, readLoan}: Services, note: (fields: object) => void): Promise<object | null> {
  // Not new URL(): it throws on a request target such as '//'.
  const [pathname, ...rest] = (req.url ?? '/').split('?');
  if (pathname === '/health' && req.method === 'GET') return {status: 'ok', ...buildInfo()};
  if (!pathname.startsWith('/api/')) throw new Refusal(404, 'not_found');
  // A search only reads, although it is sent: what is searched for must not be in the address.
  const searches = req.method === 'POST' && pathname === '/api/transactions/search';
  const user = await signedInUser(database, verify, req.headers.authorization, req.method !== 'GET' && !searches);
  const query = new URLSearchParams(rest.join('?')), read = req.method === 'GET' ? READS.get(pathname) : undefined;
  if (read) {
    const viewed = query.has('as') ? VIEWS.get(pathname) : undefined;
    if (viewed) return view(database, user, viewed, query, note);
    return database.read(user, client => read(client, user, query));
  }
  if (searches) {
    if ([...query.keys()].some(name => name !== 'as')) throw invalid('query');
    const found = parseSearch(await readJson(req));
    return query.size ? view(database, user, found, query, note) : database.read(user, client => found(client, user, query));
  }
  if (req.method === 'GET' && pathname === '/api/loan-profit') {
    // One's own email or, while viewing, the listed one of that person: never one from the request.
    const viewed = query.has('as') ? await view(database, user, readEmail, query, note) as {viewing: {userId: string}; email: string} : null;
    if (query.size) throw invalid('query');
    // Only now, when no transaction is open: the loan app can take seconds.
    const figures = await readLoan(req.headers.authorization ?? '', viewed ? {userId: viewed.viewing.userId, email: viewed.email} : user, !viewed);
    return viewed ? {viewing: viewed.viewing, ...figures} : figures;
  }
  if (req.method === 'POST' && pathname === '/api/commands') {
    // A change is one's own, unless a super user says for whom it is. Nothing else can stand in the address.
    if ([...query.keys()].some(name => name !== 'for')) throw invalid('query');
    if (!query.size) return runCommand(database, user, parseCommand(await readJson(req)));
    const forId = named(user, query.getAll('for'));
    return runCommand(database, user, parseCommand(await readJson(req)), forId, () => note({actorId: user.userId, forId}));
  }
  // Rates are everybody's, and whoever asks for one is always oneself.
  if (req.method === 'POST' && pathname === '/api/rates/find') {
    if (query.size) throw invalid('query');
    return findRates(user, parseWanted(await readJson(req)));
  }
  if (req.method === 'POST' && pathname === '/api/gold-price') {
    if (query.size) throw invalid('query');
    parseNothing(await readJson(req));
    return findGold(user);
  }
  throw new Refusal(404, 'not_found');
}
/** The one other person in the address. Anyone but a super user gets the answer for a person who does not exist. */
function named(user: User, [userId, ...more]: string[]): string {
  if (!user.isSuper || !isUuid(userId) || more.length) throw new Refusal(404, 'not_found');
  return userId;
}
/** The listed email of the person whose data is read. It never leaves the server. */
const readEmail: Read = async client => (await client.query('SELECT email FROM app.users WHERE user_id = app.person()')).rows[0] ?? null;
/** What `read` gives of another person. */
async function view(database: Database, user: User, read: Read, query: URLSearchParams, note: (fields: object) => void): Promise<object> {
  const viewUserId = named(user, query.getAll('as'));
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
  const services = {...options, findRates: createRateFinder(options.database, options.rateSource), findGold: createGoldFinder(options.database, options.goldSource)};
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
      send(200, await answer(req, services, fields => {noted = fields}));
    } catch (error) {
      const refusal = refusalFor(error, requestId);
      code = refusal.code;
      // Do not keep a connection open for the rest of an oversized body.
      if (refusal.status === 413) res.setHeader('Connection', 'close');
      send(refusal.status, {...refusal.details, code, requestId});
    }
  };
}
