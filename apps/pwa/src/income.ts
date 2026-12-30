import {BAHT} from './amount.ts';
import {monthOf} from './months.ts';
import {byRates, isOld, rateOf, suggest} from './rates.ts';
import type {IncomeMonth, Rate, Transaction, Work} from './records.ts';

/* Work and what was paid for it: how one is seen as the other, and what they come to. */

/** Work as an income, to be shown and opened like one. Its day is that of the work. Not paid, its account has got nothing. */
export const asIncome = (work: Work): Transaction => ({
  transactionId: work.workId, kind: 'income', ownerUserId: work.ownerUserId, counterpartyUserId: null, occurredOn: work.workedOn, categoryId: work.categoryId, originalCurrency: work.originalCurrency, originalAmount: work.originalAmount, bahtAmount: work.transaction?.bahtAmount ?? null, isEstimate: false,
  merchant: null, note: work.note, voidedAt: work.voidedAt, version: work.version, createdAt: work.createdAt, entries: work.transaction?.entries ?? [{lineNo: 1, accountId: work.accountId, amount: 0}], enteredBy: work.enteredBy, changedBy: work.changedBy,
});
/** The work that an income was paid for. Null for any other income. */
export const workOf = (transaction: Transaction): Work | null => transaction.workId && transaction.workedOn && transaction.workVersion ? {
  workId: transaction.workId, ownerUserId: transaction.ownerUserId, categoryId: transaction.categoryId ?? '', workedOn: transaction.workedOn, paidOn: transaction.occurredOn, accountId: transaction.entries[0].accountId, originalCurrency: transaction.originalCurrency ?? BAHT, originalAmount: transaction.originalAmount ?? 0,
  note: transaction.note, voidedAt: transaction.voidedAt, version: transaction.workVersion, createdAt: transaction.workCreatedAt ?? transaction.createdAt, enteredBy: transaction.enteredBy, changedBy: transaction.changedBy, transaction,
} : null;

/** The day under which what was paid stands: that of the work or, of any other income, its own. */
export const dayOf = ({workedOn, occurredOn}: Transaction): string => workedOn ?? occurredOn;
/** The order of the API: by that day, then by when that was entered, the newest first. */
const placeOf = (item: Work | Transaction) => 'transactionId' in item ? [dayOf(item), item.workCreatedAt ?? item.createdAt, item.transactionId] : [item.workedOn, item.createdAt, item.workId];
const newestFirst = (a: Work | Transaction, b: Work | Transaction) => {const [one, other] = [placeOf(a), placeOf(b)]; return other[0].localeCompare(one[0]) || other[1].localeCompare(one[1]) || other[2].localeCompare(one[2])};
/** The lists with what became of one piece of work, until they are loaded again. */
export function withWork({month, unpaid, paid}: IncomeMonth, work: Work): IncomeMonth {
  const others = unpaid.filter(({workId}) => workId !== work.workId), rest = paid.filter(({transactionId}) => transactionId !== work.workId), {transaction} = work;
  if (work.voidedAt) return {month, unpaid: others, paid: rest};
  if (!transaction) return {month, unpaid: [...others, work].sort(newestFirst), paid: rest};
  return {month, unpaid: others, paid: monthOf(transaction.occurredOn) === month ? [...rest, transaction].sort(newestFirst) : rest};
}

/** As many as the API marks as paid at once. */
export const MOST = 100;
/** What the box for all of them says, and what is ticked after a tap on it. */
export type AllTicks = {state: 'none' | 'some' | 'all'; next: string[]};
/**
 * Those that have to be marked alone are left out, and with more than can be marked at once it takes the first ones in the order
 * that is shown. It says that it is all only when every one of the list is ticked. Null where there are not two for it.
 */
export function allTicks(unpaid: readonly Work[], ticked: readonly string[], alone: (work: Work) => boolean): AllTicks | null {
  const together = unpaid.filter(work => !alone(work)).map(({workId}) => workId), first = together.slice(0, MOST), on = new Set(ticked), has = (id: string) => on.has(id);
  return together.length < 2 ? null : {state: unpaid.every(({workId}) => has(workId)) ? 'all' : on.size ? 'some' : 'none', next: first.every(has) ? [] : first};
}

/** In baht, and how many are left out because nobody knows what they are worth. */
export type Sum = {baht: number; unknown: number};
const sumOf = (values: readonly (number | null)[]): Sum => ({baht: values.reduce<number>((sum, value) => sum + (value ?? 0), 0), unknown: values.filter(value => value === null).length});
/** Baht as it is, and everything else by its latest rate. */
export const unpaidSum = (unpaid: readonly Work[], rates: readonly Rate[]): Sum => sumOf(unpaid.map(({originalAmount, originalCurrency}) => {
  if (originalCurrency === BAHT) return originalAmount;
  const by = byRates(rates, originalCurrency, BAHT, '9999-12-31');
  return by && suggest(originalAmount, BAHT, by, 0);
}));
export const paidSum = (paid: readonly Transaction[]): Sum => sumOf(paid.map(({bahtAmount}) => bahtAmount));

/** The currencies whose rates it takes to say what arrives in an account in `own`. */
export const ratesFor = ({originalCurrency}: Pick<Work, 'originalCurrency'>, own: string): string[] => [...new Set([originalCurrency, own])].filter(code => code !== BAHT);
/**
 * What arrives in the account, and what that is in baht. Baht in an account in baht needs no rate. Without one that is fresh
 * on the day it is null: then the person says what arrived.
 */
export function paymentFor({originalAmount, originalCurrency}: Pick<Work, 'originalAmount' | 'originalCurrency'>, own: string, rates: readonly Rate[], day: string): {accountAmount: number; bahtAmount: number} | null {
  const inside = (to: string, least: number): number | null => {
    if (to === originalCurrency) return originalAmount;
    const by = byRates(rates, originalCurrency, to, day);
    return by && !isOld(by.on, day) ? suggest(originalAmount, to, by, least) : null;
  };
  const accountAmount = inside(own, 1), bahtAmount = own === BAHT ? accountAmount : inside(BAHT, 0);
  return accountAmount === null || bahtAmount === null ? null : {accountAmount, bahtAmount};
}
/** One of several that are paid together, as the API takes it. */
export type Payment = {workId: string; version: number; accountAmount: number; bahtAmount: number};
/** What arrives for each of them, all or none. Otherwise for how many that is not known, and which currencies have no fresh rate. */
export function paidTogether(works: readonly Work[], own: string, rates: readonly Rate[], day: string): {payments: Payment[] | null; without: number; lacking: string[]} {
  const payments: Payment[] = [], others: Work[] = [];
  for (const work of works) {const amounts = paymentFor(work, own, rates, day); if (amounts) payments.push({workId: work.workId, version: work.version, ...amounts}); else others.push(work)}
  const stale = (code: string) => {const rate = rateOf(rates, code, day); return !rate || isOld(rate.rateOn, day)};
  const lacking = others.flatMap(work => {const codes = ratesFor(work, own).filter(stale); return codes.length ? codes : [work.originalCurrency]});
  return {payments: others.length ? null : payments, without: others.length, lacking: [...new Set(lacking)]};
}
