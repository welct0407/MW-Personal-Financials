import assert from 'node:assert/strict';
import {test} from 'node:test';
import {partOf} from '../../apps/pwa/src/breakdown.ts';

const lines = (amounts: Record<string, number>) => Object.entries(amounts).map(([categoryId, amount]) => ({categoryId, amount, count: 1}));
const shares = (amounts: Record<string, number>, places: string[] = []) => partOf(lines(amounts), places).lines.map(({categoryId, share}) => `${categoryId} ${share}`).join(', ');

test('the largest comes first, and of the same amount the one that the person put first', () => {
  assert.equal(shares({a: 100, b: 300, c: 100, d: 500}, ['c', 'a', 'b', 'd']), 'd 50, b 30, c 10, a 10');
  // One that is not known here yet comes after those that are.
  assert.equal(shares({x: 100, a: 100}, ['a']), 'a 50, x 50');
});
test('a share is of what is above zero, in whole percent, and one below half a percent is told apart from none', () => {
  // More came back than was spent: that has no share, and takes nothing from the others.
  assert.equal(shares({food: 7_500, trips: 2_500, back: -90_000, even: 0}), 'food 75, trips 25, even null, back null');
  assert.equal(shares({most: 99_600, half: 500, less: 499}), 'most 99, half 0, less 0');
  assert.equal(shares({most: 99_500, half: 500, less: 0}), 'most 99, half 1, less null');
  // All of it is only what stands alone.
  assert.equal(shares({most: 99_900, less: 100}), 'most 99, less 0');
  assert.equal(shares({one: 1}), 'one 100');
  assert.equal(shares({one: 1, back: -5}), 'one 100, back null');
  assert.equal(shares({back: -5}), 'back null');
  assert.equal(shares({huge: 900_719_925_474_000, same: 900_719_925_474_000}), 'huge 50, same 50');
});
test('the total is the exact sum, with refunds taken off, and nothing is nothing', () => {
  assert.equal(partOf(lines({a: 10_050, b: -20_025}), []).total, -9_975);
  assert.deepEqual(partOf([], []), {total: 0, lines: []});
});
