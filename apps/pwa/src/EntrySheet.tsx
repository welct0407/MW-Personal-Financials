import {type CSSProperties, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import type {Account, Category, Change, Kind, OtherAccount, RateHint, Transaction, TransactionPage} from './api.ts';
import {TYPES} from './AccountList.tsx';
import {type Amount, BAHT, NO_AMOUNT, settleAmount} from './amount.ts';
import {DeleteRow, deleting} from './BalanceSheet.tsx';
import {ActionSheet, leaveControl, Sheet} from './dialogs.tsx';
import {AmountField, AmountInput, cleanName, DayField, dayFits, Group, Segments, SelectField, SwitchRow, TextField, Trouble, useAmountProblem} from './fields.tsx';
import {Drawing, Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {categoryName, dayText, marks, useLedger} from './money.tsx';
import {localDay} from './months.ts';
import {InlineRate, RateText} from './Rates.tsx';
import {byRates, daysBetween, isOld, likely, type Proportion, rateOf, rateOfDay, suggest} from './rates.ts';
import {isDeleted, problemText, useSaving, useSession} from './session.tsx';
import {asTransaction, type Outcome, type Waiting} from './waiting.ts';
import {refusedText} from './Waiting.tsx';
import {useSay, useSayParts, type Word} from './wording.ts';

const CHIPS = 5;
type EntryKind = Kind | 'transfer';
const TITLES: Record<EntryKind, Word> = {expense: 'addExpense', income: 'addIncome', transfer: 'addTransfer'};
const EDIT_TITLES: Partial<Record<Transaction['kind'], Word>> = {expense: 'editExpense', refund: 'editRefund', income: 'editIncome', transfer: 'editTransfer'};

/** An amount the person typed. It means nothing in another currency than the one it was typed in. */
type Typed = {value: Amount; currency: string};
type Values = {
  kind: EntryKind; refund: boolean; amount: Amount; currency: string; accountId: string; category: Record<Kind, string>;
  /** Whom a transfer goes to. Empty for the person's own accounts. */
  toUserId: string; toAccountId: string; date: string; note: string;
  /** What the account was charged or got, or what a transfer brings, when that is in another currency. */
  other: Typed | null; baht: Typed | null;
  /** What the person chose with the switch. Without a choice, an amount the app worked out is an estimate. */
  estimate: boolean | null;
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

/**
 * The open accounts of someone else, asked for only once that person is chosen and gone with the sheet. `last` is the one
 * a transfer went to last, when that is among this person's own latest transactions.
 */
function useTheirs() {
  const {read} = useSession(), [theirs, setTheirs] = useState<{userId: string; accounts: OtherAccount[] | null; failed: boolean} | null>(null), turn = useRef(0);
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
      const {accounts} = await read<{accounts: OtherAccount[]}>(`/api/other-accounts?${new URLSearchParams({userId})}`);
      if (mine === turn.current) setTheirs({userId, accounts: accounts.filter(account => !account.archivedAt), failed: false});
    } catch { if (mine === turn.current) setTheirs({userId, accounts: null, failed: true}); }
  };
  // Without it the person chooses, so nothing is said when it is not found.
  return {theirs, last, load: (userId: string) => void load(userId), findLast: (userId: string) => void findLast(userId).catch(() => {})};
}

/** How long a new expense waits for an answer before it is kept on the device. */
const ANSWER_WITHIN_MS = 8_000;
type EntrySheetProps = {transaction?: Transaction; /** One that waits on this device, instead of a transaction. */ entry?: Waiting; kept?: (text: string) => void; removed?: (entry: Waiting) => void; accountId?: string; /** Starts at the amount that was estimated, which the first digit replaces. */ correcting?: boolean; close: () => void; saved: (record: Transaction) => void; deleted: (record: Transaction) => void};
/** Adds or changes an expense, a refund, income or a transfer. */
export function EntrySheet({transaction, entry: opened, kept, removed, accountId, correcting, close, saved, deleted}: EntrySheetProps) {
  const {language, t} = useLanguage(), say = useSay(), sayParts = useSayParts(), {user, people, currencies, offline, waiting, rates: {list: rates}} = useSession(), {accounts, categories, accountOf, nameOf, exact, exponent, toField, keptText} = useLedger();
  const [base, setBase] = useState(() => opened ? asTransaction(opened, user.userId) : transaction ?? null), [newId] = useState(() => crypto.randomUUID()), [asking, setAsking] = useState(false);
  const amountId = useId(), otherId = useId(), bahtId = useId(), noteId = useId(), amountProblem = useAmountProblem(), {theirs, last, load, findLast} = useTheirs();
  // One that waits is saved on the device only. `hitch` is why the device could not do what was asked.
  const [entry, setEntry] = useState(opened ?? null), [hitch, setHitch] = useState<'failed' | 'locked' | 'changed' | 'deleted' | null>(null), [keeping, setKeeping] = useState(false);
  // What could not be saved is not offered. A form that was opened with a connection keeps its place when that goes.
  const [alone] = useState(offline);
  // Accounts used last come first, in the order they had when the sheet opened.
  const [ordered] = useState(() => accounts.filter(account => !account.archivedAt).sort((a, b) => (b.lastUsedAt ?? '').localeCompare(a.lastUsedAt ?? '') || a.name.localeCompare(b.name)));
  const field = (units: number, currency: string): Typed => ({value: toField(units, currency), currency});
  const start = (from: Transaction | null): Values => {
    if (!from) return {kind: 'expense', refund: false, amount: NO_AMOUNT, currency: user.defaultCurrency, accountId: accountId ?? ordered[0]?.accountId ?? '', category: {expense: '', income: ''}, toUserId: '', toAccountId: '', date: localDay(), note: '', other: null, baht: null, estimate: null};
    const [line, second] = from.entries, own = accountOf(line.accountId)?.currency ?? BAHT, transfer = from.kind === 'transfer';
    const amount = transfer ? field(-line.amount, own) : field(from.originalAmount ?? 0, from.originalCurrency ?? own);
    // A real amount counts as typed. An estimate is worked out again when what it depends on changes.
    const other = from.isEstimate ? null : transfer ? field(second.amount, accountOf(second.accountId)?.currency ?? second.currency ?? own) : field(Math.abs(line.amount), own);
    return {kind: transfer ? 'transfer' : from.kind === 'income' ? 'income' : 'expense', refund: from.kind === 'refund', amount: amount.value, currency: amount.currency, accountId: line.accountId,
      category: {expense: '', income: '', ...(from.categoryId && {[from.kind === 'income' ? 'income' : 'expense']: from.categoryId})}, toUserId: from.counterpartyUserId ?? '', toAccountId: second?.accountId ?? '',
      date: from.occurredOn, note: from.note ?? '', other, baht: from.bahtAmount === 0 ? field(0, BAHT) : null, estimate: null};
  };
  const [first, setFirst] = useState(() => start(base)), [values, setValues] = useState(first);
  const saving = useSaving(), {problem} = saving, conflict = problem?.current as Transaction | undefined, settled = !saving.pending && !conflict;
  const change = (part: Partial<Values>) => {if (!saving.pending && !keeping) {setValues(known => ({...known, ...part})); if (settled) saving.clear(); if (hitch === 'failed') setHitch(null)}};
  /** For what the other amounts depend on: an amount that the app works out again is an estimate again. */
  const changeBasis = (part: Partial<Values>) => change({...part, ...(!values.other && {estimate: null})});

  const {kind, amount, date, toUserId} = values, transfer = kind === 'transfer', refund = values.refund && kind === 'expense', shared = base?.counterpartyUserId ?? null;
  const person = toUserId ? nameOf(toUserId) : '', withStored = (list: Account[], id: string | undefined) => {const stored = id && !list.some(item => item.accountId === id) ? accountOf(id) : undefined; return stored ? [...list, stored] : list};
  const mine = withStored(ordered, base?.entries[0].accountId), account = mine.find(item => item.accountId === values.accountId), own = account?.currency ?? BAHT;
  // Where a transfer can go. The account it went to stays a choice, whatever became of it.
  const second = base?.entries.find(entry => entry.lineNo === 2), listed: OtherAccount[] = toUserId ? theirs?.accounts ?? [] : withStored(ordered, second?.accountId).filter(item => item.accountId !== values.accountId);
  const targets = second?.accountName && second.currency && !listed.some(item => item.accountId === second.accountId) ? [...listed, {accountId: second.accountId, name: second.accountName, accountType: 'other' as const, currency: second.currency}] : listed;
  // One choice needs no choosing, and otherwise the one used last is likely. Not when another was chosen that is no longer there.
  const target = targets.find(item => item.accountId === values.toAccountId) ?? (values.toAccountId ? undefined : targets.length === 1 ? targets[0] : targets.find(item => item.accountId === last[toUserId]));

  // `from` is what the amount is in, `into` what the account it lands in, or is charged to, is in.
  const from = transfer ? own : values.currency, into = transfer ? target?.currency : own, two = into !== undefined && into !== from, needsBaht = !transfer && from !== BAHT && own !== BAHT;
  /** The day that a rate has to hold on. */
  const day = dayFits(date) ? date : localDay();
  /** The two amounts this transaction was saved with, where they still are about the same two currencies. */
  const stored = (to: string): RateHint | null => {
    if (!base || (base.kind === 'transfer') !== transfer) return null;
    const [line] = base.entries, lineCurrency = accountOf(line.accountId)?.currency, fromAmount = transfer ? -line.amount : base.originalAmount ?? 0;
    if (from !== (transfer ? lineCurrency : base.originalCurrency) || !fromAmount) return null;
    const toAmount = transfer ? to === (accountOf(second?.accountId ?? '')?.currency ?? second?.currency) ? second?.amount : undefined : to === lineCurrency ? Math.abs(line.amount) : to === BAHT ? base.bahtAmount : undefined;
    return toAmount ? {fromAmount, toAmount, occurredOn: base.occurredOn} : null;
  };
  // Their own last exchange is only asked for where it can matter.
  const asks = (to: string) => {const rate = byRates(rates ?? [], from, to, day); return !stored(to) && (!rate || isOld(rate.on, day))};
  const hint = useHints(day, [two && asks(into) ? [from, into] : null, needsBaht && asks(BAHT) ? [from, BAHT] : null]);
  /** The proportion between two currencies, or null when there is none to go by. Undefined while that is not known yet. */
  const proportion = (to: string): Proportion | null | undefined => {
    const own = asks(to) ? hint(from, to) : null;
    return own === undefined ? undefined : likely({from, to, day, entry: stored(to), own, rates: rates ?? []});
  };
  const known = two ? proportion(into) : null, knownBaht = needsBaht ? proportion(BAHT) : null;
  /** An amount of 0 is no suggestion for what was charged, but it can be the value in baht. */
  const worked = (typed: Typed | null, to: string, by: Proportion | null | undefined, least: number): Amount => {
    if (typed?.currency === to) return typed.value;
    const units = by && amount.units ? suggest(amount.units, to, by, least) : null;
    return units === null ? NO_AMOUNT : toField(units, to);
  };
  const typedOther = two && values.other?.currency === into, other = two ? worked(values.other, into, known, 1) : null, baht = needsBaht ? worked(values.baht, BAHT, knownBaht, 0) : null;
  /** Nothing to go by, and no bank to look at: whatever is typed is a guess. */
  const guess = offline && two && !known, estimate = two && (values.estimate ?? (guess || (!typedOther && other?.units !== null)));

  const category = transfer ? '' : values.category[kind], cleaned = cleanName(values.note), changed = JSON.stringify(values) !== JSON.stringify(first);
  const accountAmount = two && !transfer ? other?.units : amount.units;
  const ready = Boolean(amount.units && account && dayFits(date) && (transfer ? target : category) && (!other || other.units) && (!baht || baht.units !== null));
  /** The expense can wait on this device: a new one, or one that does already. */
  const keeps = entry !== null || (!base && kind === 'expense' && !refund);
  /** Runs one thing at the device at a time. It keeps the sheet open for as long as that takes. */
  const atDevice = async (work: () => Promise<void>) => {
    if (keeping) return;
    setKeeping(true);
    setHitch(null);
    try { await work(); } catch { setHitch('failed'); } finally { setKeeping(false); }
  };
  /** The entry is no longer as it was here: it was sent, or another tab has changed it. What was typed is never lost without a word. */
  const moved = ({why, entry: now}: Extract<Outcome, {done: null}>) => {
    if (why === 'gone' && entry && !waiting.wasDeleted(entry.transactionId)) {close(); kept?.(say('alreadySent')); return;}
    setHitch(why === 'gone' ? 'deleted' : why);
    if (why === 'changed') setLatestEntry(now);
  };
  const submit = () => {
    // A refused one can go out again as it is.
    if (base && !changed && entry?.state !== 'refused') return close();
    if (!amount.units || !account || !accountAmount) return;
    // From here on it is the person's choice: if it is refused, nothing else takes its place by itself.
    if (target) setValues({...values, toAccountId: target.accountId});
    const details: Change['data'] = {transactionId: base?.transactionId ?? newId, occurredOn: date, accountId: account.accountId, note: cleaned || null, accountAmount, isEstimate: estimate,
      ...(transfer ? {toAccountId: target?.accountId ?? '', toAmount: other ? other.units : amount.units}
        : {categoryId: category, originalCurrency: from, originalAmount: amount.units, bahtAmount: from === BAHT ? amount.units : own === BAHT ? accountAmount : baht?.units ?? null})};
    if (keeps) {
      const {nameEn = null, nameTh = null, icon = ''} = categories.find(item => item.categoryId === category) ?? {}, labels = {account: account.name, currency: account.currency, nameEn, nameTh, icon}, amountOf = (word: 'savedHere' | 'noReplyKept') => keptText(amount.units ?? 0, from, word);
      if (entry) return void atDevice(async () => {
        const outcome = await waiting.edit(entry, {data: {...details, kind}, labels});
        if (outcome.done) close(); else moved(outcome);
      });
      const data = {...details, kind}, typed = {transactionId: newId, data, labels}, command = {requestId: crypto.randomUUID(), operation: 'transaction.create', data};
      if (offline) return void atDevice(async () => {await waiting.keep({...typed, requestId: command.requestId}, 'waiting'); close(); kept?.(amountOf('savedHere'))});
      return void saving.save(command, record => {close(); saved(record as Transaction)}, {within: ANSWER_WITHIN_MS, keep: ({requestId}, sent) => waiting.keep({...typed, requestId}, sent ? 'maybe' : 'waiting'), kept: () => {close(); kept?.(amountOf('noReplyKept'))}});
    }
    void saving.save(base ? {operation: 'transaction.update', data: details, expectedVersion: base.version} : {operation: 'transaction.create', data: {...details, kind: refund ? 'refund' : kind}},
      record => {close(); saved(record as Transaction)});
  };
  const latest = () => {if (conflict) {const next = start(conflict); setBase(conflict); setFirst(next); setValues(next)}};
  const [latestEntry, setLatestEntry] = useState<Waiting | null>(null);
  const loadEntry = () => {
    if (!latestEntry) return;
    const now = asTransaction(latestEntry, user.userId), next = start(now);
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
    if (base) void saving.save(deleting(base), record => {close(); deleted(record as Transaction)});
  };

  // The accounts of the person a transfer went to are there when it is changed. A refused one is no longer among them.
  const gone = problem?.field === 'toAccountId', loadTheirs = useRef(load);
  loadTheirs.current = load;
  useEffect(() => {if (shared) loadTheirs.current(shared)}, [shared]);
  useEffect(() => {if (gone && toUserId) loadTheirs.current(toUserId)}, [gone, toUserId]);

  /** The same digits, read in the decimals of another currency. */
  const reread = (currency: string) => exponent(currency) === exponent(from) ? {} : {amount: settleAmount(amount, exponent(currency), marks)};
  const chooseAccount = (id: string) => changeBasis({accountId: id, ...(id === values.toAccountId && {toAccountId: ''}), ...(transfer && reread(accountOf(id)?.currency ?? from))});
  const chooseKind = (next: EntryKind) => {
    if (toUserId) load('');
    change({kind: next, other: null, baht: null, estimate: null, toUserId: '', toAccountId: '', ...reread(next === 'transfer' ? own : values.currency)});
  };
  const choosePerson = (userId: string) => {load(userId); if (userId) findLast(userId); changeBasis({toUserId: userId, toAccountId: ''})};
  const typeOther = (value: Amount) => change({other: into ? {value, currency: into} : null, ...(values.estimate === null && guess ? {estimate: true} : !typedOther && other?.units !== null && {estimate: null})});

  const noteProblem = problem?.field === 'note' ? problemText(problem, t) : null, wrong = amountProblem(amount), busy = saving.busy || keeping, open = ready && settled && hitch !== 'changed' && hitch !== 'deleted' || busy;
  const explained = (transfer && toUserId) || (offline && keeps) ? noteId : undefined, name = {name: person};

  /** Currencies of this entry that need a rate, its own first. Where it keeps its own proportion, none is needed. */
  const needed = rates && dayFits(date) ? [...new Set([...(two && known?.source !== 'entry' ? [from, into] : []), ...(needsBaht && knownBaht?.source !== 'entry' ? [from] : [])])].filter(code => code !== BAHT) : [];
  /** Those without a rate that is fresh on its day. */
  const lacking = needed.filter(code => {const rate = rateOf(rates ?? [], code, date); return !rate || isOld(rate.rateOn, date)});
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
    if (!amount.units || !estimate) return null;
    const [first, second] = known.rates, older = known.rates.find(rate => rate.rateOn === known.on);
    if (known.source === 'entry') return say('estimateSaved');
    if (!older) return isOld(known.on, day) ? say('estimateOldOwn', {currency: foreign, ...dayOf(known.on)}) : say('estimateOn', {currency: foreign});
    if (isOld(older.rateOn, day)) return sayParts('estimateOld', {rate: <RateText rate={older}/>, ...dayOf(older.rateOn)});
    return second ? sayParts('estimateTwo', {rate: <RateText rate={first}/>, date: dayOf(first.rateOn).date, rate2: <RateText rate={second}/>, date2: dayOf(second.rateOn).date}) : sayParts('estimateRate', {rate: <RateText rate={first}/>, date: dayOf(first.rateOn).date});
  })();
  const [bahtRate] = values.baht?.currency === BAHT || !baht?.units ? [] : knownBaht?.rates ?? [];
  const bahtNote = baht && (bahtRate ? sayParts('bahtRate', {rate: <RateText rate={bahtRate}/>, date: dayOf(bahtRate.rateOn).date}) : say('bahtNote'));
  const sharedNote = transfer && toUserId ? say(base ? 'changesShared' : 'transferShared', name) : null;
  const amounts = <>
    <div className="amount" style={{'--chars': amount.text.length} as CSSProperties}>
      <label htmlFor={amountId}>{transfer ? say('amountSent') : say('amount')}</label>
      {transfer ? <span className="amount-currency">{from}</span> : <span className="amount-currency chooses"><span aria-hidden="true">{from}</span><Icon name="choose"/>
        <select aria-label={say('currency')} value={values.currency} onChange={event => changeBasis({currency: event.target.value, ...reread(event.target.value)})}><CurrencyOptions list={currencies}/></select></span>}
      <AmountInput id={amountId} value={amount} exponent={exponent(from)} first={!base} describedBy={wrong ? `${amountId}-error` : undefined} change={value => changeBasis({amount: value})}/>
      {wrong && <p className="row-error" id={`${amountId}-error`} role="alert">{wrong}</p>}
    </div>
    {other && into && <>
      <AmountField id={otherId} first={correcting && 'all'} label={transfer ? toUserId ? say('theyReceive', name) : say('amountReceived') : say(kind === 'income' || refund ? 'paidInto' : 'charged', {account: account?.name ?? ''})} value={other} currency={into} exponent={exponent(into)} change={typeOther}/>
      <SwitchRow label={say('estimate')} on={estimate} change={on => change({estimate: on})}/>
    </>}
    {baht && <AmountField id={bahtId} label={say('bahtValue')} value={baht} currency={BAHT} exponent={exponent(BAHT)} change={value => change({baht: {value, currency: BAHT}})}/>}
    {adding && (draft || !offline) && (draft ? <InlineRate key={`${adding} ${day}`} currency={adding} day={day} rateId={draft.rateId} value={draft.value} change={value => setRateDraft({...draft, value})}/>
      : <button className="row row-action" type="button" onClick={() => flushSync(() => {setRateDone(null); setRateDraft({value: NO_AMOUNT, currency: adding, day, rateId: crypto.randomUUID()})})}>{day === localDay() ? say('addRateToday') : say('addRateFor', {date: dayText(day, language)})}</button>)}
  </>;
  const notes = <>{currencyNote && <span>{currencyNote}</span>}{bahtNote && <span>{bahtNote}</span>}{sharedNote && <span id={noteId}>{sharedNote}</span>}</>, noted = currencyNote || bahtNote || sharedNote ? notes : undefined;
  /** Deleted on another device: nothing is left to save or delete here. */
  const deletedElsewhere = problem !== null && isDeleted(problem);
  return <><Sheet title={say(base ? EDIT_TITLES[base.kind] ?? 'editExpense' : TITLES[kind])} action={deletedElsewhere ? null : t('Save', 'บันทึก')} describedBy={explained} ready={open} busy={busy} changed={(changed || Boolean(draft?.value.text)) && !saving.pending} keeps={keeps} close={close} submit={submit}>
    {hitch ? <Hitch why={hitch} loadLatest={loadEntry}/> : entry?.state === 'refused' && <div className="trouble"><p>{refusedText(entry, say)}</p></div>}
    {!noteProblem && !gone && <Trouble saving={saving} loadLatest={latest}/>}
    <p role="status" className={rateDone?.seen ? 'note note-above' : 'visually-hidden'}>{rateDone?.text}</p>
    {!base && !alone && <Segments<EntryKind> className="segments-kind" label={say('kind')} value={kind} options={[['expense', say('expense')], ['income', say('income')], ['transfer', say('transfer')]]} change={chooseKind}/>}
    {transfer ? <Group note={noted}>
      <SelectField label={say('from')} value={values.accountId} options={mine.map(item => [item.accountId, text(item)])} change={chooseAccount}/>
      {shared && <div className="row"><span className="row-text">{say('transferToWho')}</span><span className="row-value">{person}</span></div>}
      {!base && people.length === 1 && <div className="row field"><span className="row-text">{say('transferToWho')}</span><Segments label={say('transferToWho')} value={toUserId} options={[['', say('you')], ...people.map(item => [item.userId, item.displayName] as const)]} change={choosePerson}/></div>}
      {!base && people.length > 1 && <SelectField label={say('transferToWho')} value={toUserId} options={[['', say('you')], ...people.map(item => [item.userId, item.displayName] as const)]} change={choosePerson}/>}
      {toUserId && !theirs?.accounts && (theirs?.failed || !targets.length) && <div className="row">{theirs?.failed ? <div className="trouble" role="alert"><p>{say('theirAccountsFailed', name)}</p><button className="secondary-button" type="button" onClick={() => load(toUserId)}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>
        : <span className="connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</span>}</div>}
      {targets.length > 0 && <SelectField label={say('toAccount')} value={target?.accountId ?? ''} placeholder={say('choose')} options={targets.map(item => [item.accountId, toUserId ? otherText(item) : `${item.name} · ${item.currency}`])}
        error={gone && <p className="row-error" role="alert">{say('theirAccountGone')}</p>} change={id => changeBasis({toAccountId: id})}/>}
      {!targets.length && (toUserId ? theirs?.accounts && <p className="row">{say('theirAccountsNone', name)}</p> : <p className="row">{say('oneAccount')}</p>)}
      {amounts}
    </Group> : <>
      <Group note={noted}>{amounts}</Group>
      <CategoryChoice kind={kind} value={category} change={id => change({category: {...values.category, [kind]: id}})}/>
    </>}
    <Group>
      {!transfer && <SelectField label={say('account')} value={values.accountId} options={mine.map(item => [item.accountId, text(item)])} change={chooseAccount}/>}
      <DayField label={say('date')} value={date} change={value => change({date: value})}/>
    </Group>
    {!deletedElsewhere && <button className="primary-button save-wide" type="submit" disabled={!open} aria-busy={busy} aria-describedby={explained}>{amount.units ? say(refund ? 'saveRefund' : 'saveAmount', {amount: exact(amount.units, from)}) : t('Save', 'บันทึก')}</button>}
    <div role="status">{offline && keeps && <p className="save-note" id={noteId}>{say('savesHere')}</p>}</div>
    <Group>
      <TextField wide label={say('note')} value={values.note} maxLength={200} error={noteProblem} change={value => change({note: value})}/>
      {!base && !alone && kind === 'expense' && <SwitchRow label={say('refund')} detail={say('refundNote')} on={refund} change={on => change({refund: on})}/>}
    </Group>
    {base && !deletedElsewhere && <DeleteRow word={entry ? 'deleteExpense' : undefined} disabled={!settled || busy || hitch === 'deleted'} choose={() => shared ? setAsking(true) : remove()}/>}
  </Sheet>
  {asking && <ActionSheet title={say('deleteShared', name)} action={say('deleteBoth')} cancel={say('cancel')} close={() => setAsking(false)} choose={remove}/>}</>;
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

/** The categories used most, one tap away. All of them are behind "More". They keep their places while the sheet is open. */
function CategoryChoice({kind, value, change}: {kind: Kind; value: string; change: (id: string) => void}) {
  const {language} = useLanguage(), say = useSay(), {categories} = useLedger(), name = useId();
  const text = (category: Category) => categoryName(category, language);
  const [ranked] = useState(() => [...categories].sort((a, b) => (b.recentCount ?? 0) - (a.recentCount ?? 0) || a.sortOrder - b.sortOrder || text(a).localeCompare(text(b), language)).map(item => item.categoryId));
  const all = categories.filter(item => item.kind === kind && (!item.archivedAt || item.categoryId === value)).sort((a, b) => a.sortOrder - b.sortOrder || text(a).localeCompare(text(b), language));
  const live = ranked.map(id => all.find(item => item.categoryId === id)).filter(item => item !== undefined);
  const chips = live.length > CHIPS + 1 ? live.slice(0, CHIPS) : live, more = live.length > chips.length, chosen = chips.some(item => item.categoryId === value) ? undefined : all.find(item => item.categoryId === value);
  return <fieldset className="choices">
    <legend className="visually-hidden">{say('category')}</legend>
    {chips.map(item => <label key={item.categoryId}><input type="radio" name={name} checked={item.categoryId === value} onChange={() => change(item.categoryId)}/><Drawing category={item.icon}/><span>{text(item)}</span></label>)}
    {more && <label className={chosen && 'chosen'}><Drawing category={chosen?.icon} row={chosen ? 'none' : 'more'}/><span aria-hidden="true">{chosen ? text(chosen) : say('more')}</span>
      <select aria-label={say('more')} value={chosen?.categoryId ?? ''} onChange={event => change(event.target.value)}><option value="" disabled>{say('more')}</option>{all.map(item => <option key={item.categoryId} value={item.categoryId}>{text(item)}</option>)}</select></label>}
  </fieldset>;
}
