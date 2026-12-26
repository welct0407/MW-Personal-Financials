import {createContext, useContext} from 'react';
import {type Marks, marksOf, writeAmount} from './amount.ts';
import type {Account, Category, Currency, Transaction} from './api.ts';
import {type Language, useLanguage} from './language.tsx';
import {useSay} from './wording.ts';

export const categoryName = ({nameEn, nameTh}: Category, language: Language): string => (language === 'th' ? nameTh ?? nameEn : nameEn ?? nameTh) ?? '';

/** How this device writes numbers. The digits are always 0 to 9. */
export const marks: Marks = marksOf(new Intl.NumberFormat(undefined, {numberingSystem: 'latn'}).formatToParts(12_345.6));

/** Whose accounts and transactions are shown, the signed-in person's or in a view the other's, and what they are read with. */
export type Ledger = {userId: string; names: Record<string, string>; currencies: Currency[]; accounts: Account[]; categories: Category[]};
export const LedgerContext = createContext<Ledger>({userId: '', names: {}, currencies: [], accounts: [], categories: []});

/** What is seen, and what a screen reader says instead. */
export function Spoken({text, spoken}: {text: string; spoken: string}) {
  return <><span aria-hidden="true">{text}</span><span className="visually-hidden">{spoken}</span></>;
}
/** A minus sign as wide as the plus sign. */
const MINUS = '\u2212';
export const isDebt = ({accountType}: Pick<Account, 'accountType'>): boolean => accountType === 'card' || accountType === 'loan';

export type Line = {currency: string; units: number; sign: '' | '+' | '-'};
/** A transaction as one row: what it is, the small line under it, and its amounts. */
export type Description = {title: string; spokenTitle?: string; details: string[]; lines: Line[]};

export function useLedger() {
  const {language} = useLanguage(), say = useSay(), ledger = useContext(LedgerContext), {userId, names, currencies, accounts, categories} = ledger;
  const find = (code: string) => currencies.find(currency => currency.code === code);
  const exponent = (code: string) => find(code)?.exponent ?? 2;
  const currencyName = (code: string) => {const found = find(code); return found ? language === 'th' ? found.nameTh : found.nameEn : code};
  /** "1,200.00 THB", without a sign. */
  const money = (units: number, code: string) => `${writeAmount(units, exponent(code), marks)} ${code}`;
  const spoken = (units: number, code: string) => `${writeAmount(units, exponent(code), marks)} ${currencyName(code)}`;
  const accountOf = (id: string) => accounts.find(account => account.accountId === id);
  const nameOf = (id: string | null) => (id && names[id]) ?? '';
  const signed = (units: number, code: string) => `${units < 0 ? MINUS : '+'}${money(units, code)}`;

  /** The balance as its owner thinks of it: a debt has no sign, but says "Owed". */
  function balance({accountType, currency, balance: units = 0}: Pick<Account, 'accountType' | 'currency' | 'balance'>): {text: string; spoken: string; word: string | null} {
    const negative = units < 0;
    if (isDebt({accountType})) return {text: money(units, currency), spoken: spoken(units, currency), word: negative ? say('owed') : units > 0 ? say('inCredit') : null};
    return {text: `${negative ? MINUS : ''}${money(units, currency)}`, spoken: `${negative ? `${say('spokenMinus')} ` : ''}${spoken(units, currency)}`, word: null};
  }
  /** `inAccount`: the row stands in the list of this account, so a transfer is told from its side. */
  function describe(transaction: Transaction, inAccount?: string): Description {
    const {kind, note, entries, originalAmount, originalCurrency, ownerUserId, counterpartyUserId} = transaction;
    const [first] = entries, second = entries.find(entry => entry.lineNo === 2), account = accountOf(first.accountId), currency = account?.currency ?? '';
    const about = (...parts: (string | null | undefined)[]) => parts.filter((part): part is string => Boolean(part));
    const line = (units: number, code: string, sign?: Line['sign']): Line => ({currency: code, units, sign: sign ?? (units < 0 ? '-' : '+')});
    if (kind === 'opening' || kind === 'adjustment') return {title: say(kind === 'opening' ? 'opening' : 'correction'), details: about(note, inAccount ? null : account?.name), lines: [line(first.amount, currency)]};
    if (kind !== 'transfer' || !second) {
      const sign = kind === 'expense' ? '-' : '+', lines = [line(originalAmount ?? 0, originalCurrency ?? currency, sign)], category = categories.find(item => item.categoryId === transaction.categoryId);
      if (originalCurrency !== currency) lines.push(line(first.amount, currency, sign));
      return {title: category ? categoryName(category, language) : '', details: about(kind === 'refund' ? say('refundTag') : null, note, inAccount ? null : account?.name), lines};
    }
    // Someone else sent it: the only line there is to see is the one in the person's own account.
    if (ownerUserId !== userId) {
      const name = nameOf(ownerUserId);
      return {title: say(inAccount ? 'receivedTitle' : 'receivedFrom', {name}), details: about(say('transfer'), inAccount ? null : account?.name, note), lines: [line(second.amount, currency)]};
    }
    const target = accountOf(second.accountId), toCurrency = target?.currency ?? second.currency ?? '', two = toCurrency !== currency;
    if (counterpartyUserId) {
      const values = {name: nameOf(counterpartyUserId), account: second.accountName ?? ''};
      return {title: say(inAccount ? 'detailSent' : 'sentTo', values), details: about(say('transfer'), inAccount ? null : account?.name, note), lines: [line(first.amount, currency), ...(two ? [line(second.amount, toCurrency, '')] : [])]};
    }
    const from = account?.name ?? '', to = target?.name ?? '';
    if (inAccount) return inAccount === second.accountId ? {title: say('transferFrom', {account: from}), details: about(note), lines: [line(second.amount, toCurrency)]}
      : {title: say('transferTo', {account: to}), details: about(note), lines: [line(first.amount, currency)]};
    return {title: say('transferNames', {from, to}), spokenTitle: say('transferSpoken', {from, to}), details: about(say('transfer'), note), lines: [line(first.amount, currency, ''), ...(two ? [line(second.amount, toCurrency, '')] : [])]};
  }
  return {
    ...ledger, exponent, money, spoken, signed, accountOf, nameOf, balance, describe,
    lineText: ({units, currency, sign}: Line) => `${sign === '-' ? MINUS : sign}${money(units, currency)}`,
    lineSpoken: ({units, currency, sign}: Line) => `${sign ? `${say(sign === '-' ? 'spokenOut' : 'spokenIn')}, ` : ''}${spoken(units, currency)}`,
  };
}

/** The date where the device is, as the API writes dates. */
export function localDay(at = new Date(), daysLater = 0): string {
  const day = new Date(at.getFullYear(), at.getMonth(), at.getDate() + daysLater);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map(part => String(part).padStart(2, '0')).join('-');
}
/** "24 Dec", or in Thai with the Buddhist year where the year differs from today's. */
export function dayText(day: string, language: Language): string {
  const options: Intl.DateTimeFormatOptions = {day: 'numeric', month: 'short', timeZone: 'UTC', ...(day.slice(0, 4) !== localDay().slice(0, 4) && {year: 'numeric'})};
  return new Intl.DateTimeFormat(language === 'th' ? 'th-TH-u-ca-buddhist-nu-latn' : 'en-GB', options).format(new Date(`${day}T00:00:00Z`));
}
