import type {ReactNode} from 'react';
import {BAHT, shownUnits} from './amount.ts';
import type {MonthTotals} from './api.ts';
import {type Part, partOf} from './breakdown.ts';
import {Icon, Tile} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {Figure, type Figures, type LastOpen, Months, NoFigures, rowId, useBackAtRow} from './Month.tsx';
import {categoryName, Spoken, useCategories, useLedger} from './money.tsx';
import {monthText} from './months.ts';
import {useSay} from './wording.ts';

/* How the person stands, and a month by category: what was spent, and what came in. */

/** A month of the person whose app this is. */
export const readTotals = (read: <T>(path: string) => Promise<T>) => (month: string) => read<MonthTotals>(`/api/month?${new URLSearchParams({month})}`);

/** Spending leaves and income arrives, as in the list of transactions. More refunds than spending is money that came in, and what shows as 0 is neither. */
function useMoney(income: boolean) {
  const {lineText, lineSpoken} = useLedger();
  return (units: number) => {
    const flow = !shownUnits(units, BAHT) ? null : (units > 0) === income ? 'in' as const : 'out' as const, line = {currency: BAHT, units: Math.abs(units), sign: flow === 'out' ? '-' as const : '+' as const};
    return {flow, text: lineText(line), spoken: lineSpoken(line)};
  };
}
function Money({units, income}: {units: number; income: boolean}) {
  const {flow, text, spoken} = useMoney(income)(units);
  return <span className={flow ? `money-${flow}` : undefined}><Spoken text={text} spoken={spoken}/></span>;
}

type OverviewProps = {/** The net worth, which loads and fails by itself. */ worth: ReactNode; /** In a build that has budgets. */ budgets: ReactNode; month: string; now: string; state: Figures<MonthTotals>; last: LastOpen; /** No other month can be chosen yet. */ fixed: boolean; choose: (month: string) => void; /** Where a category opens, before its id and the month. */ address: string};
export function Overview({worth, budgets, month, now, state, last, fixed, choose, address}: OverviewProps) {
  const {language} = useLanguage(), say = useSay(), {figures, busy} = state, places = useCategories().map(({categoryId}) => categoryId), [spent, earned] = [useMoney(false), useMoney(true)];
  useBackAtRow(figures, last, 'category');
  const parts = figures && {expenses: partOf(figures.expenses, places), income: partOf(figures.income, places)}, name = monthText(month, language), none = parts && !parts.expenses.lines.length && !parts.income.lines.length;
  const announced = !parts || figures?.month !== month ? '' : none ? say('nothingIn', {month: name}) : `${name}. ${say('expenses')}: ${spent(parts.expenses.total).spoken}. ${say('income')}: ${earned(parts.income.total).spoken}`;
  return <>
    {worth}
    {budgets}
    <Months month={month} now={now} ahead={0} large fixed={fixed} choose={choose} announced={announced}/>
    <NoFigures {...state} problem="monthFailed"/>
    {parts && figures && <div className={figures.month === month ? undefined : 'stale'} aria-busy={busy || undefined}>
      {none ? <div className="card empty-state"><p>{say('nothingIn', {month: monthText(figures.month, language)})}</p></div> : <>
        <Breakdown title={say('expenses')} part={parts.expenses} income={false} month={figures.month} address={address}/>
        <Breakdown title={say('income')} part={parts.income} income month={figures.month} address={address}/>
      </>}
    </div>}
  </>;
}
/** One of the two parts, with a row for each category. */
function Breakdown({title, part: {total, lines}, income, month, address}: {title: string; part: Part; income: boolean; month: string; address: string}) {
  const {language} = useLanguage(), {categories} = useLedger(), say = useSay();
  return <section className="group part">
    <h2><span>{title}</span> <Money units={total} income={income}/></h2>
    {lines.length > 0 && <ul className="rows">{lines.map(({categoryId, amount, share}) => {
      const category = categories.find(item => item.categoryId === categoryId), archived = category?.archivedAt && say('archivedTag');
      return <li key={categoryId}><a className="row money" id={rowId('category', categoryId)} href={`${address}/${categoryId}/${month}`}><Tile category={category?.icon}/>
        <span className="row-text"><span>{category && categoryName(category, language)}</span>{(share !== null || archived) && <small>{share !== null && (share ? `${share}%` : <Spoken text="<1%" spoken={say('underOne')}/>)}{share !== null && archived && ' · '}{archived}</small>}</span>
        <span className="row-value"><Money units={amount} income={income}/></span><Icon name="next"/></a></li>;
    })}</ul>}
  </section>;
}

/** One category in one month. Its name is the title of the screen; `children` are the entries behind the figure. */
export function CategoryTotal({categoryId, month, state, children}: {categoryId: string; month: string; state: Figures<MonthTotals>; children: ReactNode}) {
  const {language} = useLanguage(), {categories} = useLedger(), say = useSay(), category = categories.find(item => item.categoryId === categoryId), income = category?.kind === 'income', money = useMoney(income), {figures} = state;
  const units = (income ? figures?.income : figures?.expenses)?.find(line => line.categoryId === categoryId)?.amount ?? 0, {flow, text, spoken} = money(units);
  return <>
    <NoFigures {...state} problem="monthFailed"/>
    {figures && <div className="card summary" aria-busy={state.busy || undefined}><h2>{monthText(month, language)}</h2>
      <Figure text={text} spoken={spoken} over={flow === 'out'} good={flow === 'in'}/>
      {category?.archivedAt && <small>{say('archivedTag')}</small>}
    </div>}
    {children}
  </>;
}
