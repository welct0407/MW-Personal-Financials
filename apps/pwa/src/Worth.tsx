import {type ReactNode, useContext, useId} from 'react';
import {ByType} from './AccountList.tsx';
import {BAHT} from './amount.ts';
import type {Account, NetWorth} from './api.ts';
import {Main} from './Budgets.tsx';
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
import {type Part, partsOf, roundedApart, totalOf} from './worth.ts';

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

/** What everything comes to, by which rates, and what is missing from it. Never "0 THB" for want of a rate. */
function Total({worth, loan: {profit}, today, loanId}: Pick<WorthProps, 'worth' | 'loan' | 'today'> & {/** For the line about the loan profit. */ loanId?: string}) {
  const {language} = useLanguage(), {accounts, accountOf, baht} = useLedger(), say = useSay(), sayParts = useSayParts(), offline = useContext(OfflineContext), {rateOn, withoutRate} = worth, old = rateOn !== null && isOld(rateOn, today), total = totalOf(worth, profit);
  const missing = withoutRate.map(accountOf).filter(account => account !== undefined), names = missing.slice(0, NAMED).map(({name}) => name).join(', '), more = missing.length - NAMED;
  const known = profit.status === 'ok' || accounts.some(({accountId, currency, balance}) => currency === BAHT || (balance && !withoutRate.includes(accountId)));
  const date: Record<string, string> = rateOn === null ? {} : {date: dayText(rateOn, language), days: String(daysBetween(rateOn, today))};
  return <>
    {withoutRate.length > 0 && !known ? <p>{say('netWorthNone')}</p> : total === null ? <p>{say('netWorthTooLarge')}</p> : <><Main units={total}/><small className={old ? 'old' : undefined}>{say(rateOn === null ? 'netWorthNote' : old ? 'netWorthOld' : 'netWorthRate', date)}</small></>}
    {profit.status === 'ok' ? <small>{sayParts('loanIncluded', {amount: <Spoken key="amount" text={baht(profit.unsettled).text} spoken={baht(profit.unsettled).spoken}/>})}</small> : profit.status !== 'none' && (profit.status === 'loading' && !offline ? <small>{say('loanLoading')}</small> : <small className="old" id={loanId}>{say('loanMissing')}</small>)}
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

/** The whole card leads to `address`. What can be done on it stands above that link. */
export function NetWorthCard({address, addRate, finding, ...figures}: WorthProps & {address: string}) {
  const {accounts, accountOf, defaultAccountId} = useLedger(), say = useSay(), {worth: {withoutRate}, loan, speak} = figures, loanId = useId(), chosen = accountOf(defaultAccountId ?? '');
  const lacking = [...new Set(withoutRate.map(id => accountOf(id)?.currency))].filter(currency => currency !== undefined).filter(currency => !(finding && isOnline(currency)));
  return <div className="card summary leads"><h2><a id={NET_WORTH} href={address}>{say('netWorth')}<Icon name="next"/></a></h2>
    <Total {...figures} loanId={loanId}/>
    {/* As in the list of accounts: with one account there is no default to speak of. */}
    {chosen && accounts.filter(({archivedAt}) => !archivedAt).length > 1 && <DefaultLine account={chosen}/>}
    {(loan.profit.status === 'missing' || (addRate && lacking.length > 0)) && <div className="summary-actions"><AskAgain loan={loan} describedBy={loanId} speak={speak}/>
      {addRate && lacking.map(currency => <button key={currency} className="secondary-button" type="button" onClick={() => addRate(currency)}>{say('addRateOf', {currency})}</button>)}</div>}
  </div>;
}
/** The account that new entries start with, and what is in it. */
function DefaultLine({account}: {account: Account}) {
  const say = useSay(), {balance, about} = useLedger(), {text, spoken, word} = balance(account), {currency, bahtValue, name} = account, baht = currency !== BAHT && account.balance && typeof bahtValue === 'number' ? about(bahtValue, account) : null;
  return <p className="beside"><span>{say('defaultLine', {name})}</span><span className="figure"><span className="whole"><Spoken text={text} spoken={spoken}/></span>{word && <> <small>{word}</small></>}{baht && <> <small><Spoken text={baht.text} spoken={baht.spoken}/></small></>}</span></p>;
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
