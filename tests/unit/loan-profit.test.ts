import assert from 'node:assert/strict';
import {test} from 'node:test';
import {owedIn, profitIn, unsettledOf} from '../../services/api/loan-profit.ts';

const row = (loginEmail: unknown, netProfitEarned: unknown = '1000.00', completedSettlement: unknown = '400') => ({loginEmail, netProfitEarned, completedSettlement});

test('what is not paid out yet is exact, and rounded once, half away from zero', () => {
  for (const [earned, paid, satang] of [
    ['1234.56', '0', 123_456], ['1234.56', '234.56', 100_000], ['0', '0', 0], ['-0', '0', 0], ['100', '250.5', -15_050], ['-20.10', '-5', -1_510],
    // A half goes away from zero, and only the difference is rounded: 0.004 less -0.004 is a satang.
    ['0.005', '0', 1], ['0.0049999999999999999999', '0', 0], ['-0.005', '0', -1], ['0', '0.0050', -1], ['0.004', '-0.004', 1], ['1.005', '0.005', 100],
    // More digits than a number of JavaScript has.
    ['90071992547409.910000000000000000001', '90071992547409.91', 0], ['12345678901.2349999999999999', '0', 1_234_567_890_123],
  ] as const) assert.equal(unsettledOf(earned, paid), satang, `${earned} - ${paid}`);
  assert.ok(Object.is(unsettledOf('-0.001', '0'), 0));
});
test('a figure that is not a plain decimal is none', () => {
  for (const wrong of ['', ' 1', '1 ', '+1', '1.', '.5', '1,000', '1e3', 'NaN', 'Infinity', '0x10', '--1', '๑', '9'.repeat(61), '99999999999999999', 12, null, undefined, {}]) {
    assert.throws(() => unsettledOf(wrong, '0'), {outcome: 'answer'}, String(wrong));
    assert.throws(() => unsettledOf('0', wrong), {outcome: 'answer'}, String(wrong));
  }
});
test('the row is the one with the email, whatever its capitals and spaces', () => {
  const others = [row('bo@example.test', '7'), row(null, 'x'), {label: 'no email'}];
  assert.deepEqual(profitIn({ok: true, items: [...others, row('  Ann@Example.TEST ')], nextCursor: null}, 'ann@example.test'), {status: 'ok', unsettled: 60_000});
  assert.deepEqual(profitIn({items: others}, 'ann@example.test'), {status: 'none'});
  assert.deepEqual(profitIn({items: []}, 'ann@example.test'), {status: 'none'});
  // Two with one email: nobody can say which.
  assert.deepEqual(profitIn({items: [row('ann@example.test'), row('ANN@example.test')]}, 'ann@example.test'), {status: 'none'});
  for (const near of ['ann@example.test.example', 'xann@example.test', 'ann@example', '']) assert.deepEqual(profitIn({items: [row(near)]}, 'ann@example.test'), {status: 'none'}, near);
});
test('an answer of another shape, or a list that goes on, is no answer', () => {
  for (const wrong of [null, [], 'x', 1, {}, {items: null}, {items: {}}, {items: [null]}, {items: ['x']}, {items: [row('ann@example.test')], nextCursor: 'more'}, {items: [row('ann@example.test', null)]}, {items: [row('ann@example.test', '1', undefined)].map(item => ({...item, completedSettlement: null}))}]) {
    assert.throws(() => profitIn(wrong, 'ann@example.test'), {outcome: 'answer'}, JSON.stringify(wrong));
  }
});
test('what is owed is that of the one holder with the name, and nothing when it is zero', () => {
  const holder = (label: unknown, reimbursementDue: unknown, currentBalance = '5') => ({id: 'x', label, currentBalance, businessCashHeld: '5', reimbursementDue}), others = [holder('Bo', '7'), holder(null, 'x'), holder('Ann Lee', '9')];
  for (const [label, due, owed] of [['Ann', '1250.50', {status: 'ok', amount: 125_050}], [' ANN ', '0.005', {status: 'ok', amount: 1}], ['ann', '0', {status: 'none'}], ['Ann', '0.00', {status: 'none'}], ['Ann', '0.004', {status: 'none'}]] as const) assert.deepEqual(owedIn({ok: true, holders: [...others, holder(label, due)]}, 'Ann '), owed, `${label} ${due}`);
  for (const [holders, outcome] of [[others, 'no_holder'], [[], 'no_holder'], [[holder('Ann', '1'), holder('ann ', '1')], 'many_holders'], [[holder('Ann', null)], 'answer'], [[holder('Ann', '-1')], 'answer'], [[holder('Ann', '1,000')], 'answer'], [[holder('Ann', 5)], 'answer'], [[holder('Ann', '99999999999999999')], 'answer'], [[null], 'answer'], [null, 'answer'], [{}, 'answer']] as const) {
    assert.throws(() => owedIn({holders}, 'Ann'), {outcome}, JSON.stringify(holders));
  }
  for (const wrong of [null, [], 'x', {}]) assert.throws(() => owedIn(wrong, 'Ann'), {outcome: 'answer'});
  // The same name with other spaces, or with its letters written another way.
  assert.deepEqual(owedIn({holders: [holder('Zoe\u0308 \u00a0Lee', '1')]}, 'Zo\u00eb Lee'), {status: 'ok', amount: 100});
});
