/** What a month's budgets and spending come to on the screen. Budgets are whole baht; spending is exact and rounded once. */
import {BAHT, shownUnits} from './amount.ts';
import type {BudgetMonth, MonthCategory} from './records.ts';

/** `left` is below zero when more was spent than planned. `part` is how much of the budget is used, from 0 to 1. */
export type Standing = {budget: number; spent: number; left: number; part: number};
/** By the spending as it is shown, so budget, spent and left always add up where they stand together. */
export function standing(budget: number, exact: number): Standing {
  const spent = shownUnits(exact, BAHT);
  return {budget, spent, left: budget - spent, part: Math.min(1, Math.max(0, spent / budget))};
}
type Budgeted = MonthCategory & {budget: number};
export const hasBudget = (item: MonthCategory): item is Budgeted => item.budget !== null;
/** Only spending in categories with a budget uses it up. What was spent in the others is `outside`. */
export function summaryOf({categories, totals}: BudgetMonth): {plan: Standing | null; outside: number} {
  const budgeted = categories.filter(hasBudget), inside = budgeted.reduce((sum, {spent}) => sum + spent, 0);
  return {plan: budgeted.length ? standing(totals.budget, inside) : null, outside: shownUnits(totals.spent - inside, BAHT)};
}
/** Those that are over, or have a tenth of the budget or less left: the furthest over first, then the least left. */
export const toWatch = ({categories}: BudgetMonth): Budgeted[] => categories.filter(hasBudget).map(item => ({item, ...standing(item.budget, item.spent)}))
  .filter(({left, budget}) => left * 10 <= budget).sort((a, b) => a.left - b.left).map(({item}) => item);
