import {BAHT, shownUnits} from './amount.ts';
import type {Account, NetWorth} from './records.ts';

/* What a person's net worth is made of. Everything here is exact; only what is shown is rounded. */

/** `none`: the person has no loan profit, so nothing is said about it. `missing`: it could not be had, and that is said wherever a total is. */
export type LoanProfit = {status: 'loading' | 'none' | 'missing'} | {status: 'ok'; unsettled: number};
/** What the loan business owes the person. It is about one person only: for anybody else, and when it is nothing, it is `none`. */
export type LoanCash = {status: 'none' | 'missing'} | {status: 'ok'; amount: number};
/** What the loan app knows of a person. */
export type FromLoans = {profit: LoanProfit; owed: LoanCash};
/** The figures that are known, in the order they are listed. */
const figuresOf = ({profit, owed}: FromLoans): number[] => [profit.status === 'ok' ? profit.unsettled : 0, owed.status === 'ok' ? owed.amount : 0];

/** Accounts and what comes from loans as one exact sum. Null when that is too large for the app. */
export function totalOf({total}: NetWorth, loans: FromLoans): number | null {
  const sum = total === null ? null : figuresOf(loans).reduce((sum, units) => sum + BigInt(units), BigInt(total));
  return sum !== null && Number.isSafeInteger(Number(sum)) ? Number(sum) : null;
}
/** An account's part. `baht` is null for something of unknown value, which is not counted. */
export type Part = {account: Account; baht: number | null};
/** The accounts that have a line: the open ones, and archived ones that still hold something. */
export function partsOf(accounts: readonly Account[], {withoutRate}: NetWorth): Part[] {
  return accounts.filter(({archivedAt, balance}) => !archivedAt || balance)
    .map(account => ({account, baht: withoutRate.includes(account.accountId) ? null : account.currency === BAHT ? account.balance ?? 0 : account.bahtValue ?? 0}));
}
/** Whether the lines as they are shown come to something else than the total as it is shown. */
export function roundedApart(parts: readonly Part[], loans: FromLoans, total: number | null): boolean {
  const lines = [...parts.map(({baht}) => baht ?? 0), ...figuresOf(loans)];
  return total !== null && lines.reduce((sum, units) => sum + shownUnits(units, BAHT), 0) !== shownUnits(total, BAHT);
}
