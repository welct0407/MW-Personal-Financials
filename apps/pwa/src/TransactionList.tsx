import {type ReactNode, useContext, useEffect, useRef, useState} from 'react';
import type {Search} from './acting.ts';
import {type Changed, type Transaction, type TransactionPage, worksOf} from './api.ts';
import {Said} from './Choosing.tsx';
import {Group, Still} from './fields.tsx';
import {Icon, Tile} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {extended, type Filter, dayTotal, inDays, type Loaded, refreshed, shown, without} from './ledger.ts';
import {dayText, Money, Spoken, useLedger} from './money.tsx';
import {localDay} from './months.ts';
import {OfflineContext, OfflineHere, useAway, useNotYet} from './offline.tsx';
import {useSay} from './wording.ts';

const PAGE = 50;
/** Hears of each saved transaction, or of null when anything may have changed. */
export type Watch = (listener: (record: Changed | null) => void) => () => void;
type Page = {limit: string; before?: string};
/** `search` is apart from the filter, which goes in an address. */
type Asked = {ask: (filter: Filter, page: Page, search: Search | null) => Promise<TransactionPage>; filter: Filter; search?: Search | null; watch: Watch;
  /** Nothing is asked for yet. Until there is an answer `first` stands there, for reading only. */ wait: boolean; first?: Transaction[] | null};
/** How long the typing rests before the API is asked. */
const ASK_AFTER_MS = 300;
const keyOf = (search: Search | null) => search ? `${search.search}\n${search.amount ?? ''}` : '';

/**
 * Transactions a page at a time. Use it in a component with a key that names the filter: another filter is another list. Another
 * search is not: what was found last stays until there is an answer.
 */
function useTransactions({ask, filter, search = null, watch, wait, first = null}: Asked) {
  const [{loaded, of, copied}, setList] = useState<{loaded: Loaded | null; /** The search that it answers. */ of: string; /** It was not loaded, but is what was there the last time. */ copied?: boolean}>({loaded: first && {rows: first, next: null, changed: []}, of: '', copied: first !== null}), [{failed, failures}, setFailed] = useState<{failed: 'first' | 'more' | null; failures: number}>({failed: null, failures: 0}), [busy, setBusy] = useState(false), failedAway = useAway(failures), away = useNotYet(wait && !loaded) || failedAway;
  const key = keyOf(search), /** The search that was asked for last. Null while the typing has not come to a rest. */ asked = useRef<string | null>(key);
  // Only the answer to the latest question counts.
  const turn = useRef(0), changes = useRef(0);
  const load = async (part: 'first' | 'more', cursor?: string | null) => {
    const mine = ++turn.current, since = changes.current, get = (before?: string | null) => ask(filter, {limit: String(PAGE), ...(before && {before})}, search);
    setBusy(true);
    try {
      let page = await get(cursor);
      // Whether a changed record is still found only the API knows, so all that was there is asked for again.
      for (const all = key && of === key && part === 'first' ? loaded?.rows.length ?? 0 : 0; mine === turn.current && page.nextCursor && page.transactions.length < all;) {
        const next = await get(page.nextCursor);
        page = {transactions: [...page.transactions, ...next.transactions], nextCursor: next.nextCursor};
      }
      if (mine !== turn.current) return;
      setList(known => {
        const list = known.loaded;
        if (part === 'more' && list) return {loaded: extended(list, page), of: key};
        // Only of the same list, and of one without a search, is there anything to keep. Where the copy goes on after its end is not known.
        return {loaded: refreshed(!list || (known.of === key && !key && !known.copied) ? list : {rows: [], next: null, changed: list.changed.filter(({at}) => at > since)}, page, since, filter), of: key};
      });
      setFailed({failed: null, failures: 0});
    } catch {
      if (mine === turn.current) {
        setFailed(({failures}) => ({failed: part, failures: failures + 1}));
        // What another search found says nothing about this one.
        setList(known => known.of === key ? known : {loaded: null, of: key});
      }
    }
    if (mine === turn.current) setBusy(false);
  };
  const latest = useRef({load, watch});
  latest.current = {load, watch};
  useEffect(() => {
    if (wait) return;
    void latest.current.load('first');
    const stop = latest.current.watch(record => {
      const works = record ? worksOf(record) : [], saved = works.length ? works.flatMap(({transaction}) => transaction ?? []) : record && 'transactionId' in record ? [record] : [], gone = works.filter(({transaction}) => !transaction);
      // It is asked for in a moment anyway.
      const again = () => {if (asked.current !== null) void latest.current.load('first')};
      // Work that is not paid is no transaction any more. Whether it is a deleted one now, the list says.
      if (gone.length) setList(({loaded, ...rest}) => ({loaded: loaded && gone.reduce((list, {workId}) => without(list, workId), loaded), ...rest}));
      if (saved.length) {
        const at = ++changes.current;
        setList(({loaded, ...rest}) => ({loaded: loaded && {...loaded, changed: [...loaded.changed, ...saved.map(record => ({record, at}))]}, ...rest}));
      }
      // What was bought or sold changes the profit of later sales, which only the API works out.
      if (!record || gone.length || (saved.length && asked.current) || saved.some(({kind, goldPrice, bahtAmount}) => goldPrice || (kind === 'opening' && bahtAmount !== null))) again();
    });
    return () => {turn.current++; stop()};
  }, [wait]);
  useEffect(() => {
    if (asked.current === key) return;
    // From now on an answer to what stood here before comes too late.
    turn.current++;
    asked.current = null;
    const timer = setTimeout(() => {asked.current = key; void latest.current.load('first')}, key ? ASK_AFTER_MS : 0);
    return () => clearTimeout(timer);
  }, [key]);
  const waiting = loaded !== null && of !== key, ready = !busy && !waiting;
  return {
    still: copied === true, items: loaded && shown(of ? {...loaded, changed: []} : loaded, filter), searched: of !== '', stale: waiting, waiting: waiting || (busy && key !== ''), more: loaded?.next ? () => {if (ready) void load('more', loaded.next)} : null, failed, away, busy, retry: () => {if (ready) void load(failed ?? 'first', failed === 'more' ? loaded?.next : null)},
  };
}

type ListProps = Asked & {
  /** The list stands on the screen of this account. */
  inAccount?: string;
  /** The list is that of one category, which is the title of the screen. */
  inCategory?: boolean;
  /** Each day says what it comes to. */
  totals?: boolean;
  /** What a tap on a row does. Without it the row is for reading only. */
  open?: (transaction: Transaction) => (() => void) | null;
  /** The same while the rows are those of the copy. */
  soon?: () => void;
  /** A control at the end of a row. */
  control?: (transaction: Transaction) => ReactNode;
  empty: ReactNode;
};
/** What moved on one day, under its name. */
export function Day({day, total = null, under, children}: {day: string; /** What it comes to in baht. */ total?: number | null; /** The list has a title of its own above. */ under?: boolean; children: ReactNode}) {
  const {language} = useLanguage(), say = useSay();
  return <Group title={day === localDay() ? say('today') : day === localDay(new Date(), -1) ? say('yesterday') : dayText(day, language)} day total={total !== null && <Money units={total} income/>} under={under} list>{children}</Group>;
}
/** Transactions by day, the newest first, and below them what is still to come. */
export function TransactionList({inAccount, inCategory, totals, open, soon, control, empty, ...asked}: ListProps) {
  const {still, items, searched, stale, waiting, more, failed, away, busy, retry} = useTransactions(asked), {language} = useLanguage(), say = useSay();
  /** More of its last day can be further down. */
  const days = inDays(items ?? []), cut = more !== null || (still && (items?.length ?? 0) >= PAGE);
  return <>
    <div className={stale ? 'stale' : undefined} aria-busy={waiting || undefined}>
    {items && !items.length && !more && !failed && (searched ? <div className="card empty-state"><h2>{say('noResults')}</h2></div> : empty)}
    {days.map(([day, inDay], at) => <Day key={day} day={day} total={totals && !(cut && at === days.length - 1) ? dayTotal(inDay) : null}>
      {inDay.map(item => <Item key={item.transactionId} transaction={item} inAccount={inAccount} inCategory={inCategory} tap={open?.(item) ?? null} still={still} soon={soon} control={control?.(item)}/>)}
    </Day>)}
    </div>
    {away && <OfflineHere/>}
    {failed && !away && <div className="card notice" role="alert"><p>{say('loadFailed')}</p><button className="secondary-button" type="button" aria-busy={busy} onClick={retry}>{language === 'th' ? 'ลองอีกครั้ง' : 'Try Again'}</button></div>}
    {!items && !failed && !away && <p className="card connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</p>}
    {more && !failed && <button className={stale ? 'secondary-button show-more stale' : 'secondary-button show-more'} type="button" aria-busy={busy} onClick={more}>{busy && <span className="spinner" aria-hidden="true"/>}{say('showMore')}</button>}
    {asked.search !== undefined && <Said>{!searched || !items || waiting || failed ? '' : more ? say('foundMore', {count: String(items.length)}) : items.length === 1 ? say('foundOne') : items.length ? say('found', {count: String(items.length)}) : say('noResults')}</Said>}
  </>;
}
function Item({transaction, inAccount, inCategory, tap, still, soon, control}: {transaction: Transaction; inAccount?: string; inCategory?: boolean; tap: (() => void) | null; /** It cannot be opened yet. */ still: boolean; soon?: () => void; control: ReactNode}) {
  const offline = useContext(OfflineContext);
  const row = <Row transaction={transaction} inAccount={inAccount} inCategory={inCategory}/>;
  if (still && (!tap || offline)) return <li>{tap ? <Still money>{row}</Still> : <div className="row money money-plain">{row}</div>}</li>;
  // The same button before and after, so the focus stays on it.
  return tap ? <li><button className={still ? 'row money still' : 'row money'} type="button" onClick={still ? soon : tap}>{row}<Icon name="next"/></button></li> : <li className="row money money-plain">{row}{control}</li>;
}
/** `first` starts the small line. `state` stands where the second amount does. The sign says what the colour does, which only money that has moved has: not what was deleted, or is unpaid. */
export function Row({transaction, inAccount, inCategory, first: start, state, unpaid = false}: {transaction: Transaction; inAccount?: string; inCategory?: boolean; first?: string; state?: ReactNode; unpaid?: boolean}) {
  const ledger = useLedger(), say = useSay(), {icon, title, spokenTitle, details: about, spokenDetails, lines: [first, second], flow, spokenLine, word} = ledger.describe(transaction, inAccount, inCategory);
  // In the list of deleted ones this is the only place that can say who else did it.
  const deletedBy = transaction.voidedAt && transaction.changedBy ? [say('deletedBy', {name: ledger.nameOf(transaction.changedBy)})] : [];
  const details = [...start ? [start] : [], ...about, ...deletedBy];
  return <>
    <Tile {...icon}/>
    <span className="row-text"><span>{spokenTitle ? <Spoken text={title} spoken={spokenTitle}/> : title}</span>{details.length > 0 && <small>{spokenDetails && details.length === 1 ? <Spoken text={details[0]} spoken={spokenDetails}/> : details.join(' · ')}</small>}</span>
    <span className="row-value">{first && <span className={flow && !unpaid && !transaction.voidedAt ? `money-${flow}` : undefined}><Spoken text={ledger.lineText(first)} spoken={spokenLine ?? ledger.lineSpoken(first)}/></span>}
      {state ? <small>{state}</small> : word ? <small aria-hidden="true">{word}</small> : second && <small><Spoken text={ledger.lineText(second)} spoken={ledger.lineSpoken(second)}/></small>}
    </span>
  </>;
}
