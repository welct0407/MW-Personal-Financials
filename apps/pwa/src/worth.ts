import {BAHT, shownUnits} from './amount.ts';
import type {Account, NetWorth} from './records.ts';

/* What a person's net worth is made of. Everything here is exact; only what is shown is rounded. */

/** `none`: the person has no loan profit, so nothing is said about it. `missing`: it could not be had, and that is said wherever a total is. */
export type LoanProfit = {status: 'loading' | 'none' | 'missing'} | {status: 'ok'; unsettled: number};

/** Accounts and loan profit as one exact sum. Null when that is too large for the app. */
export function totalOf({total}: NetWorth, profit: LoanProfit): number | null {
  const sum = total === null || profit.status !== 'ok' ? total : total + profit.unsettled;
  return Number.isSafeInteger(sum) ? sum : null;
}
/** An account's part. `baht` is null for something of unknown value, which is not counted. */
export type Part = {account: Account; baht: number | null};
/** The accounts that have a line: the open ones, and archived ones that still hold something. */
export function partsOf(accounts: readonly Account[], {withoutRate}: NetWorth): Part[] {
  return accounts.filter(({archivedAt, balance}) => !archivedAt || balance)
    .map(account => ({account, baht: withoutRate.includes(account.accountId) ? null : account.currency === BAHT ? account.balance ?? 0 : account.bahtValue ?? 0}));
}
/** Whether the lines as they are shown come to something else than the total as it is shown. */
export function roundedApart(parts: readonly Part[], profit: LoanProfit, total: number | null): boolean {
  const lines = [...parts.map(({baht}) => baht ?? 0), profit.status === 'ok' ? profit.unsettled : 0];
  return total !== null && lines.reduce((sum, units) => sum + shownUnits(units, BAHT), 0) !== shownUnits(total, BAHT);
}
