import {useState} from 'react';
import type {Account, Change, Transaction} from './api.ts';
import {type Amount, NO_AMOUNT} from './amount.ts';
import {ActionSheet, Sheet} from './dialogs.tsx';
import {AmountField, DayField, dayFits, Group, NoteField, Segments, Trouble} from './fields.tsx';
import {useLanguage} from './language.tsx';
import {isDebt, useLedger} from './money.tsx';
import {localDay} from './months.ts';
import {isDeleted, problemText, useSaving} from './session.tsx';
import {cleanNote} from './typed.ts';
import {useSay, type Word} from './wording.ts';

export type Sign = '+' | '-';
export const withSign = (units: number, sign: Sign): number => sign === '-' && units ? -units : units;
const usualSign = (account: Pick<Account, 'accountType'>): Sign => isDebt(account) ? '-' : '+';
/** On which side of zero a balance stands, because a keypad has no minus sign. Cash is never below zero. */
export function SignChoice({accountType, sign, change}: {accountType: Account['accountType']; sign: Sign | null; change: (sign: Sign) => void}) {
  const say = useSay();
  if (accountType === 'cash') return null;
  return <Segments<Sign> className="segments-kind" label={say('balanceIs')} value={sign ?? usualSign({accountType})} change={change}
    options={isDebt({accountType}) ? [['-', say('owed')], ['+', say('inCredit')]] : [['+', say('available')], ['-', say('overdrawn')]]}/>;
}
export const signOf = (sign: Sign | null, account: Pick<Account, 'accountType'>): Sign => account.accountType === 'cash' ? '+' : sign ?? usualSign(account);

type BalanceSheetProps = {mode: 'opening' | 'correction'; account: Account; transaction?: Transaction; close: () => void; saved: (record: Transaction) => void; deleted: (record: Transaction) => void};
type Values = {amount: Amount; sign: Sign | null; date: string; note: string};
/** The opening balance of an account, or a correction to its real balance. Later only the difference can be changed. */
export function BalanceSheet({mode, account, transaction, close, saved, deleted}: BalanceSheetProps) {
  const {t} = useLanguage(), say = useSay(), {exact, signed, balance, exponent, toField, history} = useLedger(), changes = transaction && history(transaction), {currency} = account, now = account.balance ?? 0, {text: held, word} = balance(account, exact);
  const [base, setBase] = useState(transaction ?? null), [newId] = useState(() => crypto.randomUUID()), [asking, setAsking] = useState(false);
  const correcting = mode === 'correction' && !base;
  const start = (from: Transaction | null): Values => from ? {amount: toField(Math.abs(from.entries[0].amount), currency), sign: from.entries[0].amount < 0 ? '-' : '+', date: from.occurredOn, note: from.note ?? ''}
    : {amount: NO_AMOUNT, sign: correcting && now !== 0 ? now < 0 ? '-' : '+' : null, date: localDay(), note: ''};
  const [first, setFirst] = useState(() => start(base)), [values, setValues] = useState(first);
  const saving = useSaving(), {problem} = saving, conflict = problem?.current as Transaction | undefined;
  const settled = !saving.pending && !conflict, noteProblem = problem?.field === 'note' ? problemText(problem, t) : null;
  const change = (part: Partial<Values>) => {if (!saving.pending) {setValues(known => ({...known, ...part})); if (settled) saving.clear()}};
  // A cash account that was corrected downwards keeps its sign.
  const {amount, date} = values, sign = base && mode === 'correction' ? values.sign ?? '+' : signOf(values.sign, account), units = amount.units === null ? null : withSign(amount.units, sign);
  const changed = JSON.stringify(values) !== JSON.stringify(first), difference = units === null ? 0 : units - now;
  const ready = units !== null && (correcting ? difference !== 0 : units !== 0) && dayFits(date);
  const submit = () => {
    if (base && !changed) return close();
    if (units === null) return;
    const details = {transactionId: base?.transactionId ?? newId, occurredOn: date, accountId: account.accountId, note: cleanNote(values.note) || null, ...(correcting ? {targetBalance: units} : {accountAmount: units})};
    const save: Change = base ? {operation: 'transaction.update', data: details, expectedVersion: base.version} : {operation: 'transaction.create', data: {...details, kind: mode === 'opening' ? 'opening' : 'adjustment'}};
    void saving.save(save, record => {close(); saved(record as Transaction)});
  };
  const latest = () => {if (conflict) {const next = start(conflict); setBase(conflict); setFirst(next); setValues(next)}};
  const title = mode === 'opening' ? base ? say('editOpening') : say('setOpening') : base ? say('editCorrection') : say('correctBalance');
  /** Deleted on another device: nothing is left to save or delete here. */
  const deletedElsewhere = problem !== null && isDeleted(problem);
  return <><Sheet title={title} action={deletedElsewhere ? null : t('Save', 'บันทึก')} spoken={amount.units === null ? undefined : say('saveAmount', {amount: exact(amount.units, currency)})} ready={ready && settled || saving.busy} busy={saving.busy} changed={changed && !saving.pending} close={close} submit={submit}>
    {!noteProblem && <Trouble saving={saving} loadLatest={latest}/>}
    {correcting && <p className="note note-above">{say('appShows', {amount: [held, word].filter(Boolean).join(' · ')})}</p>}
    {mode === 'correction' && base ? <Segments<Sign> className="segments-kind" label={say('correction')} value={sign} options={[['+', say('spokenIn')], ['-', say('spokenOut')]]} change={value => change({sign: value})}/>
      : <SignChoice accountType={account.accountType} sign={values.sign} change={value => change({sign: value})}/>}
    <Group note={mode === 'opening' ? say('openingNote') : correcting && difference !== 0 ? <span role="status">{say('willRecord', {amount: signed(difference, currency)})}</span> : undefined}>
      <AmountField label={mode === 'correction' ? base ? say('amount') : say('realBalance') : isDebt(account) && sign === '-' ? say('amountOwed') : say('opening')} value={amount} currency={currency} exponent={exponent(currency)} first={!base} change={value => change({amount: value})}/>
      {!correcting && <DayField label={mode === 'opening' ? say('asOf') : say('date')} value={date} change={value => change({date: value})}/>}
    </Group>
    <Group><NoteField value={values.note} error={noteProblem} change={value => change({note: value})}/></Group>
    {changes && <p className="note history">{changes}</p>}
    {base && !deletedElsewhere && <DeleteRow disabled={!settled || saving.busy} choose={() => setAsking(true)}/>}
  </Sheet>
  {asking && base && <DeleteQuestion kind={base.kind} close={() => setAsking(false)} choose={() => void saving.save(deleting(base), record => {close(); deleted(record as Transaction)})}/>}</>;
}
export const deleting = ({transactionId, version}: Transaction): Change => ({operation: 'transaction.void', data: {transactionId}, expectedVersion: version});
export function DeleteRow({disabled, word = 'deleteTransaction', choose}: {disabled: boolean; word?: Word; choose: () => void}) {
  const say = useSay();
  return <Group><button className="row row-action row-destructive" type="button" disabled={disabled} onClick={choose}>{say(word)}</button></Group>;
}
const QUESTIONS: Record<Transaction['kind'], Word> = {expense: 'askExpense', income: 'askIncome', refund: 'askRefund', transfer: 'askTransfer', opening: 'askOpening', adjustment: 'askCorrection'};
/** Nothing is deleted before this was answered. `both`: the other person of a shared transfer, who loses it, too. */
export function DeleteQuestion({kind, ask = QUESTIONS[kind], both, close, choose}: {kind: Transaction['kind']; ask?: Word; both?: string; close: () => void; choose: () => void}) {
  const say = useSay();
  return <ActionSheet title={both === undefined ? say(ask) : say('deleteShared', {name: both})} action={say(both === undefined ? 'delete' : 'deleteBoth')} cancel={say('cancel')} close={close} choose={choose}/>;
}
