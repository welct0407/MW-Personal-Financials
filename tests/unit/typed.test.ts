import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cleanMerchant, cleanName, cleanNote, fitted, lengthOf} from '../../apps/pwa/src/typed.ts';

test('a limit counts characters as the database does, so 200 emoji are 200', () => {
  const many = '\u{1F35C}'.repeat(200);
  assert.deepEqual([lengthOf(many), many.length, fitted('', many, 200) === many, lengthOf(fitted('', `${many}\u{1F35C}`, 200))], [200, 400, true, 200]);
  assert.equal(fitted('', 'ก๋วยเตี๋ยว', 5), 'ก๋วยเ');
});
test('over the limit only what was put in is cut, wherever that was', () => {
  assert.deepEqual([fitted('abcde', 'abXYcde', 6), fitted('abcde', 'abcdeXY', 6), fitted('abcde', 'XYZabcde', 6), fitted('abcde', 'aXYe', 6), fitted('abcdef', 'abXcdef', 6)], ['abXcde', 'abcdeX', 'Xabcde', 'aXYe', 'abcdef']);
  // Half an emoji is never left behind.
  assert.equal(fitted('ab', 'a\u{1F35C}\u{1F35C}b', 3), 'a\u{1F35C}b');
});
test('a note keeps its line breaks, at most one empty line in a row, and loses what nobody can see', () => {
  assert.equal(cleanNote('One\r\nTwo\rThree\u2028Four'), 'One\nTwo\nThree\nFour');
  assert.equal(cleanNote('\n\n  Total\t5\n\n\n\n\u200bNext\u0000 line  \n\n'), 'Total 5\n\nNext line');
  assert.equal(cleanNote(' \u200b\n '), '');
});
test('a merchant is one line without a second space in a row, and names lose what nobody can see', () => {
  assert.deepEqual([cleanMerchant('  Big\u00a0\u00a0C \n Extra\u200b '), cleanMerchant('Cafe\u0301'), cleanName(' Wal\u200blet ')], ['Big C Extra', 'Café', 'Wallet']);
});
