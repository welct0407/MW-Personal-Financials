import {type ReactNode, useContext, useEffect, useRef} from 'react';
import {returnFocus} from './dialogs.tsx';
import {Group} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {NotPaid} from './Income.tsx';
import {useLanguage} from './language.tsx';
import {dayText, LedgerContext, Spoken} from './money.tsx';
import {useSession} from './session.tsx';
import {Row} from './TransactionList.tsx';
import {asTransaction, isIncome, isUnpaid, isWaitingWork, type Waiting} from './waiting.ts';
import {type Say, useSay} from './wording.ts';

/* The person's expenses and income that are still on this device. */

/** Refused ones come first, because they need the person, and then the newest. */
const inOrder = (entries: readonly Waiting[]) => [...entries].sort((a, b) => Number(b.state === 'refused') - Number(a.state === 'refused') || b.seq - a.seq);
export const refusedText = ({problem}: Waiting, say: Say): string => say(problem?.field === 'occurredOn' || problem?.field === 'workedOn' ? 'refusedDate' : 'refusedOther');
const refusedCount = (entries: readonly Waiting[]) => entries.filter(({state}) => state === 'refused').length;
export const refusedWord = (count: number, say: Say): string => say(count === 1 ? 'refusedOne' : 'refusedMany', {count: String(count)});
const notCounted = (count: number, say: Say): string => say(count === 1 ? 'notCountedOne' : 'notCounted', {count: String(count)});
/** The first refused row, where the notice about it leads. */
export const FIRST_REFUSED = 'first-refused';
/** The screen it is on: work waits on Income, and everything else among the transactions. */
export const refusedOn = (entries: readonly Waiting[]): 'transactions' | 'income' => entries.some(entry => entry.state === 'refused' && !isWaitingWork(entry)) || !entries.some(({state}) => state === 'refused') ? 'transactions' : 'income';

/** Knows the account and the category of an entry even when they are not among those that are loaded, or kept, any more. */
export function WaitingLedger({entry: {data, labels, uid}, children}: {entry: Waiting; children: ReactNode}) {
  const ledger = useContext(LedgerContext), work = data.workId !== undefined, accountId = String(data.accountId), categoryId = String(data.categoryId), {accounts, categories} = ledger;
  return <LedgerContext value={{...ledger,
    accounts: accounts.some(item => item.accountId === accountId) ? accounts : [...accounts, {accountId, name: labels.account, accountType: 'other', currency: labels.currency, ownerUserId: uid, archivedAt: null, version: 0}],
    categories: categories.some(item => item.categoryId === categoryId) ? categories : [...categories, {categoryId, kind: work || data.kind === 'income' ? 'income' : 'expense', work, nameEn: labels.nameEn, nameTh: labels.nameTh, icon: labels.icon, sortOrder: 0, archivedAt: null, version: 0}]}}>{children}</LedgerContext>;
}

/** What waits, above the transactions or, with `income`, on Income: there it is work, and the income that is also among the transactions. Those that may have been sent are only looked at. */
export function WaitingGroup({income = false, open, send}: {income?: boolean; open: (transactionId: string) => void; /** Tries again, because the person asked. */ send: () => void}) {
  const say = useSay(), {offline, waiting: {entries: all, newer, sending, stuck, busy}} = useSession(), entries = all.filter(entry => income ? isIncome(entry) : !isWaitingWork(entry)), working = busy || sending !== null;
  const group = useRef<HTMLElement>(null), heading = useRef<HTMLHeadingElement>(null), inside = useRef(false), some = entries.length > 0;
  // A row that was sent takes the focus with it. Then it goes to the heading or, with the last one, to the title.
  // biome-ignore lint/correctness/useExhaustiveDependencies: looks whenever a row may have gone
  useEffect(() => {if (inside.current && document.activeElement === document.body) heading.current?.focus({preventScroll: true})}, [all, sending, stuck, offline]);
  useEffect(() => {
    if (!some) return;
    const moved = ({target}: FocusEvent) => {inside.current = target instanceof Node && Boolean(group.current?.contains(target))};
    document.addEventListener('focusin', moved);
    return () => {document.removeEventListener('focusin', moved); if (inside.current) {inside.current = false; returnFocus()}};
  }, [some]);
  const unsent = entries.some(({state}) => state !== 'refused'), [first] = inOrder(entries);
  return <>
    {newer && <div className="card notice"><p>{say('waitingNewer')}</p></div>}
    {some && <section className="group waiting" ref={group}>
      <h2 ref={heading} tabIndex={-1}>{say('waiting')}</h2>
      <ul className="rows">
        {inOrder(entries).map(entry => <li key={entry.transactionId}><WaitingLedger entry={entry}><WaitingRow entry={entry} sending={entry.transactionId === sending} id={entry === first && entry.state === 'refused' ? FIRST_REFUSED : undefined} open={() => open(entry.transactionId)}/></WaitingLedger></li>)}
        {stuck && unsent && !offline && <li><button className="row row-action" type="button" aria-busy={working} onClick={() => {if (!working) send()}}>{working && <span className="spinner" aria-hidden="true"/>}{say('sendNow')}</button></li>}
      </ul>
      <p className="note">{say('waitingNote')}</p>
    </section>}
  </>;
}
function WaitingRow({entry, sending, id, open}: {entry: Waiting; sending: boolean; id?: string; open: () => void}) {
  const {language} = useLanguage(), say = useSay(), transaction = asTransaction(entry, entry.uid), row = <Row transaction={transaction} first={dayText(transaction.occurredOn, language)} state={sending ? say('sending') : isUnpaid(entry) ? <NotPaid/> : undefined}/>;
  if (sending || entry.state === 'maybe') return <div className="row money money-plain">{row}{!sending && <p className="row-note">{say('noReplyYet')}</p>}</div>;
  return <button className="row money" type="button" id={id} onClick={open}>{row}{entry.state === 'refused' && <span className="row-error">{refusedText(entry, say)}</span>}<Icon name="next"/></button>;
}

/** On Overview: how many wait, and that they are not in the figures. Work has a row of its own, because it waits on another screen. */
export function WaitingLink() {
  const say = useSay(), {entries} = useSession().waiting, work = entries.filter(isWaitingWork), rest = entries.filter(entry => !isWaitingWork(entry));
  const row = (to: 'transactions' | 'income', own: readonly Waiting[]) => {
    const count = own.length, refused = refusedCount(own), missing = own.filter(entry => !isUnpaid(entry)).length, name = (text: string) => to === 'income' ? `${say('work')} · ${text}` : text;
    return count > 0 && <a key={to} className="row" href={`#${to}`}><span className="row-text"><span><Spoken text={name(say('waiting'))} spoken={name(say('waitingSpoken', {count: String(count)}))}/></span>{(refused > 0 || missing > 0) && <small>{refused ? refusedWord(refused, say) : notCounted(missing, say)}</small>}</span><span className="row-value" aria-hidden="true">{count}</span><Icon name="next"/></a>;
  };
  return entries.length > 0 && <Group>{row('transactions', rest)}{row('income', work)}</Group>;
}
/** Above figures that lack what waits, or lack it for one account. Work that is not paid is in no figure. */
export function NotCounted({accountId}: {accountId?: string}) {
  const say = useSay(), {entries} = useSession().waiting, count = entries.filter(entry => !isUnpaid(entry) && (!accountId || entry.data.accountId === accountId)).length;
  return count > 0 && <p className="note note-above">{notCounted(count, say)}</p>;
}
