import {type CSSProperties, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import type {Account, Change, Kind, OtherAccount, RateHint, Transaction, TransactionPage, Work} from './api.ts';
import {TYPES} from './AccountList.tsx';
import {CategoryChips, CategoryWindow, MerchantWindow, useOffered} from './Choosing.tsx';
import {startAccount} from './choices.ts';
import {type Amount, BAHT, NO_AMOUNT, settleAmount} from './amount.ts';
import {DeleteQuestion, DeleteRow, deleting} from './BalanceSheet.tsx';
import {leaveControl, Sheet} from './dialogs.tsx';
import {AmountField, AmountInput, DayField, dayFits, Group, NoteField, Segments, SelectField, SwitchRow, Trouble, useAmountProblem} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {NotPaid} from './Income.tsx';
import {useLanguage} from './language.tsx';
import {asIncome} from './income.ts';
import {dayText, marks, useLedger} from './money.tsx';
import {lastWorkDay, localDay, workDay} from './months.ts';
import {InlineRate, RateText, useRateDay} from './Rates.tsx';
import {byRates, daysBetween, FIND_WITHIN_MS, isOld, isOnline, likely, type Proportion, rateOf, rateOfDay, suggest} from './rates.ts';
import {isDeleted, problemText, useSaving, useSession} from './session.tsx';
import {isWork} from './records.ts';
import {asTransaction, canWait, isWaitingWork, type Outcome, type Waiting} from './waiting.ts';
import {refusedText} from './Waiting.tsx';
import {cleanNote} from './typed.ts';
import {useSay, useSayParts, type Word} from './wording.ts';

export type EntryKind = Kind | 'transfer' | 'work';
const TITLES: Record<EntryKind, Word> = {expense: 'addExpense', income: 'addIncome', transfer: 'transfer', work: 'addWork'};
const EDIT_TITLES: Partial<Record<Transaction['kind'], Word>> = {expense: 'editExpense', refund: 'editRefund', income: 'editIncome', transfer: 'editTransfer'};

/** An amount the person typed. It means nothing in another currency than the one it was typed in. */
type Typed = {value: Amount; currency: string};
type Values = {
  amount: Amount; currency: string; accountId: string; category: string; merchant: string;
  /** Whom a transfer goes to. Empty for the person's own accounts. */
  toUserId: string; toAccountId: string; date: string; note: string;
  /** What the account was charged or got, or what a transfer brings, when that is in another currency. */
  other: Typed | null; baht: Typed | null;
  /** Of work: that the money is there, and since when. Until then there is nothing to say about what arrived. */
  paid: boolean; paidOn: string;
};

/** The last exchange of each pair up to a day, asked once. No answer is the same as none: it never holds up the person typing. */
function useHints(day: string, pairs: (readonly [from: string, to: string] | null)[]): (from: string, to: string) => RateHint | null | undefined {
  const {hint: ask} = useSession(), latest = useRef(ask), asked = useRef(new Set<string>());
  latest.current = ask;
  const [hints, setHints] = useState<Record<string, RateHint | null>>({}), wanted = pairs.map(pair => pair ? [...pair, day].join('>') : '').join(' ');
  useEffect(() => {
    for (const pair of wanted.split(' ')) {
      if (!pair || asked.current.has(pair)) continue;
      asked.current.add(pair);
      const [from, to, on] = pair.split('>');
      latest.current(from, to, on).catch(() => null).then(hint => setHints(known => ({...known, [pair]: hint})));
    }
  }, [wanted]);
  return (from, to) => hints[`${from}>${to}>${day}`];
}

/** Whether the rates of these currencies for a day are still on their way. Nobody waits for them longer than a few seconds, and one that comes later is still taken in. */
function useFinding(day: string, currencies: string[]): boolean {
  const {find} = useSession(), latest = useRef(find), wanted = find && currencies.length ? [day, ...currencies].join(' ') : '', [settled, setSettled] = useState('');
  latest.current = find;
  useEffect(() => {
    const [on, ...codes] = wanted.split(' ');
    if (!on || !latest.current) return;
    let left = false;
    const done = () => {if (!left) setSettled(wanted)}, late = setTimeout(done, FIND_WITHIN_MS);
    latest.current(codes, on).then(done, done);
    return () => {left = true; clearTimeout(late)};
  }, [wanted]);
  return wanted !== '' && settled !== wanted;
}

/**
 * The open accounts of someone else, asked for only once that person is chosen and gone with the sheet. `last` is the one
 * a transfer went to last, when that is among this person's own latest transactions.
 */
function useTheirs() {
  const {read, targets} = useSession(), [theirs, setTheirs] = useState<{userId: string; accounts: OtherAccount[] | null; failed: boolean} | null>(null), turn = useRef(0);
  const [last, setLast] = useState<Record<string, string | undefined>>({});
  const findLast = async (userId: string) => {
    const {transactions} = await read<TransactionPage>('/api/transactions?limit=50');
    const [sent] = transactions.filter(item => item.counterpartyUserId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    setLast(known => ({...known, [userId]: sent?.entries.find(entry => entry.lineNo === 2)?.accountId}));
  };
  const load = async (userId: string) => {
    const mine = ++turn.current;
    setTheirs(userId ? {userId, accounts: null, failed: false} : null);
    if (!userId) return;
    try {
      const accounts = await targets(userId);
      if (mine === turn.current) setTheirs({userId, accounts, failed: false});
    } catch { if (mine === turn.current) setTheirs({userId, accounts: null, failed: true}); }
  };
  // Without it the person chooses, so nothing is said when it is not found.
  return {theirs, last, load: (userId: string) => void load(userId), findLast: (userId: string) => void findLast(userId).catch(() => {})};
}

/** How long a new expense waits for an answer before it is kept on the device. */
const ANSWER_WITHIN_MS = 8_000;
type EntrySheetProps = {/** What a new one is. */ kind?: EntryKind; transaction?: Transaction; /** Work, instead of a transaction. With `pay` it opens to say what arrived for it. */ work?: Work; pay?: boolean; /** One that waits on this device, instead of a transaction. */ entry?: Waiting; kept?: (text: string) => void; removed?: (entry: Waiting) => void; accountId?: string; close: () => void; saved: (record: Transaction | Work) => void; deleted: (record: Transaction | Work) => void; /** The server has said that the work is paid, or that it is not any more. */ marked?: (work: Work) => void};
/** Adds or changes an expense, a refund, income, a transfer or work. Work is an income here that need not be paid yet. */
export function EntrySheet({kind: asked = 'expense', transaction, work: given, pay = false, entry: opened, kept, removed, accountId, close, saved, deleted, marked}: EntrySheetProps) {
  const {language, t} = useLanguage(), say = useSay(), sayParts = useSayParts(), rateDay = useRateDay(), {user, people, other: theirApp, currencies, offline, waiting, rates: {list: rates}} = useSession(), [choosing, setChoosing] = useState<'category' | 'merchant' | null>(null), {accounts, categories, accountOf, nameOf, exact, exponent, toField, keptText, history, defaultAccountId} = useLedger();
  const [base, setBase] = useState(() => opened ? asTransaction(opened, user.userId) : given ? asIncome(given) : transaction ?? null), [job, setJob] = useState(given ?? null), [paying, setPaying] = useState(pay), [newId] = useState(() => crypto.randomUUID()), [asking, setAsking] = useState(false);
  const amountId = useId(), otherId = useId(), bahtId = useId(), noteId = useId(), rateNoteId = useId(), amountProblem = useAmountProblem(), {theirs, last, load, findLast} = useTheirs();
  // One that waits is saved on the device only. `hitch` is why the device could not do what was asked.
  const [entry, setEntry] = useState(opened ?? null), [hitch, setHitch] = useState<'failed' | 'locked' | 'changed' | 'deleted' | null>(null), [keeping, setKeeping] = useState(false);
  const forWork = asked === 'work' || job !== null || (opened !== undefined && isWaitingWork(opened)), lastDay = forWork ? lastWorkDay() : localDay();
  // Accounts used last come first, in the order they had when the sheet opened.
  const [ordered] = useState(() => accounts.filter(account => !account.archivedAt).sort((a, b) => (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? '') || a.name.localeCompare(b.name)));
  const field = (units: number, currency: string): Typed => ({value: toField(units, currency), currency});
  const start = (from: Transaction | null, of: Work | null = job, waits: Waiting | null = entry): Values => {
    if (!from) return {paid: false, paidOn: '', amount: NO_AMOUNT, currency: asked === 'transfer' ? '' : user.defaultCurrency, accountId: startAccount(ordered, accountId, defaultAccountId), category: '', merchant: '', toUserId: '', toAccountId: '', date: forWork ? workDay() : localDay(), note: '', other: null, baht: null};
    const [line, second] = from.entries, own = accountOf(line.accountId)?.currency ?? BAHT, transfer = from.kind === 'transfer';
    const paid = of ? of.paidOn !== null : waits?.data.paid === true, open = forWork && !paid;
    const amount = transfer ? field(-line.amount, own) : field(from.originalAmount ?? 0, from.originalCurrency ?? own);
    const other = transfer ? field(second.amount, accountOf(second.accountId)?.currency ?? second.currency ?? own) : field(Math.abs(line.amount), own);
    // An amount that the app worked out follows when what it depends on is changed. Any other was typed, and stays.
    const by = byRates(rates ?? [], amount.currency, other.currency, of?.paidOn ?? from.occurredOn), follows = open || from.isEstimate || Boolean(by && amount.value.units && suggest(amount.value.units, other.currency, by) === other.value.units);
    return {paid: paid || (open && paying), paidOn: of?.paidOn ?? (paying ? workDay() : ''), amount: amount.value, currency: amount.currency, accountId: line.accountId,
      category: from.categoryId ?? '', merchant: from.merchant ?? '', toUserId: from.counterpartyUserId ?? '', toAccountId: second?.accountId ?? '',
      date: from.occurredOn, note: from.note ?? '', other: follows ? null : other, baht: from.bahtAmount === 0 ? field(0, BAHT) : null};
  };
  const [first, setFirst] = useState(() => start(base)), [values, setValues] = useState(first);
  const saving = useSaving(), {problem} = saving, conflict = problem?.current as Transaction | Work | undefined, settled = !saving.pending && !conflict;
  const change = (part: Partial<Values>) => {if (!saving.pending && !keeping) {setValues(known => ({...known, ...part})); if (settled) saving.clear(); if (hitch === 'failed') setHitch(null)}};

  // A saved entry stays what it is. A refund has the same form as an expense, but no merchant: money that came back was not spent there.
  const kind: Exclude<EntryKind, 'work'> = forWork ? 'income' : !base ? asked as Exclude<EntryKind, 'work'> : base.kind === 'transfer' || base.kind === 'income' ? base.kind : 'expense', refund = base?.kind === 'refund';
  const {amount, date, toUserId} = values, transfer = kind === 'transfer', shared = base?.counterpartyUserId ?? null;
  const person = toUserId ? nameOf(toUserId) : '', withStored = (list: Account[], id: string | undefined) => {const stored = id && !list.some(item => item.accountId === id) ? accountOf(id) : undefined; return stored ? [...list, stored] : list};
  const mine = withStored(ordered, base?.entries[0].accountId), account = mine.find(item => item.accountId === values.accountId), own = account?.currency ?? BAHT;
  // Where a transfer can go. The account it went to stays a choice, whatever became of it.
  const second = base?.entries.find(entry => entry.lineNo === 2), listed: OtherAccount[] = toUserId ? theirs?.accounts ?? [] : withStored(ordered, second?.accountId).filter(item => item.accountId !== values.accountId);
  const targets = second?.accountName && second.currency && !listed.some(item => item.accountId === second.accountId) ? [...listed, {accountId: second.accountId, name: second.accountName, accountType: 'other' as const, currency: second.currency}] : listed;
  // One choice needs no choosing, and otherwise the one used last is likely. Not when another was chosen that is no longer there.
  const target = targets.find(item => item.accountId === values.toAccountId) ?? (values.toAccountId ? undefined : targets.length === 1 ? targets[0] : targets.find(item => item.accountId === last[toUserId]));

  // `from` is what the amount is in, `into` what the account it lands in, or is charged to, is in.
  const from = transfer ? own : values.currency, into = transfer ? target?.currency : own, owed = forWork && !values.paid, two = !owed && into !== undefined && into !== from, needsBaht = !owed && !transfer && from !== BAHT && own !== BAHT;
  /** The day that a rate has to hold on. */
  const rateOn = forWork && (job?.paidOn || paying) ? values.paidOn : date, day = dayFits(rateOn, lastDay) ? rateOn : localDay();
  /** The two amounts this transaction was saved with, where they still are about the same two currencies. */
  const stored = (to: string): RateHint | null => {
    if (!base || (base.kind === 'transfer') !== transfer) return null;
    const [line] = base.entries, lineCurrency = accountOf(line.accountId)?.currency, fromAmount = transfer ? -line.amount : base.originalAmount ?? 0;
    if (from !== (transfer ? lineCurrency : base.originalCurrency) || !fromAmount) return null;
    const toAmount = transfer ? to === (accountOf(second?.accountId ?? '')?.currency ?? second?.currency) ? second?.amount : undefined : to === lineCurrency ? Math.abs(line.amount) : to === BAHT ? base.bahtAmount : undefined;
    return toAmount ? {fromAmount, toAmount, occurredOn: base.occurredOn} : null;
  };
  // Their own last exchange is only asked for where there is no rate.
  const asks = (to: string) => !stored(to) && !byRates(rates ?? [], from, to, day);
  const hint = useHints(day, [two && asks(into) ? [from, into] : null, needsBaht && asks(BAHT) ? [from, BAHT] : null]);
  // The rate of the very day comes from the bank, unless it is there already. A transaction that keeps its own proportion needs none.
  const finding = useFinding(day, dayFits(rateOn, lastDay) ? [...new Set([...(two && !stored(into) ? [from, into] : []), ...(needsBaht && !stored(BAHT) ? [from] : [])])].filter(code => isOnline(code) && !rateOfDay(rates ?? [], code, day)) : []);
  /** The proportion between two currencies, or null when there is none to go by. Undefined while that is not known yet. */
  const proportion = (to: string): Proportion | null | undefined => {
    const own = asks(to) ? hint(from, to) : null;
    return own === undefined || (finding && !stored(to)) ? undefined : likely({from, to, day, entry: stored(to), own, rates: rates ?? []});
  };
  const known = two ? proportion(into) : null, knownBaht = needsBaht ? proportion(BAHT) : null;
  /** An amount of 0 is no suggestion for what was charged, but it can be the value in baht. */
  const worked = (typed: Typed | null, to: string, by: Proportion | null | undefined, least: number): Amount => {
    if (typed?.currency === to) return typed.value;
    const units = by && amount.units ? suggest(amount.units, to, by, least) : null;
    return units === null ? NO_AMOUNT : toField(units, to);
  };
  const typedOther = two && values.other?.currency === into, other = two ? worked(values.other, into, known, 1) : null, baht = needsBaht ? worked(values.baht, BAHT, knownBaht, 0) : null;

  const {category} = values, cleaned = cleanNote(values.note), offered = useOffered(kind === 'income' ? 'income' : 'expense', category, forWork), changed = JSON.stringify(values) !== JSON.stringify(first);
  const accountAmount = two && !transfer ? other?.units : amount.units;
  const ready = Boolean(amount.units && account && dayFits(date, lastDay) && dayFits(rateOn, lastDay) && (transfer ? target : category) && (!other || other.units) && (!baht || baht.units !== null));
  /** It can wait on this device: a new one, or one that does already. Nothing of the other person's does. */
  const keeps = !theirApp && (entry !== null || (!base && canWait(kind)));
  /** Saved as it was when it was opened, so what is done with it is about what is seen. */
  const same = job !== null && !changed && !paying;
  /** Runs one thing at the device at a time. It keeps the sheet open for as long as that takes. */
  const atDevice = async (work: () => Promise<void>) => {
    if (keeping) return;
    setKeeping(true);
    setHitch(null);
    try { await work(); } catch { setHitch('failed'); } finally { setKeeping(false); }
  };
  /** The entry is no longer as it was here: it was sent, or another tab has changed it. What was typed is never lost without a word. */
  const moved = ({why, entry: now}: Extract<Outcome, {done: null}>) => {
    if (why === 'gone' && entry && !waiting.wasDeleted(entry.transactionId)) {close(); kept?.(say(forWork ? 'alreadySentWork' : 'alreadySent')); return;}
    setHitch(why === 'gone' ? 'deleted' : why);
    if (why === 'changed') setLatestEntry(now);
  };
  const submit = () => {
    // A refused one can go out again as it is.
    if (base && !changed && !paying && entry?.state !== 'refused') return close();
    if (!amount.units || !account || !accountAmount) return;
    // From here on it is the person's choice: if it is refused, nothing else takes its place by itself.
    if (target) setValues({...values, toAccountId: target.accountId});
    const paid = {accountAmount, bahtAmount: from === BAHT ? amount.units : own === BAHT ? accountAmount : baht?.units ?? null};
    if (job && paying) return void saving.save({operation: 'work.pay', data: {workId: job.workId, paidOn: values.paidOn, accountId: account.accountId, ...paid}, expectedVersion: job.version}, record => {close(); marked?.(record as Work)});
    const work = {workId: base?.transactionId ?? newId, categoryId: category, workedOn: date, accountId: account.accountId, originalCurrency: from, originalAmount: amount.units, note: cleaned || null};
    if (job) return void saving.save({operation: 'work.update', data: {...work, ...(values.paid && {paidOn: values.paidOn, ...paid})}, expectedVersion: job.version}, record => {close(); saved(record as Work)});
    const details: Change['data'] = {transactionId: base?.transactionId ?? newId, occurredOn: date, accountId: account.accountId, note: cleaned || null, ...(kind === 'expense' && !refund && {merchant: values.merchant || null}), accountAmount, isEstimate: false,
      ...(transfer ? {toAccountId: target?.accountId ?? '', toAmount: other ? other.units : amount.units}
        : {categoryId: category, originalCurrency: from, originalAmount: amount.units, bahtAmount: paid.bahtAmount})};
    const all: Change['data'] = forWork ? {...work, paid: values.paid, ...(values.paid && paid)} : {...details, kind}, operation = forWork ? 'work.create' : 'transaction.create';
    if (keeps) {
      const {nameEn = null, nameTh = null, icon = ''} = categories.find(item => item.categoryId === category) ?? {}, labels = {account: account.name, currency: account.currency, nameEn, nameTh, icon}, amountOf = (word: 'savedHere' | 'noReplyKept') => keptText(amount.units ?? 0, from, word);
      if (entry) return void atDevice(async () => {
        const outcome = await waiting.edit(entry, {data: all, labels});
        if (outcome.done) close(); else moved(outcome);
      });
      const typed = {transactionId: newId, ...(forWork && {operation: 'work.create' as const}), data: all, labels}, command = {requestId: crypto.randomUUID(), operation, data: all};
      if (offline) return void atDevice(async () => {await waiting.keep({...typed, requestId: command.requestId}, 'waiting'); close(); kept?.(amountOf('savedHere'))});
      return void saving.save(command, record => {close(); saved(record as Transaction | Work)}, {within: ANSWER_WITHIN_MS, keep: ({requestId}, sent) => waiting.keep({...typed, requestId}, sent ? 'maybe' : 'waiting'), kept: () => {close(); kept?.(amountOf('noReplyKept'))}});
    }
    void saving.save(base ? {operation: 'transaction.update', data: details, expectedVersion: base.version} : {operation, data: all},
      record => {close(); saved(record as Transaction | Work)});
  };
  /** Baht in an account in baht is what it is. For anything else the form asks what arrived, and suggests it. */
  const markPaid = () => {
    if (!job || !same) return;
    const paidOn = workDay();
    if (from === BAHT && own === BAHT && account && !account.archivedAt) return void saving.save({operation: 'work.pay', data: {workId: job.workId, paidOn, accountId: account.accountId, accountAmount: job.originalAmount, bahtAmount: job.originalAmount}, expectedVersion: job.version}, record => {close(); marked?.(record as Work)});
    const next = {...values, paid: true, paidOn};
    leaveControl(() => {setFirst(next); setValues(next); setPaying(true)});
  };
  const unpay = () => {if (job && same) void saving.save({operation: 'work.unpay', data: {workId: job.workId}, expectedVersion: job.version}, record => {close(); marked?.(record as Work)})};
  const latest = () => {
    if (!conflict) return;
    const now = isWork(conflict) ? conflict : null, record = isWork(conflict) ? asIncome(conflict) : conflict, next = start(record, now);
    setBase(record);
    setJob(now);
    if (now?.paidOn) setPaying(false);
    setFirst(next);
    setValues(next);
  };
  const [latestEntry, setLatestEntry] = useState<Waiting | null>(null);
  const loadEntry = () => {
    if (!latestEntry) return;
    const now = asTransaction(latestEntry, user.userId), next = start(now, null, latestEntry);
    setEntry(latestEntry);
    setBase(now);
    setFirst(next);
    setValues(next);
    setHitch(null);
  };
  const letGo = useRef(waiting.release), heldId = opened?.transactionId;
  letGo.current = waiting.release;
  useEffect(() => {if (heldId) return () => letGo.current(heldId)}, [heldId]);
  const remove = () => {
    if (entry) return void atDevice(async () => {
      const outcome = await waiting.remove(entry);
      if (outcome.done) {close(); removed?.(outcome.done)} else moved(outcome);
    });
    if (job) return void saving.save({operation: 'work.void', data: {workId: job.workId}, expectedVersion: job.version}, record => {close(); deleted(record as Work)});
    if (base) void saving.save(deleting(base), record => {close(); deleted(record as Transaction)});
  };

  // The accounts of the person a transfer went to are there when it is changed. A refused one is no longer among them.
  const gone = problem?.field === 'toAccountId', loadTheirs = useRef(load);
  loadTheirs.current = load;
  useEffect(() => {if (shared) loadTheirs.current(shared)}, [shared]);
  useEffect(() => {if (gone && toUserId) loadTheirs.current(toUserId)}, [gone, toUserId]);

  /** The same digits, read in the decimals of another currency. */
  const reread = (currency: string) => exponent(currency) === exponent(from) ? {} : {amount: settleAmount(amount, exponent(currency), marks)};
  const chooseAccount = (id: string) => change({accountId: id, ...(id === values.toAccountId && {toAccountId: ''}), ...(transfer && reread(accountOf(id)?.currency ?? from))});
  const choosePerson = (userId: string) => {load(userId); if (userId) findLast(userId); change({toUserId: userId, toAccountId: ''})};
  const typeOther = (value: Amount) => change({other: into ? {value, currency: into} : null});

  const noteProblem = problem?.field === 'note' ? problemText(problem, t) : null, merchantProblem = problem?.field === 'merchant' ? problemText(problem, t) : null, wrong = amountProblem(amount), busy = saving.busy || keeping, open = ready && settled && hitch !== 'changed' && hitch !== 'deleted' || busy;
  const explained = transfer && toUserId ? noteId : undefined, name = {name: person};

  /** Currencies of this entry that need a rate, its own first. Where it keeps its own proportion, none is needed. */
  const needed = rates && dayFits(rateOn, lastDay) ? [...new Set([...(two && known?.source !== 'entry' ? [from, into] : []), ...(needsBaht && knownBaht?.source !== 'entry' ? [from] : [])])].filter(code => code !== BAHT) : [];
  /** Those without a rate that is fresh on its day. */
  const lacking = needed.filter(code => {const rate = rateOf(rates ?? [], code, day); return !rate || isOld(rate.rateOn, day)});
  // A rate that is being typed is for one currency, on a day that had none. It stays until that day has one, also when a
  // rate of another day would do by now. With another currency, or a day that needs none, it goes.
  const [rateDraft, setRateDraft] = useState<{value: Amount; currency: string; day: string; rateId: string} | null>(null), [rateDone, setRateDone] = useState<{text: ReactNode; seen: boolean} | null>(null);
  const there = rateDraft && needed.includes(rateDraft.currency) && rateDraft.day === day ? rateOfDay(rates ?? [], rateDraft.currency, day) : undefined;
  const draft = rateDraft && needed.includes(rateDraft.currency) && (rateDraft.day === day ? !there : lacking.includes(rateDraft.currency)) ? rateDraft : null, adding = draft?.currency ?? lacking[0];
  // Runs once the row is gone, because the focus may have been in it.
  const settleDraft = useRef(() => {});
  settleDraft.current = () => {
    if (!rateDraft || draft?.day === day) return;
    setRateDraft(draft && {...draft, day});
    if (!there) return;
    // Known by its id, so what the person typed is never said to be saved when the rate is somebody else's.
    const own = there.rateId === rateDraft.rateId;
    setRateDone({text: own ? sayParts('rateSaved', {rate: <RateText rate={there}/>}) : say('rateTaken'), seen: !own});
    // Someone who has gone on to another field stays there.
    if (!document.activeElement?.matches('input, select, textarea, button')) (document.getElementById(otherId) ?? document.getElementById(bahtId))?.focus();
  };
  useLayoutEffect(() => settleDraft.current());
  const text = (item: Account) => `${item.name} · ${item.currency}`, otherText = (item: OtherAccount) => item.name === second?.accountName && item.accountType === 'other' ? `${item.name} · ${item.currency}` : `${item.name} · ${item.currency} · ${t(...TYPES[item.accountType])}`;
  const dayOf = (on: string) => ({date: dayText(on, language), days: String(daysBetween(on, day))}), foreign = from === BAHT ? into ?? from : from;
  /** What filled in the other amount, or why nothing did. */
  const currencyNote = ((): ReactNode => {
    if (!two || known === undefined || typedOther) return null;
    if (!known && offline) return say('noRateOffline', {currency: foreign});
    if (!known) return rates ? say('noRate', {currency: [from, into].find(code => code !== BAHT && !rateOf(rates, code, day)) ?? foreign}) : say('firstTime', {currency: foreign});
    // What it was saved with needs no word.
    if (!amount.units || known.source === 'entry') return null;
    const [first, second] = known.rates, older = known.rates.find(rate => rate.rateOn === known.on);
    if (!older) return say(isOld(known.on, day) ? 'fromLastOld' : 'fromLast', {currency: foreign, ...dayOf(known.on)});
    if (isOld(older.rateOn, day)) return sayParts('fromRateOld', {rate: <RateText rate={older}/>, days: dayOf(older.rateOn).days, date: rateDay(older)});
    return second ? sayParts('fromRates', {rate: <RateText rate={first}/>, date: rateDay(first), rate2: <RateText rate={second}/>, date2: rateDay(second)}) : sayParts('fromRate', {rate: <RateText rate={first}/>, date: rateDay(first)});
  })();
  /** The amount is there, and the other one follows as soon as its rate does. */
  const getting = finding && amount.units && (known === undefined && !typedOther || knownBaht === undefined && values.baht?.currency !== BAHT) ? say('gettingRate') : null;
  const rateNote = currencyNote ?? getting;
  const [bahtRate] = values.baht?.currency === BAHT || !baht?.units ? [] : knownBaht?.rates ?? [];
  const bahtNote = baht && (bahtRate ? sayParts('bahtRate', {rate: <RateText rate={bahtRate}/>, date: rateDay(bahtRate)}) : say('bahtNote'));
  const sharedNote = transfer && toUserId ? say(base ? 'changesShared' : 'transferShared', name) : null;
  const amounts = <>
    {paying ? <div className="row fact"><span className="row-text">{say('amount')}</span><span className="row-value figure">{exact(amount.units ?? 0, from)}</span></div> : <div className="amount" style={{'--chars': amount.text.length} as CSSProperties}>
      <label htmlFor={amountId}>{transfer ? say('amountSent') : say('amount')}</label>
      {transfer ? <span className="amount-currency">{from}</span> : <span className="amount-currency chooses"><span aria-hidden="true">{from}</span><Icon name="choose"/>
        <select aria-label={say('currency')} value={values.currency} onChange={event => change({currency: event.target.value, ...reread(event.target.value)})}><CurrencyOptions list={currencies}/></select></span>}
      <AmountInput id={amountId} value={amount} exponent={exponent(from)} first={!base} describedBy={wrong ? `${amountId}-error` : undefined} change={value => change({amount: value})}/>
      {wrong && <p className="row-error" id={`${amountId}-error`} role="alert">{wrong}</p>}
    </div>}
    {other && into && <AmountField id={otherId} label={transfer ? toUserId ? say('theyReceive', name) : say('amountReceived') : say(kind === 'income' || refund ? 'paidInto' : 'charged', {account: account?.name ?? ''})} value={other} currency={into} exponent={exponent(into)} describedBy={currencyNote ? rateNoteId : undefined} emptied={() => {if (values.other) change({other: null})}} change={typeOther}/>}
    {baht && <AmountField id={bahtId} label={say('bahtValue')} value={baht} currency={BAHT} exponent={exponent(BAHT)} change={value => change({baht: {value, currency: BAHT}})}/>}
    {adding && (draft || (!offline && !finding)) && (draft ? <InlineRate key={`${adding} ${day}`} currency={adding} day={day} rateId={draft.rateId} value={draft.value} change={value => setRateDraft({...draft, value})}/>
      : <button className="row row-action" type="button" onClick={() => flushSync(() => {setRateDone(null); setRateDraft({value: NO_AMOUNT, currency: adding, day, rateId: crypto.randomUUID()})})}>{day === localDay() ? say('addRateToday') : say('addRateFor', {date: dayText(day, language)})}</button>)}
  </>;
  const notes = <>{rateNote && <span id={rateNoteId}>{rateNote}</span>}{bahtNote && <span>{bahtNote}</span>}{sharedNote && <span id={noteId}>{sharedNote}</span>}</>, noted = rateNote || bahtNote || sharedNote ? notes : undefined;
  /** Deleted on another device: nothing is left to save or delete here. */
  const deletedElsewhere = problem !== null && isDeleted(problem);
  // "You" is whoever holds the device, so in the other person's app they have their name.
  const whom = [['', theirApp ? theirApp.person.displayName : say('you')], ...people.map(item => [item.userId, item.displayName] as const)] as const, changes = base && history(base);
  return <><Sheet title={say(paying ? 'markPaid' : forWork && base ? 'editWork' : base ? EDIT_TITLES[base.kind] ?? 'editExpense' : TITLES[asked])} action={deletedElsewhere ? null : t('Save', 'บันทึก')} spoken={amount.units ? say(refund ? 'saveRefund' : 'saveAmount', {amount: exact(amount.units, from)}) : undefined} describedBy={explained} ready={open} busy={busy} changed={(changed || Boolean(draft?.value.text)) && !saving.pending} keeps={keeps} close={close} submit={submit}>
    {hitch ? <Hitch why={hitch} loadLatest={loadEntry}/> : entry?.state === 'refused' && <div className="trouble"><p>{refusedText(entry, say)}</p></div>}
    {!noteProblem && !merchantProblem && !gone && <Trouble saving={saving} loadLatest={latest}/>}
    <p role="status" className={rateDone?.seen ? 'note note-above' : 'visually-hidden'}>{rateDone?.text}</p>
    {transfer ? <Group note={noted}>
      <SelectField label={say('from')} value={values.accountId} options={mine.map(item => [item.accountId, text(item)])} change={chooseAccount}/>
      {shared && <div className="row"><span className="row-text">{say('transferToWho')}</span><span className="row-value">{person}</span></div>}
      {!base && people.length === 1 && <div className="row field"><span className="row-text">{say('transferToWho')}</span><Segments label={say('transferToWho')} value={toUserId} options={whom} change={choosePerson}/></div>}
      {!base && people.length > 1 && <SelectField label={say('transferToWho')} value={toUserId} options={whom} change={choosePerson}/>}
      {toUserId && !theirs?.accounts && (theirs?.failed || !targets.length) && <div className="row">{theirs?.failed ? <div className="trouble" role="alert"><p>{say('theirAccountsFailed', name)}</p><button className="secondary-button" type="button" onClick={() => load(toUserId)}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>
        : <span className="connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</span>}</div>}
      {targets.length > 0 && <SelectField label={say('toAccount')} value={target?.accountId ?? ''} placeholder={say('choose')} options={targets.map(item => [item.accountId, toUserId ? otherText(item) : `${item.name} · ${item.currency}`])}
        error={gone && <p className="row-error" role="alert">{say('theirAccountGone')}</p>} change={id => change({toAccountId: id})}/>}
      {!targets.length && (toUserId ? theirs?.accounts && <p className="row">{say('theirAccountsNone', name)}</p> : <p className="row">{say('oneAccount')}</p>)}
      {amounts}
    </Group> : <>
      {same && !values.paid && <Group><div className="row"><NotPaid/></div><button className="row row-action" type="button" disabled={!settled || busy || offline} onClick={markPaid}>{say('markPaid')}</button></Group>}
      <Group note={noted}>{amounts}</Group>
      {!paying && <CategoryChips {...offered} change={id => change({category: id})} more={() => setChoosing('category')}/>}
      {forWork && !paying && !offered.chips.length && <p className="note note-above">{say('noWorkCategory')}</p>}
    </>}
    <Group>
      {forWork && !job && <SwitchRow label={say('paidSwitch')} on={values.paid} disabled={busy} change={paid => change({paid})}/>}
      {kind === 'expense' && !refund && <button className="row fact" type="button" aria-haspopup="dialog" onClick={() => setChoosing('merchant')}><span className="row-text">{say('merchant')}</span><span className="row-value">{values.merchant || say('selectMerchant')}</span><Icon name="next"/></button>}
      {merchantProblem && <p className="row row-error" role="alert">{merchantProblem}</p>}
      {!transfer && <SelectField label={say('account')} value={values.accountId} options={mine.map(item => [item.accountId, text(item)])} change={chooseAccount}/>}
      {!paying && <DayField label={say(forWork ? 'workDay' : 'date')} value={date} last={lastDay} change={value => change({date: value})}/>}
      {(paying || job?.paidOn) && <DayField label={say('paidOn')} value={values.paidOn} last={lastDay} change={value => change({paidOn: value})}/>}
    </Group>
    {!paying && <Group><NoteField value={values.note} error={noteProblem} change={value => change({note: value})}/></Group>}
    {changes && <p className="note history">{changes}</p>}
    {same && values.paid && !deletedElsewhere && <Group><button className="row row-action" type="button" disabled={!settled || busy || offline} onClick={unpay}>{say('markUnpaid')}</button></Group>}
    {base && !paying && !deletedElsewhere && <DeleteRow word={forWork ? 'deleteWork' : entry && kind === 'expense' ? 'deleteExpense' : undefined} disabled={!settled || busy || hitch === 'deleted'} choose={() => setAsking(true)}/>}
  </Sheet>
  {choosing === 'category' && <CategoryWindow {...offered} change={id => change({category: id})} close={() => setChoosing(null)}/>}
  {choosing === 'merchant' && <MerchantWindow value={values.merchant} category={offered.chosen} change={merchant => change({merchant})} close={() => setChoosing(null)}/>}
  {asking && base && <DeleteQuestion kind={base.kind} ask={forWork ? 'askWork' : undefined} both={shared ? person : undefined} close={() => setAsking(false)} choose={remove}/>}</>;
}
/** Why the device did not do what was asked. */
function Hitch({why, loadLatest}: {why: 'failed' | 'locked' | 'changed' | 'deleted'; loadLatest: () => void}) {
  const {t} = useLanguage(), say = useSay();
  return <div className="trouble" role="alert">
    <p>{why === 'failed' ? say('notStored') : why === 'locked' ? say('noReplyYet') : why === 'deleted' ? say('waitingDeleted') : t('Changed on another device.', 'มีการแก้ไขจากอุปกรณ์อื่น')}</p>
    {why === 'changed' && <button className="secondary-button" type="button" onClick={() => leaveControl(loadLatest)}>{t('Load Latest', 'โหลดข้อมูลล่าสุด')}</button>}
  </div>;
}
function CurrencyOptions({list}: {list: {code: string; nameEn: string; nameTh: string}[]}) {
  const {language} = useLanguage();
  return list.map(item => <option key={item.code} value={item.code}>{item.code} · {language === 'th' ? item.nameTh : item.nameEn}</option>);
}
