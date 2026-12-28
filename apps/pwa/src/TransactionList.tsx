import {type ReactNode, useEffect, useRef, useState} from 'react';
import {type Changed, isWork, type Transaction, type TransactionPage} from './api.ts';
import {Group} from './fields.tsx';
import {Icon, Tile} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {extended, type Filter, type Loaded, refreshed, shown, without} from './ledger.ts';
import {dayText, Spoken, useLedger} from './money.tsx';
import {localDay} from './months.ts';
import {OfflineHere, useAway} from './offline.tsx';
import {useSay} from './wording.ts';

const PAGE = 50;
/** Hears of each saved transaction, or of null when anything may have changed. */
export type Watch = (listener: (record: Changed | null) => void) => () => void;
type Asked = {ask: (query: string) => Promise<TransactionPage>; filter: Filter; watch: Watch};

/** Transactions a page at a time. Use it in a component with a key that names the filter: another filter is another list. */
function useTransactions({ask, filter, watch}: Asked) {
  const [loaded, setLoaded] = useState<Loaded | null>(null), [{failed, failures}, setFailed] = useState<{failed: 'first' | 'more' | null; failures: number}>({failed: null, failures: 0}), [busy, setBusy] = useState(false), away = useAway(failures);
  // Only the answer to the latest question counts.
  const turn = useRef(0), changes = useRef(0);
  const load = async (part: 'first' | 'more', cursor?: string | null) => {
    const mine = ++turn.current, since = changes.current, query = new URLSearchParams({limit: String(PAGE), ...filter, ...(cursor && {before: cursor})});
    setBusy(true);
    try {
      const page = await ask(query.toString());
      if (mine !== turn.current) return;
      setLoaded(known => part === 'more' && known ? extended(known, page) : refreshed(known, page, since, filter));
      setFailed({failed: null, failures: 0});
    } catch { if (mine === turn.current) setFailed(({failures}) => ({failed: part, failures: failures + 1})); }
    if (mine === turn.current) setBusy(false);
  };
  const latest = useRef({load, watch});
  latest.current = {load, watch};
  useEffect(() => {
    void latest.current.load('first');
    const stop = latest.current.watch(record => {
      const saved = record && isWork(record) ? record.transaction : record;
      // Work that is not paid is no transaction any more. Whether it is a deleted one now, the list says.
      if (!saved) {
        if (record && isWork(record)) setLoaded(known => known && without(known, record.workId));
        void latest.current.load('first');
      } else if ('transactionId' in saved) {
        const at = ++changes.current;
        setLoaded(known => known && {...known, changed: [...known.changed, {record: saved, at}]});
      }
    });
    return () => {turn.current++; stop()};
  }, []);
  return {items: loaded && shown(loaded, filter), more: loaded?.next ? () => void load('more', loaded.next) : null, failed, away, busy, retry: () => void load(failed ?? 'first', failed === 'more' ? loaded?.next : null)};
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
/** Transactions by day, the newest first, and below them what is still to come. */
export function TransactionList({inAccount, open, control, empty, ...asked}: ListProps) {
  const {items, more, failed, away, busy, retry} = useTransactions(asked), {language} = useLanguage(), say = useSay(), days = new Map<string, Transaction[]>();
  for (const item of items ?? []) days.set(item.occurredOn, [...days.get(item.occurredOn) ?? [], item]);
  const heading = (day: string) => day === localDay() ? say('today') : day === localDay(new Date(), -1) ? say('yesterday') : dayText(day, language);
  return <>
    {items && !items.length && !more && !failed && empty}
    {[...days].map(([day, inDay]) => <Group key={day} title={heading(day)} day list>
      {inDay.map(item => <Item key={item.transactionId} transaction={item} inAccount={inAccount} tap={open?.(item) ?? null} control={control?.(item)}/>)}
    </Group>)}
    {away && <OfflineHere/>}
    {failed && !away && <div className="card notice" role="alert"><p>{say('loadFailed')}</p><button className="secondary-button" type="button" aria-busy={busy} onClick={() => {if (!busy) retry()}}>{language === 'th' ? 'ลองอีกครั้ง' : 'Try Again'}</button></div>}
    {!items && !failed && <p className="card connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</p>}
    {more && !failed && <button className="secondary-button show-more" type="button" aria-busy={busy} onClick={() => {if (!busy) more()}}>{busy && <span className="spinner" aria-hidden="true"/>}{say('showMore')}</button>}
  </>;
}
function Item({transaction, inAccount, tap, control}: {transaction: Transaction; inAccount?: string; tap: (() => void) | null; control: ReactNode}) {
  const row = <Row transaction={transaction} inAccount={inAccount}/>;
  return tap ? <li><button className="row money" type="button" onClick={tap}>{row}<Icon name="next"/></button></li> : <li className="row money money-plain">{row}{control}</li>;
}
/** `first` starts the small line. `state` stands where the second amount does. The sign says what the colour does, which only money that has moved has: not what was deleted, or is unpaid. */
export function Row({transaction, inAccount, first: start, state, unpaid = false}: {transaction: Transaction; inAccount?: string; first?: string; state?: ReactNode; unpaid?: boolean}) {
  const ledger = useLedger(), say = useSay(), {icon, title, spokenTitle, details: about, lines: [first, second], flow} = ledger.describe(transaction, inAccount);
  // In the list of deleted ones this is the only place that can say who else did it.
  const deletedBy = transaction.voidedAt && transaction.changedBy ? [say('deletedBy', {name: ledger.nameOf(transaction.changedBy)})] : [];
  const details = [...start ? [start] : [], ...about, ...deletedBy];
  return <>
    <Tile {...icon}/>
    <span className="row-text"><span>{spokenTitle ? <Spoken text={title} spoken={spokenTitle}/> : title}</span>{details.length > 0 && <small>{details.join(' · ')}</small>}</span>
    <span className="row-value"><span className={flow && !unpaid && !transaction.voidedAt ? `money-${flow}` : undefined}><Spoken text={ledger.lineText(first)} spoken={ledger.lineSpoken(first)}/></span>
      {state ? <small>{state}</small> : second && <small><Spoken text={ledger.lineText(second)} spoken={ledger.lineSpoken(second)}/></small>}
    </span>
  </>;
}
