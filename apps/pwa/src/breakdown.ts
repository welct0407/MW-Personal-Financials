/** What a month comes to by category, as Overview shows it. Amounts are exact here; each is rounded once, where it is shown. */
import type {MonthLine} from './records.ts';

/** `share` is in whole percent of all that is above zero, 0 for less than half a percent, and null for what has no part in that. It is 100 only for the one that is all there is. */
export type Part = {total: number; lines: (MonthLine & {share: number | null})[]};
/** The largest first. Of the same amount they stand in the person's own order, which is that of `places`. */
export function partOf(lines: readonly MonthLine[], places: readonly string[]): Part {
  const above = lines.reduce((sum, {amount}) => sum + Math.max(0, amount), 0), most = lines.filter(({amount}) => amount > 0).length > 1 ? 99 : 100, place = ({categoryId}: MonthLine) => {const at = places.indexOf(categoryId); return at < 0 ? places.length : at};
  return {
    total: lines.reduce((sum, {amount}) => sum + amount, 0),
    lines: [...lines].sort((a, b) => b.amount - a.amount || place(a) - place(b)).map(line => ({...line, share: line.amount > 0 ? Math.min(most, Math.round(line.amount * 100 / above)) : null})),
  };
}
