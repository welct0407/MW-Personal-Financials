import type {Client, Database} from '../lib/database.ts';
import {log} from '../lib/log.ts';
import {invalid} from '../lib/refusal.ts';
import {isRateDay} from './formats.ts';
import type {User} from './people.ts';
import {RATE_COLUMNS} from './reads.ts';

/* Rates that nobody has to type: the reference rates of the Bank of Thailand, which a public service passes on. It is told a
   currency and a day, and nothing about who asks. */

/** What the bank publishes, of the currencies in the app. The others are typed. */
export const ONLINE: readonly string[] = ['USD', 'EUR', 'GBP', 'JPY', 'SGD', 'HKD', 'CNY', 'AUD', 'MYR'];
/** Answers with whatever the service said for one currency and day, or fails. */
export type RateSource = (currency: string, on: string) => Promise<unknown>;
/** Baht for one unit, in decimals as they were written, and the day it was published. */
type Published = {rateOn: string; rate: string};

const TIMEOUT_MS = 4_000, MOST_BYTES = 16_384;
/** What an address answers. No header says more than any program would. */
export async function readOnline(address: string): Promise<unknown> {
  const response = await fetch(address, {signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error'});
  if (!response.ok) throw new Unusable(`HTTP ${response.status}`);
  // A row of a rate is about a hundred bytes. Whatever is longer is not read to its end.
  const parts: Uint8Array[] = [];
  let bytes = 0;
  for await (const part of response.body ?? []) {
    bytes += part.length;
    if (bytes > MOST_BYTES) throw new Unusable('TooLong');
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString());
}
export const bankOfThailand: RateSource = (currency, on) => readOnline(`https://api.frankfurter.dev/v2/providers/bot/rates?${new URLSearchParams({base: currency, date: on, quotes: 'THB'})}`);
export class Unusable extends Error {
  readonly kind: string;
  constructor(kind: string) {
    super(kind);
    this.kind = kind;
  }
}
/** Why there was no answer, for the log: never what was in it. */
export const kindOf = (error: unknown): string => error instanceof Unusable ? error.kind : error instanceof Error ? error.name : 'unknown';

const DAY_MS = 86_400_000, daysBefore = (day: string, days: number) => new Date(Date.parse(day) - days * DAY_MS).toISOString().slice(0, 10);
/** The bank closes for some days at most. Anything older is not the rate of the day that was asked for. */
const OLDEST = 14;
/** The one row that was asked for, or nothing. */
export function published(answer: unknown, currency: string, on: string): Published | null {
  if (!Array.isArray(answer) || answer.length !== 1) return null;
  const {date, base, quote, rate} = (answer[0] ?? {}) as Record<string, unknown>;
  if (base !== currency || quote !== 'THB' || !isRateDay(date) || date > on || date < daysBefore(on, OLDEST)) return null;
  // Written out again, a number of so few digits is what was sent. One in another notation is far too small or too large.
  return typeof rate === 'number' && rate > 0 && /^\d+(?:\.\d+)?$/.test(String(rate)) ? {rateOn: date, rate: String(rate)} : null;
}
const MAX_AMOUNT = 999_999_999_999n;
/**
 * As two whole amounts, the way every rate is kept: 1, 10, 100 and so on of the currency, the first that comes to ten
 * thousand baht or more, so that the whole baht beside it keep at least five digits. A half goes up.
 */
export function amountsOf(rate: string, exponent: number): {currencyAmount: number; bahtAmount: number} | null {
  const [whole, decimals = ''] = rate.split('.'), digits = BigInt(whole + decimals), scale = 10n ** BigInt(decimals.length);
  if (digits <= 0n) return null;
  let units = 1n;
  while (digits * units < 10_000n * scale) units *= 10n;
  const currencyAmount = units * 10n ** BigInt(exponent), bahtAmount = (2n * digits * units + scale) / (2n * scale) * 100n;
  return currencyAmount <= MAX_AMOUNT && bahtAmount <= MAX_AMOUNT ? {currencyAmount: Number(currencyAmount), bahtAmount: Number(bahtAmount)} : null;
}

export type Wanted = {currencies: string[]; on: string};
export function parseWanted(body: unknown): Wanted {
  if (typeof body !== 'object' || body === null || Array.isArray(body) || Object.keys(body).some(key => key !== 'currencies' && key !== 'on')) throw invalid('body');
  const {currencies, on} = body as Record<string, unknown>;
  if (!Array.isArray(currencies) || !currencies.length || !currencies.every(item => ONLINE.includes(item)) || new Set(currencies).size !== currencies.length) throw invalid('currencies');
  if (!isRateDay(on)) throw invalid('on');
  // In one order, so that two people who ask at once never wait for each other.
  return {currencies: currencies.toSorted(), on};
}

const REMEMBERED = 1_000, HOUR_MS = 3_600_000;
type Rate = {currency: string; rateOn: string};
const liveRates = async (client: Client, wanted: Rate[]): Promise<Rate[]> =>
  (await client.query(`SELECT ${RATE_COLUMNS} FROM app.fx_rates WHERE removed_at IS NULL AND (currency, rate_on) IN (SELECT * FROM unnest($1::char(3)[], $2::date[])) ORDER BY currency`, [wanted.map(({currency}) => currency), wanted.map(({rateOn}) => rateOn)])).rows;

/**
 * Finds the rates of a day. One that is there for that very day counts, whoever wrote it. For the others the source is asked,
 * and what it published last up to that day is kept as a rate like any other. A rate that a person typed for the day it was
 * published always wins, and one that somebody removed is not added again: then there is neither a rate nor a failure.
 */
export function createRateFinder(database: Database, source: RateSource) {
  /** What the source said, by currency and day, the oldest first. A day of this week can still get its rate. */
  const known = new Map<string, {found: Published; until: number}>();
  async function ask(currency: string, on: string): Promise<Published | null> {
    const key = `${currency} ${on}`, before = known.get(key);
    if (before && before.until > Date.now()) return before.found;
    try {
      const found = published(await source(currency, on), currency, on);
      if (!found) throw new Unusable('answer');
      known.delete(key);
      known.set(key, {found, until: on < daysBefore(new Date().toISOString().slice(0, 10), 5) ? Number.POSITIVE_INFINITY : Date.now() + HOUR_MS});
      for (const oldest of known.keys()) if (known.size > REMEMBERED) known.delete(oldest); else break;
      return found;
    } catch (error) {
      log('WARNING', 'online_rate_failed', {reason: kindOf(error)});
      return null;
    }
  }
  return async (user: User, {currencies, on}: Wanted): Promise<{rates: Rate[]; failed: string[]}> => {
    const {there, exponents} = await database.read(user, async client => ({
      there: await liveRates(client, currencies.map(currency => ({currency, rateOn: on}))),
      exponents: new Map<string, number>((await client.query('SELECT code, exponent FROM app.currencies')).rows.map(({code, exponent}) => [code, exponent])),
    }));
    const missing = currencies.filter(currency => !there.some(rate => rate.currency === currency)), failed: string[] = [], found: (Rate & {currencyAmount: number; bahtAmount: number})[] = [];
    // Never while a transaction is open: the source can take seconds.
    const answers = await Promise.all(missing.map(currency => ask(currency, on)));
    missing.forEach((currency, index) => {
      const answer = answers[index], amounts = answer && amountsOf(answer.rate, exponents.get(currency) ?? 0);
      if (answer && amounts) found.push({currency, rateOn: answer.rateOn, ...amounts}); else failed.push(currency);
    });
    if (!found.length) return {rates: there, failed};
    const added = await database.write(user.userId, undefined, async client => {
      for (const {currency, rateOn, currencyAmount, bahtAmount} of found) {
        await client.query(`INSERT INTO app.fx_rates (rate_id, currency, rate_on, currency_amount, baht_amount, source, created_by, updated_by) SELECT gen_random_uuid(), $1::char(3), $2::date, $3::bigint, $4::bigint, 'bot', $5::uuid, $5::uuid
          WHERE NOT EXISTS (SELECT 1 FROM app.fx_rates WHERE currency = $1::char(3) AND rate_on = $2::date AND source = 'bot' AND removed_at IS NOT NULL) ON CONFLICT (currency, rate_on) WHERE removed_at IS NULL DO NOTHING`, [currency, rateOn, currencyAmount, bahtAmount, user.userId]);
      }
      // A new statement, so it also sees what somebody else saved at the same moment.
      return liveRates(client, found);
    });
    return {rates: [...there, ...added], failed};
  };
}
