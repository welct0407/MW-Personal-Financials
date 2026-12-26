import {useEffect, useRef, useState} from 'react';
import {type Account, type Person, Problem, type TransactionPage} from './api.ts';
import {AccountLinks, Balance, BalanceCard} from './AccountList.tsx';
import {Group, Segments, SelectField, SwitchRow} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {type Ledger, LedgerContext} from './money.tsx';
import type {ViewPlace} from './screens.ts';
import {TransactionList} from './TransactionList.tsx';
import {useTitleCollapsed} from './title.ts';
import {useSay} from './wording.ts';

type ViewProps = {
  person: Person; place: ViewPlace; ledger: Omit<Ledger, 'accounts'>;
  read: <T>(path: string) => Promise<T>;
  /** Calls the listener when it is time to look again, until the returned function is called. */
  watch: (again: () => void) => () => void;
  exit: () => void;
  /** The person can no longer be viewed. */
  ended: () => void;
};
type Viewed<T> = T & {viewing?: {userId: string}};
/**
 * What another person sees of their money, for reading only. It has its own data, which goes with this component, and it
 * stands outside the session: nothing in here can save.
 */
export function View({person, place, ledger, read, watch, exit, ended}: ViewProps) {
  const {t} = useLanguage(), say = useSay(), {bar, title, collapsed} = useTitleCollapsed(), name = {name: person.displayName};
  const [accounts, setAccounts] = useState<Account[] | null>(null), [failed, setFailed] = useState(false), [showArchived, setShowArchived] = useState(false), [only, setOnly] = useState('');
  const heading = useRef<HTMLHeadingElement>(null), main = useRef<HTMLElement>(null), turn = useRef(0), open = useRef(true);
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
      const answer = await ask<{accounts: Account[]}>('/api/accounts');
      if (mine === turn.current) {setAccounts(answer.accounts); setFailed(false)}
    } catch { if (mine === turn.current) setFailed(true); }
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
  const missing = place.screen === 'account' && accounts !== null && !account, screen = account ? 'account' : place.screen === 'transactions' ? 'transactions' : 'accounts';
  useEffect(() => {if (missing) location.replace('#view')}, [missing]);
  const task = say('viewing', name);
  useEffect(() => {document.title = `${task} · ${__APP_NAME__}`}, [task]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when another screen opens
  useEffect(() => {
    scrollTo(0, 0);
    main.current?.scrollTo(0, 0);
    heading.current?.focus({preventScroll: true});
  }, [screen, account?.accountId]);
  const live = accounts?.filter(item => !item.archivedAt) ?? [], old = accounts?.filter(item => item.archivedAt) ?? [];
  const label = account?.name ?? person.displayName, list = {ask: (query: string) => ask<TransactionPage>('/api/transactions', query), watch: (listener: (record: null) => void) => watch(() => listener(null))};
  const none = (filtered: boolean) => <div className="card empty-state"><p>{filtered ? say('noneHere') : say('viewNoTransactions', name)}</p></div>;
  return <LedgerContext value={{...ledger, accounts: accounts ?? []}}>
    <div className="app viewing" data-title-collapsed={collapsed ? '' : undefined}>
      <header className="topbar" ref={bar}>
        {account && <a className="round-button" href="#view" aria-label={t('Back', 'กลับ')}><Icon name="back"/></a>}
        <h1 ref={heading} tabIndex={-1}>{label}<span className="visually-hidden">, {say('viewingSpoken', name)}</span></h1>
        <div className="topbar-actions"/>
      </header>
      <aside className="viewer" aria-label={say('viewingSpoken', name)}><Icon name="view"/><p>{task}<small>{say('readOnly')}</small></p><button type="button" aria-label={say('exitSpoken', name)} onClick={exit}>{say('exit')}</button></aside>
      <main ref={main}>
        <div className="content">
          <p className="large-title" aria-hidden="true" ref={title}>{label}</p>
          {!account && <Segments<'accounts' | 'transactions'> className="segments-kind" label={say('viewSwitch')} value={screen === 'transactions' ? 'transactions' : 'accounts'} options={[['accounts', say('accounts')], ['transactions', say('transactions')]]} change={next => {location.hash = next === 'accounts' ? '#view' : '#view/transactions'}}/>}
          {failed && <div className="card notice" role="alert"><p>{say('viewFailed', name)}</p><button className="secondary-button" type="button" onClick={() => void load()}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>}
          {!accounts && !failed && <p className="card connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</p>}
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
