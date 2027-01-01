/** Which proportion suggests an amount in another currency, and what that amount is. Nothing here is saved by itself. */
import {BAHT, convert, GOLD, SATANG} from './amount.ts';
import type {Rate, RateHint} from './records.ts';

/** The currencies whose rates the server gets from the Bank of Thailand. Those of the others are typed. */
export const ONLINE: readonly string[] = ['USD', 'EUR', 'GBP', 'JPY', 'SGD', 'HKD', 'CNY', 'AUD', 'MYR'];
export const isOnline = (currency: string): boolean => ONLINE.includes(currency);
/** Nobody has to type these: they come by themselves. */
export const comesItself = (currency: string): boolean => isOnline(currency) || currency === GOLD;
/** How long anything waits for them. */
export const FIND_WITHIN_MS = 5_000;
/** The price of gold changes during the day. */
export const GOLD_AFTER_MS = 600_000;

/** A rate, or an exchange, older than this many days is an old one. */
export const FRESH_DAYS = 7;
/** From one day to a later one, both as YYYY-MM-DD. */
export const daysBetween = (earlier: string, later: string): number => Math.round((Date.parse(later) - Date.parse(earlier)) / 86_400_000);
export const isOld = (on: string, day: string): boolean => daysBetween(on, day) > FRESH_DAYS;

/**
 * `from` was worth `to`, both in smallest units, on the day `on`. It comes from the transaction itself, from rates (two of
 * them when neither currency is baht), or from the person's last entry with these two currencies.
 */
export type Proportion = {source: 'entry' | 'rate' | 'last'; from: bigint; to: bigint; on: string; rates: Rate[]};
const fromHint = (source: Proportion['source'], {fromAmount, toAmount, occurredOn}: RateHint): Proportion => ({source, from: BigInt(fromAmount), to: BigInt(toAmount), on: occurredOn, rates: []});

/** The rate that holds on a day: the last one up to it. */
export function rateOf(rates: readonly Rate[], currency: string, day: string): Rate | undefined {
  return rates.filter(rate => rate.currency === currency && !rate.removedAt && rate.rateOn <= day).sort((a, b) => b.rateOn.localeCompare(a.rateOn))[0];
}
/** Between two currencies by way of baht, which is not rounded in between. It is only as fresh as the older of its rates. */
export function byRates(rates: readonly Rate[], from: string, to: string, day: string): Proportion | null {
  const wanted = [from, to].filter(code => code !== BAHT), used = wanted.map(code => rateOf(rates, code, day)).filter(rate => rate !== undefined);
  if (from === to || used.length < wanted.length) return null;
  // How much of the currency was worth how much baht. For baht itself that is always the same.
  const leg = (code: string) => {const rate = used.find(item => item.currency === code); return rate ? [BigInt(rate.currencyAmount), BigInt(rate.bahtAmount)] : [1n, 1n]};
  const [amount, baht] = leg(from), [otherAmount, otherBaht] = leg(to);
  return {source: 'rate', from: amount * otherBaht, to: baht * otherAmount, on: used.map(rate => rate.rateOn).sort()[0], rates: used};
}

export type Known = {
  from: string; to: string; day: string;
  /** The two amounts that the transaction being edited was saved with. */
  entry?: RateHint | null;
  /** The person's own last exchange up to that day. Only used where there is no rate. */
  own?: RateHint | null;
  /** Empty also when they could not be loaded. */
  rates: readonly Rate[];
};
/**
 * A transaction keeps its own proportion. Otherwise it is the rate of the day or, without one, the last before it. What the
 * person exchanged last only helps where no rate is to be had.
 */
export function likely({from, to, day, entry, own, rates}: Known): Proportion | null {
  if (entry) return fromHint('entry', entry);
  return byRates(rates, from, to, day) ?? (own ? fromHint('last', own) : null);
}
/**
 * The amount to suggest, `least` or more. Baht is suggested without satang, but the amount a transaction was saved with is
 * given back exactly.
 */
export function suggest(units: number, to: string, known: Proportion, least = 1): number | null {
  if (known.source === 'entry' && BigInt(units) === known.from) return Number(known.to);
  return convert(units, known.from, known.to, to === BAHT ? SATANG : 1, least);
}

/* ---------- Writing down a rate ---------- */

/** Whole numbers that give a rate three or four digits in baht. */
const USUAL: Record<string, number> = {JPY: 1_000, TWD: 1_000, KRW: 10_000, VND: 100_000, [GOLD]: 1};
/** The amount to fill in for a new rate, in smallest units: that of the currency's last rate, or else a round one. */
export const usualAmount = (rates: readonly Rate[], currency: string, exponent: number): number => rateOf(rates, currency, '9999-12-31')?.currencyAmount ?? (USUAL[currency] ?? 100) * 10 ** exponent;
/** The rate of exactly that day. There is one at most. */
export const rateOfDay = (rates: readonly Rate[], currency: string, day: string): Rate | undefined => rates.find(rate => rate.currency === currency && rate.rateOn === day && !rate.removedAt);
/** The rate nearest in time, when the new one differs from it by more than a fifth: perhaps a digit is missing, or the amounts are swapped. */
export function farFrom(rates: readonly Rate[], {currency, rateOn, currencyAmount, bahtAmount}: Pick<Rate, 'currency' | 'rateOn' | 'currencyAmount' | 'bahtAmount'>, except?: string): Rate | null {
  const away = (rate: Rate) => Math.abs(daysBetween(rate.rateOn, rateOn));
  const [nearest] = rates.filter(rate => rate.currency === currency && !rate.removedAt && rate.rateId !== except).sort((a, b) => away(a) - away(b) || b.rateOn.localeCompare(a.rateOn));
  return nearest && Math.abs(bahtAmount * nearest.currencyAmount / (currencyAmount * nearest.bahtAmount) - 1) > .2 ? nearest : null;
}
/** One currency after the other, that with the newest rate first, and the rates of each with the newest first. */
export function byCurrency(rates: readonly Rate[]): Rate[][] {
  const groups = new Map<string, Rate[]>();
  for (const rate of rates.filter(item => !item.removedAt).sort((a, b) => b.rateOn.localeCompare(a.rateOn) || a.currency.localeCompare(b.currency))) groups.set(rate.currency, [...groups.get(rate.currency) ?? [], rate]);
  return [...groups.values()];
}
