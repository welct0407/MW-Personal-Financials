import type {Data} from './data.ts';
import {forMoney} from './gold.ts';
import {localDay, monthOf} from './months.ts';
import type {Account, Category, Change, Command, Currency, Entry, Kind, Merchant, MonthLine, MonthTotals, NetWorth, Order, Person, Rate, RateHint, Transaction, User, Work} from './records.ts';

/* What this app keeps on the device: what the forms for expenses and income need, those that are still to be sent, and a copy of
   the figures that were loaded last, to open with. Nothing else. */

export const SCHEMA = 1;
/** Of work that waits. A version of the app from before it neither sends such an entry nor loses it, and says that there is one. */
export const WORK_SCHEMA = 2;
/** What can wait here until there is a connection. A transfer cannot. */
export const canWait = (kind: string): boolean => kind === 'expense' || kind === 'income' || kind === 'work';
/** An answer to what the last exchange between two currencies was. */
export type Pair = {from: string; to: string} & RateHint;
/** What those forms need without a connection. One person's at a time, and never a balance or what something is worth: those are in the copy only. */
export type FormRecord = {
  uid: string; schema: number; savedAt: string;
  person: {userId: string; defaultCurrency: string; language: 'en' | 'th'};
  accounts: Pick<Account, 'accountId' | 'name' | 'accountType' | 'currency' | 'lastUsedAt'>[];
  categories: Pick<Category, 'categoryId' | 'nameEn' | 'nameTh' | 'icon' | 'sortOrder' | 'recentCount'>[];
  currencies: Currency[];
  rates: (Pick<Rate, 'currency' | 'rateOn' | 'currencyAmount' | 'bahtAmount'> & Partial<Pick<Rate, 'source'>>)[];
  pairs: Pair[];
  /* Not in a record from before they came. They have no number of their own, so an earlier version still reads the rest. */
  defaultAccountId?: string | null; merchants?: Merchant[]; order?: Partial<Order>; incomeCategories?: (FormRecord['categories'][number] & {/** Left out when it is not. */ work?: true})[];
  /** It goes with the rest. An earlier version writes the rest without it. */ copy?: Copy;
};
/**
 * An expense, income or work on its way. `waiting`: no try has started. `maybe`: one has, and what became of it is not known, so nothing
 * about it may change. `refused`: the API said no, so nothing was saved.
 */
export type Waiting = {
  transactionId: string; uid: string; schema: number; requestId: string; seq: number; typedAt: string;
  /** What it asks for. Without one it is a transaction. Work has its own id as `transactionId` here. */
  operation?: 'work.create';
  /** Exactly what is sent. */
  data: Change['data'];
  /** Names it even when the account or the category is no longer known here. */
  labels: {account: string; currency: string; nameEn: string | null; nameTh: string | null; icon: string};
  state: 'waiting' | 'maybe' | 'refused';
  problem: {code: string; field: string | null} | null;
};
export type Kept = {form: FormRecord | null; waiting: Waiting[]};
/** What to write, decided from what is there. Nothing in it means that nothing changes. */
export type Write<T> = {put?: Waiting[]; remove?: string[]; /** Null removes it. */ form?: FormRecord | null; result: T};
/** Reads everything, decides and writes in one go: no other tab gets in between. It is done only once the device has confirmed it. */
export type Device = {change: <T>(decide: (kept: Kept) => Write<T>) => Promise<T>};
/** The device keeps nothing for this app, or what it keeps was written by a newer version. */
export class DeviceProblem extends Error {
  readonly code: 'unavailable' | 'newer';
  constructor(code: DeviceProblem['code'], cause?: unknown) {super(code, {cause}); this.code = code}
}

export const isWaitingWork = ({operation}: Pick<Waiting, 'operation'>): boolean => operation === 'work.create';
/** Work that is not paid changes no figure, whether it was sent or not. */
export const isUnpaid = ({operation, data}: Pick<Waiting, 'operation' | 'data'>): boolean => operation === 'work.create' && data.paid !== true;
export const isIncome = (entry: Pick<Waiting, 'operation' | 'data'>) => isWaitingWork(entry) || entry.data.kind === 'income';
const dayOf = ({occurredOn, workedOn}: Change['data']) => String(occurredOn ?? workedOn);
/** As every list: by day, then by when it was entered, the newest first. Only the refused ones come before, because they need the person. */
export const inOrder = (entries: readonly Waiting[]): Waiting[] => [...entries].sort((a, b) => Number(b.state === 'refused') - Number(a.state === 'refused') || dayOf(b.data).localeCompare(dayOf(a.data)) || b.seq - a.seq);
/** The entry as a transaction, to be shown and opened like one. */
export const asTransaction = ({transactionId, operation, data, typedAt}: Waiting, ownerUserId: string): Transaction => ({
  transactionId, kind: isIncome({operation, data}) ? 'income' : 'expense', ownerUserId, counterpartyUserId: null, occurredOn: dayOf(data), categoryId: String(data.categoryId), originalCurrency: String(data.originalCurrency), originalAmount: Number(data.originalAmount),
  bahtAmount: data.bahtAmount == null ? null : Number(data.bahtAmount), isEstimate: data.isEstimate === true, merchant: data.merchant ? String(data.merchant) : null, note: data.note == null ? null : String(data.note), voidedAt: null, version: 0, createdAt: typedAt, enteredBy: null, changedBy: null,
  entries: [{lineNo: 1, accountId: String(data.accountId), amount: (isIncome({operation, data}) ? 1 : -1) * Number(data.accountAmount ?? 0)}],
});

/* ---------- What may happen to an entry. Each step looks at what is there first, and leaves it alone if that is not what it expects. ---------- */

const mine = ({waiting}: Kept, uid: string) => waiting.filter(entry => entry.uid === uid);
/** Of this version, so one that a newer version wrote is neither shown nor sent, and never lost. */
const known = (kept: Kept, uid: string) => mine(kept, uid).filter(({schema}) => schema === SCHEMA || schema === WORK_SCHEMA).sort((a, b) => a.seq - b.seq);
const found = (kept: Kept, uid: string, transactionId: string) => known(kept, uid).find(entry => entry.transactionId === transactionId);
const isLocked = ({state}: Waiting) => state === 'maybe';
const same = (a: Waiting, b: Waiting) => a.requestId === b.requestId && JSON.stringify(a.data) === JSON.stringify(b.data);

/** The person's entries in the order they were typed, and how many there are that only a newer version understands. */
export const listWaiting = (device: Device, uid: string) => device.change(kept => {const entries = known(kept, uid); return {result: {entries, newer: mine(kept, uid).length - entries.length}}});

export type Typed = Pick<Waiting, 'transactionId' | 'requestId' | 'operation' | 'data' | 'labels'>;
/** Keeps a new one: `maybe` when a try has left the device, `waiting` when none has. */
export const keepEntry = (device: Device, uid: string, typed: Typed, state: 'waiting' | 'maybe', typedAt = new Date().toISOString()) => device.change<void>(({waiting}) =>
  waiting.some(({transactionId}) => transactionId === typed.transactionId) ? {result: undefined}
    : {put: [{...typed, uid, schema: isWaitingWork(typed) ? WORK_SCHEMA : SCHEMA, state, problem: null, typedAt, seq: Math.max(0, ...waiting.map(({seq}) => seq)) + 1}], result: undefined});
/** A try starts. Null when there is nothing to try, or when `held` says that the person has it open. */
export const beginTry = (device: Device, uid: string, transactionId: string, held: (transactionId: string) => boolean = () => false) => device.change<Waiting | null>(kept => {
  const entry = found(kept, uid, transactionId);
  if (!entry || entry.state === 'refused' || held(transactionId)) return {result: null};
  const tried: Waiting = {...entry, state: 'maybe'};
  return {put: [tried], result: tried};
});
/** It is saved. Only the request that was answered takes its entry away. */
export const settleTry = (device: Device, {uid, transactionId, requestId}: Waiting) => device.change<void>(kept => ({remove: found(kept, uid, transactionId)?.requestId === requestId ? [transactionId] : [], result: undefined}));
/** The API said no: nothing was saved, by this try or by an earlier one, which would have been answered as saved. */
export const refuseTry = (device: Device, {uid, transactionId, requestId}: Waiting, problem: NonNullable<Waiting['problem']>) => device.change<void>(kept => {
  const entry = found(kept, uid, transactionId);
  return {put: entry && isLocked(entry) && entry.requestId === requestId ? [{...entry, state: 'refused', problem}] : [], result: undefined};
});

/** What an entry was found to be instead of what the person had before them. */
export type Outcome = {done: Waiting} | {done: null; why: 'gone' | 'locked' | 'changed'; entry: Waiting | null};
/** Looks at an entry before its form opens. */
export const openEntry = (device: Device, uid: string, transactionId: string) => device.change<Outcome>(kept => {
  const entry = found(kept, uid, transactionId);
  return {result: !entry ? {done: null, why: 'gone', entry: null} : isLocked(entry) ? {done: null, why: 'locked', entry} : {done: entry}};
});
/** Changes an entry that is still as it was when its form opened. One that was refused is a new request from now on. */
export const editEntry = (device: Device, before: Waiting, {data, labels}: Pick<Waiting, 'data' | 'labels'>) => device.change<Outcome>(kept => {
  const entry = found(kept, before.uid, before.transactionId);
  if (!entry) return {result: {done: null, why: 'gone', entry: null}};
  if (isLocked(entry)) return {result: {done: null, why: 'locked', entry}};
  if (!same(entry, before)) return {result: {done: null, why: 'changed', entry}};
  const edited: Waiting = {...entry, data: {...data, [isWaitingWork(entry) ? 'workId' : 'transactionId']: entry.transactionId}, labels, state: 'waiting', problem: null, requestId: entry.state === 'refused' ? crypto.randomUUID() : entry.requestId};
  return {put: [edited], result: {done: edited}};
});
/** Deletes an entry as it is now, and gives it back for Undo. */
export const deleteEntry = (device: Device, {uid, transactionId}: Waiting) => device.change<Outcome>(kept => {
  const entry = found(kept, uid, transactionId);
  if (!entry) return {result: {done: null, why: 'gone', entry: null}};
  return isLocked(entry) ? {result: {done: null, why: 'locked', entry}} : {remove: [transactionId], result: {done: entry}};
});
/** Puts a deleted entry back as it was. One that may have been sent was never deleted. */
export const restoreEntry = (device: Device, entry: Waiting) => device.change<void>(({waiting}) => ({put: isLocked(entry) || waiting.some(({transactionId}) => transactionId === entry.transactionId) ? [] : [entry], result: undefined}));

/**
 * Before signing out: takes away the form data and the entries that the person was asked about. When there is another one
 * by now, or one may have been sent meanwhile, everything stays and the answer is false.
 */
export const forgetPerson = (device: Device, uid: string, counted: Waiting[]) => device.change<boolean>(kept => {
  const now = mine(kept, uid), asked = (entry: Waiting) => counted.some(item => item.transactionId === entry.transactionId && (isLocked(item) || !isLocked(entry)));
  return now.every(asked) ? {remove: now.map(({transactionId}) => transactionId), form: null, result: true} : {result: false};
});
/** Everything of the person, those included that only a newer version understands. */
export const countPerson = (device: Device, uid: string) => device.change(kept => ({result: mine(kept, uid)}));

/* ---------- What the form needs ---------- */

type FormSource = {
  user: {userId: string; defaultCurrency: string; defaultAccountId?: string | null; language: 'en' | 'th'}; accounts: readonly Account[]; categories: readonly Category[]; currencies: readonly Currency[];
  /** Null when they could not be loaded: then those that are kept stay. */ rates: readonly Rate[] | null; merchants?: readonly Merchant[] | null;
  order?: Order;
};
/** Written field by field, so nothing else that the app knows ever comes along. */
export function formRecord(uid: string, {user, accounts, categories, currencies, rates, merchants, order}: FormSource, before: FormRecord | null, savedAt = new Date().toISOString()): FormRecord {
  const earlier = before?.uid === uid && before.schema === SCHEMA ? before : null, names = merchants?.map(item => ({name: item.name, lastOn: item.lastOn, count: item.count, categories: item.categories.map(({categoryId, count}) => ({categoryId, count}))})) ?? earlier?.merchants;
  const of = (kind: Kind) => categories.filter(item => !item.archivedAt && item.kind === kind).map(item => ({categoryId: item.categoryId, nameEn: item.nameEn, nameTh: item.nameTh, icon: item.icon, sortOrder: item.sortOrder, recentCount: item.recentCount ?? 0, ...(item.work && {work: true as const})}));
  return {
    uid, schema: SCHEMA, savedAt,
    person: {userId: user.userId, defaultCurrency: user.defaultCurrency, language: user.language},
    accounts: forMoney(accounts).filter(item => !item.archivedAt && item.ownerUserId === user.userId).map(item => ({accountId: item.accountId, name: item.name, accountType: item.accountType, currency: item.currency, lastUsedAt: item.lastUsedAt ?? null})),
    categories: of('expense'),
    currencies: currencies.map(item => ({code: item.code, exponent: item.exponent, nameEn: item.nameEn, nameTh: item.nameTh})),
    rates: rates?.filter(item => !item.removedAt).map(item => ({currency: item.currency, rateOn: item.rateOn, currencyAmount: item.currencyAmount, bahtAmount: item.bahtAmount, ...(item.source && {source: item.source})})) ?? earlier?.rates ?? [],
    pairs: earlier?.pairs ?? [],
    defaultAccountId: user.defaultAccountId ?? null, ...(names && {merchants: names}), ...(order && {order: {expense: [...order.expense], income: [...order.income]}}), incomeCategories: of('income'), ...(earlier?.copy && {copy: earlier.copy}),
  };
}
export const keepForm = (device: Device, uid: string, source: FormSource) => device.change<void>(({form}) => ({form: formRecord(uid, source, form), result: undefined}));
/** The form data on this device, unless another version wrote it. */
export const readForm = (device: Device) => device.change<FormRecord | null>(({form}) => ({result: form?.schema === SCHEMA ? form : null}));
/** Takes the form data away, and the copy with it, or only that of everyone but one person. If the device fails once, it is asked again. */
export const removeForm = (device: Device, except?: string) => {
  const remove = () => device.change<void>(({form}) => form && form.uid !== except ? {form: null, result: undefined} : {result: undefined});
  return remove().catch(remove);
};

const PAIRS = 20;
/** The latest answer about each pair, the last ones first. */
export function withPair(pairs: readonly Pair[], {from, to, fromAmount, toAmount, occurredOn, isReal}: Pair): Pair[] {
  const known = pairs.find(pair => pair.from === from && pair.to === to), next: Pair = {from, to, fromAmount, toAmount, occurredOn, ...(isReal !== undefined && {isReal})};
  return [known && known.occurredOn > occurredOn ? known : next, ...pairs.filter(pair => pair !== known)].slice(0, PAIRS);
}
export const keepPair = (device: Device, uid: string, pair: Pair) => device.change<void>(({form}) => form?.uid === uid && form.schema === SCHEMA ? {form: {...form, pairs: withPair(form.pairs, pair)}, result: undefined} : {result: undefined});
/** The last exchange up to a day as far as this device knows: from earlier answers and from what waits. A real one comes first, as at the API. */
export function hintFrom(pairs: readonly Pair[], entries: readonly Waiting[], from: string, to: string, on: string): RateHint | null {
  const typed = entries.flatMap(({operation, data, labels: {currency}}): Pair[] => {
    if (isUnpaid({operation, data})) return [];
    const occurredOn = dayOf(data), charged = Number(data.accountAmount), pair = (first: string, fromAmount: number, second: string, toAmount: number, isReal: boolean) => ({from: first, fromAmount, to: second, toAmount, occurredOn, isReal});
    return [...(data.originalCurrency !== currency ? [pair(String(data.originalCurrency), Number(data.originalAmount), currency, charged, !data.isEstimate)] : []), ...(currency !== 'THB' && Number(data.bahtAmount) > 0 ? [pair(currency, charged, 'THB', Number(data.bahtAmount), false)] : [])];
  }).reverse();
  const both = [...typed, ...pairs].flatMap(pair => [pair, {...pair, from: pair.to, to: pair.from, fromAmount: pair.toAmount, toAmount: pair.fromAmount}]);
  const [best] = both.filter(pair => pair.from === from && pair.to === to && pair.occurredOn <= on).sort((a, b) => Number(b.isReal ?? false) - Number(a.isReal ?? false) || b.occurredOn.localeCompare(a.occurredOn));
  return best ? {fromAmount: best.fromAmount, toAmount: best.toAmount, occurredOn: best.occurredOn, isReal: best.isReal ?? false} : null;
}

/* ---------- The copy of the figures ---------- */

/** What a part of the copy has to be. With a question mark it can also be null, or not there. */
type Shape = 'text' | 'text?' | 'number' | 'number?' | 'flag' | 'flag?' | 'day' | 'day?' | readonly [Shape] | {readonly [field: string]: Shape};
/* Every field that is kept. What is not here never comes along, and a copy where one of them is something else is no copy. */
const USER = {userId: 'text', displayName: 'text', defaultCurrency: 'text', defaultAccountId: 'text?', language: 'text', isSuper: 'flag', version: 'number'} as const satisfies Partial<Record<keyof User, Shape>>;
const PERSON = {userId: 'text', displayName: 'text', canView: 'flag'} as const satisfies Record<keyof Person, Shape>;
const CURRENCY = {code: 'text', exponent: 'number', nameEn: 'text', nameTh: 'text'} as const satisfies Record<keyof Currency, Shape>;
const ACCOUNT = {accountId: 'text', name: 'text', accountType: 'text', ownerUserId: 'text', currency: 'text', logo: 'text?', archivedAt: 'text?', version: 'number', balance: 'number?', bahtValue: 'number?', rateOn: 'day?', lastUsedAt: 'text?', hasOpening: 'flag?', cost: 'number?'} as const satisfies Record<keyof Account, Shape>;
const CATEGORY = {categoryId: 'text', kind: 'text', nameEn: 'text?', nameTh: 'text?', sortOrder: 'number', work: 'flag', icon: 'text', archivedAt: 'text?', version: 'number', recentCount: 'number?'} as const satisfies Record<keyof Category, Shape>;
const WORTH = {total: 'number?', rateOn: 'day?', withoutRate: ['text']} as const satisfies Record<keyof NetWorth, Shape>;
const LINE = {categoryId: 'text', amount: 'number', count: 'number'} as const satisfies Record<keyof MonthLine, Shape>;
const ENTRY = {lineNo: 'number', accountId: 'text', amount: 'number', accountName: 'text?', currency: 'text?'} as const satisfies Record<keyof Entry, Shape>;
/** What its row and its day show. It cannot be opened from the copy, so the note, and who changed it, are not kept. */
const TRANSACTION = {transactionId: 'text', kind: 'text', ownerUserId: 'text', counterpartyUserId: 'text?', occurredOn: 'day', categoryId: 'text?', originalCurrency: 'text?', originalAmount: 'number?', bahtAmount: 'number?', merchant: 'text?', version: 'number', createdAt: 'text', entries: [ENTRY]} as const satisfies Partial<Record<keyof Transaction, Shape>>;
const COPY = {
  format: 'number', answeredAt: 'text', user: USER, people: [PERSON], currencies: [CURRENCY], accounts: [ACCOUNT], categories: [CATEGORY], order: {expense: ['text'], income: ['text']},
  netWorth: WORTH, month: {month: 'text', expenses: [LINE], income: [LINE]}, transactions: [TRANSACTION],
} as const satisfies Record<keyof Copy, Shape>;
/** Another number is another form of it, and then there is no copy. */
export const COPY_FORMAT = 1;
/** The figures of the first screens as they were loaded last, all by the same person. Nothing of someone else's app, nothing from loans, no email and no token. */
export type Copy = {
  format: number; /** By the clock of this device. */ answeredAt: string;
  user: Pick<User, keyof typeof USER>; people: Person[]; currencies: Currency[]; accounts: Account[]; categories: Category[]; order: Order; /** Of the accounts alone. */ netWorth: NetWorth;
  /** The month it was then. */ month: MonthTotals; /** The first ones of the list. */ transactions: Pick<Transaction, keyof typeof TRANSACTION>[];
};
/** What the app opens with. */
export type Opening = {answeredAt: Date; data: Data; /** Null when that was another month than it is now. */ month: MonthTotals | null; transactions: Transaction[]};

const isParts = (shape: Shape): shape is readonly [Shape] => Array.isArray(shape);
function pick(shape: Shape, value: unknown): unknown {
  if (typeof shape === 'string') return value;
  if (isParts(shape)) return (value as unknown[]).map(item => pick(shape[0], item));
  return Object.fromEntries(Object.entries(shape).flatMap(([field, part]) => {const own = (value as Record<string, unknown>)[field]; return own === undefined ? [] : [[field, pick(part, own)]]}));
}
function fits(shape: Shape, value: unknown): boolean {
  if (isParts(shape)) return Array.isArray(value) && value.every(item => fits(shape[0], item));
  if (typeof shape !== 'string') return typeof value === 'object' && value !== null && Object.entries(shape).every(([field, part]) => fits(part, (value as Record<string, unknown>)[field]));
  if (shape.endsWith('?')) return value == null || fits(shape.slice(0, -1) as Shape, value);
  return shape === 'text' ? typeof value === 'string' : shape === 'number' ? Number.isFinite(value) : shape === 'flag' ? typeof value === 'boolean' : typeof value === 'string' && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}
export const copyOf = (data: Data, month: MonthTotals, transactions: readonly Transaction[], answeredAt: Date): Copy => pick(COPY, {...data, month, transactions, format: COPY_FORMAT, answeredAt: answeredAt.toISOString()}) as Copy;

/** After this long without an answer the app asks before it shows anything. */
const COPY_FOR_MS = 24 * 3_600_000, /** So much a clock can be wrong. */ AHEAD_MS = 60_000;
function isFresh(copy: unknown, now: Date): copy is Copy {
  if (!fits(COPY, copy)) return false;
  const {format, answeredAt} = copy as Copy, age = now.getTime() - Date.parse(answeredAt);
  return format === COPY_FORMAT && age >= -AHEAD_MS && age <= COPY_FOR_MS;
}
/** The copy, if it is this person's and can still be shown. `remembered` is whom the sign-in itself knows on this device. */
export function usableCopy(form: FormRecord | null, remembered: string | null, now = new Date()): Opening | null {
  if (!form || form.schema !== SCHEMA || !remembered || form.uid !== remembered || !isFresh(form.copy, now)) return null;
  const {person, order, defaultAccountId, copy: {answeredAt, user, month, transactions, ...rest}} = form;
  return {
    answeredAt: new Date(answeredAt), month: month.month === monthOf(localDay(now)) ? month : null,
    // A setting that was changed last can be in the form data and not in the copy yet.
    data: {...rest, order: {...rest.order, ...order}, viewers: [], user: {...user, email: '', defaultCurrency: person.defaultCurrency, language: person.language, ...(defaultAccountId !== undefined && {defaultAccountId})}},
    transactions: transactions.map(item => ({isEstimate: false, note: null, voidedAt: null, enteredBy: null, changedBy: null, ...item, /* A copy from before it was kept has none. */ bahtAmount: item.bahtAmount ?? null})),
  };
}
/** Puts the copy beside the form data of the same person. One of a later answer stays, whichever tab it came from. */
export const keepCopy = (device: Device, uid: string, copy: Copy) => device.change<void>(({form}) => form?.uid === uid && form.schema === SCHEMA && !(Date.parse(form.copy?.answeredAt ?? '') > Date.parse(copy.answeredAt)) ? {form: {...form, copy}, result: undefined} : {result: undefined});
/** Takes away a copy that cannot be shown any more, whoever's it is. What the forms need stays. */
export const dropCopy = (device: Device, now = new Date()) => device.change<void>(({form}) => {
  if (form?.schema !== SCHEMA || !('copy' in form) || isFresh(form.copy, now)) return {result: undefined};
  const {copy: _, ...rest} = form;
  return {form: rest, result: undefined};
});

/* ---------- Sending ---------- */

/** What the API said to a try. Status 0 is no answer. */
type Refusal = {status: number; code: string; field?: string};
type Sending = {
  device: Device; uid: string;
  /** Entries that the person has open in this tab. */ held: (transactionId: string) => boolean;
  /** Fetched before anything is written down: without one, nothing has left the device. */ token: () => Promise<string>;
  send: (command: Command, token: string) => Promise<Transaction | Work>;
  /** Null when what was thrown is not about the request. */ problemOf: (error: unknown) => Refusal | null;
  /** Something changed in the list. The entry that is on its way, or none. */ told: (sending: string | null) => void;
};
export type Run = {saved: (Transaction | Work)[]; refused: number; /** It ended before everything had been tried. */ stopped: boolean};
const FOR_GOOD = [400, 404, 409, 413, 415];
/** Sends what waits, in the order it was typed and one at a time. The same request is sent every time, so it is saved once. */
export async function sendWaiting({device, uid, held, token, send, problemOf, told}: Sending): Promise<Run> {
  const run: Run = {saved: [], refused: 0, stopped: false}, tried = new Set<string>();
  try {
    for (;;) {
      const {entries} = await listWaiting(device, uid), next = entries.find(({transactionId, state}) => state !== 'refused' && !tried.has(transactionId) && !held(transactionId));
      if (!next) return run;
      tried.add(next.transactionId);
      const pass = await token(), entry = await beginTry(device, uid, next.transactionId, held);
      if (!entry) continue;
      told(entry.transactionId);
      try {
        const record = await send({requestId: entry.requestId, operation: entry.operation ?? 'transaction.create', data: entry.data}, pass);
        await settleTry(device, entry);
        run.saved.push(record);
      } catch (error) {
        const problem = problemOf(error);
        if (!problem || !FOR_GOOD.includes(problem.status)) throw error;
        await refuseTry(device, entry, {code: problem.code, field: problem.field ?? null});
        run.refused++;
      }
    }
  } catch { return {...run, stopped: true}; } finally { told(null); }
}
