import assert from 'node:assert/strict';
import {test} from 'node:test';
import {standing, summaryOf, toWatch} from '../../apps/pwa/src/budgets.ts';
import type {MonthCategory} from '../../apps/pwa/src/records.ts';

const item = (categoryId: string, budget: number | null, spent: number): MonthCategory => ({categoryId, budget: budget === null ? null : budget * 100, budgetId: null, version: null, from: null, until: null, spent, count: spent ? 1 : 0, changedBy: null});
const month = (...categories: MonthCategory[]) => ({month: '2026-12', categories, estimateCount: 0, totals: {budget: categories.reduce((sum, {budget}) => sum + (budget ?? 0), 0), spent: categories.reduce((sum, {spent}) => sum + spent, 0)}});

test('what is left goes by the spending as it is shown, so a row always adds up', () => {
  assert.deepEqual(standing(500_000, 430_050), {budget: 500_000, spent: 430_100, left: 69_900, part: 430_100 / 500_000});
  assert.deepEqual(standing(600_000, 430_075), {budget: 600_000, spent: 430_100, left: 169_900, part: 430_100 / 600_000});
  // Exactly used up is not over, and neither is less than half a baht more.
  assert.equal(standing(100_000, 100_000).left, 0);
  assert.equal(standing(100_000, 100_049).left, 0);
  assert.equal(standing(100_000, 100_050).left, -100);
});
test('after a refund more can be left than was planned, and the bar is empty, never longer than its place', () => {
  assert.deepEqual(standing(500_000, -51_000), {budget: 500_000, spent: -51_000, left: 551_000, part: 0});
  assert.equal(standing(100, 999_999_999_900).part, 1);
});
test('only spending in categories with a budget uses it up, and the exact sum is rounded once', () => {
  assert.deepEqual(summaryOf(month(item('a', 1_000, 10_050), item('b', 2_000, 20_050), item('c', null, 5_049))), {plan: standing(300_000, 30_100), outside: 5_000});
  assert.deepEqual(summaryOf(month(item('a', 1_000, 0), item('c', null, -70_000))), {plan: standing(100_000, 0), outside: -70_000});
  assert.deepEqual(summaryOf(month(item('c', null, 123_450))), {plan: null, outside: 123_500});
  assert.deepEqual(summaryOf(month()), {plan: null, outside: 0});
});
test('to watch: what is over, the furthest first, then what has a tenth or less left', () => {
  const watched = toWatch(month(item('tenth', 1_000, 90_000), item('more', 1_000, 89_900), item('over', 1_000, 100_100), item('none', null, 999_900), item('far', 1_000, 500_000), item('used up', 1_000, 100_000)));
  assert.deepEqual(watched.map(({categoryId}) => categoryId), ['far', 'over', 'used up', 'tenth']);
});
