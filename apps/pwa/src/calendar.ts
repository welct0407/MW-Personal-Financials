import type {Language} from './labels.ts';
import {localDay, monthLater, monthOf} from './months.ts';

/* A month as a calendar, and a period chosen in it. Days are written YYYY-MM-DD, and no clock or time zone can move them. */

/** The earliest day the API takes. */
export const FIRST_DAY = '2000-01-01';
/** Both days belong to it. One day alone has it twice. */
export type Period = {from: string; to: string};
/** `open`: only its first day was tapped, so the next tap can end it. */
export type Draft = {period: Period | null; open: boolean};

const at = (day: string) => new Date(`${day}T00:00:00Z`), written = (date: Date) => date.toISOString().slice(0, 10);
export function dayLater(day: string, by: number): string {
  const date = at(day);
  date.setUTCDate(date.getUTCDate() + by);
  return written(date);
}
/** The same day in another month, or the last one there is. */
export function inMonth(day: string, month: string): string {
  const last = dayLater(`${monthLater(month, 1)}-01`, -1), same = month + day.slice(7);
  return same < last ? same : last;
}
export const within = (day: string, last: string): string => day < FIRST_DAY ? FIRST_DAY : day > last ? last : day;
/** The weekday a week starts with, 0 for Sunday: in Thailand that one, in Britain, whose English this app writes, Monday. */
const weekStart = (language: Language) => language === 'th' ? 0 : 1;
/** How many days of its week come before this one. */
export const before = (day: string, language: Language) => (at(day).getUTCDay() - weekStart(language) + 7) % 7;
/** The weeks of a month, without the days of other months. */
export function weeksOf(month: string, language: Language): string[][] {
  const weeks: string[][] = [];
  for (let day = `${month}-01`; monthOf(day) === month; day = dayLater(day, 1)) if (weeks.length && before(day, language)) weeks[weeks.length - 1].push(day); else weeks.push([day]);
  return weeks;
}
/** Where a key leads from a day, or null for any other key. */
export function byKey(key: string, day: string, language: Language): string | null {
  const steps: Record<string, number> = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -before(day, language), End: 6 - before(day, language)};
  if (key === 'PageUp' || key === 'PageDown') return inMonth(day, monthLater(monthOf(day), key === 'PageUp' ? -1 : 1));
  return key in steps ? dayLater(day, steps[key]) : null;
}
/** The first tap begins a period, the second ends it. One before the first begins it anew, and so does one after it was complete. */
export const tapped = ({period, open}: Draft, day: string): Draft => open && period && day >= period.from ? {period: {from: period.from, to: day}, open: false} : {period: {from: day, to: day}, open: true};

const locale = (language: Language) => language === 'th' ? 'th-TH-u-ca-buddhist-nu-latn' : 'en-GB';
/** The weekdays in their order, in one or two letters. In full they are part of the name of each day. */
export function weekdays(language: Language): string[] {
  const text = new Intl.DateTimeFormat(locale(language), {weekday: language === 'th' ? 'narrow' : 'short', timeZone: 'UTC'});
  // 5 January 2020 was a Sunday.
  return Array.from({length: 7}, (_, index) => text.format(at(dayLater('2020-01-05', weekStart(language) + index))));
}
/** "Thursday, 24 December 2026", for a screen reader. */
export const longDay = (day: string, language: Language): string => new Intl.DateTimeFormat(locale(language), {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}).format(at(day));
/** "1 – 15 Dec", with the year where one of them is not this year's. */
export function periodText({from, to}: Period, language: Language, today = localDay()): string {
  const year = [from, to].some(day => day.slice(0, 4) !== today.slice(0, 4)) ? {year: 'numeric'} as const : {};
  return new Intl.DateTimeFormat(locale(language), {day: 'numeric', month: 'short', ...year, timeZone: 'UTC'}).formatRange(at(from), at(to));
}
