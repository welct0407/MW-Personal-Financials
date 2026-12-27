import {type CSSProperties, type ReactNode, type RefObject, useEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {AccountDetail, AccountSheet, Accounts, type Opened} from './Accounts.tsx';
import type {Account, Budget, Person, Transaction} from './api.ts';
import {Notice as Archived} from './archive.tsx';
import {BalanceSheet} from './BalanceSheet.tsx';
import {BudgetEnded, BudgetSheet} from './BudgetSheet.tsx';
import {Budgets, CategoryMonth, type LastOpen, readMonth, useMonth} from './Budgets.tsx';
import {Categories} from './Categories.tsx';
import {leaveControl, returnFocus} from './dialogs.tsx';
import {EntrySheet} from './EntrySheet.tsx';
import {Estimates} from './Estimates.tsx';
import {Trouble} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {Manage} from './Manage.tsx';
import {categoryName, LedgerContext, useLedger} from './money.tsx';
import {isShown, monthOf, monthText} from './months.ts';
import {NetWorthCard, Overview} from './Overview.tsx';
import {Rates, RateSheet, RateText} from './Rates.tsx';
import {OwnTransactions, ReceivedSheet, restoring, type Sheets, TO_CONFIRM, ToConfirm, Transactions} from './Transactions.tsx';
import {rowOf, Settings} from './Settings.tsx';
import {type Saving, SessionContext, useSaving, useSession} from './session.tsx';
import {type Place, placeFromHash, pushed, tabs} from './screens.ts';
import {useTitleCollapsed} from './title.ts';
import {useToday} from './today.ts';
import {View} from './View.tsx';
import {useSay, useSayParts} from './wording.ts';

/** What was just done. It stays until the person does something else or goes to another screen than the one it is for. */
type Message = ({text: ReactNode} | {deleted: Transaction} | {archived: Account} | {opened: Opened} | {ended: Budget; amount: number}) & {on: string};

/** The signed-in person's app or, for a super user who opened one, the view of someone else, which takes its place. */
export function Workspace({update}: {update: ReactNode}) {
  const session = useSession(), {user, people, currencies, accounts, categories, rates: {list: rates}, read, watch, refresh} = session, say = useSay();
  const [place, setPlace] = useState(() => placeFromHash(location.hash)), [message, setMessage] = useState<Message | null>(null);
  // Whom the view or the management of accounts is about. No address says so: after a reload the person is in Settings.
  const [viewing, setViewing] = useState<Person | null>(null), [managing, setManaging] = useState<Person | null>(null);
  /** The row in Settings that opened one of the two, for the way back. */
  const cameFrom = useRef<string | null>(null);
  const currency = useSaving(), language = useSaving();
  useEffect(() => {
    const follow = () => {
      const next = placeFromHash(location.hash);
      setPlace(({tab}) => placeFromHash(location.hash, tab));
      setMessage(known => known?.on === location.hash ? known : null);
      if (!next.view) setViewing(null);
      if (next.pushed !== 'manage') setManaging(null);
    };
    addEventListener('hashchange', follow);
    return () => removeEventListener('hashchange', follow);
  }, []);
  const nobody = Boolean(place.view && !viewing) || (place.pushed === 'manage' && !managing);
  useEffect(() => {if (nobody) location.replace('#settings')}, [nobody]);

  /** Takes everything of the other person away at once, says why, and looks at what is still allowed. */
  const end = (word: 'viewEnded' | 'manageEnded', person: Person) => {
    cameFrom.current = null;
    setViewing(null);
    setManaging(null);
    setMessage({text: say(word, {name: person.displayName}), on: '#settings'});
    location.replace('#settings');
    refresh();
  };
  const allowed = (person: Person | null, check: (person: Person) => boolean) => !person || people.some(item => item.userId === person.userId && check(item));
  const lost = !allowed(viewing, item => item.canView) ? 'viewEnded' : !allowed(managing, () => user.isSuper) ? 'manageEnded' : null, latestEnd = useRef(end);
  latestEnd.current = end;
  const other = viewing ?? managing;
  useEffect(() => {if (lost && other) latestEnd.current(lost, other)}, [lost, other]);

  const go = (person: Person, to: 'view' | 'manage') => {
    cameFrom.current = rowOf(to, person);
    if (to === 'view') setViewing(person); else setManaging(person);
    location.hash = `#${to}`;
  };
  const names = Object.fromEntries([user, ...people].map(person => [person.userId, person.displayName]));
  if (place.view && viewing && !lost) return <SessionContext value={null}>
    <View key={viewing.userId} person={viewing} place={place.view} ledger={{userId: viewing.userId, names, currencies, categories, rates}} read={read} watch={again => watch(record => {if (!record) again()})}
      exit={() => location.replace('#settings')} ended={() => end('viewEnded', viewing)}/>
  </SessionContext>;
  return <LedgerContext value={{userId: user.userId, names, currencies, accounts, categories, rates}}>
    <Own update={update} place={nobody ? {...place, pushed: 'settings', view: undefined} : place} managing={lost ? null : managing} go={go} ended={person => end('manageEnded', person)} cameFrom={cameFrom} message={message} setMessage={setMessage} currency={currency} language={language}/>
  </LedgerContext>;
}

type OwnProps = {
  update: ReactNode; place: Place; managing: Person | null; go: (person: Person, to: 'view' | 'manage') => void; ended: (person: Person) => void; cameFrom: RefObject<string | null>;
  message: Message | null; setMessage: (message: Message | null) => void; currency: Saving; language: Saving;
};
/** The top bar, the four tabs, the screen that is open and what stands over it. */
function Own({update, place, managing, go, ended, cameFrom, message, setMessage, currency, language}: OwnProps) {
  const {language: spoken, t} = useLanguage(), say = useSay(), sayParts = useSayParts(), {accounts, categories, outdated, read, refresh, watch} = useSession(), {savedText} = useLedger();
  const [sheet, setSheet] = useState<Sheets | null>(null), [addingCategory, setAddingCategory] = useState(false), [addingRate, setAddingRate] = useState(false);
  const {bar, title, collapsed} = useTitleCollapsed(), unsaved = [currency, language].find(({problem}) => problem);
  const heading = useRef<HTMLHeadingElement>(null), main = useRef<HTMLElement>(null), before = useRef<string | null>(null), last: LastOpen = useRef(null);
  const index = tabs.findIndex(tab => tab.id === place.tab), tab = tabs[index];
  const live = accounts.filter(account => !account.archivedAt), account = place.pushed === 'account' ? live.find(item => item.accountId === place.accountId) : undefined;
  const today = useToday(), now = monthOf(today), month = place.month !== undefined && isShown(place.month, now) ? place.month : now, category = place.pushed === 'budget' ? categories.find(item => item.categoryId === place.categoryId && item.kind === 'expense') : undefined;
  // An account that is archived, or is not one's own, has no screen. Nor has a month too far away, or a category that is not there.
  const missing = place.pushed === 'account' && !account ? '#accounts' : (place.pushed === 'budget' && !category) || (place.month !== undefined && place.month !== month) ? '#budgets' : null;
  useEffect(() => {if (missing) location.replace(missing)}, [missing]);
  const inside = missing ? null : place.pushed, screen = inside ? pushed[inside] : tab, id = inside ?? tab.id, at = account?.accountId ?? category?.categoryId ?? id;
  const shown = account?.name ?? (category && categoryName(category, spoken)) ?? (id === 'manage' && managing ? say('theirAccounts', {name: managing.displayName}) : t(...screen.label)), named = account || category ? t(...screen.label) : shown;
  // The browser keeps titles in its history, so they never have the name of an account or a category.
  useEffect(() => {document.title = `${named} · ${__APP_NAME__}`}, [named]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when another screen opens
  useEffect(() => {
    setSheet(null);
    setAddingCategory(false);
    setAddingRate(false);
    // A refused setting was read here or on the last screen. One without an answer stays until it is settled.
    currency.clear();
    language.clear();
    scrollTo(0, 0);
    main.current?.scrollTo(0, 0);
    const opener = id === 'settings' ? cameFrom.current : (id === 'transactions' || id === 'overview') && before.current === 'estimates' ? TO_CONFIRM : null, row = opener ? document.getElementById(opener) : null;
    if (id === 'settings') cameFrom.current = null;
    before.current = id;
    if (category) last.current = {categoryId: category.categoryId, month}; else if (id !== 'budgets' && id !== 'overview') last.current = null;
    if (row) row.focus();
    // A link that has gone with its screen leaves the focus nowhere.
    else if (document.activeElement === document.body) heading.current?.focus({preventScroll: true});
  }, [at]);

  const show = (next: Message | null) => setMessage(next), here = location.hash;
  const open = (next: Sheets) => {
    show(null);
    // At once, within the tap: only then does an iPhone bring up its keypad for the first field.
    flushSync(() => setSheet(next));
  };
  const add = () => open(live.length ? {sheet: 'entry', accountId: account?.accountId} : {sheet: 'account', hint: say('noAccounts')});
  const close = () => setSheet(null);
  const saved = ({originalAmount, originalCurrency, entries: [line]}: Transaction) => {
    const code = accounts.find(item => item.accountId === line.accountId)?.currency ?? '';
    show({text: originalAmount !== null && originalCurrency ? savedText(originalAmount, originalCurrency) : savedText(Math.abs(line.amount), code), on: here});
  };
  const deleted = (record: Transaction) => show({deleted: record, on: here});
  const opened = (result: Opened) => {
    if (result.saved) return show({text: savedText(result.amount, result.currency), on: here});
    show({opened: result, on: `#account/${result.accountId}`});
    location.hash = `#account/${result.accountId}`;
  };
  const reading = {ask: readMonth(read), watch};
  const adds = tabs.some(item => item.id === id) || id === 'account';
  return <div className="app" data-title-collapsed={collapsed ? '' : undefined}>
    <header className="topbar" ref={bar}>
      {inside ? <a className="round-button" href={category ? `#budgets/${month}` : `#${pushed[inside].back ?? tab.id}`} aria-label={t('Back', 'กลับ')}><Icon name="back"/></a>
        : <img className="app-icon" src="/icons/icon-192.png" alt=""/>}
      <h1 ref={heading} tabIndex={-1}>{shown}</h1>
      <div className="topbar-actions">
        {!inside && <a className="round-button" href="#settings" aria-label={t('Settings', 'การตั้งค่า')}><Icon name="settings"/></a>}
        {account && <button className="secondary-button" type="button" onClick={() => open({sheet: 'account', account})}>{say('editAccount')}</button>}
        {id === 'categories' && <button className="round-button" type="button" aria-label={t('Add Category', 'เพิ่มหมวดหมู่')} onClick={() => setAddingCategory(true)}><Icon name="add"/></button>}
        {id === 'rates' && <button className="round-button" type="button" aria-label={say('addRate')} onClick={() => flushSync(() => setAddingRate(true))}><Icon name="add"/></button>}
        {adds && <button className="primary-button add-button" type="button" aria-label={say('addTransaction')} onClick={add}><Icon name="add"/></button>}
      </div>
    </header>
    <nav aria-label={t('Main', 'หลัก')} style={{'--i': index} as CSSProperties}>
      {tabs.map(item => <a key={item.id} href={`#${item.id}`} aria-current={item.id !== tab.id ? undefined : inside ? 'true' : 'page'}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={item.icon}/></svg><span>{t(...item.label)}</span>
      </a>)}
    </nav>
    <main ref={main}>
      <div className="content">
        <p className="large-title" aria-hidden="true" ref={title}>{shown}</p>
        {update}
        <div role="status">
          {id !== 'settings' && unsaved && <div className="card notice">
            <p>{t('Settings not saved.', 'ยังไม่ได้บันทึกการตั้งค่า')}</p>
            {unsaved.problem?.unknown && <button className="secondary-button" type="button" onClick={() => void unsaved.retry().then(() => returnFocus())}>{t('Try Again', 'ลองอีกครั้ง')}</button>}
          </div>}
          {message && <MessageCard message={message} show={show}/>}
          {outdated && <div className="card notice"><p>{say('balancesOutdated')}</p><button className="secondary-button" type="button" onClick={refresh}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>}
        </div>
        {id === 'overview' && <OwnOverview today={today} open={open} last={last}/>}
        {id === 'transactions' && <Transactions open={open} add={add}/>}
        {id === 'budgets' && <Budgets month={month} now={now} reading={reading} last={last} address="#budget" choose={next => location.replace(`#budgets/${next}`)} edit={figures => open({sheet: 'budgets', figures})}/>}
        {category && <CategoryMonth key={`${category.categoryId} ${month}`} categoryId={category.categoryId} month={month} reading={reading} edit={(figures, only) => open({sheet: 'budgets', figures, only})}>
          <OwnTransactions filter={{categoryId: category.categoryId, month}} open={open} empty={<div className="card empty-state"><p>{say('noneInMonth', {month: monthText(month, spoken)})}</p></div>}/>
        </CategoryMonth>}
        {id === 'accounts' && <Accounts open={open}/>}
        {account && <AccountDetail account={account} open={open}/>}
        {id === 'settings' && <Settings currency={currency} chosen={language} go={go}/>}
        {id === 'categories' && <Categories adding={addingCategory} setAdding={setAddingCategory}/>}
        {id === 'rates' && <Rates adding={addingRate} setAdding={setAddingRate}/>}
        {id === 'estimates' && <Estimates saved={saved} deleted={deleted} clear={() => show(null)}/>}
        {id === 'manage' && managing && <Manage key={managing.userId} person={managing} ended={() => ended(managing)}/>}
        {!inside && <footer>{__APP_NAME__} · {__APP_VERSION__}</footer>}
      </div>
    </main>
    {sheet?.sheet === 'entry' && <EntrySheet transaction={sheet.transaction} accountId={sheet.accountId} close={close} saved={saved} deleted={deleted}/>}
    {sheet?.sheet === 'balance' && <BalanceSheet mode={sheet.mode} account={sheet.account} transaction={sheet.transaction} close={close} saved={saved} deleted={deleted}/>}
    {sheet?.sheet === 'account' && <AccountSheet account={sheet.account ?? null} hint={sheet.hint} close={close} archived={record => show({archived: record, on: '#accounts'})} opened={opened}/>}
    {sheet?.sheet === 'rate' && <RateSheet rate={null} currency={sheet.currency} close={close} saved={rate => show({text: sayParts('rateSaved', {rate: <RateText rate={rate}/>}), on: here})}/>}
    {sheet?.sheet === 'budgets' && <BudgetSheet figures={sheet.figures} only={sheet.only} close={close} saved={from => show({text: say('budgetsSaved', {month: monthText(from, spoken)}), on: here})} ended={(record, amount) => show({ended: record, amount, on: here})}/>}
    {sheet?.sheet === 'received' && <ReceivedSheet transaction={sheet.transaction} close={close}/>}
  </div>;
}

/** Without an account there is nothing to sum up yet, only where to start. */
type OwnOverviewProps = {today: string; open: (sheet: Sheets) => void; last: LastOpen};
function OwnOverview({today, open, last}: OwnOverviewProps) {
  const {t} = useLanguage(), say = useSay(), {accounts} = useSession();
  return accounts.length ? <Standing today={today} open={open} last={last}/> : <div className="card empty-state"><p>{say('startAccount')}</p><button className="primary-button" type="button" onClick={() => open({sheet: 'account'})}>{t('Add Account', 'เพิ่มบัญชี')}</button></div>;
}
function Standing({today, open, last}: OwnOverviewProps) {
  const {t} = useLanguage(), say = useSay(), {netWorth, read, watch, refresh} = useSession(), month = monthOf(today), state = useMonth(month, {ask: readMonth(read), watch}), {figures} = state;
  return <Overview month={month} state={state} last={last} budgets="#budgets" category="#budget" setBudgets={() => {if (figures) open({sheet: 'budgets', figures})}}
    worth={netWorth ? <NetWorthCard worth={netWorth} today={today} addRate={currency => open({sheet: 'rate', currency})}/>
      : <div className="card notice" role="alert"><p>{say('overviewFailed')}</p><button className="secondary-button" type="button" onClick={refresh}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>}><ToConfirm/></Overview>;
}

function MessageCard({message, show}: {message: Message; show: (message: Message | null) => void}) {
  const say = useSay();
  if ('text' in message) return <div className="card notice"><p>{message.text}</p></div>;
  if ('archived' in message) return <Archived key={message.archived.accountId} item={message.archived} done={() => show(null)}/>;
  if ('deleted' in message) return <Deleted key={message.deleted.transactionId} transaction={message.deleted} restored={() => show({text: say('restored'), on: message.on})}/>;
  if ('ended' in message) return <BudgetEnded key={message.ended.budgetId} budget={message.ended} amount={message.amount} restored={() => show({text: say('budgetRestored'), on: message.on})}/>;
  return <OpeningFailed key={message.opened.accountId} opened={message.opened} saved={text => show({text, on: message.on})}/>;
}
function Deleted({transaction, restored}: {transaction: Transaction; restored: () => void}) {
  const {t} = useLanguage(), say = useSay(), {nameOf} = useLedger(), saving = useSaving();
  return <div className="card notice">
    <p>{transaction.counterpartyUserId ? say('deletedBoth', {name: nameOf(transaction.counterpartyUserId)}) : say('deleted')}</p>
    {!saving.problem && <button className="secondary-button" type="button" aria-busy={saving.busy} onClick={() => void saving.save(restoring(transaction), () => leaveControl(restored))}>{t('Undo', 'เลิกทำ')}</button>}
    <Trouble saving={saving}/>
  </div>;
}
/** The account is there without its opening balance. Whether that was saved is not known when there was no answer. */
function OpeningFailed({opened, saved}: {opened: Opened; saved: (text: string) => void}) {
  const {t} = useLanguage(), say = useSay(), {savedText} = useLedger(), saving = useSaving(), {command, amount, currency} = opened;
  return <div className="card notice">
    <p>{say('openingFailed')}</p>
    {command && !saving.problem && <button className="secondary-button" type="button" aria-busy={saving.busy} onClick={() => void saving.save(command, () => leaveControl(() => saved(savedText(amount, currency))))}>{t('Try Again', 'ลองอีกครั้ง')}</button>}
    <Trouble saving={saving}/>
  </div>;
}
