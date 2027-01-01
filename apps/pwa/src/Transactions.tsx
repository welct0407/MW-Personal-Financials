import {Fragment, type KeyboardEvent, type ReactNode, useRef} from 'react';
import {flushSync} from 'react-dom';
import type {Search} from './acting.ts';
import type {Account, BudgetMonth, Transaction, TransactionPage, Work} from './api.ts';
import {BAHT, GOLD, searchNumber} from './amount.ts';
import type {Period} from './calendar.ts';
import {DATES, DatesRow} from './Dates.tsx';
import {InfoSheet} from './dialogs.tsx';
import type {EntryKind} from './EntrySheet.tsx';
import {Group, SelectField, Trouble} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {asIncome, workOf} from './income.ts';
import {type Deal, dealOf} from './gold.ts';
import type {Filter} from './ledger.ts';
import {categoryName, dayText, marks, useLedger} from './money.tsx';
import {useSaving, useSession} from './session.tsx';
import {TransactionList} from './TransactionList.tsx';
import {cleanMerchant, fitted} from './typed.ts';
import type {Waiting} from './waiting.ts';
import {useLanguage} from './language.tsx';
import {useSay, type Word} from './wording.ts';

/** Everything that opens over the person's own screens. */
export type Sheets = {sheet: 'entry'; kind?: EntryKind; transaction?: Transaction; /** Instead of a transaction. */ work?: Work; /** It opens to say what arrived for that work. */ pay?: boolean; accountId?: string} | {sheet: 'waiting'; entry: Waiting} | {sheet: 'balance'; mode: 'opening' | 'correction'; account: Account; transaction?: Transaction}
  | {sheet: 'gold'; mode: Deal['mode']; account: Account; transaction?: Transaction}
  | {sheet: 'account'; account?: Account; hint?: string} | {sheet: 'received'; transaction: Transaction} | {sheet: 'details'; transaction: Transaction | Work} | {sheet: 'rate'; currency: string} | {sheet: 'budgets'; figures: BudgetMonth; only?: string};
export type Open = (sheet: Sheets) => void;

/** The transactions of the person whose app this is. Whatever someone else recorded opens for reading only, and so does everything where nothing can be changed. */
export function OwnTransactions({filter, search, inAccount, inCategory, totals, open, soon, empty}: {filter: Filter; /** Null where there could be one. */ search?: Search | null; inAccount?: string; inCategory?: boolean; totals?: boolean; open: Open; /** For a row of the copy, which cannot be opened yet. */ soon?: () => void; empty: ReactNode}) {
  const {read, search: find, watch, user, send, copied} = useSession(), {accountOf} = useLedger();
  const received = (transaction: Transaction) => transaction.ownerUserId !== user.userId;
  const tap = (transaction: Transaction) => {
    if (received(transaction)) return () => open({sheet: 'received', transaction});
    if (transaction.voidedAt) return null;
    if (!send) return () => open({sheet: 'details', transaction});
    const {kind, entries} = transaction, account = accountOf(entries[0].accountId);
    // What was paid for work is changed as that work.
    const work = workOf(transaction);
    if (work) return () => open({sheet: 'entry', work});
    const deal = dealOf(transaction, accountOf), gold = deal && accountOf(deal.goldId);
    if (gold) return () => open({sheet: 'gold', mode: deal.mode, account: gold, transaction});
    if (kind !== 'opening' && kind !== 'adjustment') return () => open({sheet: 'entry', transaction});
    return account ? () => open({sheet: 'balance', mode: kind === 'opening' ? 'opening' : 'correction', account, transaction}) : null;
  };
  return <TransactionList ask={(filter, page, search) => search ? find<TransactionPage>({...filter, ...page, ...search}) : read<TransactionPage>(`/api/transactions?${new URLSearchParams({...filter, ...page})}`)} watch={watch} filter={filter} search={search} wait={copied !== null} first={Object.keys(filter).length || !copied?.transactions.length ? null : copied.transactions} inAccount={inAccount} inCategory={inCategory} totals={totals} open={tap} soon={soon} empty={empty}
    control={transaction => send && transaction.voidedAt && !received(transaction) ? <Restore transaction={transaction}/> : null}/>;
}
export const restoring = ({transactionId, version}: Transaction) => ({operation: 'transaction.restore', data: {transactionId}, expectedVersion: version});
function Restore({transaction}: {transaction: Transaction}) {
  const {t} = useLanguage(), {title} = useLedger().describe(transaction), saving = useSaving();
  return <>
    {!saving.problem?.unknown && <button className="secondary-button" type="button" aria-label={t(`Restore ${title}`, `กู้คืน ${title}`)} aria-busy={saving.busy} onClick={() => void saving.save(restoring(transaction))}>{t('Restore', 'กู้คืน')}</button>}
    <Trouble saving={saving}/>
  </>;
}

/** What the list is narrowed down to: an account or `deleted`, or else everything, and a period. `text` is what stands in the search. */
export type Shown = {show: string; period: Period | null; text: string};
export const EVERYTHING: Shown = {show: '', period: null, text: ''};
/** As long as the longest merchant. */
const MAX_SEARCH = 60;
export function searchOf({text}: Pick<Shown, 'text'>): Search | null {
  const search = cleanMerchant(text), amount = searchNumber(search, marks);
  return search ? {search, ...(amount !== null && {amount})} : null;
}
/** An account can be gone by now. Then it is everything. */
export const showOf = ({show}: Shown, accounts: Account[]): string => show === 'deleted' || accounts.some(({accountId}) => accountId === show) ? show : '';
export function filterOf(shown: Shown, accounts: Account[]): Filter {
  const show = showOf(shown, accounts);
  return {...(show === 'deleted' ? {show} : show ? {accountId: show} : {}), ...shown.period};
}
type TransactionsProps = {
  open: Open; soon: () => void; add: () => void; /** It stays while the app is open, whatever screen is. */ shown: Shown; change: (shown: Shown) => void;
  /** What waits to be sent stands before what is shown, whatever that is: nobody should miss it. */ children: ReactNode;
};
/** It asks by itself, so the Search key of a keyboard on the screen only puts that away. Escape clears it, which browsers do or do not by themselves. */
function SearchField({text, disabled, change}: {text: string; disabled: boolean; change: (text: string) => void}) {
  const say = useSay(), input = useRef<HTMLInputElement>(null);
  const pressed = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && matchMedia('(pointer: coarse)').matches) event.currentTarget.blur();
    if (event.key === 'Escape' && text) {event.preventDefault(); change('')}
  };
  return <div className="search">
    <Icon name="search"/>
    <input ref={input} type="search" value={text} disabled={disabled} aria-label={say('search')} placeholder={say('searchHint')} enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} onChange={event => change(fitted(text, event.target.value, MAX_SEARCH))} onKeyDown={pressed}/>
    {text && <button className="clear-button" type="button" aria-label={say('clearSearch')} onClick={() => {change(''); input.current?.focus()}}><Icon name="clear"/></button>}
  </div>;
}
/** All transactions, or those of one account, or the deleted ones, of any time or of a period. */
export function Transactions({open, soon, add, shown, change, children}: TransactionsProps) {
  const say = useSay(), {accounts} = useLedger(), {send, other, copied} = useSession(), {language, t} = useLanguage(), {period, text} = shown, /** Only the first ones are there, so there is nothing to look through. */ shut = copied !== null, show = showOf(shown, accounts);
  const sorted = [...accounts].sort((a, b) => Number(Boolean(a.archivedAt)) - Number(Boolean(b.archivedAt)) || a.name.localeCompare(b.name, language));
  const setPeriod = (period: Period | null) => change({show, period, text});
  return <>
    {children}
    <SearchField text={text} disabled={shut} change={text => change({show, period, text})}/>
    <Group><SelectField label={say('show')} value={show} narrowed={show !== ''} disabled={shut} change={show => change({show, period, text})}
      options={[['', say('allAccounts')], ...sorted.map(account => [account.accountId, account.archivedAt ? `${account.name} · ${t('Archived', 'เก็บถาวร')}` : account.name] as const), ['deleted', say('deletedItems')]]}/><DatesRow period={period} disabled={shut} change={setPeriod}/></Group>
    <OwnTransactions key={[show, period?.from, period?.to].join(' ')} filter={filterOf(shown, accounts)} search={searchOf(shown)} totals open={open} soon={soon} empty={period ? <div className="card empty-state"><h2>{say('noneHere')}</h2><button className="secondary-button" type="button" onClick={() => {flushSync(() => setPeriod(null)); document.getElementById(DATES)?.focus()}}>{say('allDates')}</button></div> : <div className="card empty-state">{other && !show ? <p>{say('viewNoTransactions', {name: other.person.displayName})}</p> : <h2>{say(show ? 'noneHere' : 'none')}</h2>}{send && !show && <button className="primary-button" type="button" onClick={add}>{say('addExpense')}</button>}</div>}/>
  </>;
}

/** A transfer that someone else recorded: what the receiver may know about it, and why nothing can be changed. */
export function ReceivedSheet({transaction, close}: {transaction: Transaction; close: () => void}) {
  const say = useSay(), {language} = useLanguage(), {nameOf, accountOf, money} = useLedger(), {other} = useSession(), name = nameOf(transaction.ownerUserId);
  const line = transaction.entries.find(entry => entry.lineNo === 2), account = line && accountOf(line.accountId);
  return <InfoSheet title={say('receivedTitle', {name})} close={close}>
    <Group note={say('receivedReason', {name})}>
      <Facts rows={[['from', name], [other ? 'account' : 'yourAccount', account?.name], ['amountReceived', line && account && money(line.amount, account.currency)], ['date', dayText(transaction.occurredOn, language)], ['note', transaction.note]]}/>
    </Group>
  </InfoSheet>;
}
const DETAILS: Record<Transaction['kind'], Word> = {expense: 'detailExpense', income: 'detailIncome', refund: 'detailRefund', transfer: 'detailTransfer', opening: 'opening', adjustment: 'correction'};
/** Everything about a transaction or work where nothing can be changed. What it does not have is left out. */
export function DetailsSheet({transaction: shown, close}: {transaction: Transaction | Work; close: () => void}) {
  const work = 'transactionId' in shown ? workOf(shown) : shown, transaction = 'transactionId' in shown ? shown : asIncome(shown), unpaid = work !== null && work.paidOn === null;
  const say = useSay(), {language} = useLanguage(), {nameOf, accountOf, money, baht, categories, history, describe, lineText} = useLedger(), {kind, entries: [line, second], originalAmount, originalCurrency, counterpartyUserId, bahtAmount} = transaction;
  const account = accountOf(line.accountId), currency = account?.currency ?? '', category = categories.find(item => item.categoryId === transaction.categoryId), target = second && accountOf(second.accountId);
  const into = target?.currency ?? second?.currency ?? currency, foreign = !unpaid && originalAmount !== null && originalCurrency !== null && originalCurrency !== currency, changes = history(transaction);
  const amounts: Fact[] = kind === 'transfer' ? [['amountSent', money(-line.amount, currency)], ['amountReceived', second && into !== currency && money(second.amount, into)]]
    : kind === 'opening' || kind === 'adjustment' ? [['amount', lineText(describe(transaction).lines[0])]]
    : [['amount', foreign || unpaid ? money(originalAmount ?? 0, originalCurrency ?? '') : money(Math.abs(line.amount), currency)], [kind === 'expense' ? 'charged' : 'paidInto', foreign && money(Math.abs(line.amount), currency)], ['bahtValue', foreign && originalCurrency !== BAHT && currency !== BAHT && bahtAmount !== null && money(bahtAmount, BAHT)]];
  const facts: Fact[] = kind === 'transfer' ? [['from', account?.name], ['transferToWho', counterpartyUserId && nameOf(counterpartyUserId)], ['toAccount', target?.name ?? second?.accountName], ...amounts]
    : [...amounts, ['category', category && categoryName(category, language)], ['merchant', transaction.merchant], ['account', account?.name]];
  const deal = dealOf(transaction, accountOf), sale = deal?.mode === 'sell', {profit, goldPrice} = transaction;
  const ofGold: Fact[] = deal ? [['weight', money(deal.weight, GOLD)], ['pricePerBaht', goldPrice != null && money(goldPrice, BAHT)], [sale ? 'totalReceived' : 'totalPaid', money(deal.money, BAHT)], [profit !== undefined && profit < 0 ? 'loss' : 'profit', profit !== undefined && baht(profit).text],
    [sale ? 'toAccount' : 'payFrom', deal.moneyId && accountOf(deal.moneyId)?.name], ['account', accountOf(deal.goldId)?.name]] : [];
  const days: Fact[] = work ? [['workDay', dayText(work.workedOn, language)], ['paidOn', work.paidOn ? dayText(work.paidOn, language) : say('notPaid')]] : [['date', dayText(transaction.occurredOn, language)]];
  return <InfoSheet title={deal ? describe(transaction).title : say(work ? 'work' : DETAILS[kind])} close={close}>
    <Group><Facts account={account?.name} rows={[...deal ? ofGold : facts, ...days, ['note', transaction.note]]}/></Group>
    {changes && <p className="note history">{changes}</p>}
  </InfoSheet>;
}
type Fact = [label: Word, value: string | null | undefined | false];
const FIGURES: readonly Word[] = ['amount', 'amountSent', 'amountReceived', 'charged', 'paidInto', 'bahtValue', 'weight', 'pricePerBaht', 'totalPaid', 'totalReceived', 'profit', 'loss'];
function Facts({rows, account = ''}: {rows: readonly Fact[]; account?: string}) {
  const say = useSay();
  return rows.map(([label, value]) => value ? <div className="row fact" key={label}><span className="row-text">{say(label, {account})}</span><span className={FIGURES.includes(label) ? 'row-value figure' : label === 'note' ? 'row-value lines' : 'row-value'}>{value}</span></div> : <Fragment key={label}/>);
}
