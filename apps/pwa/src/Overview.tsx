import type {ReactNode} from 'react';
import {toWatch} from './budgets.ts';
import {CategoryRows, type Figures, type LastOpen, MonthCard, NoFigures, useBackAtRow} from './Budgets.tsx';
import {Group} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {useSay} from './wording.ts';

const WATCHED = 3;
type OverviewProps = {/** Empty while the accounts load, which is said once for both cards. */ worth: ReactNode; month: string; state: Figures; last: LastOpen; /** Where the budgets are, and where one category opens, before the month. */ budgets: string; category: string; /** Offered while there is no budget. */ setBudgets?: () => void};
/** How the person stands, and what there is to do about it. The two cards load, and fail, each by itself. */
export function Overview({worth, month, state, last, budgets, category, setBudgets}: OverviewProps) {
  const say = useSay(), {figures, busy} = state, watched = figures ? toWatch(figures) : [], some = figures?.categories.some(({budget}) => budget !== null), address = `${budgets}/${month}`;
  useBackAtRow(figures, last);
  return <>
    {worth}
    {(worth || state.failed) && <NoFigures {...state} text="offlineBudgets"/>}
    {figures && <div aria-busy={busy || undefined}>
      <MonthCard figures={figures} title address={some || !setBudgets ? address : undefined} action={!some && setBudgets && <button className="secondary-button" type="button" disabled={figures.month !== month} onClick={setBudgets}>{say('setBudgets')}</button>}/>
      {watched.length > 0 && <Group title={say('watch')} list><CategoryRows items={watched.slice(0, WATCHED)} month={figures.month} address={category} more={watched.length > WATCHED && <a className="row" href={address}><span className="row-text">{say('watchMore')}</span><Icon name="next"/></a>}/></Group>}
    </div>}
  </>;
}
