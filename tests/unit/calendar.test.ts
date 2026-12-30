import assert from 'node:assert/strict';
import {test} from 'node:test';
import {byKey, type Draft, inMonth, longDay, periodText, tapped, weekdays, weeksOf, within} from '../../apps/pwa/src/calendar.ts';

test('a month is whole weeks from Monday in English and from Sunday in Thai', () => {
  assert.deepEqual([weekdays('en'), weekdays('th').length, weekdays('th')[0]], [['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], 7, '\u0e2d\u0e32']);
  // 1 December 2026 is a Tuesday, 1 February 2026 a Sunday.
  const shape = (month: string, language: 'en' | 'th') => weeksOf(month, language).map(week => week.length);
  assert.deepEqual([shape('2026-12', 'en'), shape('2026-12', 'th'), shape('2026-02', 'en'), shape('2026-02', 'th'), shape('2026-08', 'en')], [[6, 7, 7, 7, 4], [5, 7, 7, 7, 5], [1, 7, 7, 7, 6], [7, 7, 7, 7], [2, 7, 7, 7, 7, 1]]);
  assert.deepEqual(weeksOf('2024-02', 'en').flat(), Array.from({length: 29}, (_, index) => `2024-02-${String(index + 1).padStart(2, '0')}`));
});
test('the first tap begins a period and the second ends it, an earlier one begins anew, and one day is enough', () => {
  const after = (...days: string[]) => {const {period, open} = days.map(day => `2026-12-${day}`).reduce<Draft>(tapped, {period: null, open: false}); return [period?.from.slice(8), period?.to.slice(8), open]};
  assert.deepEqual([after('10'), after('10', '15'), after('10', '10'), after('10', '05'), after('10', '05', '20'), after('10', '15', '20'), after('10', '15', '12')], [['10', '10', true], ['10', '15', false], ['10', '10', false], ['05', '05', true], ['05', '20', false], ['20', '20', true], ['12', '12', true]]);
});
test('the keys go by day, week and month, and never out of what can be chosen', () => {
  const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'], from = (day: string, language: 'en' | 'th') => keys.map(key => byKey(key, day, language)?.slice(5));
  // A Thursday.
  assert.deepEqual(from('2026-12-31', 'en'), ['12-30', '01-01', '12-24', '01-07', '12-28', '01-03', '11-30', '01-31']);
  assert.deepEqual(from('2026-12-31', 'th').slice(4, 6), ['12-27', '01-02']);
  assert.deepEqual([byKey('Enter', '2026-12-31', 'en'), byKey('a', '2026-12-31', 'en'), byKey('PageDown', '2024-01-31', 'en'), inMonth('2026-03-31', '2025-02')], [null, null, '2024-02-29', '2025-02-28']);
  assert.deepEqual([within('1999-12-31', '2026-12-28'), within('2027-01-01', '2026-12-28'), within('2026-12-01', '2026-12-28')], ['2000-01-01', '2026-12-28', '2026-12-01']);
});
test('a period reads as short as it can, in Thai with the Buddhist year', () => {
  const text = (from: string, to: string, language: 'en' | 'th' = 'en') => periodText({from, to}, language, '2026-12-28').replace(/\s/g, ' ');
  assert.deepEqual([text('2026-12-01', '2026-12-15'), text('2026-12-15', '2026-12-15'), text('2026-11-30', '2026-12-15')], ['1 \u2013 15 Dec', '15 Dec', '30 Nov \u2013 15 Dec']);
  assert.match(text('2025-12-30', '2026-01-02'), /2025.*2026/);
  assert.match(text('2025-12-30', '2026-01-02', 'th'), /2568.*2569/);
  assert.deepEqual([longDay('2026-12-24', 'en').replace(',', ''), longDay('2026-12-24', 'th').endsWith('2569')], ['Thursday 24 December 2026', true]);
});
