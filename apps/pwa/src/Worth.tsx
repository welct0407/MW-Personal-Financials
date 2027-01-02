import {type ReactNode, useContext, useId} from 'react';
import {ByType} from './AccountList.tsx';
import {AccountLogo, LoanTile} from './AccountLogo.tsx';
import {BAHT} from './amount.ts';
import type {Account, NetWorth} from './api.ts';
import {returnFocus} from './dialogs.tsx';
import {Group} from './fields.tsx';
import {forMoney, isGold} from './gold.ts';
import {GoldGain} from './GoldGain.tsx';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import type {Loan} from './loan.ts';
import {Figure, Main} from './Month.tsx';
import {dayText, Spoken, useLedger} from './money.tsx';
import {OfflineContext} from './offline.tsx';
import {RateText, useRateDay} from './Rates.tsx';
import {comesItself, daysBetween, isOld, rateOfDay} from './rates.ts';
import {useSay} from './wording.ts';
import {type FromLoans, type Part, partsOf, roundedApart, totalOf} from './worth.ts';

/* What a person has and owes: the card on Overview, and the page behind it. */

type WorthProps = {
  worth: NetWorth; loan: Loan; today: string;
  /** Some rates may still come by themselves. */ finding: boolean;
  addRate?: (currency: string) => void; /** That cannot be done yet. */ still: boolean;
  /** For a screen reader only. */ speak: (text: string) => void;
};
const NAMED = 2;
/** The link on the card, for the way back. */
export const NET_WORTH = 'net-worth-card';

/** The sum, or the words for why there is none. Never "0 THB" for want of a rate. */
function useSum({withoutRate, ...worth}: NetWorth, loans: FromLoans): number | string {
  const {accounts} = useLedger(), say = useSay();
  const known = loans.profit.status === 'ok' || loans.owed.status === 'ok' || accounts.some(({accountId, currency, balance}) => currency === BAHT || (balance && !withoutRate.includes(accountId)));
  return withoutRate.length > 0 && !known ? say('netWorthNone') : totalOf({withoutRate, ...worth}, loans) ?? say('netWorthTooLarge');
}
/** The sum, by which rates, and what is missing from it. What is in it is in the rows, and so is that something is on its way. */
function Total({worth, loan, today}: Pick<WorthProps, 'worth' | 'loan' | 'today'>) {
  const {language} = useLanguage(), {accountOf} = useLedger(), say = useSay(), offline = useContext(OfflineContext), {rateOn, withoutRate} = worth, old = rateOn !== null && isOld(rateOn, today), sum = useSum(worth, loan), {profit, owed} = loan;
  const missing = withoutRate.map(accountOf).filter(account => account !== undefined), names = missing.slice(0, NAMED).map(({name}) => name).join(', '), more = missing.length - NAMED;
  const date: Record<string, string> = rateOn === null ? {} : {date: dayText(rateOn, language), days: String(daysBetween(rateOn, today))};
  return <>
    {typeof sum === 'string' ? <p>{sum}</p> : <><Main units={sum} quiet={profit.status === 'loading' && !offline}/><small className={old ? 'old' : undefined}>{say(rateOn === null || rateOn >= today ? 'netWorthNote' : old ? 'netWorthOld' : 'netWorthRate', date)}</small></>}
    {(profit.status === 'missing' || (profit.status === 'loading' && offline)) && <small className="old">{say('loanMissing')}</small>}
    {owed.status === 'missing' && <small className="old">{say('owedMissing')}</small>}
    {missing.length > 0 && <small className="old">{say(more > 0 ? 'notIncludedMore' : 'notIncluded', {accounts: names, count: String(more)})}</small>}
  </>;
}
/**
 * Asks the loan app again, for all that is missing. It goes with what it was about, and the focus with it to the title, so what
 * came of it is said. Without a connection that happens by itself.
 */
function AskAgain({loan: {profit, owed, busy, retry}, describedBy, speak}: Pick<WorthProps, 'loan' | 'speak'> & {describedBy: string}) {
  const {t} = useLanguage(), say = useSay(), {baht} = useLedger(), offline = useContext(OfflineContext);
  const ask = async () => {
    const found = await retry();
    if (!found) return;
    returnFocus();
    const came = [profit.status === 'missing' && found.profit.status === 'ok' && say('loanIncluded', {amount: baht(found.profit.unsettled).spoken}), owed.status === 'missing' && found.owed.status === 'ok' && say('owedIncluded', {amount: baht(found.owed.amount).spoken})].filter(Boolean);
    if (came.length) speak(came.join(' '));
  };
  return !offline && <button className="secondary-button" type="button" aria-busy={busy} aria-describedby={describedBy} onClick={() => {if (!busy) void ask()}}>{t('Try Again', 'ลองอีกครั้ง')}</button>;
}

/**
 * Two figures and their names: the default account, and smaller the net worth. The whole card leads to `address`, where the
 * net worth is explained. Here one word beside the name says that something is missing from it, or is still on its way, so the
 * card keeps its size.
 */
export function NetWorthCard({address, worth, loan}: Pick<WorthProps, 'worth' | 'loan'> & {address: string}) {
  const {accounts, accountOf, defaultAccountId} = useLedger(), {t} = useLanguage(), say = useSay(), offline = useContext(OfflineContext), sum = useSum(worth, loan), {profit, owed} = loan, chosen = accountOf(defaultAccountId ?? '');
  // As in the list of accounts: with one account there is no default to speak of.
  const first = chosen && forMoney(accounts).filter(({archivedAt}) => !archivedAt).length > 1 ? chosen : null, waits = profit.status === 'loading' && !offline;
  const incomplete = worth.withoutRate.length > 0 || profit.status === 'missing' || owed.status === 'missing' || (profit.status === 'loading' && offline);
  return <div className={first ? 'card summary leads leads-second' : 'card summary leads'}>{first && <DefaultBalance account={first}/>}
    <h2><a id={NET_WORTH} href={address}><span>{say('netWorth')}{incomplete ? <span className="old"> · {say('incomplete')}</span> : waits && ` · ${t('Loading', 'กำลังโหลด')}`}</span><Icon name="next"/></a></h2>
    {typeof sum === 'string' ? <p>{sum}</p> : <Main units={sum} quiet={waits}/>}
  </div>;
}
/** What is in the account that new entries start with. The colour repeats what the sign or the word beside it says. */
function DefaultBalance({account}: {account: Account}) {
  const say = useSay(), {balance} = useLedger(), {name, balance: held = 0} = account;
  return <><h2>{say('defaultLine', {name})}</h2><Figure {...balance(account)} over={held < 0} good={held > 0}/></>;
}

/** The accounts one by one, and what comes from loans, with what each comes to in baht. */
export function WorthPage({worth, loan, today, finding, addRate, still, speak}: WorthProps) {
  const {accounts, baht} = useLedger(), say = useSay(), {profit, owed} = loan, parts = partsOf(accounts, worth), partOf = new Map(parts.map(part => [part.account.accountId, part])), profitId = useId(), owedId = useId(), offline = useContext(OfflineContext);
  const waits = profit.status === 'loading' && !offline, gone = [profit.status === 'missing' && profitId, owed.status === 'missing' && owedId].filter(Boolean);
  // One for both, at the last of them.
  const again = (id: string) => gone.at(-1) === id && <AskAgain loan={loan} describedBy={gone.join(' ')} speak={speak}/>;
  return <>
    <div className="card summary"><h2>{say('total')}</h2><Total worth={worth} loan={loan} today={today}/></div>
    {roundedApart(parts, loan, totalOf(worth, loan)) && <p className="note note-above">{say('roundedApart')}</p>}
    <ByType accounts={parts.map(({account}) => account)} row={account => <PartRow part={partOf.get(account.accountId) as Part} today={today} still={still} addRate={finding && comesItself(account.currency) ? undefined : addRate}/>}/>
    {(profit.status !== 'none' || owed.status !== 'none') && <Group title={say('loanBusiness')}>{profit.status !== 'none' && <div className="row money money-plain">
      <LoanTile waits={waits}/><span className="row-text" id={profitId}>{waits ? <span role="status">{say('loanLoading')}</span> : say(profit.status === 'ok' ? 'loanProfit' : 'loanMissing')}</span>
      {profit.status === 'ok' ? <span className="row-value"><Spoken text={baht(profit.unsettled).text} spoken={baht(profit.unsettled).spoken}/></span> : again(profitId)}
    </div>}{owed.status !== 'none' && <div className="row money money-plain">
      <LoanTile/><span className="row-text" id={owedId}>{say(owed.status === 'ok' ? 'owedRow' : 'owedMissing')}</span>
      {owed.status === 'ok' ? <span className="row-value"><Spoken text={baht(owed.amount).text} spoken={baht(owed.amount).spoken}/></span> : again(owedId)}
    </div>}</Group>}
  </>;
}
/** In baht, with the balance in the account's own currency and the rate below. What has no rate is not counted, and says so. Gold has its price on its own screen, so here it says nothing of it but that it is old, and below the name what the gold has gained or lost. */
function PartRow({part: {account, baht: value}, today, still, addRate}: {part: Part; today: string; still: boolean; addRate?: (currency: string) => void}) {
  const {language} = useLanguage(), {balance, baht, rates} = useLedger(), say = useSay(), rateDay = useRateDay(), own = balance(account), {currency, rateOn, archivedAt} = account, gold = isGold(account);
  const foreign = currency !== BAHT, held = Boolean(account.balance), rate = foreign && held && value !== null && rateOn ? rateOfDay(rates ?? [], currency, rateOn) : undefined;
  const lines: [string, ReactNode][] = [];
  if (archivedAt) lines.push(['archived', say('archivedTag')]);
  if (value === null) lines.push(['none', say(rateOn ? 'netWorthTooLarge' : gold ? 'noPrice' : 'noRateRow')]);
  else if (gold) {if (held) lines.push(['gain', <GoldGain key="gain" account={account}/>]); if (rateOn && held && isOld(rateOn, today)) lines.push(['day', say('dateOld', {date: dayText(rateOn, language), days: String(daysBetween(rateOn, today))})])}
  else if (rate) lines.push(['rate', <RateText key="rate" rate={rate}/>], ['day', isOld(rate.rateOn, today) ? say('dateOld', {date: rateDay(rate), days: String(daysBetween(rate.rateOn, today))}) : rateDay(rate)]);
  else if (foreign && held && rateOn) lines.push(['day', say('valueDate', {date: dayText(rateOn, language)})]);
  const counted = foreign && held && value !== null, main = counted || !foreign ? baht(value ?? 0) : own;
  return <div className="row money money-plain">
    <AccountLogo account={account}/>
    <span className="row-text"><span>{account.name}</span>{lines.map(([key, line]) => <small key={key}>{line}</small>)}</span>
    <span className="row-value"><Spoken text={main.text} spoken={main.spoken}/>{(counted || own.word) && <small>{counted && <Spoken text={own.text} spoken={own.spoken}/>}{counted && own.word && ' · '}{own.word}</small>}</span>
    {addRate && value === null && !rateOn && <button className="secondary-button" type="button" disabled={still} onClick={() => addRate(currency)}>{gold ? say('addPrice') : say('addRateOf', {currency})}</button>}
  </div>;
}
