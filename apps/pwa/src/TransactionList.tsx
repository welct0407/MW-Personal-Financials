import {type ReactNode, useEffect, useRef, useState} from 'react';
import type {Changed, Transaction, TransactionPage} from './api.ts';
import {Group} from './fields.tsx';
import {Icon, Tile} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {extended, type Filter, type Loaded, refreshed, shown} from './ledger.ts';
import {dayText, Spoken, useLedger} from './money.tsx';
import {localDay} from './months.ts';
import {useSay} from './wording.ts';

const PAGE = 50;
/** Hears of each saved transaction, or of null when anything may have changed. */
export type Watch = (listener: (record: Changed | null) => void) => () => void;
type Asked = {ask: (query: string) => Promise<TransactionPage>; filter: Filter; watch: Watch};

/** Transactions a page at a time. Use it in a component with a key that names the filter: another filter is another list. */
export function useTransactions({ask, filter, watch}: Asked) {
  const [loaded, setLoaded] = useState<Loaded | null>(null), [failed, setFailed] = useState<'first' | 'more' | null>(null), [busy, setBusy] = useState(false);
  // Only the answer to the latest question counts.
  const turn = useRef(0), changes = useRef(0);
  const load = async (part: 'first' | 'more', cursor?: string | null) => {
    const mine = ++turn.current, since = changes.current, query = new URLSearchParams({limit: String(PAGE), ...filter, ...(cursor && {before: cursor})});
    setBusy(true);
    try {
      const page = await ask(query.toString());
      if (mine !== turn.current) return;
      setLoaded(known => part === 'more' && known ? extended(known, page) : refreshed(known, page, since, filter));
      setFailed(null);
    } catch { if (mine === turn.current) setFailed(part); }
    if (mine === turn.current) setBusy(false);
  };
  const latest = useRef({load, watch});
  latest.current = {load, watch};
  useEffect(() => {
    void latest.current.load('first');
    const stop = latest.current.watch(record => {
      if (!record) void latest.current.load('first');
      else if ('transactionId' in record) {
        const at = ++changes.current;
        setLoaded(known => known && {...known, changed: [...known.changed, {record, at}]});
      }
    });
    return () => {turn.current++; stop()};
  }, []);
  return {items: loaded && shown(loaded, filter), more: loaded?.next ? () => void load('more', loaded.next) : null, failed, busy, retry: () => void load(failed ?? 'first', failed === 'more' ? loaded?.next : null)};
}

type ListProps = Asked & {
  /** The list stands on the screen of this account. */
  inAccount?: string;
  /** What a tap on a row does. Without it the row is for reading only. */
  open?: (transaction: Transaction) => (() => void) | null;
  /** A control at the end of a row. */
  control?: (transaction: Transaction) => ReactNode;
  empty: ReactNode;
};
/** Transactions by day, the newest first. */
export function TransactionList({inAccount, open, control, empty, ...asked}: ListProps) {
  const list = useTransactions(asked);
  return <Days {...list} empty={empty} row={item => <Item key={item.transactionId} transaction={item} inAccount={inAccount} tap={open?.(item) ?? null} control={control?.(item)}/>}/>;
}
/** The transactions under their days, and below them what is still to come. */
export function Days({items, more, failed, busy, retry, empty, row}: ReturnType<typeof useTransactions> & {empty: ReactNode; row: (transaction: Transaction) => ReactNode}) {
  const {language} = useLanguage(), say = useSay(), days = new Map<string, Transaction[]>();
  for (const item of items ?? []) days.set(item.occurredOn, [...days.get(item.occurredOn) ?? [], item]);
  const heading = (day: string) => day === localDay() ? say('today') : day === localDay(new Date(), -1) ? say('yesterday') : dayText(day, language);
  return <>
    {items && !items.length && !more && !failed && empty}
    {[...days].map(([day, inDay]) => <Group key={day} title={heading(day)} list>
      {inDay.map(row)}
    </Group>)}
    {failed && <div className="card notice" role="alert"><p>{say('loadFailed')}</p><button className="secondary-button" type="button" aria-busy={busy} onClick={() => {if (!busy) retry()}}>{language === 'th' ? 'ลองอีกครั้ง' : 'Try Again'}</button></div>}
    {!items && !failed && <p className="card connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</p>}
    {more && !failed && <button className="secondary-button show-more" type="button" aria-busy={busy} onClick={() => {if (!busy) more()}}>{busy && <span className="spinner" aria-hidden="true"/>}{say('showMore')}</button>}
  </>;
}
function Item({transaction, inAccount, tap, control}: {transaction: Transaction; inAccount?: string; tap: (() => void) | null; control: ReactNode}) {
  const row = <Row transaction={transaction} inAccount={inAccount}/>;
  return tap ? <li><button className="row money" type="button" onClick={tap}>{row}<Icon name="next"/></button></li> : <li className="row money money-plain">{row}{control}</li>;
}
export function Row({transaction, inAccount}: {transaction: Transaction; inAccount?: string}) {
  const ledger = useLedger(), say = useSay(), {icon, title, spokenTitle, details, lines: [first, second]} = ledger.describe(transaction, inAccount);
  const estimate = transaction.isEstimate ? say('estimate') : null;
  return <>
    <Tile {...icon}/>
    <span className="row-text"><span>{spokenTitle ? <Spoken text={title} spoken={spokenTitle}/> : title}</span>{details.length > 0 && <small>{details.join(' · ')}</small>}</span>
    <span className="row-value"><Spoken text={ledger.lineText(first)} spoken={ledger.lineSpoken(first)}/>
      {(second || estimate) && <small>{second && <Spoken text={ledger.lineText(second)} spoken={ledger.lineSpoken(second)}/>}{second && estimate && ' · '}{estimate}</small>}
    </span>
  </>;
}
