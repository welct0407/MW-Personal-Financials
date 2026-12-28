import {type ReactNode, useState} from 'react';
import type {Opened} from './Accounts.tsx';
import type {Account, Budget, Transaction, Work} from './api.ts';
import {Notice as Archived} from './archive.tsx';
import {BudgetEnded} from './BudgetSheet.tsx';
import {leaveControl} from './dialogs.tsx';
import {Trouble} from './fields.tsx';
import {useLanguage} from './language.tsx';
import {useLedger} from './money.tsx';
import {useFor, useSaving, useSession} from './session.tsx';
import {restoring} from './Transactions.tsx';
import type {Waiting} from './waiting.ts';
import {refusedWord} from './Waiting.tsx';
import {useSay} from './wording.ts';

/**
 * What was just done. It stays until the person does something else or goes to another screen than the one it is for. That
 * expenses were refused stays wherever the person goes.
 */
export type Message = ({text: ReactNode; /** It speaks of what the list shows, and goes when that changes. */ ofList?: boolean} | {deleted: Transaction} | {/** It can be taken back. */ paid: Work} | {deletedWork: Work} | {archived: Account; /** It was the default account. */ preferred: boolean} | {opened: Opened} | {ended: Budget; amount: number} | {removed: Waiting} | {refused: number; sent: string}) & {on: string | null};

/** The card at the top of a screen. */
export function MessageCard({message, show, check}: {message: Message; show: (message: Message | null) => void; check: () => void}) {
  const {language} = useLanguage(), say = useSay(), about = useFor(), {waiting} = useSession();
  if ('text' in message) return <div className="card notice"><p>{message.text}</p></div>;
  if ('archived' in message) return <Archived key={message.archived.accountId} item={message.archived} more={message.preferred ? say('defaultArchived') : undefined} done={() => show(null)}/>;
  if ('removed' in message) return <Removed entry={message.removed} restored={() => show({text: say('waitingRestored'), on: message.on})}/>;
  // Gone as soon as none is left, however that came about.
  if ('refused' in message) return waiting.entries.some(({state}) => state === 'refused') && <div className="card notice"><p>{!message.sent ? refusedWord(message.refused, say) : language === 'th' ? `${message.sent} ${refusedWord(message.refused, say)}` : `${message.sent}. ${refusedWord(message.refused, say)}.`}</p><button className="secondary-button" type="button" onClick={check}>{say('check')}</button></div>;
  if ('deleted' in message) return <Deleted key={message.deleted.transactionId} transaction={message.deleted} restored={() => show({text: about(say('restored')), on: message.on})}/>;
  if ('paid' in message) return <Undone key={message.paid.workId} work={message.paid} operation="work.unpay" text={say('markedPaid')} done={() => show({text: about(say('markedUnpaid')), on: message.on})}/>;
  if ('deletedWork' in message) return <Undone key={message.deletedWork.workId} work={message.deletedWork} operation="work.restore" text={say('workDeleted')} done={() => show({text: about(say('workRestored')), on: message.on})}/>;
  if ('ended' in message) return <BudgetEnded key={message.ended.budgetId} budget={message.ended} amount={message.amount} restored={() => show({text: about(say('budgetRestored')), on: message.on})}/>;
  return <OpeningFailed key={message.opened.accountId} opened={message.opened} saved={text => show({text: about(text), on: message.on})}/>;
}
function Removed({entry, restored}: {entry: Waiting; restored: () => void}) {
  const {t} = useLanguage(), say = useSay(), {waiting} = useSession(), [failed, setFailed] = useState(false);
  return <div className="card notice"><p>{failed ? say('notStored') : say('waitingDeleted')}</p><button className="secondary-button" type="button" onClick={() => void waiting.restore(entry).then(() => leaveControl(restored), () => setFailed(true))}>{t('Undo', 'เลิกทำ')}</button></div>;
}
/** What was done with work, and the way back. */
function Undone({work: {workId, version}, operation, text, done}: {work: Work; operation: 'work.unpay' | 'work.restore'; text: string; done: () => void}) {
  const {t} = useLanguage(), about = useFor(), saving = useSaving();
  return <div className="card notice"><p>{about(text)}</p>
    {!saving.problem && <button className="secondary-button" type="button" aria-busy={saving.busy} onClick={() => void saving.save({operation, data: {workId}, expectedVersion: version}, () => leaveControl(done))}>{t('Undo', 'เลิกทำ')}</button>}
    <Trouble saving={saving}/>
  </div>;
}
function Deleted({transaction, restored}: {transaction: Transaction; restored: () => void}) {
  const {t} = useLanguage(), say = useSay(), {nameOf} = useLedger(), {other} = useSession(), about = useFor(), saving = useSaving(), {counterpartyUserId} = transaction;
  return <div className="card notice">
    <p>{about(!counterpartyUserId ? say('deleted') : other ? say('deletedForBoth') : say('deletedBoth', {name: nameOf(counterpartyUserId)}))}</p>
    {!saving.problem && <button className="secondary-button" type="button" aria-busy={saving.busy} onClick={() => void saving.save(restoring(transaction), () => leaveControl(restored))}>{t('Undo', 'เลิกทำ')}</button>}
    <Trouble saving={saving}/>
  </div>;
}
/** The account is there without its opening balance. Whether that was saved is not known when there was no answer. */
function OpeningFailed({opened, saved}: {opened: Opened; saved: (text: string) => void}) {
  const {t} = useLanguage(), say = useSay(), about = useFor(), {savedText} = useLedger(), saving = useSaving(), {command, amount, currency} = opened;
  return <div className="card notice">
    <p>{about(say('openingFailed'))}</p>
    {command && !saving.problem && <button className="secondary-button" type="button" aria-busy={saving.busy} onClick={() => void saving.save(command, () => leaveControl(() => saved(savedText(amount, currency))))}>{t('Try Again', 'ลองอีกครั้ง')}</button>}
    <Trouble saving={saving}/>
  </div>;
}
