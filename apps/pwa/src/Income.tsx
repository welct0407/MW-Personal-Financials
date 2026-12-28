import {type CSSProperties, type ReactNode, useEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import type {Changed, IncomeMonth, Transaction, Work} from './api.ts';
import {Figure, Months} from './Budgets.tsx';
import {returnFocus} from './dialogs.tsx';
import {Trouble} from './fields.tsx';
import {useHold} from './holds.ts';
import {Icon, Tile} from './Icon.tsx';
import {asIncome, paidSum, paymentFor, ratesFor, type Sum, unpaidSum, withWork, workOf} from './income.ts';
import {useLanguage} from './language.tsx';
import {categoryName, dayText, Spoken, useLedger} from './money.tsx';
import {lastWorkDay, monthOf, monthText, workDay} from './months.ts';
import {OfflineHere, useAway} from './offline.tsx';
import {FIND_WITHIN_MS} from './rates.ts';
import {isWork} from './records.ts';
import {useSaving, useSession} from './session.tsx';
import {useSwipe} from './swipe.ts';
import {useSay} from './wording.ts';

/* Work that is still to be paid, and what came in during a month. */

/** The months this screen has: up to the one of the last day that work can be on. It opens with that of the present work day. */
export const incomeMonths = () => ({first: monthOf(workDay()), last: monthOf(lastWorkDay())});

type State = {page: IncomeMonth | null; failures: number; busy: boolean};
/** What is unpaid stays while another month loads. What was just marked is moved at once, and then all of it is loaded again. */
function useIncome(month: string) {
  const {read, watch} = useSession(), [{page, failures, busy}, setState] = useState<State>({page: null, failures: 0, busy: true}), away = useAway(failures), again = useRef(false), turn = useRef(0);
  const load = async () => {
    const mine = ++turn.current;
    setState(known => ({...known, busy: true}));
    try {
      const page = await read<IncomeMonth>(`/api/income?${new URLSearchParams({month})}`);
      if (mine === turn.current) setState({page, failures: 0, busy: false});
    } catch { if (mine === turn.current) setState(known => ({...known, failures: known.failures + 1, busy: false})); }
  };
  const latest = useRef({load, watch});
  latest.current = {load, watch};
  // Try Again goes away with the notice.
  useEffect(() => {if (!failures && again.current) {again.current = false; returnFocus()}}, [failures]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: asks again for another month
  useEffect(() => {
    void latest.current.load();
    const stop = latest.current.watch((record: Changed | null) => {
      if (record && isWork(record)) setState(known => ({...known, page: known.page && withWork(known.page, record)}));
      if (!record || isWork(record) || ('transactionId' in record && record.kind === 'income')) void latest.current.load();
    });
    return () => {turn.current++; stop()};
  }, [month]);
  return {page, failed: failures > 0, away, busy, load: () => void load(), retry: () => {again.current = true; void load()}};
}

export type OpenWork = (work: Work, /** What arrived is not known, so the form asks for it. */ pay?: boolean) => void;
type IncomeProps = {
  month: string; choose: (month: string) => void; open: OpenWork; /** For an income that was not for work. */ openIncome: (transaction: Transaction) => void;
  /** The server has said that it is paid. */ marked: (work: Work) => void;
};
export function Income({month, choose, open, openIncome, marked}: IncomeProps) {
  const {language, t} = useLanguage(), say = useSay(), {baht} = useLedger(), {send, offline, rates: {list: rates}} = useSession(), {page, failed, away, busy, load, retry} = useIncome(month), heading = useRef<HTMLHeadingElement>(null);
  /** The row whose action shows. */
  const [swiped, setSwiped] = useState<string | null>(null), {last} = incomeMonths();
  useHold(swiped !== null, 'seen');
  useEffect(() => {
    if (!swiped) return;
    const close = () => setSwiped(null), outside = ({target}: Event) => {if (!(target instanceof Element) || !target.closest('.swiped')) close()};
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', close, true);
    return () => {document.removeEventListener('pointerdown', outside, true); document.removeEventListener('scroll', close, true)};
  }, [swiped]);
  const paid = page?.month === month ? page.paid : null, due = page && unpaidSum(page.unpaid, rates ?? []), got = paid && paidSum(paid), name = monthText(month, language);
  /** The row takes the focus with it when it goes. Then it is at the heading of the block that it left or, with the last one, at the title. */
  const leave = (work: Work, inside: boolean) => {
    flushSync(() => {setSwiped(null); marked(work)});
    if (!inside || (document.activeElement && document.activeElement !== document.body)) return;
    if (heading.current) heading.current.focus({preventScroll: true}); else returnFocus();
  };
  return <>
    {page && due && page.unpaid.length > 0 && <section className="group unpaid due">
      <h2 ref={heading} tabIndex={-1}><Icon name="clock"/>{say('notPaidYet')}</h2>
      <Total sum={due} known={page.unpaid.length}/>
      <ul>{page.unpaid.map(work => <li key={work.workId}>{send ? <UnpaidRow work={work} still={offline} open={open} paid={leave} reload={load} swiped={swiped === work.workId} setSwiped={shown => setSwiped(shown ? work.workId : null)}/> : <button className="row money" type="button" onClick={() => open(work)}><UnpaidParts work={work}/></button>}</li>)}</ul>
    </section>}
    <Months month={month} now={last} ahead={0} choose={choose} announced={got ? `${say('paidIn', {month: name})}, ${baht(got.baht).spoken}` : ''}/>
    {away && <OfflineHere/>}
    {failed && !away && <div className="card notice" role="alert"><p>{say('incomeFailed')}</p><button className="secondary-button" type="button" aria-busy={busy} onClick={() => {if (!busy) retry()}}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>}
    {!paid && !failed && <p className="card connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</p>}
    {paid && got && <section className="group paid">
      <h2>{say('paidIn', {month: name})}</h2>
      {paid.length > 0 ? <>
        <Total sum={got} known={paid.length}/>
        <ul>{paid.map(transaction => {const work = workOf(transaction); return <li key={transaction.transactionId}><button className="row money" type="button" onClick={() => work ? open(work) : openIncome(transaction)}><PaidParts transaction={transaction}/></button></li>})}</ul>
      </> : <p>{say('nothingPaid', {month: name})}</p>}
    </section>}
  </>;
}
/** A sum in whole baht, and how many are not in it. Of a sum of nothing that is all there is to say. */
function Total({sum: {baht: units, unknown}, known}: {sum: Sum; known: number}) {
  const say = useSay(), {baht} = useLedger();
  return <div className="total">{unknown < known && <Figure {...baht(units)}/>}{unknown > 0 && <small>{say('withoutRate', {count: String(unknown)})}</small>}</div>;
}

/** The solid label: a clock and the words. */
export function NotPaid() {
  const say = useSay();
  return <span className="not-paid"><Icon name="clock"/>{say('notPaid')}</span>;
}
function Parts({transaction, day, children}: {transaction: Transaction; day: string; children: ReactNode}) {
  const {language} = useLanguage(), {categories, money, spoken} = useLedger(), category = categories.find(item => item.categoryId === transaction.categoryId), units = transaction.originalAmount ?? transaction.entries[0].amount, currency = transaction.originalCurrency ?? '';
  return <><Tile category={category?.icon}/>
    <span className="row-text"><span>{category && categoryName(category, language)}</span><small>{dayText(day, language)}</small></span>
    <span className="row-value"><Spoken text={money(units, currency)} spoken={spoken(units, currency)}/><small>{children}</small></span><Icon name="next"/></>;
}
const UnpaidParts = ({work}: {work: Work}) => <Parts transaction={asIncome(work)} day={work.workedOn}><NotPaid/></Parts>;
function PaidParts({transaction}: {transaction: Transaction}) {
  const {language} = useLanguage(), say = useSay(), {workedOn, occurredOn} = transaction;
  return <Parts transaction={transaction} day={workedOn ?? occurredOn}><span className="is-paid"><Icon name="check"/>{workedOn && workedOn !== occurredOn ? say('paidDay', {day: dayText(occurredOn, language)}) : say('paid')}</span></Parts>;
}

type UnpaidRowProps = {work: Work; /** Nothing can be sent. */ still: boolean; open: OpenWork; paid: (work: Work, /** The focus was in the row. */ inside: boolean) => void; /** It is not as it was here. */ reload: () => void; swiped: boolean; setSwiped: (shown: boolean) => void};
/** A tap opens it. A swipe to the left shows that it can be marked as paid, and a long one does that. */
function UnpaidRow({work, still, open, paid, reload, swiped, setSwiped}: UnpaidRowProps) {
  const say = useSay(), {find, rates: {list}} = useSession(), {accountOf} = useLedger(), saving = useSaving(), row = useRef<HTMLDivElement>(null), front = useRef<HTMLButtonElement>(null);
  // From the first swipe until the answer nothing else is begun, also while the rate is on its way.
  const working = useRef(false), [getting, setGetting] = useState(false), here = useRef(true), busy = getting || saving.busy || saving.pending !== null;
  useEffect(() => {here.current = true; return () => {here.current = false}}, []);
  const inside = () => Boolean(row.current?.contains(document.activeElement));
  const pay = async () => {
    if (working.current || saving.pending) return;
    working.current = true;
    // The action goes away, perhaps with the focus.
    if (inside()) front.current?.focus({preventScroll: true});
    setGetting(true);
    setSwiped(false);
    try {
      const own = accountOf(work.accountId), day = workDay(), codes = own ? ratesFor(work, own.currency) : [];
      // The rate of the very day, unless that takes too long. Then the ones that are here have to do.
      const found = codes.length && find ? await Promise.race([find(codes, day).catch(() => []), new Promise<[]>(done => {setTimeout(() => done([]), FIND_WITHIN_MS)})]) : [];
      if (!here.current) return;
      const amounts = own && !own.archivedAt ? paymentFor(work, own.currency, [...found, ...list ?? []], day) : null;
      if (!amounts) return open(work, true);
      await saving.save({operation: 'work.pay', data: {workId: work.workId, paidOn: day, accountId: work.accountId, ...amounts}, expectedVersion: work.version}, record => paid(record as Work, inside()));
    } finally {
      working.current = false;
      if (here.current) setGetting(false);
    }
  };
  const swipe = useSwipe({open: swiped, setOpen: setSwiped, act: still || busy ? null : () => void pay()}), shows = swipe.by > 0;
  return <div className={['swipe', shows && 'swiped', swipe.moving && 'moving', swipe.far && 'far'].filter(Boolean).join(' ')} style={{'--by': `${swipe.by}px`} as CSSProperties} ref={row}>
    {shows && <button className="pay" type="button" onClick={() => void pay()} aria-label={say('markPaid')}><Icon name="check"/><span>{say('paid')}</span></button>}
    <button className="row money" type="button" ref={front} aria-busy={busy || undefined} {...swipe.handlers} onClick={() => {
      if (swipe.wasSwipe()) return;
      if (swiped) setSwiped(false); else if (!busy) open(work);
    }}><UnpaidParts work={work}/>{busy && !saving.problem && <span className="spinner" aria-hidden="true"/>}</button>
    {saving.problem && <div className="row"><Trouble saving={saving} loadLatest={reload}/></div>}
  </div>;
}
