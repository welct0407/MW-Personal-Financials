import type {ReactNode} from 'react';
import {BAHT} from './amount.ts';
import type {NetWorth} from './api.ts';
import {toWatch} from './budgets.ts';
import {CategoryRows, type Figures, type LastOpen, Main, MonthCard, NoFigures, useBackAtRow} from './Budgets.tsx';
import {Group} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import {dayText, useLedger} from './money.tsx';
import {daysBetween, isOld, isOnline} from './rates.ts';
import {useSay} from './wording.ts';

const NAMED = 2, WATCHED = 3;
/** What all accounts come to, by which rates, and what is missing from it. Never "0 THB" for want of a rate. */
export function NetWorthCard({worth: {total, rateOn, withoutRate}, today, finding, addRate}: {worth: NetWorth; today: string; /** Some rates may still come by themselves. */ finding: boolean; addRate?: (currency: string) => void}) {
  const {language} = useLanguage(), {accounts, accountOf} = useLedger(), say = useSay(), old = rateOn !== null && isOld(rateOn, today);
  const missing = withoutRate.map(accountOf).filter(account => account !== undefined), names = missing.slice(0, NAMED).map(({name}) => name).join(', '), more = missing.length - NAMED;
  const lacking = [...new Set(missing.map(({currency}) => currency))].filter(currency => !(finding && isOnline(currency))), known = accounts.some(({accountId, currency, balance}) => currency === BAHT || (balance && !withoutRate.includes(accountId)));
  const date: Record<string, string> = rateOn === null ? {} : {date: dayText(rateOn, language), days: String(daysBetween(rateOn, today))};
  return <div className="card summary"><h2>{say('netWorth')}</h2>
    {withoutRate.length > 0 && !known ? <p>{say('netWorthNone')}</p> : total === null ? <p>{say('netWorthTooLarge')}</p> : <><Main units={total}/><small className={old ? 'old' : undefined}>{say(rateOn === null ? 'netWorthNote' : old ? 'netWorthOld' : 'netWorthRate', date)}</small></>}
    {missing.length > 0 && <small className="old">{say(more > 0 ? 'notIncludedMore' : 'notIncluded', {accounts: names, count: String(more)})}</small>}
    {addRate && lacking.length > 0 && <div className="summary-actions">{lacking.map(currency => <button key={currency} className="secondary-button" type="button" onClick={() => addRate(currency)}>{say('addRateOf', {currency})}</button>)}</div>}
  </div>;
}

type OverviewProps = {/** Empty while the accounts load, which is said once for both cards. */ worth: ReactNode; month: string; state: Figures; last: LastOpen; /** Where the budgets are, and where one category opens, before the month. */ budgets: string; category: string; /** Offered while there is no budget. */ setBudgets?: () => void; children?: ReactNode};
/** How the person stands, and what there is to do about it. The two cards load, and fail, each by itself. */
export function Overview({worth, month, state, last, budgets, category, setBudgets, children}: OverviewProps) {
  const say = useSay(), {figures, busy} = state, watched = figures ? toWatch(figures) : [], some = figures?.categories.some(({budget}) => budget !== null), address = `${budgets}/${month}`;
  useBackAtRow(figures, last);
  return <>
    {worth}
    {(worth || state.failed) && <NoFigures {...state} text="offlineBudgets"/>}
    {figures && <div aria-busy={busy || undefined}>
      <MonthCard figures={figures} title address={some || !setBudgets ? address : undefined} action={!some && setBudgets && <button className="secondary-button" type="button" disabled={figures.month !== month} onClick={setBudgets}>{say('setBudgets')}</button>}/>
      {watched.length > 0 && <Group title={say('watch')} list><CategoryRows items={watched.slice(0, WATCHED)} month={figures.month} address={category} more={watched.length > WATCHED && <a className="row" href={address}><span className="row-text">{say('watchMore')}</span><Icon name="next"/></a>}/></Group>}
    </div>}
    {children}
  </>;
}
