import {type ReactNode, useState} from 'react';
import type {Account, BudgetMonth, Transaction, TransactionPage} from './api.ts';
import {InfoSheet} from './dialogs.tsx';
import {Group, SelectField, Trouble} from './fields.tsx';
import type {Filter} from './ledger.ts';
import {Icon} from './Icon.tsx';
import {dayText, Spoken, useLedger} from './money.tsx';
import {useSaving, useSession} from './session.tsx';
import {TransactionList} from './TransactionList.tsx';
import type {Waiting} from './waiting.ts';
import {useLanguage} from './language.tsx';
import {useSay} from './wording.ts';

/** Everything that opens over the person's own screens. */
export type Sheets = {sheet: 'entry'; transaction?: Transaction; accountId?: string} | {sheet: 'waiting'; entry: Waiting} | {sheet: 'balance'; mode: 'opening' | 'correction'; account: Account; transaction?: Transaction}
  | {sheet: 'account'; account?: Account; hint?: string} | {sheet: 'received'; transaction: Transaction} | {sheet: 'rate'; currency: string} | {sheet: 'budgets'; figures: BudgetMonth; only?: string};
export type Open = (sheet: Sheets) => void;

/** The person's own transactions. Whatever someone else recorded opens for reading only. */
export function OwnTransactions({filter, inAccount, open, empty}: {filter: Filter; inAccount?: string; open: Open; empty: ReactNode}) {
  const {read, watch, user} = useSession(), {accountOf} = useLedger();
  const received = (transaction: Transaction) => transaction.ownerUserId !== user.userId;
  const tap = (transaction: Transaction) => {
    if (received(transaction)) return () => open({sheet: 'received', transaction});
    if (transaction.voidedAt) return null;
    const {kind, entries} = transaction, account = accountOf(entries[0].accountId);
    if (kind !== 'opening' && kind !== 'adjustment') return () => open({sheet: 'entry', transaction});
    return account ? () => open({sheet: 'balance', mode: kind === 'opening' ? 'opening' : 'correction', account, transaction}) : null;
  };
  return <TransactionList ask={query => read<TransactionPage>(`/api/transactions?${query}`)} watch={watch} filter={filter} inAccount={inAccount} open={tap} empty={empty}
    control={transaction => transaction.voidedAt && !received(transaction) ? <Restore transaction={transaction}/> : null}/>;
}
export const restoring = ({transactionId, version}: Transaction) => ({operation: 'transaction.restore', data: {transactionId}, expectedVersion: version});
function Restore({transaction}: {transaction: Transaction}) {
  const {t} = useLanguage(), {title} = useLedger().describe(transaction), saving = useSaving();
  return <>
    {!saving.problem?.unknown && <button className="secondary-button" type="button" aria-label={t(`Restore ${title}`, `กู้คืน ${title}`)} aria-busy={saving.busy} onClick={() => void saving.save(restoring(transaction))}>{t('Restore', 'กู้คืน')}</button>}
    <Trouble saving={saving}/>
  </>;
}

/** The row that leads to the estimates, for the way back. */
export const TO_CONFIRM = 'to-confirm';
export function ToConfirm() {
  const say = useSay(), {estimateCount} = useSession(), count = String(estimateCount);
  return estimateCount > 0 && <Group><a className="row" href="#estimates" id={TO_CONFIRM}><span className="row-text"><Spoken text={say('toConfirm')} spoken={say('toConfirmSpoken', {count})}/></span><span className="row-value" aria-hidden="true">{count}</span><Icon name="next"/></a></Group>;
}
/** All transactions, or those of one account, or the deleted ones. */
export function Transactions({open, add, children}: {open: Open; add: () => void; /** What waits to be sent stands before what is shown. */ children: ReactNode}) {
  const say = useSay(), {accounts} = useLedger(), {language, t} = useLanguage(), [show, setShow] = useState('');
  const sorted = [...accounts].sort((a, b) => Number(Boolean(a.archivedAt)) - Number(Boolean(b.archivedAt)) || a.name.localeCompare(b.name, language));
  const filter: Filter = show === 'deleted' ? {show} : show ? {accountId: show} : {};
  return <>
    {children}
    {!show && <ToConfirm/>}
    <Group><SelectField label={say('show')} value={show} change={setShow}
      options={[['', say('allAccounts')], ...sorted.map(account => [account.accountId, account.archivedAt ? `${account.name} · ${t('Archived', 'เก็บถาวร')}` : account.name] as const), ['deleted', say('deletedItems')]]}/></Group>
    <OwnTransactions key={show} filter={filter} open={open} empty={<div className="card empty-state"><h2>{say(show ? 'noneHere' : 'none')}</h2>{!show && <button className="primary-button" type="button" onClick={add}>{say('addTransaction')}</button>}</div>}/>
  </>;
}

/** A transfer that someone else recorded: what the receiver may know about it, and why nothing can be changed. */
export function ReceivedSheet({transaction, close}: {transaction: Transaction; close: () => void}) {
  const say = useSay(), {language} = useLanguage(), {nameOf, accountOf, money} = useLedger(), name = nameOf(transaction.ownerUserId);
  const line = transaction.entries.find(entry => entry.lineNo === 2), account = line && accountOf(line.accountId);
  const rows = [[say('from'), name], [say('yourAccount'), account?.name], [say('amountReceived'), line && account && `${money(line.amount, account.currency)}${transaction.isEstimate ? ` · ${say('estimate')}` : ''}`], [say('date'), dayText(transaction.occurredOn, language)], [say('note'), transaction.note]];
  return <InfoSheet title={say('receivedTitle', {name})} closeLabel={say('close')} close={close}>
    <Group note={<><span>{say('receivedReason', {name})}</span>{transaction.isEstimate && <span>{say('receivedEstimate', {name})}</span>}</>}>{rows.filter(([, value]) => value).map(([label, value]) => <div className="row fact" key={label}><span className="row-text">{label}</span><span className={label === say('amountReceived') ? 'row-value figure' : 'row-value'}>{value}</span></div>)}</Group>
  </InfoSheet>;
}
