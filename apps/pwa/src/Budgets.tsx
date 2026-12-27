import {type CSSProperties, type ReactNode, type RefObject, useEffect, useRef, useState} from 'react';
import {BAHT, shownUnits} from './amount.ts';
import type {BudgetMonth, Changed, MonthCategory} from './api.ts';
import {hasBudget, type Standing, standing, summaryOf} from './budgets.ts';
import {returnFocus} from './dialogs.tsx';
import {Group} from './fields.tsx';
import {Icon, Tile} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {categoryName, Spoken, useLedger} from './money.tsx';
import {OfflineHere, useAway} from './offline.tsx';
import {AHEAD, FIRST_MONTH, monthChoices, monthLater, monthText} from './months.ts';
import type {Watch} from './TransactionList.tsx';
import {useSay, useSayParts, type Word} from './wording.ts';

/* A month's budgets and spending, for one's own and for the view of another person. Nothing here changes anything: what can
   be done about it is handed in. */

/** The month of the signed-in person. */
export const readMonth = (read: <T>(path: string) => Promise<T>) => (month: string) => read<BudgetMonth>(`/api/budget?${new URLSearchParams({month})}`);
export type Reading = {ask: (month: string) => Promise<BudgetMonth>; watch: Watch};
/** `figures` are of the month before while the next ones load, and are gone when that fails. `away`: it failed for want of a connection. */
export type Figures = {figures: BudgetMonth | null; failed: boolean; away: boolean; busy: boolean; retry: () => void};
export function useMonth(month: string, reading: Reading): Figures {
  const [state, setState] = useState<{figures: BudgetMonth | null; failures: number; busy: boolean}>({figures: null, failures: 0, busy: true}), away = useAway(state.failures);
  // Try Again goes away with the notice, once there are figures again. Then the focus moves on.
  const again = useRef(false), {figures} = state;
  useEffect(() => {if (figures && again.current) {again.current = false; returnFocus()}}, [figures]);
  // Only the answer to the latest question counts.
  const turn = useRef(0), load = async () => {
    const mine = ++turn.current;
    setState(known => ({...known, busy: true}));
    try {
      const figures = await reading.ask(month);
      if (mine === turn.current) setState({figures, failures: 0, busy: false});
    } catch { if (mine === turn.current) setState(({failures}) => ({figures: null, failures: failures + 1, busy: false})); }
  };
  const latest = useRef({load, watch: reading.watch});
  latest.current = {load, watch: reading.watch};
  // biome-ignore lint/correctness/useExhaustiveDependencies: asks again for another month
  useEffect(() => {
    void latest.current.load();
    const stop = latest.current.watch((record: Changed | null) => {if (!record || 'transactionId' in record || 'budgetId' in record) void latest.current.load()});
    return () => {turn.current++; stop()};
  }, [month]);
  return {figures, failed: state.failures > 0, away, busy: state.busy, retry: () => {again.current = true; void load()}};
}
/** The category that was open last, with its month, until the person is back at its row. */
export type LastOpen = RefObject<{categoryId: string; month: string} | null>;
const rowId = (categoryId: string) => `category-${categoryId}`;
/** Back from a category the person is at its row again. The rows come with the figures, so it waits for the first ones. */
export function useBackAtRow(figures: BudgetMonth | null, last: LastOpen) {
  useEffect(() => {
    if (!figures || !last.current) return;
    const {categoryId, month} = last.current, row = month === figures.month ? document.getElementById(rowId(categoryId)) : null, {activeElement} = document;
    last.current = null;
    // Unless the person has gone on to something else meanwhile.
    if (!row || (activeElement && activeElement !== document.body && !activeElement.matches('h1'))) return;
    row.scrollIntoView({block: 'center'});
    row.focus({preventScroll: true});
  }, [figures, last]);
}
/** What stands where the figures would be. `text` is for a screen that has something else as well. */
export function NoFigures({figures, failed, away, busy, retry, text}: Figures & {text?: Word}) {
  const {t} = useLanguage(), say = useSay();
  if (away) return <OfflineHere text={text}/>;
  if (failed) return <div className="card notice" role="alert"><p>{say('budgetsFailed')}</p><button className="secondary-button" type="button" aria-busy={busy} onClick={() => {if (!busy) retry()}}>{t('Try Again', 'ลองอีกครั้ง')}</button></div>;
  return figures ? null : <p className="card connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loading')}</p>;
}

/** A text with amounts in it that breaks between them, never inside one. */
export function useWhole(): (word: Word, values: Record<string, string>) => ReactNode {
  const sayParts = useSayParts();
  return (word, values) => sayParts(word, Object.fromEntries(Object.entries(values).map(([name, value]) => [name, <span key={name} className="whole">{value}</span>])));
}
function Meter({part, left}: Standing) {
  return <span className={left < 0 ? 'meter meter-over' : 'meter'} style={{'--part': part} as CSSProperties} aria-hidden="true"/>;
}
/** The amount that a card is about, with a small word after it. */
export function Main({units, word, over}: {units: number; word?: string; over?: boolean}) {
  const {text, spoken} = useLedger().baht(units);
  return <p className={over ? 'main over' : 'main'} style={{'--chars': text.length + (word ? word.length + 1 : 0)} as CSSProperties}><span className="whole"><Spoken text={text} spoken={spoken}/></span>{word && <> <small className={over ? 'over' : undefined}>{word}</small></>}</p>;
}
/** What is left of a budget, or by how much it is over. */
function Left({plan}: {plan: Standing}) {
  const say = useSay(), over = plan.left < 0;
  return <Main units={Math.abs(plan.left)} word={say(over ? 'over' : 'left')} over={over}/>;
}
function Used({plan: {spent, budget}}: {plan: Standing}) {
  const {baht} = useLedger(), say = useSay(), whole = useWhole(), [used, all] = [baht(spent), baht(budget)];
  return <small><span aria-hidden="true">{whole('ofBudget', {spent: used.text, budget: all.text})}</span><span className="visually-hidden">{say('ofBudget', {spent: used.spoken, budget: all.spoken})}</span></small>;
}
/**
 * A month in one card. With an address the card leads there, and says so. Estimates are mentioned where the figures are gone
 * through, not in passing.
 */
export function MonthCard({figures, title, address, estimates, action}: {figures: BudgetMonth; title?: boolean; address?: string; estimates?: boolean; action?: ReactNode}) {
  const {language} = useLanguage(), {baht} = useLedger(), say = useSay(), {plan, outside} = summaryOf(figures), month = monthText(figures.month, language), beside = baht(outside), {estimateCount} = figures;
  const content = <>
    {title && <h2>{address ? <><Spoken text={month} spoken={say('monthOpen', {month})}/><Icon name="next"/></> : month}</h2>}
    {plan ? <><Left plan={plan}/><Meter {...plan}/><Used plan={plan}/></> : <><Main units={figures.totals.spent} word={say('spentWord')}/><small>{say('noBudgetYet')}</small></>}
    {plan && outside !== 0 && <small><Spoken text={say(outside < 0 ? 'outsideMinus' : 'outside', {amount: beside.text})} spoken={say(outside < 0 ? 'outsideMinus' : 'outside', {amount: beside.spoken})}/></small>}
    {estimates && estimateCount > 0 && <small>{say(estimateCount === 1 ? 'withEstimate' : 'withEstimates', {count: String(estimateCount)})}</small>}
    {action}
  </>;
  return address ? <a className="card summary" href={address}>{content}</a> : <div className="card summary">{content}</div>;
}

/** Categories in the order of the list of categories, so that each keeps its place whatever is spent. */
export function useInOrder(): <T extends {categoryId: string}>(items: readonly T[]) => T[] {
  const {language} = useLanguage(), {categories} = useLedger(), places = new Map([...categories].sort((a, b) => a.sortOrder - b.sortOrder || categoryName(a, language).localeCompare(categoryName(b, language), language)).map(({categoryId}, index) => [categoryId, index]));
  return items => [...items].sort((a, b) => (places.get(a.categoryId) ?? places.size) - (places.get(b.categoryId) ?? places.size));
}
/** `address` is where a category opens, before its id and the month. */
export function CategoryRows({items, month, address, more}: {items: readonly MonthCategory[]; month: string; address: string; more?: ReactNode}) {
  return <>{items.map(item => <li key={item.categoryId}><CategoryRow item={item} address={`${address}/${item.categoryId}/${month}`}/></li>)}{more && <li>{more}</li>}</>;
}
function CategoryRow({item, address}: {item: MonthCategory; address: string}) {
  const {language} = useLanguage(), {baht, categories} = useLedger(), say = useSay(), whole = useWhole(), category = categories.find(({categoryId}) => categoryId === item.categoryId);
  const name = category ? categoryName(category, language) : '', archived = category?.archivedAt ? say('archivedTag') : null, plan = hasBudget(item) ? standing(item.budget, item.spent) : null;
  if (!plan) return <a className="row money budget-row" id={rowId(item.categoryId)} href={address}><Tile category={category?.icon}/><span className="row-text"><span>{name}</span>{archived && <small>{archived}</small>}</span><span className="row-value"><Spoken text={baht(item.spent).text} spoken={baht(item.spent).spoken}/></span><Icon name="next"/></a>;
  const over = plan.left < 0, spent = baht(plan.spent), budget = baht(plan.budget), left = baht(Math.abs(plan.left));
  // Spoken in one piece, because the parts stand in another order than they are read.
  return <a className="row money budget-row" id={rowId(item.categoryId)} href={address}>
    <Tile category={category?.icon}/>
    <span className="row-text"><span><Spoken text={name} spoken={`${name}, ${say(over ? 'budgetSpokenOver' : 'budgetSpoken', {spent: spent.bareSpoken, budget: budget.spoken, left: left.spoken, over: left.spoken})}`}/></span>
      <small><span aria-hidden="true">{whole('spentOf', {spent: spent.bare, budget: budget.text})}</span>{archived && <> · {archived}</>}</small></span>
    <span className="row-value" aria-hidden="true">{left.text}<small className={over ? 'over' : undefined}>{say(over ? 'over' : 'left')}</small></span>
    <Meter {...plan}/><Icon name="next"/>
  </a>;
}

type MonthsProps = {month: string; now: string; choose: (month: string) => void; /** Read out once the figures of a chosen month are there. */ announced: string};
/** One month back or on, or the device's own list behind the name. */
function Months({month, now, choose, announced}: MonthsProps) {
  const {language} = useLanguage(), say = useSay(), [moved, setMoved] = useState(false);
  const go = (next: string) => {setMoved(true); choose(next)};
  // One that cannot go any further keeps the focus, so it is not really disabled.
  const step = (by: 1 | -1, off: boolean) => <button className="round-button" type="button" aria-label={say(by < 0 ? 'previousMonth' : 'nextMonth')} aria-disabled={off || undefined} onClick={() => {if (!off) go(monthLater(month, by))}}><Icon name={by < 0 ? 'back' : 'next'}/></button>;
  return <div className="months">
    {step(-1, month <= FIRST_MONTH)}
    <span className="chooses"><span aria-hidden="true">{monthText(month, language)}</span><Icon name="choose"/>
      <select aria-label={say('chooseMonth')} value={month} onChange={event => go(event.target.value)}>{monthChoices(month, now).map(item => <option key={item} value={item}>{monthText(item, language)}</option>)}</select></span>
    {step(1, month >= monthLater(now, AHEAD))}
    <span className="visually-hidden" role="status">{moved && announced}</span>
  </div>;
}

export type Edit = (figures: BudgetMonth, categoryId?: string) => void;
type BudgetsProps = {/** Said about the figures, so not where they could not be loaded. */ about?: ReactNode; month: string; now: string; reading: Reading; last: LastOpen; choose: (month: string) => void; address: string; /** Without it the budgets are for reading only. */ edit?: Edit; /** Said when there are none and none can be set. */ none?: string};
export function Budgets({month, now, reading, last, choose, address, edit, none, about}: BudgetsProps) {
  const {language} = useLanguage(), {baht} = useLedger(), say = useSay(), inOrder = useInOrder(), state = useMonth(month, reading), {figures, busy} = state;
  const name = monthText(month, language), plan = figures && summaryOf(figures).plan, spent = figures?.categories.filter(({count, budget}) => count && budget === null) ?? [];
  const figure = figures && (plan ? `${baht(Math.abs(plan.left)).spoken} ${say(plan.left < 0 ? 'over' : 'left')}` : `${baht(figures.totals.spent).spoken} ${say('spentWord')}`);
  useBackAtRow(figures, last);
  /** Old figures under the name of the next month are to look at only. */
  const waiting = figures?.month !== month, set = () => {if (figures && !waiting) edit?.(figures)};
  return <>
    {!state.failed && about}
    <Months month={month} now={now} choose={choose} announced={waiting ? '' : `${name}, ${figure}`}/>
    <NoFigures {...state}/>
    {figures && <div aria-busy={busy || undefined}>
      {plan && <MonthCard figures={figures} estimates/>}
      {plan && edit && <Group><button className="row row-action" type="button" disabled={waiting} onClick={set}>{say('editBudgets')}</button></Group>}
      {!plan && <>
        {!figures.totals.spent && !spent.length && month < now && <p className="note note-above">{say('nothingSpent', {month: name})}</p>}
        {edit ? <div className="card empty-state"><h2>{say('noBudgets')}</h2><p>{say('noBudgetsNote')}</p><button className="primary-button" type="button" disabled={waiting} onClick={set}>{say('setBudgets')}</button></div> : <div className="card empty-state"><p>{none}</p></div>}
        {spent.length > 0 && <MonthCard figures={figures} title estimates/>}
      </>}
      {plan && <Group title={say('budgeted')} list><CategoryRows items={inOrder(figures.categories.filter(hasBudget))} month={figures.month} address={address}/></Group>}
      {spent.length > 0 && <Group title={say('unbudgeted')} list><CategoryRows items={inOrder(spent)} month={figures.month} address={address}/></Group>}
    </div>}
  </>;
}

/** One category in one month. What it is about stands in the title; `children` are the transactions behind the figure. */
export function CategoryMonth({categoryId, month, reading, edit, children}: {categoryId: string; month: string; reading: Reading; edit?: Edit; children: ReactNode}) {
  const {language} = useLanguage(), {baht, categories} = useLedger(), say = useSay(), state = useMonth(month, reading), {figures} = state;
  const found = figures?.categories.find(item => item.categoryId === categoryId), {budget = null, from = null, until = null, spent = 0} = found ?? {}, plan = budget === null ? null : standing(budget, spent);
  const archived = Boolean(categories.find(item => item.categoryId === categoryId)?.archivedAt), short = (item: string) => monthText(item, language, 'short'), shown = shownUnits(spent, BAHT), back = baht(-spent);
  return <>
    <NoFigures {...state}/>
    {figures && <>
      <div className="card summary"><h2>{monthText(month, language)}</h2>
        {plan ? <><Left plan={plan}/><Meter {...plan}/><Used plan={plan}/></> : <Main units={spent} word={say('spentWord')}/>}
        {archived && <small>{say('archivedTag')}</small>}
        {shown < 0 && <small><Spoken text={say('refundsMore', {amount: back.text})} spoken={say('refundsMore', {amount: back.spoken})}/></small>}
      </div>
      {(plan || until || (edit && !archived)) && <Group>
        {(plan || until) && <div className="row fact"><span className="row-text">{say('budget')}</span><span className="row-value figure">
          {plan && from && <Spoken text={say('budgetSince', {amount: baht(plan.budget).text, month: short(from)})} spoken={say('budgetSince', {amount: baht(plan.budget).spoken, month: monthText(from, language)})}/>}
          {until && (plan ? <small>{say('budgetChanges', {month: short(until)})}</small> : say('budgetChanges', {month: short(until)}))}
        </span></div>}
        {edit && (plan || !archived) && <button className="row row-action" type="button" onClick={() => edit(figures, categoryId)}>{say(plan ? 'editBudget' : 'setBudget')}</button>}
      </Group>}
    </>}
    {children}
  </>;
}
