import {type ReactNode, useContext, useId} from 'react';
import {ByType} from './AccountList.tsx';
import {BAHT} from './amount.ts';
import type {Account, NetWorth} from './api.ts';
import {Figure, Main} from './Budgets.tsx';
import {returnFocus} from './dialogs.tsx';
import {Group} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {useLanguage} from './language.tsx';
import type {Loan} from './loan.ts';
import {dayText, Spoken, useLedger} from './money.tsx';
import {OfflineContext} from './offline.tsx';
import {RateText, useRateDay} from './Rates.tsx';
import {daysBetween, isOld, isOnline, rateOfDay} from './rates.ts';
import {useSay, useSayParts} from './wording.ts';
import {type LoanProfit, type Part, partsOf, roundedApart, totalOf} from './worth.ts';

/* What a person has and owes: the card on Overview, and the page behind it. */

type WorthProps = {
  worth: NetWorth; loan: Loan; today: string;
  /** Some rates may still come by themselves. */ finding: boolean;
  addRate?: (currency: string) => void;
  /** For a screen reader only. */ speak: (text: string) => void;
};
const NAMED = 2;
/** The link on the card, for the way back. */
export const NET_WORTH = 'net-worth-card';

/** The sum, or the words for why there is none. Never "0 THB" for want of a rate. */
function useSum({withoutRate, ...worth}: NetWorth, profit: LoanProfit): number | string {
  const {accounts} = useLedger(), say = useSay();
  const known = profit.status === 'ok' || accounts.some(({accountId, currency, balance}) => currency === BAHT || (balance && !withoutRate.includes(accountId)));
  return withoutRate.length > 0 && !known ? say('netWorthNone') : totalOf({withoutRate, ...worth}, profit) ?? say('netWorthTooLarge');
}
/** The sum, by which rates, and what is missing from it. */
function Total({worth, loan: {profit}, today}: Pick<WorthProps, 'worth' | 'loan' | 'today'>) {
  const {language} = useLanguage(), {accountOf, baht} = useLedger(), say = useSay(), sayParts = useSayParts(), offline = useContext(OfflineContext), {rateOn, withoutRate} = worth, old = rateOn !== null && isOld(rateOn, today), sum = useSum(worth, profit);
  const missing = withoutRate.map(accountOf).filter(account => account !== undefined), names = missing.slice(0, NAMED).map(({name}) => name).join(', '), more = missing.length - NAMED;
  const date: Record<string, string> = rateOn === null ? {} : {date: dayText(rateOn, language), days: String(daysBetween(rateOn, today))};
  return <>
    {typeof sum === 'string' ? <p>{sum}</p> : <><Main units={sum}/><small className={old ? 'old' : undefined}>{say(rateOn === null ? 'netWorthNote' : old ? 'netWorthOld' : 'netWorthRate', date)}</small></>}
    {profit.status === 'ok' ? <small>{sayParts('loanIncluded', {amount: <Spoken key="amount" text={baht(profit.unsettled).text} spoken={baht(profit.unsettled).spoken}/>})}</small> : profit.status !== 'none' && (profit.status === 'loading' && !offline ? <small>{say('loanLoading')}</small> : <small className="old">{say('loanMissing')}</small>)}
    {missing.length > 0 && <small className="old">{say(more > 0 ? 'notIncludedMore' : 'notIncluded', {accounts: names, count: String(more)})}</small>}
  </>;
}
/**
 * Asks for the loan profit again. It goes with what it was about, and the focus with it to the title, so what came of it is
 * said. Without a connection that happens by itself.
 */
function AskAgain({loan: {profit, busy, retry}, describedBy, speak}: Pick<WorthProps, 'loan' | 'speak'> & {describedBy: string}) {
  const {t} = useLanguage(), say = useSay(), {baht} = useLedger(), offline = useContext(OfflineContext);
  const ask = async () => {
    const found = await retry();
    if (!found || found.status === 'missing') return;
    returnFocus();
    if (found.status === 'ok') speak(say('loanIncluded', {amount: baht(found.unsettled).spoken}));
  };
  return profit.status === 'missing' && !offline && <button className="secondary-button" type="button" aria-busy={busy} aria-describedby={describedBy} onClick={() => {if (!busy) void ask()}}>{t('Try Again', 'ลองอีกครั้ง')}</button>;
}

/**
 * Two figures and their names: the default account, and smaller the net worth. The whole card leads to `address`, where the
 * net worth is explained. Here one word says that something is missing from it, or is still on its way.
 */
export function NetWorthCard({address, worth, loan: {profit}}: Pick<WorthProps, 'worth' | 'loan'> & {address: string}) {
  const {accounts, accountOf, defaultAccountId} = useLedger(), {t} = useLanguage(), say = useSay(), offline = useContext(OfflineContext), sum = useSum(worth, profit), chosen = accountOf(defaultAccountId ?? '');
  // As in the list of accounts: with one account there is no default to speak of.
  const first = chosen && accounts.filter(({archivedAt}) => !archivedAt).length > 1 ? chosen : null, waits = profit.status === 'loading' && !offline;
  const incomplete = worth.withoutRate.length > 0 || profit.status === 'missing' || (profit.status === 'loading' && offline);
  return <div className={first ? 'card summary leads leads-second' : 'card summary leads'}>{first && <DefaultBalance account={first}/>}
    <h2><a id={NET_WORTH} href={address}>{say('netWorth')}<Icon name="next"/></a></h2>
    {typeof sum === 'string' ? <p>{sum}</p> : <Main units={sum} word={waits ? t('Loading', 'กำลังโหลด') : undefined}/>}
    {incomplete && <small className="old">{say('incomplete')}</small>}
  </div>;
}
/** What is in the account that new entries start with. The colour repeats what the sign or the word beside it says. */
function DefaultBalance({account}: {account: Account}) {
  const say = useSay(), {balance} = useLedger(), {name, balance: held = 0} = account;
  return <><h2>{say('defaultLine', {name})}</h2><Figure {...balance(account)} over={held < 0} good={held > 0}/></>;
}

/** The accounts one by one, and the loan profit, with what each comes to in baht. */
export function WorthPage({worth, loan, today, finding, addRate, speak}: WorthProps) {
  const {accounts, baht} = useLedger(), say = useSay(), {profit} = loan, parts = partsOf(accounts, worth), partOf = new Map(parts.map(part => [part.account.accountId, part])), labelId = useId(), offline = useContext(OfflineContext);
  const waits = profit.status === 'loading' && !offline;
  return <>
    <div className="card summary"><h2>{say('total')}</h2><Total worth={worth} loan={loan} today={today}/></div>
    {roundedApart(parts, profit, totalOf(worth, profit)) && <p className="note note-above">{say('roundedApart')}</p>}
    <ByType accounts={parts.map(({account}) => account)} row={account => <PartRow part={partOf.get(account.accountId) as Part} today={today} addRate={finding && isOnline(account.currency) ? undefined : addRate}/>}/>
    {profit.status !== 'none' && <Group><div className="row money money-plain">
      <span className="row-text" id={labelId}>{waits ? <span className="connecting" role="status"><span className="spinner" aria-hidden="true"/>{say('loanLoading')}</span> : say(profit.status === 'ok' ? 'loanProfit' : 'loanMissing')}</span>
      {profit.status === 'ok' ? <span className="row-value"><Spoken text={baht(profit.unsettled).text} spoken={baht(profit.unsettled).spoken}/></span> : <AskAgain loan={loan} describedBy={labelId} speak={speak}/>}
    </div></Group>}
  </>;
}
/** In baht, with the balance in the account's own currency and the rate below. What has no rate is not counted, and says so. */
function PartRow({part: {account, baht: value}, today, addRate}: {part: Part; today: string; addRate?: (currency: string) => void}) {
  const {language} = useLanguage(), {balance, baht, rates} = useLedger(), say = useSay(), rateDay = useRateDay(), own = balance(account), {currency, rateOn, archivedAt} = account;
  const foreign = currency !== BAHT, held = Boolean(account.balance), rate = foreign && held && value !== null && rateOn ? rateOfDay(rates ?? [], currency, rateOn) : undefined;
  const lines: [string, ReactNode][] = [];
  if (archivedAt) lines.push(['archived', say('archivedTag')]);
  if (value === null) lines.push(['none', say(rateOn ? 'netWorthTooLarge' : 'noRateRow')]);
  else if (rate) lines.push(['rate', <RateText key="rate" rate={rate}/>], ['day', isOld(rate.rateOn, today) ? say('dateOld', {date: rateDay(rate), days: String(daysBetween(rate.rateOn, today))}) : rateDay(rate)]);
  else if (foreign && held && rateOn) lines.push(['day', say('valueDate', {date: dayText(rateOn, language)})]);
  const counted = foreign && held && value !== null, main = counted || !foreign ? baht(value ?? 0) : own;
  return <div className="row money money-plain">
    <span className="row-text"><span>{account.name}</span>{lines.map(([key, line]) => <small key={key}>{line}</small>)}</span>
    <span className="row-value"><Spoken text={main.text} spoken={main.spoken}/>{(counted || own.word) && <small>{counted && <Spoken text={own.text} spoken={own.spoken}/>}{counted && own.word && ' · '}{own.word}</small>}</span>
    {addRate && value === null && !rateOn && <button className="secondary-button" type="button" onClick={() => addRate(currency)}>{say('addRateOf', {currency})}</button>}
  </div>;
}
