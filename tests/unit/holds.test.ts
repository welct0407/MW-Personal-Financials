import assert from 'node:assert/strict';
import {mock, test} from 'node:test';
import {cameBack, hold, holdWhile, isFree, touched} from '../../apps/pwa/src/holds.ts';

const later = (seconds: number) => mock.timers.tick(seconds * 1000);
test('a new version waits for what would be lost, for what is on the screen while the person is there, and for their fingers', async () => {
  mock.timers.enable({apis: ['Date'], now: 1_000_000});
  const free = (hidden = false) => isFree(hidden);
  assert.equal(free(), true, 'just opened');

  touched(1);
  later(60);
  assert.deepEqual([free(), free(true)], [false, true], 'a finger is down');
  touched(0);
  later(4.9);
  assert.equal(free(), false, 'touched just now');
  later(.1);
  assert.equal(free(), true);

  const form = hold();
  cameBack();
  later(60);
  assert.deepEqual([free(), free(true)], [false, false], 'a form is open');
  form();
  form();
  assert.deepEqual([free(), free(true)], [false, true], 'what it came to is to be read');
  later(5);
  assert.equal(free(), true);

  touched();
  const undo = hold('seen');
  later(60);
  assert.deepEqual([free(), free(true)], [false, true], 'Undo is on offer');
  cameBack();
  assert.equal(free(), true, 'it was left there');
  touched();
  later(60);
  assert.equal(free(), false, 'the person is back at it');
  undo();
  later(5);
  assert.equal(free(), true);

  // Undo, for a look at another app. An iPhone stops the page there, so only the clock knows how long that took.
  const kept = hold('seen', 300_000);
  later(299);
  assert.deepEqual([free(), free(true)], [false, false], 'less than five minutes');
  cameBack();
  later(2);
  assert.deepEqual([free(), free(true)], [false, true], 'the person came back in time, and is there');
  cameBack();
  assert.equal(free(), true, 'they left it once more');
  kept();
  later(5);

  let failed: (reason: Error) => void = () => {};
  const saving = holdWhile(new Promise((_, reject) => {failed = reject}));
  assert.equal(free(true), false, 'something is being saved');
  failed(new Error('No answer'));
  await assert.rejects(saving, /No answer/);
  assert.equal(free(true), true);
  mock.timers.reset();
});
