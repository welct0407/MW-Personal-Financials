import {type ReactNode, useEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {type Change, Problem, type Transaction, type TransactionPage} from './api.ts';
import {EntrySheet} from './EntrySheet.tsx';
import {Group, SelectField, Trouble} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {backTo, confirming, type Kept, withKept} from './ledger.ts';
import {useLedger} from './money.tsx';
import {problemText, useFor, useSaving, useSession} from './session.tsx';
import {DetailsSheet} from './Transactions.tsx';
import {Days, Row, useTransactions} from './TransactionList.tsx';
import {useSay} from './wording.ts';

type Told = {saved: (record: Transaction) => void; deleted: (record: Transaction) => void; /** Takes away what was said about the last change. */ clear: () => void};
/** The person's own estimates, to go through with a statement at hand. Where nothing can be changed they are only listed. */
export function Estimates(told: Told) {
  const {send} = useSession(), say = useSay(), {language} = useLanguage(), {accountOf} = useLedger(), [accountId, setAccountId] = useState(''), [found, setFound] = useState<string[]>([]);
  const accounts = found.map(accountOf).filter(account => account !== undefined).sort((a, b) => a.name.localeCompare(b.name, language));
  return <>
    {send && <p className="note note-above">{say('estimatesNote')}</p>}
    {accounts.length > 1 && <Group><SelectField label={say('account')} value={accountId} options={[['', say('allAccounts')], ...accounts.map(account => [account.accountId, account.name] as const)]} change={id => {told.clear(); setAccountId(id)}}/></Group>}
    <EstimateList key={accountId} accountId={accountId} find={ids => setFound(known => [...new Set([...known, ...ids])])} {...told}/>
  </>;
}
function EstimateList({accountId, find, saved, deleted, clear}: Told & {accountId: string; find: (accounts: string[]) => void}) {
  const {read, watch, send, estimateCount} = useSession(), say = useSay(), about = useFor();
  const list = useTransactions({ask: query => read<TransactionPage>(`/api/transactions?${query}`), watch, filter: {show: 'estimates', ...(accountId && {accountId})}});
  const [kept, setKept] = useState<ReadonlyMap<string, Kept>>(new Map()), [editing, setEditing] = useState<Transaction | null>(null);
  const items = list.items && withKept(list.items, kept), left = items?.filter(({record}) => record.isEstimate && !record.voidedAt).length ?? 0;
  /** From now on this one stays where it is. */
  const keep = (id: string, part: Partial<Kept>) => setKept(known => {const item = known.get(id) ?? items?.find(each => each.place.transactionId === id); return item ? new Map(known).set(id, {...item, ...part}) : known});
  // A later version of one that stays: it was changed here, which `keep` then says, or elsewhere.
  const hear = useRef(watch);
  hear.current = watch;
  useEffect(() => hear.current(record => {
    if (record && 'transactionId' in record) setKept(known => {const item = known.get(record.transactionId); return item && record.version > item.record.version ? new Map(known).set(record.transactionId, {...item, record, undo: null}) : known});
  }), []);
  const used = accountId ? '' : [...new Set(list.items?.flatMap(item => item.entries.map(entry => entry.accountId)))].join(' '), latestFind = useRef(find);
  latestFind.current = find;
  useEffect(() => {if (used) latestFind.current(used.split(' '))}, [used]);

  const edit = (record: Transaction) => {clear(); keep(record.transactionId, {}); flushSync(() => setEditing(record))};
  const corrected = (after: Transaction) => {
    const id = after.transactionId, before = editing?.isEstimate ? editing : kept.get(id)?.estimate ?? null;
    if (after.isEstimate) {keep(id, {record: after}); return saved(after);}
    keep(id, {record: after, estimate: before, undo: before && backTo(before, after.version)});
  };
  return <>
    <p className="note note-above" role="status">{[...kept.values()].some(({record, undo}) => undo && !record.isEstimate) ? about(left ? say('confirmedLeft', {count: String(list.more && !accountId ? Math.max(left, estimateCount) : left)}) : say('allConfirmed'))
      // Keeps the place of the line, so that the list does not move with the first one.
      : items?.length ? <span aria-hidden="true">{'\u00a0'}</span> : null}</p>
    <Days {...list} items={items?.map(({place}) => place) ?? null} empty={<div className="card empty-state"><h2>{say('noEstimates')}</h2><p>{say('noEstimatesNote')}</p></div>}
      row={({transactionId}) => {const item = items?.find(each => each.place.transactionId === transactionId); return item && <Estimate key={transactionId} item={item} keep={part => keep(transactionId, part)} clear={clear} open={() => edit(item.record)}/>}}/>
    {editing && !send && <DetailsSheet transaction={editing} close={() => setEditing(null)}/>}
    {editing && send && <EntrySheet transaction={editing} correcting={editing.isEstimate} close={() => setEditing(null)} saved={corrected}
      deleted={record => {setKept(known => {const next = new Map(known); next.delete(record.transactionId); return next}); deleted(record)}}/>}
  </>;
}

/** The row opens the entry. The button beside it says that the amount is right, and then takes that back. */
function Estimate({item: {record, undo}, keep, clear, open}: {item: Kept; keep: (part: Partial<Kept>) => void; clear: () => void; open: () => void}) {
  const {t} = useLanguage(), say = useSay(), {send} = useSession(), {describe, spoken} = useLedger(), saving = useSaving(), [undoing, setUndoing] = useState(false);
  const {title, spokenTitle, lines} = describe(record), charged = lines[lines.length - 1], gone = record.voidedAt !== null, confirmed = !record.isEstimate, change: Change | null = confirmed ? undo : confirming(record);
  const press = () => {
    if (!change || saving.pending) return;
    clear();
    setUndoing(confirmed);
    keep({});
    void saving.save(change, after => {const saved = after as Transaction; keep(confirmed ? {record: saved, undo: null} : {record: saved, estimate: record, undo: confirming(saved, false)})});
  };
  const row = <Row transaction={record}/>;
  let below: ReactNode = send && <>
    {confirmed && !undoing && <p>{say('confirmed')}</p>}
    {/* Confirmed on another device: that is what was wanted here, too. */}
    {(!confirmed || undoing) && <Trouble saving={saving}/>}
    {change && !saving.problem?.unknown && <button className="secondary-button" type="button" aria-busy={saving.busy} onClick={press}
      aria-label={confirmed ? say('undoSpoken', {title: spokenTitle ?? title}) : say('confirmSpoken', {title: spokenTitle ?? title, amount: spoken(charged.units, charged.currency)})}>{confirmed ? t('Undo', 'เลิกทำ') : say('confirm')}</button>}
  </>;
  if (gone) below = <div className="trouble" role="alert"><p>{problemText(new Problem(409, 'voided'), t)}</p></div>;
  return <li className="estimate">{gone ? <div className="row money money-plain">{row}</div> : <button className="row money" type="button" onClick={open}>{row}<Icon name="next"/></button>}{below}</li>;
}
