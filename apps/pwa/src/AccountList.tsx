import type {ReactNode} from 'react';
import {ACCOUNT_TYPES, type Account} from './api.ts';
import {Group} from './fields.tsx';
import {Icon} from './Icon.tsx';
import {type Label, useLanguage} from './language.tsx';
import {Spoken, useLedger} from './money.tsx';
import {useSay} from './wording.ts';

/* Accounts with their balances, for one's own and for the view of another person. Nothing here changes anything. */

export const TYPES: Record<Account['accountType'], Label> = {
  cash: ['Cash', 'เงินสด'], bank: ['Bank', 'ธนาคาร'], card: ['Card', 'บัตร'], loan: ['Loan', 'เงินกู้'], other: ['Other', 'อื่น ๆ'],
};

/** Rows by type of account, then by name. */
export function ByType<T extends Pick<Account, 'accountId' | 'name' | 'accountType'>>({accounts, row}: {accounts: T[]; row: (account: T) => ReactNode}) {
  const {language, t} = useLanguage();
  const sorted = [...accounts].sort((a, b) => a.name.localeCompare(b.name, language));
  return ACCOUNT_TYPES.map(type => ({type, items: sorted.filter(account => account.accountType === type)})).filter(({items}) => items.length)
    .map(({type, items}) => <Group key={type} title={t(...TYPES[type])} list>{items.map(account => <li key={account.accountId}>{row(account)}</li>)}</Group>);
}
/** The balance at the end of a row. */
export function Balance({account}: {account: Account}) {
  const {text, spoken, word} = useLedger().balance(account);
  return <span className="row-value"><Spoken text={text} spoken={spoken}/>{word && <small>{word}</small>}</span>;
}
/** Each account opens its own screen, under this address. */
export function AccountLinks({accounts, address}: {accounts: Account[]; address: string}) {
  return <ByType accounts={accounts} row={account => <a className="row money" href={`${address}/${account.accountId}`}><span className="row-text">{account.name}</span><Balance account={account}/><Icon name="next"/></a>}/>;
}
export function BalanceCard({account}: {account: Account}) {
  const {text, spoken, word} = useLedger().balance(account), say = useSay();
  return <div className="card balance"><h2>{say('balance')}</h2><p><Spoken text={text} spoken={spoken}/></p>{word && <small>{word}</small>}</div>;
}
