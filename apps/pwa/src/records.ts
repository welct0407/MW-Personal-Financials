/* What the API sends and takes. */

export type User = {userId: string; displayName: string; email: string; defaultCurrency: string; /** Where new entries start. Null without one, and while it is archived. */ defaultAccountId: string | null; language: 'en' | 'th'; isSuper: boolean; version: number};
/** Someone else on the list, and whether the signed-in person may look at what they entered. */
export type Person = {userId: string; displayName: string; canView: boolean};
/** Someone who may look at what the signed-in person entered. */
export type Viewer = {displayName: string};
export type Currency = {code: string; exponent: number; nameEn: string; nameTh: string};
export const ACCOUNT_TYPES = ['cash', 'bank', 'gold', 'card', 'loan', 'other'] as const;
/**
 * One's own account. The balance, its value in baht and the use come with the list only, not with the answer to a change.
 * The value goes by the latest rate, which is of the day in rateOn; it is null without one.
 */
export type Account = {accountId: string; name: string; accountType: (typeof ACCOUNT_TYPES)[number]; ownerUserId: string; currency: string; archivedAt: string | null; version: number;
  /** The address of a small square image, or empty. Not there in a copy from before 1.0.1. */ logo?: string | null;
  balance?: number; bahtValue?: number | null; rateOn?: string | null; lastUsedAt?: string | null; hasOpening?: boolean; /** Of gold only: what was paid for what is left. */ cost?: number};
/**
 * What all the accounts come to in baht; null when that is too large to be exact. `rateOn` is the oldest day of a rate that
 * counts, and `withoutRate` are the accounts that hold something of unknown value, which are left out.
 */
export type NetWorth = {total: number | null; rateOn: string | null; withoutRate: string[]};
/** An account of someone else: enough to send money to. A super user also gets the archived ones. */
export type OtherAccount = Pick<Account, 'accountId' | 'name' | 'accountType' | 'currency'> & Partial<Pick<Account, 'archivedAt'>>;
export type Kind = 'expense' | 'income';
export type Category = {categoryId: string; kind: Kind; nameEn: string | null; nameTh: string | null; sortOrder: number; /** Of income only: it is for work, which is done first and paid later. */ work: boolean; /** One of the names in category-icons.ts, or empty while none was chosen. */ icon: string; archivedAt: string | null; version: number; recentCount?: number};
/** How a person sorted the categories. Those that are not in it come after it. */
export type Order = Record<Kind, string[]>;
export type CategoryOrder = {kind: Kind; categoryIds: string[]; version: number};
/** A name the person wrote on expenses before, with how often in the last twelve months. */
export type Merchant = {name: string; lastOn: string; count: number; categories: {categoryId: string; count: number}[]};
export type TransactionKind = 'opening' | 'expense' | 'refund' | 'income' | 'transfer' | 'adjustment';
/** Signed, in the account's currency. The account has a name here when it is someone else's, so not in the list of accounts. */
export type Entry = {lineNo: number; accountId: string; amount: number; accountName?: string; currency?: string};
/**
 * Amounts are whole numbers in the currency's smallest unit. The owner entered it; the counterparty is the other person a
 * transfer went to, who gets it without the sender's own line.
 */
export type Transaction = {transactionId: string; kind: TransactionKind; ownerUserId: string; counterpartyUserId: string | null; occurredOn: string; categoryId: string | null; originalCurrency: string | null; originalAmount: number | null; bahtAmount: number | null; /** For one baht of gold, where that was bought or sold. */ goldPrice?: number | null; /** Of a sale of gold, above what it had cost. Only in a list. */ profit?: number;
  /** An earlier version of the app marked amounts it had worked out. Nothing says so any more, and new entries are never marked. */ isEstimate: boolean; merchant: string | null; /** Can have several lines. */ note: string | null; voidedAt: string | null; version: number; createdAt: string; entries: Entry[];
  /** Someone else who entered it, or made its last change. Null when that was its owner, and for the receiver of a transfer. */ enteredBy: string | null; changedBy: string | null;
  /** Of an income that was paid for work: that work, its day, its version and when it was entered. */ workId?: string | null; workedOn?: string | null; workVersion?: number | null; workCreatedAt?: string | null};
export type TransactionPage = {transactions: Transaction[]; nextCursor: string | null};
/**
 * Work that was done. It counts nowhere before it is paid. Then `transaction` is the income it brought, on the day in `paidOn`,
 * and `accountId` is where that went. Until then it is where it is expected.
 */
export type Work = {workId: string; ownerUserId: string; categoryId: string; workedOn: string; paidOn: string | null; accountId: string; originalCurrency: string; originalAmount: number; note: string | null; voidedAt: string | null; version: number; createdAt: string;
  enteredBy: string | null; changedBy: string | null; transaction: Transaction | null};
/** All work that is not paid and every income of a month, both by the day of the work, or their own, the newest first. */
export type IncomeMonth = {month: string; unpaid: Work[]; paid: Transaction[]};
/** The rate of a day: two amounts of the same value, the second in whole baht. Both people share it. The Bank of Thailand, or for gold the Gold Traders Association, published it or, without a `source`, someone wrote it down. */
export type Rate = {rateId: string; currency: string; rateOn: string; currencyAmount: number; bahtAmount: number; /** Of gold: what the shops ask. The other amount is what they pay. */ sellingAmount?: number | null; source: 'bot' | 'gta' | null; removedAt: string | null; version: number};
/** The last exchange between two currencies, as two amounts. Asked for up to a day, it says whether money really changed hands so. */
export type RateHint = {fromAmount: number; toAmount: number; occurredOn: string; isReal?: boolean};

/** What someone means to spend in a category each month, from this month on. Without an amount there is no budget from then on. */
export type Budget = {budgetId: string; categoryId: string; month: string; amount: number | null; version: number; changedBy: string | null};
/**
 * A category in a month: its budget and since when, what was spent, and in how many entries. `budgetId` and `version` are
 * there when the budget starts in this very month, `until` when another one follows.
 */
export type MonthCategory = {categoryId: string; budget: number | null; budgetId: string | null; version: number | null; from: string | null; until: string | null; spent: number; count: number; /** Someone else who set this budget. */ changedBy: string | null};
export type BudgetMonth = {month: string; categories: MonthCategory[]; totals: {budget: number; spent: number}};

/** What a category came to in a month, with refunds taken off, and in how many entries. */
export type MonthLine = {categoryId: string; amount: number; count: number};
/** All that was spent and all that was paid in a month, by category. One without an entry is not there. */
export type MonthTotals = {month: string; expenses: MonthLine[]; income: MonthLine[]};

export type Change = {operation: string; data: Record<string, string | number | boolean | null | string[] | Record<string, string | number>[]>; expectedVersion?: number};
export type Command = Change & {requestId: string};
/** Several pieces of work that were changed at once. Each has changed as if it had been alone. */
export type Works = {works: Work[]};
export type Changed = User | Account | Category | Transaction | Work | Works | Rate | Budget | CategoryOrder;
/** An income for work names that work, too, but is no work. */
export const isWork = (record: Changed): record is Work => 'workId' in record && !('transactionId' in record);
/** The work that was changed. Nothing for any other record. */
export const worksOf = (record: Changed): Work[] => 'works' in record ? record.works : isWork(record) ? [record] : [];
