import type {CSSProperties, ReactNode} from 'react';
import {BAHT, shownUnits} from './amount.ts';
import type {BudgetMonth, MonthCategory} from './api.ts';
import {hasBudget, type Standing, standing, summaryOf, toWatch} from './budgets.ts';
import {Group} from './fields.tsx';
import {Icon, Tile} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {type Figures, type LastOpen, Main, Months, NoFigures, type Reading, rowId, useBackAtRow, useInOrder, useMonth} from './Month.tsx';
import {categoryName, Spoken, useLedger} from './money.tsx';
import {monthText} from './months.ts';
import {useSay, useSayParts, type Word} from './wording.ts';

/* A month's budgets and spending. Nothing here changes anything: what can be done about it is handed in.
   These screens are only in a build that has budgets (features.ts). */

/** A month of the person whose app this is. */
export const readMonth = (read: <T>(path: string) => Promise<T>) => (month: string) => read<BudgetMonth>(`/api/budget?${new URLSearchParams({month})}`);
/** A text with amounts in it that breaks between them, never inside one. */
export function useWhole(): (word: Word, values: Record<string, string>) => ReactNode {
  const sayParts = useSayParts();
  return (word, values) => sayParts(word, Object.fromEntries(Object.entries(values).map(([name, value]) => [name, <span key={name} className="whole">{value}</span>])));
}
function Meter({part, left}: Standing) {
  return <span className={left < 0 ? 'meter meter-over' : 'meter'} style={{'--part': part} as CSSProperties} aria-hidden="true"/>;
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
/** A month in one card. With an address the card leads there, and says so. */
export function MonthCard({figures, title, address, action}: {figures: BudgetMonth; title?: boolean; address?: string; action?: ReactNode}) {
  const {language} = useLanguage(), {baht} = useLedger(), say = useSay(), {plan, outside} = summaryOf(figures), month = monthText(figures.month, language), beside = baht(outside);
  const content = <>
    {title && <h2>{address ? <><Spoken text={month} spoken={say('monthOpen', {month})}/><Icon name="next"/></> : month}</h2>}
    {plan ? <><Left plan={plan}/><Meter {...plan}/><Used plan={plan}/></> : <><Main units={figures.totals.spent} word={say('spentWord')}/><small>{say('noBudgetYet')}</small></>}
    {plan && outside !== 0 && <small><Spoken text={say(outside < 0 ? 'outsideMinus' : 'outside', {amount: beside.text})} spoken={say(outside < 0 ? 'outsideMinus' : 'outside', {amount: beside.spoken})}/></small>}
    {action}
  </>;
  return address ? <a className="card summary" href={address}>{content}</a> : <div className="card summary">{content}</div>;
}

/** `address` is where a category opens, before its id and the month. */
export function CategoryRows({items, month, address, more}: {items: readonly MonthCategory[]; month: string; address: string; more?: ReactNode}) {
  return <>{items.map(item => <li key={item.categoryId}><CategoryRow item={item} address={`${address}/${item.categoryId}/${month}`}/></li>)}{more && <li>{more}</li>}</>;
}
function CategoryRow({item, address}: {item: MonthCategory; address: string}) {
  const {language} = useLanguage(), {baht, categories} = useLedger(), say = useSay(), whole = useWhole(), category = categories.find(({categoryId}) => categoryId === item.categoryId);
  const name = category ? categoryName(category, language) : '', archived = category?.archivedAt ? say('archivedTag') : null, plan = hasBudget(item) ? standing(item.budget, item.spent) : null;
  if (!plan) return <a className="row money budget-row" id={rowId('budget', item.categoryId)} href={address}><Tile category={category?.icon}/><span className="row-text"><span>{name}</span>{archived && <small>{archived}</small>}</span><span className="row-value"><Spoken text={baht(item.spent).text} spoken={baht(item.spent).spoken}/></span><Icon name="next"/></a>;
  const over = plan.left < 0, spent = baht(plan.spent), budget = baht(plan.budget), left = baht(Math.abs(plan.left));
  // Spoken in one piece, because the parts stand in another order than they are read.
  return <a className="row money budget-row" id={rowId('budget', item.categoryId)} href={address}>
    <Tile category={category?.icon}/>
    <span className="row-text"><span><Spoken text={name} spoken={`${name}, ${say(over ? 'budgetSpokenOver' : 'budgetSpoken', {spent: spent.bareSpoken, budget: budget.spoken, left: left.spoken, over: left.spoken})}`}/></span>
      <small><span aria-hidden="true">{whole('spentOf', {spent: spent.bare, budget: budget.text})}</span>{archived && <> · {archived}</>}</small></span>
    <span className="row-value" aria-hidden="true">{left.text}<small className={over ? 'over' : undefined}>{say(over ? 'over' : 'left')}</small></span>
    <Meter {...plan}/><Icon name="next"/>
  </a>;
}

const WATCHED = 3;
type BudgetCardsProps = {month: string; state: Figures<BudgetMonth>; last: LastOpen; /** Where the budgets are, and where one category opens, before the month. */ budgets: string; category: string; /** Offered while there is no budget. */ setBudgets?: () => void};
/** The present month's budgets on Overview, and those to look at. */
export function BudgetCards({month, state, last, budgets, category, setBudgets}: BudgetCardsProps) {
  const say = useSay(), {figures, busy} = state, watched = figures ? toWatch(figures) : [], some = figures?.categories.some(({budget}) => budget !== null), address = `${budgets}/${month}`;
  useBackAtRow(figures, last, 'budget');
  return <>
    <NoFigures {...state} text="offlineBudgets" problem="budgetsFailed"/>
    {figures && <div aria-busy={busy || undefined}>
      <MonthCard figures={figures} title address={some || !setBudgets ? address : undefined} action={!some && setBudgets && <button className="secondary-button" type="button" disabled={figures.month !== month} onClick={setBudgets}>{say('setBudgets')}</button>}/>
      {watched.length > 0 && <Group title={say('watch')} list><CategoryRows items={watched.slice(0, WATCHED)} month={figures.month} address={category} more={watched.length > WATCHED && <a className="row" href={address}><span className="row-text">{say('watchMore')}</span><Icon name="next"/></a>}/></Group>}
    </div>}
  </>;
}

export type Edit = (figures: BudgetMonth, categoryId?: string) => void;
type BudgetsProps = {/** Said about the figures, so not where they could not be loaded. */ about?: ReactNode; month: string; now: string; reading: Reading<BudgetMonth>; last: LastOpen; choose: (month: string) => void; address: string; /** Without it the budgets are for reading only. */ edit?: Edit; /** Said when there are none and none can be set. */ none?: string};
export function Budgets({month, now, reading, last, choose, address, edit, none, about}: BudgetsProps) {
  const {language} = useLanguage(), {baht} = useLedger(), say = useSay(), inOrder = useInOrder(), state = useMonth(month, reading), {figures, busy} = state;
  const name = monthText(month, language), plan = figures && summaryOf(figures).plan, spent = figures?.categories.filter(({count, budget}) => count && budget === null) ?? [];
  const figure = figures && (plan ? `${baht(Math.abs(plan.left)).spoken} ${say(plan.left < 0 ? 'over' : 'left')}` : `${baht(figures.totals.spent).spoken} ${say('spentWord')}`);
  useBackAtRow(figures, last, 'budget');
  /** Old figures under the name of the next month are to look at only. */
  const waiting = figures?.month !== month, set = () => {if (figures && !waiting) edit?.(figures)};
  return <>
    {!state.failed && about}
    <Months month={month} now={now} choose={choose} announced={waiting ? '' : `${name}, ${figure}`}/>
    <NoFigures {...state} problem="budgetsFailed"/>
    {figures && <div aria-busy={busy || undefined}>
      {plan && <MonthCard figures={figures}/>}
      {plan && edit && <Group><button className="row row-action" type="button" disabled={waiting} onClick={set}>{say('editBudgets')}</button></Group>}
      {!plan && <>
        {!figures.totals.spent && !spent.length && month < now && <p className="note note-above">{say('nothingSpent', {month: name})}</p>}
        {edit ? <div className="card empty-state"><h2>{say('noBudgets')}</h2><p>{say('noBudgetsNote')}</p><button className="primary-button" type="button" disabled={waiting} onClick={set}>{say('setBudgets')}</button></div> : <div className="card empty-state"><p>{none}</p></div>}
        {spent.length > 0 && <MonthCard figures={figures} title/>}
      </>}
      {plan && <Group title={say('budgeted')} list><CategoryRows items={inOrder(figures.categories.filter(hasBudget))} month={figures.month} address={address}/></Group>}
      {spent.length > 0 && <Group title={say('unbudgeted')} list><CategoryRows items={inOrder(spent)} month={figures.month} address={address}/></Group>}
    </div>}
  </>;
}

/** One category in one month. What it is about stands in the title; `children` are the transactions behind the figure. */
export function CategoryMonth({categoryId, month, reading, edit, children}: {categoryId: string; month: string; reading: Reading<BudgetMonth>; edit?: Edit; children: ReactNode}) {
  const {language} = useLanguage(), {baht, categories, history} = useLedger(), say = useSay(), state = useMonth(month, reading), {figures} = state;
  const found = figures?.categories.find(item => item.categoryId === categoryId), {budget = null, from = null, until = null, spent = 0} = found ?? {}, plan = budget === null ? null : standing(budget, spent);
  const archived = Boolean(categories.find(item => item.categoryId === categoryId)?.archivedAt), short = (item: string) => monthText(item, language, 'short'), shown = shownUnits(spent, BAHT), back = baht(-spent), changes = found && history(found);
  return <>
    <NoFigures {...state} problem="budgetsFailed"/>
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
      {changes && <p className="note history">{changes}</p>}
    </>}
    {children}
  </>;
}
