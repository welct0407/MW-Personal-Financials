import type {Language} from './labels.ts';

/* Months as YYYY-MM. Which one is "now" is decided by the date where the device is, never by the API. */

/** The earliest one the API knows, and how many after this one it still accepts. */
export const FIRST_MONTH = '2000-01', AHEAD = 12;
/** How many earlier ones the list offers. Any other is reached with the buttons beside it. */
const BACK = 24;
/** The date where the device is, as the API writes dates. */
export function localDay(at = new Date(), daysLater = 0): string {
  const day = new Date(at.getFullYear(), at.getMonth(), at.getDate() + daysLater);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()].map(part => String(part).padStart(2, '0')).join('-');
}
export const monthOf = (day: string): string => day.slice(0, 7);
/** Calculates with the numbers alone, so no clock and no time zone can move it. */
export function monthLater(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number), all = year * 12 + number - 1 + by;
  return `${String(Math.floor(all / 12)).padStart(4, '0')}-${String(all % 12 + 1).padStart(2, '0')}`;
}
export const isShown = (month: string, now: string): boolean => /^\d{4}-(?:0[1-9]|1[0-2])$/.test(month) && month >= FIRST_MONTH && month <= monthLater(now, AHEAD);
/** The months to choose from, the newest first, with the one on the screen always among them. */
export function monthChoices(month: string, now: string): string[] {
  const near = Array.from({length: AHEAD + BACK + 1}, (_, index) => monthLater(now, AHEAD - index)).filter(item => item >= FIRST_MONTH);
  return near.includes(month) ? near : [...near, month].sort().reverse();
}
const FORMS = {long: {month: 'long', year: 'numeric'}, short: {month: 'short', year: 'numeric'}, name: {month: 'short'}} as const;
/** "December 2026", "Dec 2026" or "Dec", in Thai with the Buddhist year. */
export const monthText = (month: string, language: Language, form: keyof typeof FORMS = 'long'): string =>
  new Intl.DateTimeFormat(language === 'th' ? 'th-TH-u-ca-buddhist-nu-latn' : 'en-GB', {...FORMS[form], timeZone: 'UTC'}).format(new Date(`${month}-01T00:00:00Z`));
/** How long until the date changes where the device is. A little more, so that it has really changed by then. */
export const untilMidnight = (at = new Date()): number => new Date(at.getFullYear(), at.getMonth(), at.getDate() + 1).getTime() - at.getTime() + 500;
