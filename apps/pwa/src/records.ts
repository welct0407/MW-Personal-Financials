/* What the API sends and takes. */

export type User = {userId: string; displayName: string; email: string; defaultCurrency: string; language: 'en' | 'th'; isSuper: boolean; version: number};
/** Someone else on the list, and whether the signed-in person may look at what they entered. */
export type Person = {userId: string; displayName: string; canView: boolean};
/** Someone who may look at what the signed-in person entered. */
export type Viewer = {displayName: string};
export type Currency = {code: string; exponent: number; nameEn: string; nameTh: string};
export const ACCOUNT_TYPES = ['cash', 'bank', 'card', 'loan', 'other'] as const;
/** One's own account. The balance and the use come with the list only, not with the answer to a change. */
export type Account = {accountId: string; name: string; accountType: (typeof ACCOUNT_TYPES)[number]; ownerUserId: string; currency: string; archivedAt: string | null; version: number;
  balance?: number; lastUsedAt?: string | null; hasOpening?: boolean};
/** An account of someone else: enough to send money to. A super user also gets what a change needs. */
export type OtherAccount = Pick<Account, 'accountId' | 'name' | 'accountType' | 'currency'> & Partial<Pick<Account, 'archivedAt' | 'version'>>;
export type Kind = 'expense' | 'income';
export type Category = {categoryId: string; kind: Kind; nameEn: string | null; nameTh: string | null; sortOrder: number; archivedAt: string | null; version: number; recentCount?: number};
export type TransactionKind = 'opening' | 'expense' | 'refund' | 'income' | 'transfer' | 'adjustment';
/** Signed, in the account's currency. The account has a name here when it is someone else's, so not in the list of accounts. */
export type Entry = {lineNo: number; accountId: string; amount: number; accountName?: string; currency?: string};
/**
 * Amounts are whole numbers in the currency's smallest unit. The owner entered it; the counterparty is the other person a
 * transfer went to, who gets it without the sender's own line.
 */
export type Transaction = {transactionId: string; kind: TransactionKind; ownerUserId: string; counterpartyUserId: string | null; occurredOn: string; categoryId: string | null; originalCurrency: string | null; originalAmount: number | null; bahtAmount: number | null;
  isEstimate: boolean; note: string | null; voidedAt: string | null; version: number; createdAt: string; entries: Entry[]};
export type TransactionPage = {transactions: Transaction[]; nextCursor: string | null};
/** The last exchange between two currencies, as two amounts. */
export type RateHint = {fromAmount: number; toAmount: number; occurredOn: string};

export type Change = {operation: string; data: Record<string, string | number | boolean | null>; expectedVersion?: number};
export type Command = Change & {requestId: string};
export type Changed = User | Account | Category | Transaction;
