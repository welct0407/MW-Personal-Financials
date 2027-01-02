import {createContext, type ReactNode, useContext} from 'react';
import {type Amount, BAHT, GOLD, type Marks, marksOf, SATANG, shownUnits, toAmount, writeAmount, writeShort, writeWeight} from './amount.ts';
import type {Account, Category, Currency, Order, Rate, Transaction} from './api.ts';
import {inOrder, NO_ORDER} from './choices.ts';
import {averageOf, dealOf} from './gold.ts';
import {type Language, useLanguage} from './language.tsx';
import {localDay} from './months.ts';
import type {TileProps} from './Icon.tsx';
import {useSay} from './wording.ts';

export const categoryName = ({nameEn, nameTh}: Category, language: Language): string => (language === 'th' ? nameTh ?? nameEn : nameEn ?? nameTh) ?? '';

/** How this device writes numbers. The digits are always 0 to 9. */
export const marks: Marks = marksOf(new Intl.NumberFormat(undefined, {numberingSystem: 'latn'}).formatToParts(12_345.6));

/**
 * Whose accounts and transactions are shown, the signed-in person's or in a view the other's, and what they are read with.
 * The rates are everybody's; null when they could not be loaded.
 */
export type Ledger = {userId: string; names: Record<string, string>; currencies: Currency[]; accounts: Account[]; categories: Category[]; order: Order; /** Null without one, or while it is archived. */ defaultAccountId: string | null; rates: Rate[] | null};
export const LedgerContext = createContext<Ledger>({userId: '', names: {}, currencies: [], accounts: [], categories: [], order: NO_ORDER, defaultAccountId: null, rates: null});

/** What the default account is while it can be used. */
export const openDefault = (id: string | null, accounts: readonly Account[]): string | null => accounts.some(({accountId, archivedAt}) => accountId === id && !archivedAt) ? id : null;
/** The categories of this person's own order, wherever they stand below each other. */
export function useCategories(): Category[] {
  const {language} = useLanguage(), {categories, order} = useContext(LedgerContext);
  return inOrder(categories, order, (a, b) => categoryName(a, language).localeCompare(categoryName(b, language), language));
}

/** What is seen, and what a screen reader says instead. */
export function Spoken({text, spoken}: {text: ReactNode; spoken: string}) {
  return <><span aria-hidden="true">{text}</span><span className="visually-hidden">{spoken}</span></>;
}
/** A minus sign as wide as the plus sign. */
const MINUS = '\u2212';
export const isDebt = ({accountType}: Pick<Account, 'accountType'>): boolean => accountType === 'card' || accountType === 'loan';

export type Line = {currency: string; units: number; sign: '' | '+' | '-'};
/** A transaction as one row: what it is, the small line under it, and its amounts. The note is only there once it is opened. */
export type Description = {icon: TileProps; title: string; spokenTitle?: string; details: string[]; spokenDetails?: string; lines: Line[]; /** What a screen reader says for the first amount, where its sign is not enough. */ spokenLine?: string; /** What the first amount is, in a word below it. */ word?: string; /** Money that came in or went out. A transfer, an opening balance or a correction is neither. For gold that was sold, in its own account, it is the profit. */ flow?: 'in' | 'out'};

export function useLedger() {
  const {language} = useLanguage(), say = useSay(), ledger = useContext(LedgerContext), {userId, names, currencies, accounts, categories} = ledger;
  const find = (code: string) => currencies.find(currency => currency.code === code);
  const exponent = (code: string) => code === GOLD ? 3 : find(code)?.exponent ?? 2;
  const currencyName = (code: string) => {if (code === GOLD) return say('gold'); const found = find(code); return found ? language === 'th' ? found.nameTh : found.nameEn : code};
  /** The digits, without a sign. Baht is whole wherever it is shown; `exact` is for the sheet where an amount is typed. */
  const digits = (units: number, code: string) => code === BAHT ? writeShort(shownUnits(units, code), exponent(code), marks) : exactDigits(units, code);
  const exactDigits = (units: number, code: string) => code === GOLD ? writeWeight(units, marks) : (code === BAHT ? writeShort : writeAmount)(units, exponent(code), marks);
  /** With its currency. Gold is weighed in baht, so it says each time that it is gold. */
  const named = (digits: string, code: string) => code === GOLD ? say('goldWeight', {weight: digits}) : `${digits} ${code}`;
  const spokenAs = (digits: string, code: string) => code === GOLD ? say('goldSpoken', {weight: digits}) : `${digits} ${currencyName(code)}`;
  /** "1,200 THB", "12.50 USD" or "1.5 baht gold". */
  const money = (units: number, code: string) => named(digits(units, code), code);
  const spoken = (units: number, code: string) => spokenAs(digits(units, code), code);
  /** The same with the satang, when there are any. */
  const exact = (units: number, code: string) => named(exactDigits(units, code), code);
  const accountOf = (id: string) => accounts.find(account => account.accountId === id);
  const nameOf = (id: string | null) => (id && names[id]) ?? '';

  /** The balance as its owner thinks of it: a debt has no sign, but says "Owed". What shows as 0 has neither. */
  function balance({accountType, currency, balance: held = 0}: Pick<Account, 'accountType' | 'currency' | 'balance'>, write = money): {text: string; spoken: string; word: string | null} {
    const units = write === money ? shownUnits(held, currency) : held, negative = units < 0;
    if (isDebt({accountType})) return {text: write(units, currency), spoken: spoken(units, currency), word: negative ? say('owed') : units > 0 ? say('inCredit') : null};
    return {text: `${negative ? MINUS : ''}${write(units, currency)}`, spoken: `${negative ? `${say('spokenMinus')} ` : ''}${spoken(units, currency)}`, word: null};
  }
  /** `inAccount`: the row stands in the list of this account, so a transfer is told from its side. */
  /** `inAccount` and `inCategory`: where every row has the same one, no row says it. */
  function describe(transaction: Transaction, inAccount?: string, inCategory = false): Description {
    const {kind, merchant, entries, originalAmount, originalCurrency, ownerUserId, counterpartyUserId} = transaction;
    const [first] = entries, second = entries.find(entry => entry.lineNo === 2), account = accountOf(first.accountId), currency = account?.currency ?? '';
    const about = (...parts: (string | null | undefined | false)[]) => parts.filter((part): part is string => Boolean(part));
    const line = (units: number, code: string, sign?: Line['sign']): Line => ({currency: code, units, sign: sign ?? (units < 0 ? '-' : '+')});
    const deal = dealOf(transaction, accountOf);
    if (deal) {
      const {mode, goldId, weight, money: paid, moneyId} = deal, sale = mode === 'sell', word = sale ? 'sold' : 'bought', spokenTitle = say(word, {weight: spoken(weight, GOLD)}), {profit, goldPrice} = transaction;
      if (inAccount === goldId) {
        const price = goldPrice ?? averageOf({weight, cost: paid}) ?? 0, each = {icon: {row: word} as const, title: say(word, {weight: digits(weight, GOLD)}), spokenTitle, details: [say('each', {amount: money(price, BAHT)})], spokenDetails: say('each', {amount: spoken(price, BAHT)})};
        // What came of a sale is not known before the list was asked for again.
        if (!sale) return {...each, lines: [line(paid, BAHT, '')]};
        if (profit === undefined) return {...each, lines: []};
        const shown = line(profit, BAHT), sign = signOf(shown);
        return {...each, lines: [shown], word: say(sign === '-' ? 'loss' : 'profit'), spokenLine: say(sign === '-' ? 'lossOf' : 'profitOf', {amount: spoken(profit, BAHT)}), flow: !sign ? undefined : sign === '-' ? 'out' : 'in'};
      }
      // That it is gold stands in the title, so one account is enough.
      return {icon: {row: moneyId ? 'transfer' : 'opening'}, title: say(word, {weight: money(weight, GOLD)}), spokenTitle, details: about(!inAccount && moneyId ? accountOf(moneyId)?.name : accountOf(goldId)?.name), lines: [line(paid, BAHT, inAccount ? sale ? '+' : '-' : '')]};
    }
    if (kind === 'opening' || kind === 'adjustment') return {icon: {row: kind === 'opening' ? 'opening' : 'correction'}, title: say(kind === 'opening' ? 'opening' : 'correction'), details: about(inAccount ? null : account?.name), lines: [line(first.amount, currency)]};
    if (kind !== 'transfer' || !second) {
      const sign = kind === 'expense' ? '-' : '+', lines = [line(originalAmount ?? 0, originalCurrency ?? currency, sign)], category = categories.find(item => item.categoryId === transaction.categoryId);
      if (originalCurrency !== currency) lines.push(line(first.amount, currency, sign));
      // Where it was says more than what for, so that comes first when it is known.
      const name = category ? categoryName(category, language) : '';
      return {icon: {category: category?.icon}, title: merchant ?? name, details: about(inCategory ? null : merchant && name, kind === 'refund' ? say('refundTag') : null, inAccount ? null : account?.name), lines, flow: !signOf(lines[0]) ? undefined : kind === 'expense' ? 'out' : 'in'};
    }
    const icon: TileProps = {row: 'transfer'};
    // Someone else sent it: the only line there is to see is the one in the person's own account.
    if (ownerUserId !== userId) {
      const name = nameOf(ownerUserId);
      return {icon, title: say(inAccount ? 'receivedTitle' : 'receivedFrom', {name}), details: about(say('transfer'), inAccount ? null : account?.name), lines: [line(second.amount, currency)]};
    }
    const target = accountOf(second.accountId), toCurrency = target?.currency ?? second.currency ?? '', two = toCurrency !== currency;
    if (counterpartyUserId) {
      const values = {name: nameOf(counterpartyUserId), account: second.accountName ?? ''};
      return {icon, title: say(inAccount ? 'detailSent' : 'sentTo', values), details: about(say('transfer'), inAccount ? null : account?.name), lines: [line(first.amount, currency), ...(two ? [line(second.amount, toCurrency, '')] : [])]};
    }
    const from = account?.name ?? '', to = target?.name ?? '';
    if (inAccount) return inAccount === second.accountId ? {icon, title: say('transferFrom', {account: from}), details: [], lines: [line(second.amount, toCurrency)]}
      : {icon, title: say('transferTo', {account: to}), details: [], lines: [line(first.amount, currency)]};
    return {icon, title: say('transferNames', {from, to}), spokenTitle: say('transferSpoken', {from, to}), details: about(say('transfer')), lines: [line(first.amount, currency, ''), ...(two ? [line(second.amount, toCurrency, '')] : [])]};
  }
  /** Who else entered a record or changed it last. Nothing about what its owner did, and one name once. */
  const history = ({enteredBy = null, changedBy}: {enteredBy?: string | null; changedBy: string | null}): string | null => {
    const parts = [enteredBy && say('addedBy', {name: nameOf(enteredBy)}), changedBy && changedBy !== enteredBy && say('changedBy', {name: nameOf(changedBy)})].filter(Boolean);
    return parts.length ? parts.join(' · ') : null;
  };
  const signOf = ({units, currency, sign}: Line) => shownUnits(units, currency) ? sign : '';
  return {
    ...ledger, exponent, currencyName, money, spoken, exact, accountOf, nameOf, balance, describe, history,
    /** What a field starts with. Baht has no ".00" there. */
    toField: (units: number, code: string): Amount => code === GOLD ? {...toAmount(units, exponent(code), marks), text: exactDigits(units, code)} : toAmount(units, exponent(code), marks, code === BAHT),
    signed: (units: number, code: string) => `${units < 0 ? MINUS : '+'}${exact(units, code)}`,
    /** Names the amount that the Save button named, or no amount where the two would not be the same. */
    savedText: (units: number, code: string) => code === BAHT && units % SATANG ? say('savedPlain') : say('saved', {amount: money(units, code)}),
    /** The same for one that is kept on this device for now. */
    keptText: (units: number, code: string, word: 'savedHere' | 'noReplyKept') => code === BAHT && units % SATANG ? say('savedHerePlain') : say(word, {amount: money(units, code)}),
    /** Baht that can be below zero, such as after a refund. The two `bare` ones are without the currency. */
    baht: (units: number) => {
      const [seen, heard] = shownUnits(units, BAHT) < 0 ? [MINUS, `${say('spokenMinus')} `] : ['', ''], bare = digits(units, BAHT);
      return {text: `${seen}${money(units, BAHT)}`, spoken: `${heard}${spoken(units, BAHT)}`, bare: `${seen}${bare}`, bareSpoken: `${heard}${bare}`};
    },
    /** A balance in baht. A debt says so beside the balance itself, so here it has no sign. */
    about: (units: number, {accountType}: Pick<Account, 'accountType'>) => {
      const minus = shownUnits(units, BAHT) < 0 && !isDebt({accountType});
      return {text: say('aboutBaht', {amount: `${minus ? MINUS : ''}${money(units, BAHT)}`}), spoken: say('aboutBaht', {amount: `${minus ? `${say('spokenMinus')} ` : ''}${spoken(units, BAHT)}`})};
    },
    /** One side of a rate: "1,000 JPY", but "12.50 USD". */
    rateSide: (units: number, code: string) => {const text = writeShort(units, exponent(code), marks); return {text: named(text, code), spoken: spokenAs(text, code)}},
    lineText: (line: Line) => `${signOf(line) === '-' ? MINUS : signOf(line)}${money(line.units, line.currency)}`,
    lineSpoken: (line: Line) => `${signOf(line) ? `${say(signOf(line) === '-' ? 'spokenOut' : 'spokenIn')}, ` : ''}${spoken(line.units, line.currency)}`,
  };
}

/** Spending leaves and income arrives, as in the list of transactions. More refunds than spending is money that came in, and what shows as 0 is neither. */
export function useMoney(income: boolean) {
  const {lineText, lineSpoken} = useLedger();
  return (units: number) => {
    const flow = !shownUnits(units, BAHT) ? null : (units > 0) === income ? 'in' as const : 'out' as const, line = {currency: BAHT, units: Math.abs(units), sign: flow === 'out' ? '-' as const : '+' as const};
    return {flow, text: lineText(line), spoken: lineSpoken(line)};
  };
}
export function Money({units, income}: {units: number; income: boolean}) {
  const {flow, text, spoken} = useMoney(income)(units);
  return <span className={flow ? `money-${flow}` : undefined}><Spoken text={text} spoken={spoken}/></span>;
}

/** "24 Dec", or in Thai with the Buddhist year where the year differs from today's. */
export function dayText(day: string, language: Language): string {
  const options: Intl.DateTimeFormatOptions = {day: 'numeric', month: 'short', timeZone: 'UTC', ...(day.slice(0, 4) !== localDay().slice(0, 4) && {year: 'numeric'})};
  return new Intl.DateTimeFormat(language === 'th' ? 'th-TH-u-ca-buddhist-nu-latn' : 'en-GB', options).format(new Date(`${day}T00:00:00Z`));
}
