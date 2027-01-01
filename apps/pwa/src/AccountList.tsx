import type {ReactNode} from 'react';
import {BAHT} from './amount.ts';
import {AccountLogo} from './AccountLogo.tsx';
import {ACCOUNT_TYPES, type Account} from './api.ts';
import {Group} from './fields.tsx';
import {isGold} from './gold.ts';
import {Icon} from './Icon.tsx';
import {type Label, useLanguage} from './language.tsx';
import {dayText, Spoken, useLedger} from './money.tsx';
import {localDay} from './months.ts';
import {RateText} from './Rates.tsx';
import {daysBetween, isOld, rateOfDay} from './rates.ts';
import {useSay, useSayParts} from './wording.ts';

/* Accounts with their balances, for one's own and for the view of another person. Nothing here changes anything. */

export const TYPES: Record<Account['accountType'], Label> = {
  cash: ['Cash', 'เงินสด'], bank: ['Bank', 'ธนาคาร'], gold: ['Gold', 'ทองคำ'], card: ['Card', 'บัตร'], loan: ['Loan', 'เงินกู้'], other: ['Other', 'อื่น ๆ'],
};

/** Rows by type of account, then by name. */
export function ByType<T extends Pick<Account, 'accountId' | 'name' | 'accountType'>>({accounts, row}: {accounts: T[]; row: (account: T) => ReactNode}) {
  const {language, t} = useLanguage();
  const sorted = [...accounts].sort((a, b) => a.name.localeCompare(b.name, language));
  return ACCOUNT_TYPES.map(type => ({type, items: sorted.filter(account => account.accountType === type)})).filter(({items}) => items.length)
    .map(({type, items}) => <Group key={type} title={t(...TYPES[type])} list>{items.map(account => <li key={account.accountId}>{row(account)}</li>)}</Group>);
}
/** The balance at the end of a row. Gold also says what it is worth. */
export function Balance({account}: {account: Account}) {
  const {balance, baht} = useLedger(), {text, spoken, word} = balance(account), worth = isGold(account) && typeof account.bahtValue === 'number' ? baht(account.bahtValue) : null;
  return <span className="row-value"><Spoken text={text} spoken={spoken}/>{word && <small>{word}</small>}{worth && <small><Spoken text={worth.text} spoken={worth.spoken}/></small>}</span>;
}
/** Each account opens its own screen, under this address. */
export function AccountLinks({accounts, address, marked}: {accounts: Account[]; address: string; /** The default account, where there is a choice. */ marked?: string | null}) {
  const say = useSay();
  return <ByType accounts={accounts} row={account => <a className="row money" href={`${address}/${account.accountId}`}><AccountLogo account={account}/><span className="row-text"><span>{account.name}</span>{account.accountId === marked && <small className="mark">{say('defaultMark')}</small>}</span><Balance account={account}/><Icon name="next"/></a>}/>;
}
export function BalanceCard({account}: {account: Account}) {
  const {text, spoken, word} = useLedger().balance(account), say = useSay();
  return <div className="card balance"><div className="balance-of"><AccountLogo account={account}/><h2>{say('balance')}</h2></div><p><Spoken text={text} spoken={spoken}/></p>{word && <small>{word}</small>}{account.currency !== BAHT && <Value account={account}/>}</div>;
}
/** What the balance is worth in baht, and by which rate. Never "0 THB" for want of one. */
function Value({account}: {account: Account}) {
  const {language} = useLanguage(), {about, rates} = useLedger(), say = useSay(), sayParts = useSayParts(), {currency, bahtValue, rateOn} = account;
  if (rateOn === null) return <small>{say('valueNone', {currency})}</small>;
  // Not loaded yet, or too large to be exact.
  if (!rateOn || typeof bahtValue !== 'number') return null;
  const {text, spoken} = about(bahtValue, account), rate = rateOfDay(rates ?? [], currency, rateOn), old = isOld(rateOn, localDay()), date = dayText(rateOn, language);
  return <><p className="about"><Spoken text={text} spoken={spoken}/></p>
    <small className={rate && old ? 'old' : undefined}>{rate ? sayParts(old ? 'valueRateOld' : 'valueRate', {rate: <RateText rate={rate}/>, date, days: String(daysBetween(rateOn, localDay()))}) : say('valueDate', {date})}</small></>;
}
