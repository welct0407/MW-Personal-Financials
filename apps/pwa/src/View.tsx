import {type ReactNode, useEffect, useRef, useState} from 'react';
import {type Account, type BudgetMonth, type NetWorth, type Person, Problem, type TransactionPage} from './api.ts';
import {AccountLinks, Balance, BalanceCard} from './AccountList.tsx';
import {Budgets, CategoryMonth, type LastOpen, type Reading, useMonth} from './Budgets.tsx';
import {Group, Segments, SelectField, SwitchRow} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {categoryName, type Ledger, LedgerContext} from './money.tsx';
import {FiguresFrom, OfflineHere, OfflinePill, useAway} from './offline.tsx';
import {isShown, monthOf, monthText} from './months.ts';
import {NetWorthCard, Overview} from './Overview.tsx';
import {tabs, type ViewPlace} from './screens.ts';
import {TransactionList} from './TransactionList.tsx';
import {useTitleCollapsed} from './title.ts';
import {useToday} from './today.ts';
import {useSay} from './wording.ts';

type ViewProps = {
  person: Person; place: ViewPlace; ledger: Omit<Ledger, 'accounts'>;
  read: <T>(path: string) => Promise<T>;
  /** Calls the listener when it is time to look again, until the returned function is called. */
  watch: (again: () => void) => () => void;
  /** When the app was last loaded, which is about when this was. */
  loadedAt: Date | null;
  exit: () => void;
  /** The person can no longer be viewed. */
  ended: () => void;
};
type Viewed<T> = T & {viewing?: {userId: string}};
/**
 * What another person sees of their money, for reading only. It has its own data, which goes with this component, and it
 * stands outside the session: nothing in here can save.
 */
export function View({person, place, ledger, read, watch, loadedAt, exit, ended}: ViewProps) {
  const {language, t} = useLanguage(), say = useSay(), {bar, title, collapsed} = useTitleCollapsed(), name = {name: person.displayName};
  const [accounts, setAccounts] = useState<Account[] | null>(null), [worth, setWorth] = useState<NetWorth | null>(null), [failures, setFailures] = useState(0), [showArchived, setShowArchived] = useState(false), [only, setOnly] = useState('');
  const failed = failures > 0, away = useAway(failures);
  const heading = useRef<HTMLHeadingElement>(null), main = useRef<HTMLElement>(null), turn = useRef(0), open = useRef(true), last: LastOpen = useRef(null);
  /** An answer about anyone else, or without a name on it, is no answer. */
  const ask = async <T,>(path: string, query = ''): Promise<T> => {
    try {
      const answer = await read<Viewed<T>>(`${path}?${new URLSearchParams([['as', person.userId], ...new URLSearchParams(query)])}`);
      if (answer.viewing?.userId !== person.userId) throw new Problem(0, 'no_answer');
      return answer;
    } catch (error) {
      if (open.current && error instanceof Problem && error.status === 404) ended();
      throw error;
    }
  };
  const load = async () => {
    const mine = ++turn.current;
    try {
      const answer = await ask<{accounts: Account[]; netWorth: NetWorth}>('/api/accounts');
      if (mine === turn.current) {setAccounts(answer.accounts); setWorth(answer.netWorth); setFailures(0)}
    } catch { if (mine === turn.current) setFailures(known => known + 1); }
  };
  const latest = useRef({load, watch});
  latest.current = {load, watch};
  useEffect(() => {
    open.current = true;
    void latest.current.load();
    const stop = latest.current.watch(() => void latest.current.load());
    return () => {open.current = false; turn.current++; stop()};
  }, []);
  const account = place.screen === 'account' ? accounts?.find(item => item.accountId === place.accountId && !item.archivedAt) : undefined;
  const today = useToday(), now = monthOf(today), month = place.month !== undefined && isShown(place.month, now) ? place.month : now, category = place.screen === 'budget' ? ledger.categories.find(item => item.categoryId === place.categoryId && item.kind === 'expense') : undefined;
  const missing = place.screen === 'account' && accounts !== null && !account ? '#view/accounts' : (place.screen === 'budget' && !category) || (place.month !== undefined && place.month !== month) ? '#view/budgets' : null;
  const screen = place.screen === 'account' && !account ? 'accounts' : place.screen === 'budget' && !category ? 'budgets' : place.screen;
  useEffect(() => {if (missing) location.replace(missing)}, [missing]);
  const task = say('viewing', name);
  useEffect(() => {document.title = `${task} · ${__APP_NAME__}`}, [task]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when another screen opens
  useEffect(() => {
    scrollTo(0, 0);
    main.current?.scrollTo(0, 0);
    heading.current?.focus({preventScroll: true});
    if (category) last.current = {categoryId: category.categoryId, month}; else if (screen !== 'budgets' && screen !== 'overview') last.current = null;
  }, [screen, account?.accountId, category?.categoryId]);
  const live = accounts?.filter(item => !item.archivedAt) ?? [], old = accounts?.filter(item => item.archivedAt) ?? [];
  const [, , budgets] = tabs, label = account?.name ?? (category ? categoryName(category, language) : screen === 'budgets' ? t(...budgets.label) : person.displayName), list = {ask: (query: string) => ask<TransactionPage>('/api/transactions', query), watch: (listener: (record: null) => void) => watch(() => listener(null))};
  const none = (filtered: boolean) => <div className="card empty-state"><p>{filtered ? say('noneHere') : say('viewNoTransactions', name)}</p></div>;
  const back = account ? '#view/accounts' : category ? `#view/budgets/${month}` : screen === 'budgets' ? '#view' : null, reading = {ask: (wanted: string) => ask<BudgetMonth>('/api/budget', `month=${wanted}`), watch: list.watch};
  return <LedgerContext value={{...ledger, accounts: accounts ?? []}}>
    <div className="app viewing" data-title-collapsed={collapsed ? '' : undefined}>
      <header className="topbar" ref={bar}>
        {back && <a className="round-button" href={back} aria-label={t('Back', 'กลับ')}><Icon name="back"/></a>}
        <h1 ref={heading} tabIndex={-1}>{label}<span className="visually-hidden">, {say('viewingSpoken', name)}</span></h1>
        <div className="topbar-actions"><OfflinePill/></div>
      </header>
      <aside className="viewer" aria-label={say('viewingSpoken', name)}><Icon name="view"/><p>{task}<small>{say('readOnly')}</small></p><button type="button" aria-label={say('exitSpoken', name)} onClick={exit}>{say('exit')}</button></aside>
      <main ref={main}>
        <div className="content">
          <p className="large-title" aria-hidden="true" ref={title}>{label}</p>
          {!back && <Segments className="segments-kind" label={say('viewSwitch')} value={screen} options={[['overview', say('overviewTab')], ['accounts', say('accounts')], ['transactions', say('transactions')]]} change={next => {location.hash = next === 'overview' ? '#view' : `#view/${next}`}}/>}
          {accounts && screen !== 'transactions' && screen !== 'budgets' && !category && <FiguresFrom at={loadedAt}/>}
          {away && !accounts && <OfflineHere/>}
          {failed && !away && <div className="card notice" role="alert"><p>{say('viewFailed', name)}</p><button className="secondary-button" type="button" onClick={() => void load()}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>}
          {!accounts && !failed && screen !== 'budgets' && !category && <p className="card connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</p>}
          {screen === 'overview' && <ViewOverview month={now} reading={reading} last={last} worth={accounts && worth && (accounts.length ? <NetWorthCard worth={worth} today={today}/> : <div className="card empty-state"><p>{say('viewNoAccounts', name)}</p></div>)}/>}
          {screen === 'budgets' && <Budgets month={month} now={now} reading={reading} last={last} address="#view/budget" choose={next => location.replace(`#view/budgets/${next}`)} none={say('viewNoBudgets', name)} about={<FiguresFrom at={loadedAt}/>}/>}
          {category && <CategoryMonth key={`${category.categoryId} ${month}`} categoryId={category.categoryId} month={month} reading={reading}>
            <TransactionList {...list} filter={{categoryId: category.categoryId, month}} empty={<div className="card empty-state"><p>{say('noneInMonth', {month: monthText(month, language)})}</p></div>}/>
          </CategoryMonth>}
          {accounts && screen === 'accounts' && <>
            {!live.length && <div className="card empty-state"><p>{say('viewNoAccounts', name)}</p></div>}
            <AccountLinks accounts={live} address="#view/account"/>
            {old.length > 0 && <Group><SwitchRow label={t('Show Archived', 'แสดงบัญชีที่เก็บถาวร')} on={showArchived} change={setShowArchived}/></Group>}
            {showArchived && old.length > 0 && <Group title={t('Archived', 'เก็บถาวร')} list>{old.map(item => <li className="row money money-plain" key={item.accountId}><span className="row-text">{item.name}</span><Balance account={item}/></li>)}</Group>}
          </>}
          {account && <><BalanceCard account={account}/><TransactionList key={account.accountId} {...list} filter={{accountId: account.accountId}} inAccount={account.accountId} empty={none(false)}/></>}
          {accounts && screen === 'transactions' && <>
            <Group><SelectField label={say('show')} value={only} change={setOnly} options={[['', say('allAccounts')], ...accounts.map(item => [item.accountId, item.name] as const)]}/></Group>
            <TransactionList key={only} {...list} filter={only ? {accountId: only} : {}} empty={none(Boolean(only))}/>
          </>}
        </div>
      </main>
    </div>
  </LedgerContext>;
}
function ViewOverview({month, reading, last, worth}: {month: string; reading: Reading; last: LastOpen; worth: ReactNode}) {
  return <Overview worth={worth} month={month} state={useMonth(month, reading)} last={last} budgets="#view/budgets" category="#view/budget"/>;
}
