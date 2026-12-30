import {type ReactNode, useState} from 'react';
import type {Opened} from './Accounts.tsx';
import {type Account, type Budget, type Change, isWork, type Transaction, type Work} from './api.ts';
import {Notice as Archived} from './archive.tsx';
import {BudgetEnded} from './BudgetSheet.tsx';
import {BUDGETS} from './features.ts';
import {leaveControl} from './dialogs.tsx';
import {Trouble} from './fields.tsx';
import {holdWhile, useHold} from './holds.ts';
import {useLanguage} from './language.tsx';
import {useLedger} from './money.tsx';
import {useFor, useSaving, useSession} from './session.tsx';
import {restoring} from './Transactions.tsx';
import {Undo} from './Undo.tsx';
import type {Waiting} from './waiting.ts';
import {refusedWord} from './Waiting.tsx';
import {useSay} from './wording.ts';

/**
 * What was just done. It stays until the person does something else or goes to another screen than the one it is for. That
 * expenses were refused stays wherever the person goes.
 */
export type Message = ({text: ReactNode; /** It speaks of what the list shows, and goes when that changes. */ ofList?: boolean; /** Until the new figures are there. It lies over the search, which is shut as long, so no row moves. */ soon?: boolean} | {deleted: Transaction} | {/** It can be taken back. */ paid: Work} | {/** The same for several at once. */ paidTogether: Work[]; /** So many of them were changed elsewhere since, and are left as they are. */ changed?: number} | {deletedWork: Work} | {archived: Account; /** It was the default account. */ preferred: boolean} | {opened: Opened} | {ended: Budget; amount: number} | {removed: Waiting} | {refused: number; sent: string}) & {on: string | null};

/** The card at the top of a screen. */
export function MessageCard({message, show, check}: {message: Message; show: (message: Message | null) => void; check: () => void}) {
  const {language} = useLanguage(), say = useSay(), about = useFor(), {waiting} = useSession();
  if ('text' in message) return <div className={message.soon ? 'card notice soon' : 'card notice'}><p>{message.text}</p></div>;
  if ('archived' in message) return <Archived key={message.archived.accountId} item={message.archived} more={message.preferred ? say('defaultArchived') : undefined} done={() => show(null)}/>;
  if ('removed' in message) return <Removed entry={message.removed} restored={() => show({text: say('waitingRestored'), on: message.on})}/>;
  // Gone as soon as none is left, however that came about.
  if ('refused' in message) return waiting.entries.some(({state}) => state === 'refused') && <div className="card notice"><p>{!message.sent ? refusedWord(message.refused, say) : language === 'th' ? `${message.sent} ${refusedWord(message.refused, say)}` : `${message.sent}. ${refusedWord(message.refused, say)}.`}</p><button className="secondary-button" type="button" onClick={check}>{say('check')}</button></div>;
  if ('deleted' in message) return <Deleted key={message.deleted.transactionId} transaction={message.deleted} restored={() => show({text: about(say('restored')), on: message.on})}/>;
  if ('paid' in message) return <Undone key={message.paid.workId} change={undoing('work.unpay', message.paid)} text={say('markedPaid')} done={() => show({text: about(say('markedUnpaid')), on: message.on})}/>;
  if ('paidTogether' in message) {
    const {paidTogether: all, changed = 0, on} = message, works = all.map(({workId, version}) => ({workId, version})), count = {count: String(works.length)}, elsewhere = (many: number) => say('changedElsewhere', {count: String(many)});
    /** One is not as it was here, so none was taken back. The others still can be. */
    const without = (workId: string) => {
      const rest = all.filter(item => item.workId !== workId);
      show(rest.length ? {paidTogether: rest, changed: changed + 1, on} : {text: about(elsewhere(changed + 1)), on});
    };
    return <Undone key={works.map(({workId}) => workId).join()} many change={{operation: 'work.unpay_all', data: {works}}} text={changed ? `${elsewhere(changed)} ${say('markedPaidMany', count)}` : say('markedPaidMany', count)} without={without} done={() => show({text: about(say('markedUnpaidMany', count)), on})}/>;
  }
  if ('deletedWork' in message) return <Undone key={message.deletedWork.workId} change={undoing('work.restore', message.deletedWork)} text={say('workDeleted')} done={() => show({text: about(say('workRestored')), on: message.on})}/>;
  if ('ended' in message) return BUDGETS && <BudgetEnded key={message.ended.budgetId} budget={message.ended} amount={message.amount} restored={() => show({text: about(say('budgetRestored')), on: message.on})}/>;
  return <OpeningFailed key={message.opened.accountId} opened={message.opened} saved={text => show({text: about(text), on: message.on})}/>;
}
function Removed({entry, restored}: {entry: Waiting; restored: () => void}) {
  const say = useSay(), {waiting} = useSession(), [failed, setFailed] = useState(false);
  return <div className="card notice"><p>{failed ? say('notStored') : say('waitingDeleted')}</p><Undo act={() => void holdWhile(waiting.restore(entry)).then(() => leaveControl(restored), () => setFailed(true))}/></div>;
}
/** What was done with work, and the way back. */
const undoing = (operation: 'work.unpay' | 'work.restore', {workId, version}: Work): Change => ({operation, data: {workId}, expectedVersion: version});
function Undone({change, text, many, without, done}: {change: Change; text: string; many?: boolean; /** Of several, this one was changed elsewhere. */ without?: (workId: string) => void; done: () => void}) {
  const about = useFor(), saving = useSaving();
  const undo = async () => {
    const current = (await saving.save(change, () => leaveControl(done)))?.current;
    if (without && current && isWork(current)) leaveControl(() => without(current.workId));
  };
  return <div className="card notice"><p>{about(text)}</p>
    {!saving.problem && <Undo busy={saving.busy} act={() => void undo()}/>}
    <Trouble saving={saving} many={many}/>
  </div>;
}
function Deleted({transaction, restored}: {transaction: Transaction; restored: () => void}) {
  const say = useSay(), {nameOf} = useLedger(), {other} = useSession(), about = useFor(), saving = useSaving(), {counterpartyUserId} = transaction;
  return <div className="card notice">
    <p>{about(!counterpartyUserId ? say('deleted') : other ? say('deletedForBoth') : say('deletedBoth', {name: nameOf(counterpartyUserId)}))}</p>
    {!saving.problem && <Undo busy={saving.busy} act={() => void saving.save(restoring(transaction), () => leaveControl(restored))}/>}
    <Trouble saving={saving}/>
  </div>;
}
/** The account is there without its opening balance. Whether that was saved is not known when there was no answer. */
function OpeningFailed({opened, saved}: {opened: Opened; saved: (text: string) => void}) {
  const {t} = useLanguage(), say = useSay(), about = useFor(), {savedText} = useLedger(), saving = useSaving(), {command, amount, currency} = opened;
  // What was typed is nowhere else.
  useHold(command !== null);
  return <div className="card notice">
    <p>{about(say('openingFailed'))}</p>
    {command && !saving.problem && <button className="secondary-button" type="button" aria-busy={saving.busy} onClick={() => void saving.save(command, () => leaveControl(() => saved(savedText(amount, currency))))}>{t('Try Again', 'ลองอีกครั้ง')}</button>}
    <Trouble saving={saving}/>
  </div>;
}
