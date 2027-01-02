/** What gold weighs, costs and brings, in thousandths of one baht of gold and in satang. */
import {convert, GOLD, SATANG} from './amount.ts';
import type {Account, Rate, Transaction} from './records.ts';
import {isOld, rateOf} from './rates.ts';

export const isGold = ({currency}: Pick<Account, 'currency'>): boolean => currency === GOLD;
/** One baht of gold. Every price is for that. */
export const ONE = 1_000;
/** The accounts for everyday money: what an entry, work or an ordinary transfer can use, and what can be the default. */
export const forMoney = <T extends Pick<Account, 'currency'>>(accounts: readonly T[]): T[] => accounts.filter(account => !isGold(account));

/** Gold that was bought, sold, or there already. `money` is what was paid or received in all, and `moneyId` the account of that, if there is one. */
export type Deal = {mode: 'buy' | 'sell' | 'own'; goldId: string; weight: number; money: number; moneyId: string | null};
export function dealOf({kind, entries: [first, second], bahtAmount}: Transaction, accountOf: (id: string) => Account | undefined): Deal | null {
  const holds = (entry: typeof first | undefined) => {const account = entry && accountOf(entry.accountId); return account !== undefined && isGold(account)};
  if (kind === 'opening') return holds(first) ? {mode: 'own', goldId: first.accountId, weight: first.amount, money: bahtAmount ?? 0, moneyId: null} : null;
  if (kind !== 'transfer' || !second) return null;
  return holds(second) ? {mode: 'buy', goldId: second.accountId, weight: second.amount, money: -first.amount, moneyId: first.accountId}
    : holds(first) ? {mode: 'sell', goldId: first.accountId, weight: -first.amount, money: second.amount, moneyId: second.accountId} : null;
}

/** What is held at some moment, and what was paid for that. */
export type Held = {weight: number; cost: number};
/** For one baht of gold. Nothing when nothing is held. */
export const averageOf = ({weight, cost}: Held): number | null => weight > 0 ? convert(cost, weight, ONE, 1, 0) : null;
/** What a sale takes off the cost, rounded as the API does: everything when all is sold. */
export const shareOf = ({weight, cost}: Held, sold: number): number => sold >= weight ? cost : convert(cost, weight, sold, 1, 0) ?? 0;
/** In whole baht. */
export const totalFor = (weight: number, price: number): number | null => convert(weight, ONE, price, SATANG);
/** "10.8" for 10.8 percent, without a sign. Nothing when nothing was paid. */
export function percentOf(gain: number, cost: number): number | null {
  return cost > 0 ? Number((2n * BigInt(Math.abs(gain)) * 1_000n + BigInt(cost)) / (2n * BigInt(cost))) / 10 : null;
}
/** The price that is filled in: of the day or a few days before, when the shops were shut. To buy it is what they ask, and to sell what they pay. */
export function priceFor(rates: readonly Rate[], day: string, mode: Deal['mode']): {amount: number; rate: Rate} | null {
  const rate = rateOf(rates, GOLD, day);
  return rate && !isOld(rate.rateOn, day) ? {amount: mode === 'buy' ? rate.sellingAmount ?? rate.bahtAmount : rate.bahtAmount, rate} : null;
}
/** Whether what these accounts are worth goes by an older price than this one. */
export const isBehind = (accounts: readonly Account[], {rateOn, bahtAmount}: Rate): boolean => accounts.some(({balance, bahtValue, rateOn: on}) => Boolean(balance) && ((on ?? '') < rateOn || (on === rateOn && bahtValue !== convert(balance ?? 0, ONE, bahtAmount, 1, 0))));
