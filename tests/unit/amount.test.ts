import assert from 'node:assert/strict';
import {test} from 'node:test';
import {convert, MAX_UNITS, marksOf, readAmount, searchNumber, settleAmount, shownUnits, toAmount, writeAmount, writeShort} from '../../apps/pwa/src/amount.ts';

const of = (locale: string) => marksOf(new Intl.NumberFormat(locale, {numberingSystem: 'latn'}).formatToParts(12_345.6));
const dot = of('en-US'), comma = of('de-DE'), space = of('fr-FR');
const read = (text: string, {exponent = 2, marks = dot, whole = false} = {}) => {const {text: shown, units, problem} = readAmount(text, exponent, marks, whole); return problem ? problem : [shown, units]};
const check = (cases: Record<string, unknown>, options?: Parameters<typeof read>[1]) => {for (const [text, expected] of Object.entries(cases)) assert.deepEqual(read(text, options), expected, JSON.stringify(text))};

test('the marks come from the number format of the device', () => {
  assert.deepEqual([dot, comma, of('th-TH')], [{decimal: '.', group: ','}, {decimal: ',', group: '.'}, {decimal: '.', group: ','}]);
  assert.equal(space.decimal, ',');
  assert.match(space.group, /^\s$/);
  assert.deepEqual([marksOf([]), marksOf([{type: 'decimal', value: ','}]), marksOf([{type: 'decimal', value: '٫'}, {type: 'group', value: '٬'}])], [{decimal: '.', group: ','}, {decimal: ',', group: '.'}, {decimal: '.', group: '٬'}]);
});
test('with a decimal point, a comma never makes decimals, typed or pasted', () => {
  for (const whole of [false, true]) check({'1,200': ['1,200', 120_000], '1200': ['1,200', 120_000], '1,200.50': ['1,200.50', 120_050], '12,345,678.9': ['12,345,678.9', 1_234_567_890], '250': ['250', 25_000], '0.05': ['0.05', 5], '.5': ['0.5', 50], '12.': ['12.', 1_200]}, {whole});
  // Typing: the comma goes at once, and the digits group themselves anew.
  check({'1,': ['1', 100], '1,20': ['120', 12_000], '1,2005': ['12,005', 1_200_500], '1,00': ['100', 10_000]});
});
test('with a decimal comma, a point only groups', () => {
  for (const whole of [false, true]) check({'1,20': ['1,20', 120], '1.200': ['1.200', 120_000], '1.200,5': ['1.200,5', 120_050], '1200,50': ['1.200,50', 120_050]}, {marks: comma, whole});
  check({'1200,5': [`1${space.group}200,5`, 120_050], '1 200,5': [`1${space.group}200,5`, 120_050]}, {marks: space, whole: true});
});
test('typing is never blocked: what does not belong in an amount is left out', () => {
  check({'': ['', null], ' ': ['', null], 'abc': ['', null], '-': ['', null], '.': ['0.', null], '0': ['0', 0], '0.': ['0.', 0], '007': ['7', 700], '00.5': ['0.5', 50], '12a': ['12', 1_200], '1.2.3': ['1.23', 123], '1.2,': ['1.2', 120], '12.345': ['12.34', 1_234], '12.349': ['12.34', 1_234], '-5': ['5', 500]});
});
test('Thai digits are read and shown as 0 to 9', () => {
  for (const whole of [false, true]) check({'๑,๒๐๐.๕๐': ['1,200.50', 120_050], '๙๘๗': ['987', 98_700]}, {whole});
  check({'๑๐๐๐': ['1,000', 1_000]}, {exponent: 0});
});
test('a currency has its own number of decimals', () => {
  check({'1000': ['1,000', 1_000], '1,000': ['1,000', 1_000], '0.5': ['0.', 0]}, {exponent: 0});
  for (const whole of [false, true]) check({'12.50': ['12.', 12], '12.': ['12.', 12], '1,200.75': ['1,200.', 1_200]}, {exponent: 0, whole});
  check({'1.2345': ['1.234', 1_234], '1': ['1', 1_000]}, {exponent: 3});
});
test('without decimals, what is typed after the mark never makes the amount larger', () => {
  for (const marks of [dot, comma, space]) for (const typed of ['1.5', '12.5', '12.50', '0.5', '.5', '1200.99', '7.', '.', '1..5']) {
    let field = readAmount('', 0, marks);
    for (const character of typed.replaceAll('.', marks.decimal)) {
      field = readAmount(field.text + character, 0, marks);
      assert.ok((field.units ?? 0) <= Math.trunc(Number(`0${typed.replace('..', '.')}`)), `${typed} ${JSON.stringify(field)}`);
    }
    const [front] = typed.split('.'), expected = typed === '.' ? null : Number(front);
    assert.equal(field.units, expected, typed);
    // On leaving the field the mark goes, and the amount stays the same.
    assert.deepEqual(settleAmount(field, 0, marks), expected === null ? readAmount('', 0, marks) : toAmount(expected, 0, marks), typed);
  }
  // In the middle, on a device with a decimal point.
  assert.deepEqual([read('1.200', {exponent: 0}), read('1.,200', {exponent: 0}), read('12.00', {exponent: 0})], [['1.', 1], ['1.', 1], ['12.', 12]]);
});
test('leaving the field, or another currency, tidies the text and never makes the amount larger', () => {
  const settled = (text: string, from: number, to: number, marks = dot, whole = false) => {const {text: shown, units, problem} = settleAmount(readAmount(text, from, marks, whole), to, marks); return problem ?? [shown, units]};
  assert.deepEqual([settled('12.', 2, 2), settled('12.5', 2, 2), settled('0.', 2, 2), settled('.', 2, 2), settled('', 2, 2), settled('1200,', 2, 2, comma)], [['12', 1_200], ['12.5', 1_250], ['0', 0], ['', null], ['', null], ['1.200', 120_000]]);
  // Baht to yen, and back.
  assert.deepEqual([settled('12.50', 2, 0), settled('0.75', 2, 0), settled('12', 0, 2), settled('1,250.50', 2, 0), settled('1.250,50', 2, 0, comma)], [['12', 12], ['0', 0], ['12', 1_200], ['1,250', 1_250], ['1.250', 1_250]]);
  // Too large in one currency can fit in another. What was unclear stays unclear.
  assert.deepEqual([settled('10000000000', 2, 2), settled('10000000000', 2, 0), settled('1.234,50', 2, 0, dot, true)], ['too_big', ['10,000,000,000', 10_000_000_000], 'unclear']);
});
test('pasted text is understood with a currency around it, and refused when it could mean another amount', () => {
  const nbsp = '\u00A0';
  check({'฿1,200.00': ['1,200.00', 120_000], '1,200.00 THB': ['1,200.00', 120_000], [`${nbsp}250.5${nbsp}`]: ['250.5', 25_050], 'THB 99': ['99', 9_900], '\u2212250.00': ['250.00', 25_000], "1'200.50": ['1,200.50', 120_050], '1 200': ['1,200', 120_000], '12.345': ['12.34', 1_234], '': ['', null], '  ': ['', null]}, {whole: true});
  for (const text of ['1.234,50', '1,20', '12,5', '1,2345', '1,234,56', '1.234.567', '12 34', 'Room 12, 340 THB', '1,200 to 1,300', '12:30', '1e5', 'abc', '.', '1,200\n1,300', '1, 200', '5..2']) assert.equal(read(text, {whole: true}), 'unclear', text);
  for (const text of ['1,234.50', '1.20', '1,200,300']) assert.equal(read(text, {whole: true, marks: comma}), 'unclear', text);
  // The refused text stays in the field, to be corrected.
  assert.equal(readAmount('1.234,50', 2, dot, true).text, '1.234,50');
});
test('the limit is the last amount that can be saved', () => {
  check({'9,999,999,999.99': ['9,999,999,999.99', MAX_UNITS], '10000000000': 'too_big', '9999999999999999999999999': 'too_big'});
  check({'999999999999': ['999,999,999,999', MAX_UNITS], '1000000000000': 'too_big'}, {exponent: 0});
});
test('what is written is read back as the same amount', () => {
  assert.deepEqual([writeAmount(5, 2, dot), writeAmount(0, 2, dot), writeAmount(-120_050, 2, dot), writeAmount(1_000, 0, dot), writeAmount(120_050, 2, comma), writeAmount(1, 3, dot)], ['0.05', '0.00', '1,200.50', '1,000', '1.200,50', '0.001']);
  for (const marks of [dot, comma, space]) for (const exponent of [0, 2, 3]) for (const units of [1, 9, 10, 99, 100, 999, 1_000, 99_999, 100_000, 123_456_789, MAX_UNITS]) {
    for (const whole of [false, true]) assert.deepEqual(readAmount(writeAmount(units, exponent, marks), exponent, marks, whole), toAmount(units, exponent, marks));
  }
});
test('typed or deleted one character at a time, the amount is the same as all at once', () => {
  for (const [marks, sample] of [[dot, '1234567.89'], [comma, '1234567,89']] as const) {
    let text = '';
    for (const character of sample) ({text} = readAmount(text + character, 2, marks));
    assert.deepEqual(readAmount(text, 2, marks), readAmount(sample, 2, marks));
    for (let left = sample.length - 1; left > 0; left--) {
      ({text} = readAmount(text.slice(0, -1), 2, marks));
      assert.equal(readAmount(text, 2, marks).units, readAmount(sample.slice(0, left), 2, marks).units, sample.slice(0, left));
    }
  }
});
test('a converted amount is rounded half up, exactly', () => {
  assert.deepEqual([convert(1_000, 1_000, 23_550), convert(3, 2, 1), convert(1, 2, 1), convert(1, 3, 1), convert(2, 3, 1), convert(5, 10, 1), convert(149, 100, 1)], [23_550, 2, 1, null, 1, 1, 1]);
  // Beyond what a JavaScript number multiplies exactly.
  assert.equal(convert(999_999_999_999, 999_999_999_998, 999_999_999_997), 999_999_999_998);
  assert.deepEqual([convert(MAX_UNITS, 1, 2), convert(1, 0, 5), convert(0, 1, 1), convert(5, 1, 0)], [null, null, null, null]);
  for (let index = 1; index < 500; index++) {
    const [units, from, to] = [index * 7_919 % 99_991, index * 104_729 % 9_973 + 1, index * 1_299_709 % 99_989], result = convert(units, from, to);
    if (result !== null) assert.ok(2 * Math.abs(result * from - units * to) <= from, `${units} ${from} ${to}`);
  }
});
test('baht is shown whole, a half going away from zero, and other currencies as they are', () => {
  const cases = [[49, 0], [-49, 0], [50, 100], [-50, -100], [123_460, 123_500], [-123_450, -123_500], [12_000, 12_000], [0, 0], [Number.MAX_SAFE_INTEGER, 9_007_199_254_741_000]];
  for (const [units, shown] of cases) assert.ok(Object.is(shownUnits(units, 'THB'), shown), `${units}`);
  assert.deepEqual([shownUnits(1_249, 'USD'), shownUnits(-7, 'JPY')], [1_249, -7]);
  assert.deepEqual([writeShort(12_000, 2, dot), writeShort(12_050, 2, dot), writeShort(120_000, 2, comma), writeShort(1_000, 0, dot), toAmount(12_000, 2, dot, true).text, toAmount(12_000, 2, dot).text], ['120', '120.50', '1.200', '1,000', '120', '120.00']);
});
test('a search is for a number when it is one the way this device writes them, and else only for text', () => {
  for (const [marks, cases] of [
    [dot, {'1890': '1890', '1,890': '1890', ' -1,890.50 ': '1890.50', '\u2212 5': '5', '+12.5': '12.5', '1890.': '1890', '.5': '0.5', '007': '7', '๑,๘๙๐': '1890', '18.00': '18.00', '1 890': '1890', '999999999999': '999999999999',
      '': null, '-': null, '.': null, 'Cafe': null, '7-Eleven': null, '100%': null, '1,89': null, '1890 THB': null, '1.2.3': null, '1.23456': null, '1234567890123': null, '5-5': null}],
    [comma, {'1.890,50': '1890.50', '1890,5': '1890.5', '1.890': '1890', '1,89': '1.89', '1.89': null}],
  ] as const) for (const [text, number] of Object.entries(cases)) assert.equal(searchNumber(text, marks), number, JSON.stringify(text));
});
