import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {test} from 'node:test';
import {AHEAD, isShown, localDay, monthChoices, monthLater, monthOf, monthText, untilMidnight} from '../../apps/pwa/src/months.ts';
import {isMonth} from '../../services/api/formats.ts';

test('one month follows the other, also over the turn of a year', () => {
  assert.deepEqual([-1, 0, 1, 12, -12].map(by => monthLater('2026-12', by)), ['2026-11', '2026-12', '2027-01', '2027-12', '2025-12']);
  assert.deepEqual([-1, 1, -13].map(by => monthLater('2027-01', by)), ['2026-12', '2027-02', '2025-12']);
  assert.equal(monthLater('2000-01', 11), '2000-12');
});
test('the months to choose from go a year ahead and two back, and always have the one that is shown', () => {
  const near = monthChoices('2026-12', '2026-12');
  assert.deepEqual([near.length, near[0], near[AHEAD], near.at(-1)], [37, '2027-12', '2026-12', '2024-12']);
  const far = monthChoices('2003-05', '2026-12');
  assert.deepEqual([far.length, far.at(-1), far.at(-2)], [38, '2003-05', '2024-12']);
  assert.equal(monthChoices('2000-03', '2001-02').at(-1), '2000-01');
});
test('an address can only name a month that the API knows', () => {
  for (const month of ['2000-01', '2026-12', '2027-12']) assert.ok(isShown(month, '2026-12'), month);
  for (const month of ['1999-12', '2028-01', '2026-13', '2026-00', '2026-1', '2026-12-01', '', 'x']) assert.ok(!isShown(month, '2026-12'), month);
  // The furthest one ahead on this device is one that the API takes, too.
  assert.ok(isMonth(monthLater(monthOf(localDay()), AHEAD)));
});
test('months are named in full, briefly and in the Thai calendar', () => {
  assert.deepEqual((['long', 'short', 'name'] as const).map(form => monthText('2026-12', 'en', form)), ['December 2026', 'Dec 2026', 'Dec']);
  assert.deepEqual((['long', 'short', 'name'] as const).map(form => monthText('2027-01', 'th', form)), ['มกราคม 2570', 'ม.ค. 2570', 'ม.ค.']);
});

// The zone of a running process cannot be changed reliably, so each has a process of its own, with the clock as given.
const at = (zone: string, ...clocks: string[]) => JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e',
  `import {localDay, monthOf, monthText, untilMidnight} from ${JSON.stringify(new URL('../../apps/pwa/src/months.ts', import.meta.url).href)};
  console.log(JSON.stringify(${JSON.stringify(clocks)}.map(clock => {const at = new Date(clock), day = localDay(at); return [day, monthText(monthOf(day), 'en'), localDay(new Date(at.getTime() + untilMidnight(at)))]})));`],
  {env: {...process.env, TZ: zone}, encoding: 'utf8'}));
test('the month is that of the date where the device is, at the turn of a month and of a year', () => {
  // The same two moments: a second before and at midnight in Bangkok.
  const turn = ['2026-12-31T16:59:59Z', '2026-12-31T17:00:00Z'];
  assert.deepEqual(at('Asia/Bangkok', ...turn), [['2026-12-31', 'December 2026', '2027-01-01'], ['2027-01-01', 'January 2027', '2027-01-02']]);
  assert.deepEqual(at('America/Los_Angeles', ...turn), [['2026-12-31', 'December 2026', '2027-01-01'], ['2026-12-31', 'December 2026', '2027-01-01']]);
  assert.deepEqual(at('Pacific/Kiritimati', '2026-11-30T09:59:59Z', '2026-11-30T10:00:00Z'), [['2026-11-30', 'November 2026', '2026-12-01'], ['2026-12-01', 'December 2026', '2026-12-02']]);
  // The day that the clocks change is an hour shorter or longer, and in some places has no midnight at all.
  assert.deepEqual(at('Europe/London', '2026-10-25T00:30:00Z', '2026-03-29T00:30:00Z').map(([day, , next]: string[]) => [day, next]), [['2026-10-25', '2026-10-26'], ['2026-03-29', '2026-03-30']]);
  assert.deepEqual(at('Africa/Cairo', '2026-04-23T21:30:00Z').map(([day, , next]: string[]) => [day, next]), [['2026-04-23', '2026-04-24']]);
  assert.ok(untilMidnight() > 0 && untilMidnight() <= 25 * 3_600_000 + 500);
});
