import {type ReactNode, type RefObject, useContext, useEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {AccountDetail, AccountSheet, Accounts, type Opened} from './Accounts.tsx';
import {BAHT} from './amount.ts';
import {isWork, type Person, type Transaction, type Work} from './api.ts';
import {BalanceSheet} from './BalanceSheet.tsx';
import {BudgetSheet} from './BudgetSheet.tsx';
import {BudgetCards, Budgets, CategoryMonth, readMonth} from './Budgets.tsx';
import {Categories} from './Categories.tsx';
import {leaveControl, mustGo, returnFocus, useCovered} from './dialogs.tsx';
import {type EntryKind, EntrySheet} from './EntrySheet.tsx';
import {BUDGETS} from './features.ts';
import {Group, Still} from './fields.tsx';
import {dealOf, forMoney} from './gold.ts';
import {GoldSheet} from './GoldSheet.tsx';
import {useHold} from './holds.ts';
import {Icon} from './Icon.tsx';
import {Income, incomeMonths} from './Income.tsx';
import {asIncome} from './income.ts';
import {useLanguage} from './language.tsx';
import {belongs} from './ledger.ts';
import {type Message, MessageCard} from './Messages.tsx';
import {More, RowStart} from './More.tsx';
import {type LastOpen, rowId, useMonth} from './Month.tsx';
import {categoryName, useLedger} from './money.tsx';
import {isShown, monthOf, monthText} from './months.ts';
import {FiguresFrom, OfflineCard, OfflineContext, OfflineHere} from './offline.tsx';
import type {Orders} from './orders.ts';
import {CategoryTotal, Overview, readTotals} from './Overview.tsx';
import {Rates, RateSheet, RateText} from './Rates.tsx';
import {OtherSettings, rowOf, Settings} from './Settings.tsx';
import {type Saving, useFor, useSession, useTo} from './session.tsx';
import {type Place, placeFromHash, screens} from './screens.ts';
import {ExitButton, Shell} from './Shell.tsx';
import {DetailsSheet, EVERYTHING, filterOf, OwnTransactions, ReceivedSheet, type Sheets, searchOf, Transactions} from './Transactions.tsx';
import {useToday} from './today.ts';
import {canWait} from './waiting.ts';
import {FIRST_REFUSED, NotCounted, refusedOn, WaitingGroup, WaitingLedger, WaitingLink} from './Waiting.tsx';
import {useSay, useSayParts} from './wording.ts';
import {NET_WORTH, NetWorthCard, WorthPage} from './Worth.tsx';

/** What only one's own app has. */
export type OwnParts = {
  currency: Saving; language: Saving; go: (person: Person) => void;
  /** The row that opened the app of someone else, for the way back. */ cameFrom: RefObject<string | null>;
};
type ScreensProps = {
  place: Place; wide: boolean; orders: Orders; message: Message | null; setMessage: (message: Message | null) => void; /** Says something that is not to be seen. */ speak: (text: string) => void;
  /** Null in the other person's app. */ own: OwnParts | null;
};
/**
 * The screen that is open and what stands over it: in one's own app, or in the one of the other person. Everything here is
 * about the person whose app it is. Where there is no `send`, nothing that changes anything is there either.
 */
export function Screens({place, wide, orders, message, setMessage, speak, own}: ScreensProps) {
  const {language: spoken, t} = useLanguage(), say = useSay(), sayParts = useSayParts(), about = useFor(), to = useTo(), {user, people, other, send, accounts, categories, outdated, read, refresh, watch, offline, copied, updating, stored, loadedAt, waiting} = useSession(), /** Nothing here can be opened or changed yet. */ still = copied !== null, {savedText, accountOf} = useLedger();
  const [sheet, setSheet] = useState<Sheets | null>(null), [addingCategory, setAddingCategory] = useState(false), [addingRate, setAddingRate] = useState(false), [sortingHere, setSorting] = useState(false), [listed, setListed] = useState(EVERYTHING);
  useHold(Object.keys(filterOf(listed, accounts)).length > 0 || searchOf(listed) !== null, 'seen');
  const unsaved = own && [own.currency, own.language].find(({problem}) => problem), cameFrom = own?.cameFrom;
  const before = useRef<string | null>(null), last: LastOpen = useRef(null), goTo = useRef<string | null>(null);
  const live = accounts.filter(account => !account.archivedAt), account = place.id === 'account' ? live.find(item => item.accountId === place.accountId) : undefined;
  // Only what is planned has months to come.
  const planned = BUDGETS && (place.id === 'budgets' || place.id === 'budget'), today = useToday(), now = monthOf(today), months = incomeMonths(), month = place.id === 'income' ? place.month !== undefined && isShown(place.month, months.last, 0) ? place.month : months.first : place.month !== undefined && isShown(place.month, now, planned ? undefined : 0) ? place.month : now;
  const category = place.id === 'budget' || place.id === 'category' ? categories.find(item => item.categoryId === place.categoryId && (!planned || item.kind === 'expense')) : undefined, overview = to(month === now ? 'overview' : `overview/${month}`);
  // An account that is archived, or is not one's own, has no screen. Nor has a month too far away, or a category that is not there.
  // Without a load it is not known whether it is there.
  const wrong = stored ? null : place.id === 'account' && !account ? to('accounts') : place.id === 'net-worth' && !accounts.length ? to('overview') : place.id === 'income' && place.month !== undefined && place.month !== month ? to('income') : ((place.id === 'budget' || place.id === 'category') && !category) || (place.month !== undefined && place.month !== month) ? to(planned ? 'budgets' : 'overview') : null;
  // The copy can be without what was added elsewhere since, so the first load decides.
  const missing = still ? null : wrong, unknown = still && (wrong !== null || (place.id === 'overview' && !accounts.length) || (place.id === 'accounts' && !live.length));
  // Asked again with every change of the address: the next wrong one can come before the last change was heard of.
  useEffect(() => {if (missing && place.hash !== missing) mustGo(missing)}, [missing, place]);
  const here = missing ? placeFromHash(missing, place.tab) : place, {id} = here, screen = screens[id], sorting = sortingHere && id === 'categories' && !offline, at = account?.accountId ?? (category ? `${category.categoryId} ${month}` : id);
  const shown = account?.name ?? (category && categoryName(category, spoken)) ?? t(...screen.label), named = account || category ? t(...screen.label) : shown;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when another screen opens
  useEffect(() => {
    setSheet(null);
    setAddingCategory(false);
    setAddingRate(false);
    setSorting(false);
    // A refused setting was read here or on the last screen. One without an answer stays until it is settled.
    own?.currency.clear();
    own?.language.clear();
    goTo.current = null;
    if (cameFrom && (id === 'settings' || id === 'more')) cameFrom.current = null;
    before.current = id;
    if (category) last.current = {row: rowId(planned ? 'budget' : 'category', category.categoryId), month}; else if (id !== 'budgets' && id !== 'overview') last.current = null;
  }, [at]);

  /** The control that the person comes back to. */
  const opener = () => goTo.current ?? (id === 'settings' || id === 'more' ? cameFrom?.current ?? null : id === 'overview' && before.current === 'net-worth' ? NET_WORTH : null);
  const show = (next: Message | null) => setMessage(next), address = location.hash;
  const open = (next: Sheets) => {
    show(null);
    // At once, within the tap: only then does an iPhone bring up its keypad for the first field.
    flushSync(() => setSheet(next));
  };
  const tell = (text: ReactNode) => show({text, on: address});
  /** Over the search, which is shut as well, or above everything else on another screen. */
  const tellSoon = () => show({text: say('inAMoment'), on: address, soon: id === 'transactions'});
  // Then the search below it is there again.
  const past = !updating && message !== null && 'text' in message && message.soon;
  useEffect(() => {if (past) setMessage(null)}, [past, setMessage]);
  const add = (kind: EntryKind) => {
    if (offline && other) return tell(say('controlOffline', {name: other.person.displayName}));
    if (offline && !canWait(kind)) return updating ? tellSoon() : tell(say('transferOffline'));
    const some = forMoney(live).length > 0;
    if (!some && offline) return updating ? tellSoon() : tell(say('noAccountOffline'));
    open(some ? {sheet: 'entry', kind, accountId: account?.accountId} : {sheet: 'account', hint: say('noAccounts')});
  };
  /** What waits is looked at once more first: by now it may be on its way, or gone. */
  const openWaiting = async (transactionId: string) => {
    show(null);
    const outcome = await waiting.open(transactionId).catch(() => null);
    if (outcome?.done) setSheet({sheet: 'waiting', entry: outcome.done}); else if (outcome?.why === 'gone' && !waiting.wasDeleted(transactionId)) tell(say(id === 'income' ? 'alreadySentWork' : 'alreadySent'));
  };
  // What a run came to waits until no form is in front of it.
  const {run, told} = waiting, covered = useCovered(), held = useRef(false), tellRun = useRef(() => {});
  tellRun.current = () => {
    if (!run) return;
    if (covered) {held.current = true; return;}
    told();
    const late = held.current;
    held.current = false;
    const sent = run.saved ? say(run.saved === 1 ? 'sentOne' : 'sentMany', {count: String(run.saved)}) : '';
    if (run.refused) show({refused: run.refused, sent, on: null});
    // The good news is only spoken where Undo, what still needs the person, or what the form has just said would go for it.
    else if (message && (late || 'removed' in message || 'deleted' in message || 'deletedWork' in message || 'paid' in message || 'paidTogether' in message || ('refused' in message && waiting.entries.some(({state}) => state === 'refused')))) speak(sent);
    else tell(sent);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: looks again once nothing is in front
  useEffect(() => {if (run) tellRun.current()}, [run, covered]);
  const sendWaiting = async () => {
    show(null);
    const came = await waiting.sendNow();
    // What else came of it has a message of its own. Without a load the app is offline, and has said so.
    if (came === 'unclear') notice.current(say('noReplyYet')); else if (came) speak(say('offlineSpoken'));
  };
  const notice = useRef((_: string) => {});
  notice.current = text => {if (message || run) speak(text); else tell(text)};
  const check = () => leaveControl(() => {
    show(null);
    const here = document.getElementById(FIRST_REFUSED);
    if (here) here.focus(); else {goTo.current = FIRST_REFUSED; location.hash = `#${refusedOn(waiting.entries)}`}
  });
  const close = () => setSheet(null);
  const saved = (record: Transaction | Work) => {
    const {originalAmount, originalCurrency, entries: [line]} = isWork(record) ? asIncome(record) : record, transaction = isWork(record) ? record.transaction : record;
    const code = accounts.find(item => item.accountId === line.accountId)?.currency ?? '', deal = transaction && dealOf(transaction, accountOf);
    const text = deal ? savedText(deal.money, BAHT) : originalAmount !== null && originalCurrency ? savedText(originalAmount, originalCurrency) : savedText(Math.abs(line.amount), code);
    // Unpaid work is in no list of transactions, whatever is shown.
    // Whether a search still finds it is for the API to say.
    const ofList = id === 'transactions' && transaction !== null && !belongs(transaction, filterOf(listed, accounts));
    show({text: about(ofList ? say('savedNotListed', {saved: text}) : text), ofList, on: address});
  };
  const deleted = (record: Transaction | Work) => show({...(isWork(record) ? {deletedWork: record} : {deleted: record}), on: address});
  const marked = (work: Work, ...more: Work[]) => show({...(!work.paidOn ? {text: about(say('markedUnpaid'))} : more.length ? {paidTogether: [work, ...more]} : {paid: work}), on: address});
  const opened = (result: Opened) => {
    if (result.saved) return show({text: about(savedText(result.amount, result.currency)), on: address});
    const next = to(`account/${result.accountId}`);
    show({opened: result, on: next});
    mustGo(next, {replace: false});
  };
  const reading = {ask: readMonth(read), watch, wait: still};
  const entries = category && <OwnTransactions filter={{categoryId: category.categoryId, month}} inCategory={!planned} open={open} empty={<div className="card empty-state"><p>{say('noneInMonth', {month: monthText(month, spoken)})}</p></div>}/>;
  const seen = own ? people.filter(person => person.canView) : [];
  const actions = send && <>
    {account && !stored && <button className="secondary-button" type="button" disabled={still} onClick={() => open({sheet: 'account', account})}>{say('editAccount')}</button>}
    {id === 'income' && <button className="round-button" type="button" aria-label={say('addIncome')} onClick={() => add('income')}><Icon name="add"/></button>}
    {id === 'accounts' && !stored && <button className="round-button" type="button" disabled={still} aria-label={t('Add Account', 'เพิ่มบัญชี')} onClick={() => open({sheet: 'account'})}><Icon name="add"/></button>}
    {id === 'categories' && !stored && (sorting ? <button className="primary-button" type="button" onClick={() => leaveControl(() => setSorting(false))}>{say('doneOrder')}</button> : <>
      {(!offline || still) && <button className="secondary-button" type="button" disabled={still} aria-label={say('editOrder')} onClick={() => leaveControl(() => setSorting(true))}>{say('editList')}</button>}
      <button className="round-button" type="button" disabled={still} aria-label={t('Add Category', 'เพิ่มหมวดหมู่')} onClick={() => setAddingCategory(true)}><Icon name="add"/></button>
    </>)}
    {id === 'rates' && !stored && <button className="round-button" type="button" disabled={still} aria-label={say('addRate')} onClick={() => flushSync(() => setAddingRate(true))}><Icon name="add"/></button>}
  </>;
  // Beside the tabs, not among them: they do something, the tabs lead somewhere.
  const adders = other && !send ? <ExitButton other={other}/> : <fieldset className="adders" aria-label={other ? say('addGroupFor', {name: other.person.displayName}) : say('addGroup')}>
    <button className="adder" type="button" aria-label={say('addExpense')} onClick={() => add('expense')}><Icon name="minus"/><span>{say('expense')}</span></button>
    <button className="adder adder-work" type="button" aria-label={say('addWork')} onClick={() => add('work')}><Icon name="add"/><span>{say('work')}</span></button>
  </fieldset>;
  const over = <>
    {sheet?.sheet === 'entry' && <EntrySheet kind={sheet.kind} transaction={sheet.transaction} work={sheet.work} pay={sheet.pay} accountId={sheet.accountId} close={close} saved={saved} deleted={deleted} marked={marked} kept={tell}/>}
    {sheet?.sheet === 'waiting' && <WaitingLedger entry={sheet.entry}><EntrySheet key={sheet.entry.transactionId} entry={sheet.entry} close={close} saved={saved} deleted={deleted} kept={tell} removed={removed => show({removed, on: address})}/></WaitingLedger>}
    {sheet?.sheet === 'balance' && <BalanceSheet mode={sheet.mode} account={sheet.account} transaction={sheet.transaction} close={close} saved={saved} deleted={deleted}/>}
    {sheet?.sheet === 'gold' && <GoldSheet mode={sheet.mode} account={sheet.account} transaction={sheet.transaction} close={close} saved={saved} deleted={deleted}/>}
    {sheet?.sheet === 'account' && <AccountSheet account={sheet.account ?? null} hint={sheet.hint} close={close} archived={record => show({archived: record, preferred: user.defaultAccountId === record.accountId, on: to('accounts')})} opened={opened}/>}
    {sheet?.sheet === 'rate' && <RateSheet rate={null} currency={sheet.currency} close={close} saved={rate => show({text: sayParts('rateSaved', {rate: <RateText rate={rate}/>}), on: address})}/>}
    {BUDGETS && sheet?.sheet === 'budgets' && <BudgetSheet figures={sheet.figures} only={sheet.only} close={close} saved={from => show({text: about(say('budgetsSaved', {month: monthText(from, spoken)})), on: address})} ended={(record, amount) => show({ended: record, amount, on: address})}/>}
    {sheet?.sheet === 'received' && <ReceivedSheet transaction={sheet.transaction} close={close}/>}
    {sheet?.sheet === 'details' && <DetailsSheet transaction={sheet.transaction} close={close}/>}
  </>;
  return <Shell place={here} wide={wide} at={at} opener={opener} title={shown} named={named} other={other} back={sorting ? false : category ? planned ? to(`budgets/${month}`) : overview : undefined} actions={actions} buttons={adders} transfer={send && (() => add('transfer'))} over={over}>
        <div role="status">
          {id !== 'settings' && unsaved && <div className="card notice">
            <p>{t('Settings not saved.', 'ยังไม่ได้บันทึกการตั้งค่า')}</p>
            {unsaved.problem?.unknown && <button className="secondary-button" type="button" onClick={() => void unsaved.retry().then(() => returnFocus())}>{t('Try Again', 'ลองอีกครั้ง')}</button>}
          </div>}
          {orders.failed && <div className="card notice"><p>{say('orderFailed')}</p><button className="secondary-button" type="button" aria-busy={orders.busy} onClick={() => leaveControl(orders.retry)}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>}
          {message && <MessageCard message={message} show={show} check={check}/>}
          {outdated && <div className="card notice"><p>{say('balancesOutdated')}</p><button className="secondary-button" type="button" onClick={refresh}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>}
        </div>
        {(id === 'overview' || id === 'net-worth' || id === 'accounts' || account) && !stored && <FiguresFrom at={loadedAt}/>}
        {id === 'overview' && <WaitingLink/>}
        {(id === 'net-worth' || id === 'accounts' || account) && !stored && <NotCounted accountId={account?.accountId}/>}
        {id === 'more' && <More transfer={send && (() => add('transfer'))}>
          {own && seen.length > 0 && <Group title={say('viewGroup')}>{seen.map(person => offline ? <Still key={person.userId}><RowStart icon="view" text={say('openWallet', {name: person.displayName})}/></Still>
            : <button className="row" type="button" key={person.userId} id={rowOf(person)} onClick={() => own.go(person)}><RowStart icon="view" text={say('openWallet', {name: person.displayName})}/><Icon name="next"/></button>)}</Group>}
        </More>}
        {stored || (still && !updating && (id === 'income' || id === 'budgets')) ? <Stored id={id} add={() => add('expense')} addWork={() => add('work')} open={openWaiting} send={() => void sendWaiting()}/> : unknown ? <Unknown/> : <>
          {id === 'overview' && <OwnOverview today={today} month={month} choose={next => location.replace(to(next === now ? 'overview' : `overview/${next}`))} open={open} last={last} speak={speak}/>}
          {id === 'net-worth' && <Worth today={today} open={open} speak={speak} page/>}
          {id === 'transactions' && <Transactions open={open} soon={tellSoon} add={() => add('expense')} shown={listed} change={next => {setListed(next); if (message && 'text' in message && message.ofList) show(null)}}><WaitingGroup open={openWaiting} send={() => void sendWaiting()}/></Transactions>}
          {id === 'income' && <><WaitingGroup income open={openWaiting} send={() => void sendWaiting()}/><FiguresFrom at={loadedAt}/>
            <Income month={month} choose={next => location.replace(to(`income/${next}`))} marked={marked} open={(work, pay) => open(send ? {sheet: 'entry', work, pay} : {sheet: 'details', transaction: work})} openIncome={transaction => open(send ? {sheet: 'entry', transaction} : {sheet: 'details', transaction})}/></>}
          {BUDGETS && id === 'budgets' && <Budgets month={month} now={now} reading={reading} last={last} address={to('budget')} choose={next => location.replace(to(`budgets/${next}`))} edit={send ? figures => open({sheet: 'budgets', figures}) : undefined} none={other ? say('viewNoBudgets', {name: other.person.displayName}) : undefined} about={<><FiguresFrom at={loadedAt}/><NotCounted/></>}/>}
          {BUDGETS && category && planned && <CategoryMonth key={at} categoryId={category.categoryId} month={month} reading={reading} edit={send ? (figures, only) => open({sheet: 'budgets', figures, only}) : undefined}>{entries}</CategoryMonth>}
          {category && !planned && <OwnCategory key={at} categoryId={category.categoryId} month={month}>{entries}</OwnCategory>}
          {id === 'accounts' && <Accounts open={open}/>}
          {account && <AccountDetail account={account} open={open}/>}
          {id === 'categories' && <Categories adding={addingCategory} setAdding={setAddingCategory} sorting={sorting} sort={orders.set}/>}
          {id === 'rates' && <Rates adding={addingRate} setAdding={setAddingRate}/>}
        </>}
        {id === 'settings' && (own ? <Settings currency={own.currency} chosen={own.language} wide={wide} go={own.go}/> : other && <OtherSettings speakIn={other.speakIn}/>)}
  </Shell>;
}

/** Whether this is there, and what is in it, the first load says. */
function Unknown() {
  const say = useSay();
  return useContext(OfflineContext) ? <OfflineHere/> : <p className="card connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</p>;
}
/** The app without a load: what waits, and a card that says why there is nothing else. */
function Stored({id, add, addWork, open, send}: {id: string; add: () => void; addWork: () => void; open: (transactionId: string) => void; send: () => void}) {
  const say = useSay(), button = <button className="primary-button" type="button" onClick={add}>{say('addExpense')}</button>;
  if (id === 'overview') return <OfflineCard text={BUDGETS ? 'offlineOverviewBudgets' : 'offlineOverview'}>{button}</OfflineCard>;
  if (id === 'transactions') return <><WaitingGroup open={open} send={send}/><OfflineCard text="offlineTransactions">{button}</OfflineCard></>;
  if (id === 'income') return <><WaitingGroup income open={open} send={send}/><OfflineCard text="offlineIncome"><button className="primary-button" type="button" onClick={addWork}>{say('addWork')}</button></OfflineCard></>;
  if (id === 'budgets') return <OfflineCard text="offlineBudgets"/>;
  if (id === 'accounts') return <OfflineCard text="offlineAccounts"/>;
  return id === 'settings' || id === 'more' ? null : <OfflineHere/>;
}

type OwnOverviewProps = {today: string; month: string; choose: (month: string) => void; open: (sheet: Sheets) => void; last: LastOpen; speak: (text: string) => void};
/** Without an account there is nothing to sum up yet, only where to start. */
function OwnOverview(props: OwnOverviewProps) {
  const {open} = props, {t} = useLanguage(), say = useSay(), {accounts, other, send, copied} = useSession();
  return accounts.length ? <Standing {...props}/> : <div className="card empty-state"><p>{other ? say('viewNoAccounts', {name: other.person.displayName}) : say('startAccount')}</p>{send && <button className="primary-button" type="button" disabled={copied !== null} onClick={() => open({sheet: 'account'})}>{t('Add Account', 'เพิ่มบัญชี')}</button>}</div>;
}
/** What every screen about a month has to ask with. */
function useTotals(month: string) {
  const {read, watch, copied} = useSession(), known = copied?.month;
  return useMonth(month, {ask: readTotals(read), watch, wait: copied !== null, first: known?.expenses.length || known?.income.length ? known : null});
}
function Standing({today, month, choose, open, last, speak}: OwnOverviewProps) {
  const to = useTo(), {copied} = useSession(), state = useTotals(month);
  return <Overview month={month} now={monthOf(today)} fixed={copied !== null} choose={choose} state={state} last={last} address={to('category')} budgets={BUDGETS && <OwnBudgetCards today={today} open={open} last={last}/>} worth={<Worth today={today} open={open} speak={speak}/>}/>;
}
function OwnBudgetCards({today, open, last}: Pick<OwnOverviewProps, 'today' | 'open' | 'last'>) {
  const to = useTo(), {read, watch, send, copied} = useSession(), month = monthOf(today), state = useMonth(month, {ask: readMonth(read), watch, wait: copied !== null}), {figures} = state;
  return <BudgetCards month={month} state={state} last={last} budgets={to('budgets')} category={to('budget')} setBudgets={send ? () => {if (figures) open({sheet: 'budgets', figures})} : undefined}/>;
}
/** A category as Overview counts it, with what is behind the figure. */
function OwnCategory({categoryId, month, children}: {categoryId: string; month: string; children: ReactNode}) {
  const state = useTotals(month);
  return <CategoryTotal categoryId={categoryId} month={month} state={state}>{children}</CategoryTotal>;
}
/** The net worth as the card on Overview, or as the page behind it. */
function Worth({today, open, speak, page}: Pick<OwnOverviewProps, 'today' | 'open' | 'speak'> & {page?: boolean}) {
  const {t} = useLanguage(), say = useSay(), to = useTo(), {netWorth, loan, send, refresh, finding, copied} = useSession();
  if (!netWorth) return <div className="card notice" role="alert"><p>{say('overviewFailed')}</p><button className="secondary-button" type="button" onClick={refresh}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>;
  const figures = {worth: netWorth, loan, today, finding, still: copied !== null, speak, addRate: send ? (currency: string) => open({sheet: 'rate', currency}) : undefined};
  return page ? <WorthPage {...figures}/> : <NetWorthCard worth={netWorth} loan={loan} address={to('net-worth')}/>;
}
