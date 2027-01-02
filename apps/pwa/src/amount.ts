/**
 * Amounts as people type and read them, and as whole numbers in the currency's smallest unit (satang, cents, yen).
 * Nothing here uses fractions, and nothing depends on the device: what its number format uses is passed in.
 */

/** The largest amount the database accepts. */
export const MAX_UNITS = 999_999_999_999;
export const BAHT = 'THB', SATANG = 100;
/** The unit of an account that holds gold: one baht of weight, with three decimals. It is no currency to choose, and this code is never shown. */
export const GOLD = 'GLD';
export type Marks = {decimal: '.' | ','; group: string};
/** A comma is a decimal point only where the device's own number format has one. Anywhere else it only groups digits. */
export function marksOf(parts: readonly {type: string; value: string}[]): Marks {
  const value = (type: string) => parts.find(part => part.type === type)?.value;
  const decimal = value('decimal') === ',' ? ',' : '.', group = value('group');
  return {decimal, group: group && group !== decimal ? group : decimal === ',' ? '.' : ','};
}

/** What a field holds: its text, what that means, and why it means nothing. An empty field has no meaning and no problem. */
export type Amount = {text: string; units: number | null; problem: 'unclear' | 'too_big' | null};
export const NO_AMOUNT: Amount = {text: '', units: null, problem: null};

const THAI_ZERO = '๐'.charCodeAt(0);
export const latinDigits = (text: string): string => text.replace(/[๐-๙]/g, digit => String(digit.charCodeAt(0) - THAI_ZERO));
const grouped = (whole: string, group: string): string => whole.replace(/\B(?=(?:\d{3})+$)/g, () => group);

/**
 * Reads what stands in a field. Decimals that the currency does not have are left out. Their mark stays, or the next digit
 * typed would join the whole number: 1.5 would become 15.
 * `whole` is for text that arrives all at once, such as a paste. There, marks that do not fit the device's number format
 * could mean another amount, so the text is kept as it is and has no meaning.
 */
export function readAmount(input: string, exponent: number, {decimal, group}: Marks, whole = false): Amount {
  const text = latinDigits(input).trim();
  if (whole && !fits(text, decimal)) return text ? {text: input, units: null, problem: 'unclear'} : NO_AMOUNT;
  const at = text.indexOf(decimal), digits = (part: string) => part.replace(/\D/g, '');
  const before = digits(at < 0 ? text : text.slice(0, at)), after = at < 0 ? '' : digits(text.slice(at + 1)).slice(0, exponent), point = at >= 0;
  if (!before && !after) return point ? {text: `0${decimal}`, units: null, problem: null} : NO_AMOUNT;
  const units = BigInt((before || '0') + after.padEnd(exponent, '0')), shown = grouped(before.replace(/^0+(?=\d)/, '') || '0', group) + (point ? decimal + after : '');
  return units > MAX_UNITS ? {text: shown, units: null, problem: 'too_big'} : {text: shown, units: Number(units), problem: null};
}
/** What a field says once the person has left it, or chosen another currency: a mark with nothing after it goes. */
export function settleAmount(amount: Amount, exponent: number, marks: Marks): Amount {
  if (amount.problem === 'unclear') return amount;
  if (amount.units === null && !amount.problem) return NO_AMOUNT;
  const read = readAmount(amount.text, exponent, marks);
  return read.text.endsWith(marks.decimal) ? {...read, text: read.text.slice(0, -1)} : read;
}
/** One number, with a currency before or after it at most, and its digits in threes where they are grouped at all. */
function fits(text: string, decimal: string): boolean {
  const [, number] = /^[^\d.,]*([.,]?\d(?:.*\d)?[.,]?)[^\d.,]*$/u.exec(text) ?? [];
  if (number === undefined) return false;
  const [front, ...rest] = number.split(decimal);
  return rest.length < 2 && /^\d*$/.test(rest[0] ?? '') && /^(?:\d*|\d{1,3}([.,\s'’])\d{3}(?:\1\d{3})*)$/u.test(front);
}

/** The number that a search is for, without its sign and written like 1890.50, or null when it is only text. A currency beside it makes it text. */
export function searchNumber(input: string, {decimal}: Marks): string | null {
  const text = latinDigits(input).trim().replace(/^[+\-\u2212]\s*/, '');
  if (/[^\d.,\s'’]/.test(text) || !fits(text, decimal)) return null;
  const [front, after] = text.split(decimal), before = front.replace(/\D/g, '').replace(/^0+(?=\d)/, '') || '0';
  return before.length > 12 || (after ?? '').length > 4 ? null : after ? `${before}.${after}` : before;
}

/** An amount without its sign, with all of its currency's decimals. */
export function writeAmount(units: number, exponent: number, {decimal, group}: Marks): string {
  const digits = String(Math.abs(units)).padStart(exponent + 1, '0'), end = digits.length - exponent;
  return grouped(digits.slice(0, end), group) + (exponent ? decimal + digits.slice(end) : '');
}
/** The same without decimals when they are all zero. */
export const writeShort = (units: number, exponent: number, marks: Marks): string => units % 10 ** exponent ? writeAmount(units, exponent, marks) : writeAmount(units / 10 ** exponent, 0, marks);
/** A weight of gold, in thousandths, without zeros at its end. */
export const writeWeight = (units: number, marks: Marks): string => {const [whole, part] = [writeAmount(units - units % 1_000, 3, marks).slice(0, -4), String(Math.abs(units % 1_000)).padStart(3, '0').replace(/0+$/, '')]; return part ? whole + marks.decimal + part : whole};
/** What a screen shows of an amount: baht is whole there, half a baht going away from zero. What is saved stays exact. */
export const shownUnits = (units: number, currency: string): number => currency === BAHT ? Math.sign(units) * Math.floor((Math.abs(units) + SATANG / 2) / SATANG) * SATANG || 0 : units;
/** What a field starts with. */
export const toAmount = (units: number, exponent: number, marks: Marks, short = false): Amount => ({text: (short ? writeShort : writeAmount)(units, exponent, marks), units, problem: null});

/**
 * The amount in another currency, in the proportion of an exchange really made or of a rate: `from` was worth `to`. Rounded
 * once, half up, to a multiple of `step` smallest units. Null when that is less than `least` or more than can be saved.
 */
export function convert(units: number, from: number | bigint, to: number | bigint, step = 1, least = 1): number | null {
  if (from <= 0) return null;
  const part = BigInt(from) * BigInt(step), result = (2n * BigInt(units) * BigInt(to) + part) / (2n * part) * BigInt(step);
  return result >= least && result <= MAX_UNITS ? Number(result) : null;
}
