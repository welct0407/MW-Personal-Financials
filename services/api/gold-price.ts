import type {Client, Database} from '../lib/database.ts';
import {log} from '../lib/log.ts';
import {invalid} from '../lib/refusal.ts';
import {isDate} from './formats.ts';
import {GOLD} from './gold.ts';
import {kindOf, readOnline, Unusable} from './online-rates.ts';
import type {User} from './people.ts';
import {RATE_COLUMNS} from './reads.ts';

/* The price of gold in Thailand, as the association of the gold shops publishes it, for a bar of 96.5% and one baht of weight. It
   changes during the day, and there is only the latest one. It is told nothing about who asks. */

/** Answers with whatever the association says now, or fails. */
export type GoldSource = () => Promise<unknown>;
export const goldTraders: GoldSource = () => readOnline('https://www.goldtraders.or.th/api/GoldPrices/Latest');

/** In satang: what the shops pay for a bar, and what they ask for one. */
type Price = {on: string; buying: number; selling: number};
const HOUR_MS = 3_600_000, DAY_MS = 24 * HOUR_MS, OLDEST = 14, /** In baht. Less is no price of a bar. */ LEAST = 10_000, MOST = 9_999_999_999;
/** In whole baht, as every rate is. */
const satang = (baht: unknown): number | null => typeof baht === 'number' && baht >= LEAST && baht <= MOST ? Math.round(baht) * 100 : null;
/** The price in an answer, or nothing when anything about it is odd. Its time is that of Bangkok, without saying so. */
export function priceIn(answer: unknown, now = Date.now()): Price | null {
  if (typeof answer !== 'object' || answer === null) return null;
  const {asTime, bL_BuyPrice, bL_SellPrice} = answer as Record<string, unknown>, buying = satang(bL_BuyPrice), selling = satang(bL_SellPrice);
  const [, on] = typeof asTime === 'string' ? /^(\d{4}-\d\d-\d\d)T\d\d:\d\d(?::\d\d(?:\.\d+)?)?$/.exec(asTime) ?? [] : [], dayAt = (time: number) => new Date(time + 7 * HOUR_MS).toISOString().slice(0, 10);
  if (buying === null || selling === null || selling < buying || !isDate(on) || on > dayAt(now) || on < dayAt(now - OLDEST * DAY_MS)) return null;
  return {on, buying, selling};
}

export function parseNothing(body: unknown): void {
  if (typeof body !== 'object' || body === null || Array.isArray(body) || Object.keys(body).length) throw invalid('body');
}

const ASK_AFTER_MS = 600_000;
type Rate = {rateOn: string; bahtAmount: number; sellingAmount: number | null; source: string | null};
const priceOf = async (client: Client, on: string): Promise<Rate[]> => (await client.query(`SELECT ${RATE_COLUMNS} FROM app.fx_rates WHERE currency = $1 AND rate_on = $2 AND removed_at IS NULL`, [GOLD, on])).rows;
/**
 * Keeps the latest price as the rate of its day, and gives that. The association is asked every ten minutes at most, whoever asks
 * here and whatever came of it. A new price of the same day takes the place of the one before. One that a person typed for the
 * day always wins, and one that somebody removed is not added again.
 */
export function createGoldFinder(database: Database, source: GoldSource) {
  let asked = 0, running: Promise<Price | null> | null = null, known: Price | null = null;
  const ask = async (): Promise<Price | null> => {
    try {
      const price = priceIn(await source());
      if (!price) throw new Unusable('answer');
      known = price;
      return price;
    } catch (error) {
      log('WARNING', 'gold_price_failed', {reason: kindOf(error)});
      return null;
    }
  };
  return async (user: User): Promise<{rates: Rate[]; failed: boolean}> => {
    if (!running && Date.now() - asked >= ASK_AFTER_MS) {
      asked = Date.now();
      running = ask().finally(() => {running = null});
    }
    // What was known before is only added where there is nothing: another instance can have a newer one by now.
    const fresh = running && await running, price = fresh ?? known;
    if (!price) return {rates: [], failed: true};
    const {on, buying, selling} = price, [there] = await database.read(user, client => priceOf(client, on));
    if (there && (!fresh || there.source === null || (there.bahtAmount === buying && there.sellingAmount === selling))) return {rates: [there], failed: false};
    const rates = await database.write(user.userId, undefined, async client => {
      if (fresh) await client.query(`UPDATE app.fx_rates SET baht_amount = $3, selling_amount = $4, version = version + 1, updated_by = $5
        WHERE currency = $1 AND rate_on = $2 AND removed_at IS NULL AND source = 'gta' AND (baht_amount, selling_amount) IS DISTINCT FROM ($3::bigint, $4::bigint)`, [GOLD, on, buying, selling, user.userId]);
      await client.query(`INSERT INTO app.fx_rates (rate_id, currency, rate_on, currency_amount, baht_amount, selling_amount, source, created_by, updated_by) SELECT gen_random_uuid(), $1::char(3), $2::date, 1000, $3::bigint, $4::bigint, 'gta', $5::uuid, $5::uuid
        WHERE NOT EXISTS (SELECT 1 FROM app.fx_rates WHERE currency = $1::char(3) AND rate_on = $2::date AND source = 'gta' AND removed_at IS NOT NULL) ON CONFLICT (currency, rate_on) WHERE removed_at IS NULL DO NOTHING`, [GOLD, on, buying, selling, user.userId]);
      return priceOf(client, on);
    });
    return {rates, failed: false};
  };
}
