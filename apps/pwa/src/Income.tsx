import {type CSSProperties, type ReactNode, useEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import type {Changed, IncomeMonth, Transaction, Work} from './api.ts';
import {returnFocus} from './dialogs.tsx';
import {Trouble} from './fields.tsx';
import {useHold} from './holds.ts';
import {Icon, Tile} from './Icon.tsx';
import {allTicks, asIncome, dayOf, paidSum, paymentFor, ratesFor, type Sum, unpaidSum, withWork, workOf} from './income.ts';
import {useLanguage} from './language.tsx';
import {dayTotal, inDays} from './ledger.ts';
import {Figure, Months} from './Month.tsx';
import {categoryName, dayText, Spoken, useLedger} from './money.tsx';
import {lastWorkDay, monthOf, monthText, workDay} from './months.ts';
import {OfflineHere, useAway, useNotYet} from './offline.tsx';
import {isAlone, PaySheet, Subtotal, Tick, TickAll, uncover, useTicks} from './PayTogether.tsx';
import {FIND_WITHIN_MS} from './rates.ts';
import {worksOf} from './records.ts';
import {useSaving, useSession} from './session.tsx';
import {useSwipe} from './swipe.ts';
import {Day} from './TransactionList.tsx';
import {useSay} from './wording.ts';

/* Work that is still to be paid, and what came in during a month. */

/** The months this screen has: up to the one of the last day that work can be on. It opens with that of the present work day. */
export const incomeMonths = () => ({first: monthOf(workDay()), last: monthOf(lastWorkDay())});

type State = {page: IncomeMonth | null; failures: number; busy: boolean};
/** What is unpaid stays while another month loads. What was just marked is moved at once, and then all of it is loaded again. */
function useIncome(month: string) {
  const {read, watch, copied} = useSession(), /** Nothing is asked for before the first load. */ wait = copied !== null, [{page, failures, busy}, setState] = useState<State>({page: null, failures: 0, busy: true}), failedAway = useAway(failures), away = useNotYet(wait) || failedAway, again = useRef(false), turn = useRef(0);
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
    if (wait) return;
    void latest.current.load();
    const stop = latest.current.watch((record: Changed | null) => {
      const works = record ? worksOf(record) : [];
      if (works.length) setState(known => ({...known, page: known.page && works.reduce(withWork, known.page)}));
      if (!record || works.length || ('transactionId' in record && record.kind === 'income')) void latest.current.load();
    });
    return () => {turn.current++; stop()};
  }, [month, wait]);
  return {page, wait, failed: failures > 0, away, busy, load: () => void load(), retry: () => {again.current = true; void load()}};
}

export type OpenWork = (work: Work, /** What arrived is not known, so the form asks for it. */ pay?: boolean) => void;
type IncomeProps = {
  month: string; choose: (month: string) => void; open: OpenWork; /** For an income that was not for work. */ openIncome: (transaction: Transaction) => void;
  /** The server has said that these are paid. */ marked: (work: Work, ...more: Work[]) => void;
};
export function Income({month, choose, open, openIncome, marked}: IncomeProps) {
  const {language, t} = useLanguage(), say = useSay(), {baht, accounts, defaultAccountId} = useLedger(), {send, offline, rates: {list: rates}} = useSession(), {page, wait, failed, away, busy, load, retry} = useIncome(month), heading = useRef<HTMLHeadingElement>(null);
  /** The row whose action shows. */
  const [swiped, setSwiped] = useState<string | null>(null), {last} = incomeMonths();
  const {ticked, full, tick, set, clear} = useTicks(page?.unpaid), [paying, setPaying] = useState<Work[] | null>(null);
  useHold(swiped !== null || ticked.length > 0, 'seen');
  useEffect(() => {
    if (!swiped) return;
    const close = () => setSwiped(null), outside = ({target}: Event) => {if (!(target instanceof Element) || !target.closest('.swiped')) close()};
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', close, true);
    return () => {document.removeEventListener('pointerdown', outside, true); document.removeEventListener('scroll', close, true)};
  }, [swiped]);
  const paid = page?.month === month ? page.paid : null, sum = (works: Work[]) => unpaidSum(works, rates ?? []), due = page && sum(page.unpaid), got = paid && paidSum(paid), name = monthText(month, language);
  /** The row takes the focus with it when it goes. Then it is at the heading of the block that it left or, with the last one, at the title. */
  const leave = (work: Work, inside: boolean) => {
    flushSync(() => {setSwiped(null); marked(work)});
    if (!inside || (document.activeElement && document.activeElement !== document.body)) return;
    if (heading.current) heading.current.focus({preventScroll: true}); else returnFocus();
  };
  const tickRow = (work: Work, on: boolean, row: Element | null) => {
    flushSync(() => tick(work.workId, on));
    if (on) uncover(row);
  };
  const alone = (work: Work) => isAlone(work, accounts, defaultAccountId, rates ?? []), all = page && send && allTicks(page.unpaid, ticked.map(({workId}) => workId), alone);
  /** One alone, without a rate, is asked for what arrived, as after a swipe. */
  const pay = () => ticked.length === 1 && alone(ticked[0]) ? open(ticked[0], true) : setPaying(ticked);
  /** The form goes, and the button that opened it with it. The focus is where it is after a single one. */
  const together = ([work, ...more]: Work[]) => {
    flushSync(() => {setPaying(null); clear(); marked(work, ...more)});
    heading.current?.focus({preventScroll: true});
  };
  const loading = !paid && !failed && !away && <p className="card connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</p>;
  return <>
    {/* What is not paid yet will stand here, whatever the month. */}
    {!page && loading}
    {page && due && page.unpaid.length > 0 && <section className="group unpaid due">
      <h2 ref={heading} tabIndex={-1}><Icon name="clock"/>{say('notPaidYet')}</h2>
      <Total sum={due} known={page.unpaid.length}>{send && <Subtotal sum={sum(ticked)} count={ticked.length} all={{sum: due, count: page.unpaid.length}}/>}</Total>
      {all && <TickAll all={all} disabled={offline} set={set}/>}
      <ul>{page.unpaid.map(work => <li key={work.workId} className={send ? 'tickable' : undefined}>{send ? <><Tick work={work} on={ticked.includes(work)} disabled={offline || (full && !ticked.includes(work))} change={(on, row) => tickRow(work, on, row)}/><UnpaidRow work={work} still={offline} open={open} paid={leave} reload={load} swiped={swiped === work.workId} setSwiped={shown => setSwiped(shown ? work.workId : null)}/></> : <button className="row money" type="button" onClick={() => open(work)}><UnpaidParts work={work}/></button>}</li>)}</ul>
      {send && ticked.length > 0 && !offline && <div className="pay-ticked"><button type="button" onClick={pay}><Icon name="check"/><span>{ticked.length > 1 ? say('payMany', {count: String(ticked.length)}) : say('markPaid')}</span></button></div>}
    </section>}
    {paying && <PaySheet works={paying} latest={ticked} close={() => setPaying(null)} paid={together}/>}
    <Months month={month} now={last} ahead={0} fixed={wait} choose={choose} announced={got ? `${say('paidIn', {month: name})}, ${baht(got.baht).spoken}` : ''}/>
    {away && <OfflineHere/>}
    {failed && !away && <div className="card notice" role="alert"><p>{say('incomeFailed')}</p><button className="secondary-button" type="button" aria-busy={busy} onClick={() => {if (!busy) retry()}}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>}
    {page && loading}
    {paid && got && <section className="paid">
      <div className="paid-sum">
        <h2>{say('paidIn', {month: name})}</h2>
        {paid.length > 0 ? <Total sum={got} known={paid.length}/> : <p>{say('nothingPaid', {month: name})}</p>}
      </div>
      {inDays(paid, dayOf).map(([day, inDay]) => <Day key={day} day={day} total={dayTotal(inDay)} under>
        {inDay.map(transaction => {const work = workOf(transaction); return <li key={transaction.transactionId}><button className="row money" type="button" onClick={() => work ? open(work) : openIncome(transaction)}><PaidParts transaction={transaction}/></button></li>})}
      </Day>)}
    </section>}
  </>;
}
/** A sum in whole baht, and how many are not in it. Of a sum of nothing that is all there is to say. */
function Total({sum: {baht: units, unknown}, known, children}: {sum: Sum; known: number; children?: ReactNode}) {
  const say = useSay(), {baht} = useLedger();
  const text = <>{unknown < known && <Figure {...baht(units)}/>}{unknown > 0 && <small>{say('withoutRate', {count: String(unknown)})}</small>}</>;
  return children ? <div className="total sums" style={{'--most': baht(units).text.length} as CSSProperties}><div>{text}</div>{children}</div> : <div className="total">{text}</div>;
}

/** The solid label: a clock and the words. */
export function NotPaid() {
  const say = useSay();
  return <span className="not-paid"><Icon name="clock"/>{say('notPaid')}</span>;
}
function Parts({transaction, note, value}: {transaction: Transaction; note: string | null; value: ReactNode}) {
  const {language} = useLanguage(), {categories} = useLedger(), category = categories.find(item => item.categoryId === transaction.categoryId);
  return <><Tile category={category?.icon}/>
    <span className="row-text"><span>{category && categoryName(category, language)}</span>{note && <small>{note}</small>}</span>
    <span className="row-value">{value}</span><Icon name="next"/></>;
}
function UnpaidParts({work}: {work: Work}) {
  const {language} = useLanguage(), {money, spoken} = useLedger(), transaction = asIncome(work), units = transaction.originalAmount ?? transaction.entries[0].amount, currency = transaction.originalCurrency ?? '';
  return <Parts transaction={transaction} note={dayText(work.workedOn, language)} value={<><Spoken text={money(units, currency)} spoken={spoken(units, currency)}/><small><NotPaid/></small></>}/>;
}
/** It stands under the day of the work, so only another day on which it was paid is said. The amount is as in Transactions. */
function PaidParts({transaction}: {transaction: Transaction}) {
  const {language} = useLanguage(), say = useSay(), {describe, lineText, lineSpoken} = useLedger(), {workedOn, occurredOn} = transaction, {lines: [line], flow} = describe(transaction);
  return <Parts transaction={transaction} note={workedOn && workedOn !== occurredOn ? say('paidDay', {day: dayText(occurredOn, language)}) : null} value={<span className={flow && `money-${flow}`}><Spoken text={lineText(line)} spoken={lineSpoken(line)}/></span>}/>;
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
