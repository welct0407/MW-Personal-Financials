import assert from 'node:assert/strict';
import {test} from 'node:test';
import {inOrder, matching, NO_ORDER, oftenUsed, sameName, splits, startAccount, withTyped} from '../../apps/pwa/src/choices.ts';
import type {Merchant} from '../../apps/pwa/src/records.ts';
import {moved, placeAt, type Rows, scrolledTo, shifts} from '../../apps/pwa/src/sorting.ts';

const category = (categoryId: string, sortOrder: number, kind: 'expense' | 'income' = 'expense') => ({categoryId, kind, sortOrder}), byId = (a: {categoryId: string}, b: {categoryId: string}) => a.categoryId.localeCompare(b.categoryId);
const ids = (list: {categoryId: string}[]) => list.map(({categoryId}) => categoryId).join('');
test('categories stand as the person sorted them, and what they have not placed comes after that in the shared order', () => {
  const all = [category('a', 1), category('b', 2), category('c', 3), category('d', 3), category('n', 9), category('i', 2, 'income')];
  assert.equal(ids(inOrder(all, NO_ORDER, byId)), 'abicdn');
  assert.equal(ids(inOrder(all.filter(({kind}) => kind === 'expense'), {expense: ['c', 'a'], income: []}, byId)), 'cabdn');
  // One that is gone, or belongs to the other list, changes nothing.
  assert.equal(ids(inOrder(all.filter(({kind}) => kind === 'expense'), {expense: ['gone', 'd'], income: ['n']}, byId)), 'dabcn');
});
test('five categories stand on the form, and six rather than hide one', () => assert.deepEqual([5, 6, 7].map(splits), [false, false, true]));
test('a new entry starts with the account it was opened from, then the default, then the one used last', () => {
  const open = [{accountId: 'last'}, {accountId: 'default'}, {accountId: 'here'}];
  assert.deepEqual([startAccount(open, 'here', 'default'), startAccount(open, undefined, 'default'), startAccount(open, undefined, null), startAccount(open, 'gone', 'archived'), startAccount([], 'x', 'y')], ['here', 'default', 'last', 'last', '']);
});

const merchant = (name: string, count: number, lastOn: string, categories: Record<string, number> = {}): Merchant => ({name, count, lastOn, categories: Object.entries(categories).map(([categoryId, count]) => ({categoryId, count}))});
const list = [merchant('Big C', 9, '2026-12-01', {food: 9}), merchant('Shell', 5, '2026-12-20', {car: 5}), merchant('Café Amazon', 5, '2026-12-24', {food: 1, car: 4}), merchant('ร้านก๋วยเตี๋ยว', 2, '2026-12-02', {food: 2})];
test('merchants are offered by how often they were written, for the category first, and are the same in any spelling of capitals', () => {
  assert.deepEqual(oftenUsed(list), ['Big C', 'Café Amazon', 'Shell', 'ร้านก๋วยเตี๋ยว']);
  assert.deepEqual([oftenUsed(list, 'car'), oftenUsed(list, 'none')], [['Shell', 'Café Amazon'], []]);
  assert.deepEqual([sameName('BIG c', 'Big C'), sameName('Cafe\u0301', 'Café'), sameName('Big C', 'BigC')], [true, true, false]);
});
test('typing finds a merchant anywhere in its name, the ones that begin with it first', () => {
  assert.deepEqual([matching(list, 'c'), matching(list, 'ก๋วย'), matching(list, 'zzz')], [['Big C', 'Café Amazon'].sort((a, b) => Number(b.startsWith('C')) - Number(a.startsWith('C'))), ['ร้านก๋วยเตี๋ยว'], []]);
});
test('what still waits on the device counts, and takes nothing away from the list it came with', () => {
  const all = withTyped(list, [{name: 'big c', categoryId: 'food', on: '2026-12-25'}, {name: 'New', categoryId: 'car', on: '2026-12-25'}]);
  assert.deepEqual(all.find(({name}) => name === 'big c'), merchant('big c', 10, '2026-12-25', {food: 10}));
  assert.deepEqual(all.find(({name}) => name === 'New'), merchant('New', 1, '2026-12-25', {car: 1}));
  assert.deepEqual([all.length, list[0].count], [5, 9]);
});

test('while a row is dragged the others make room, and the line stays under the fifth place', () => {
  const rows: Rows = {ids: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], heights: [40, 40, 40, 40, 60, 40, 40], line: 20};
  assert.deepEqual(moved(rows.ids, 'a', 2), ['b', 'c', 'a', 'd', 'e', 'f', 'g']);
  const {rows: far, line} = shifts(rows, moved(rows.ids, 'e', 5));
  // The taller fifth goes below the line and the next row, which comes up above the line.
  assert.deepEqual([far.get('a'), far.get('e'), far.get('f'), far.get('g'), line], [0, 60, -80, 0, -20]);
  assert.deepEqual([-500, -61, -59, 0, 25, 41, 900].map(by => placeAt(rows, 'c', by)), [0, 0, 1, 2, 3, 3, 6]);
});
test('a list that goes on by itself is as fast on a slow screen as on a quick one, and never jumps', () => {
  // As in a browser that keeps whole pixels only.
  const after = (steps: number, near: number) => {
    let going: ReturnType<typeof scrolledTo> | null = null, place = 2_000;
    for (let step = 0; step <= steps; step++) {going = scrolledTo(going, {at: 5_000 + step * 1_000 / steps, place}, near); place = Math.trunc(going.place)}
    return place - 2_000;
  };
  for (const steps of [7, 60, 120]) for (const [near, far] of [[1, 840], [-1, -840], [.5, 420], [.02, 16.8]]) assert.ok(Math.abs(after(steps, near) - far) <= 1, `${steps} steps, ${near}: ${after(steps, near)}`);
  // The first step has no time before it, one after a standstill counts as a short one, and a list moved otherwise goes on from there.
  assert.deepEqual(scrolledTo(null, {at: 9_000, place: 40}, 1), {at: 9_000, place: 40});
  assert.deepEqual(scrolledTo({at: 1_000, place: 40.5}, {at: 9_000, place: 40}, 1), {at: 9_000, place: 166.5});
  assert.deepEqual(scrolledTo({at: 1_000, place: 90.5}, {at: 1_100, place: 40}, 1), {at: 1_100, place: 124});
});
