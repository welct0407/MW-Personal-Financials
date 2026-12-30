import assert from 'node:assert/strict';
import {test} from 'node:test';
import {isLogo} from '../../services/api/logo.ts';
import {address, jpegHead, LOGO, png} from '../db/pictures.ts';

test('a logo is the address of a small square PNG or JPEG', () => {
  for (const [what, logo] of [
    ['a drawn one', LOGO], ['the smallest', address(png(16))], ['the largest', address(png(512))], ['a JPEG', address(jpegHead(144), 'jpeg')], ['a JPEG with more in between', address(jpegHead(300, 300, [0xff, 0xff, 0xe1, 0, 5, 1, 2, 3]), 'jpeg')],
  ]) assert.ok(isLogo(logo), what);
  // Exactly the limit, and one step over it: what comes after the end of a PNG does no harm.
  const filled = (length: number) => address(Buffer.concat([png(16), Buffer.alloc(length)])), most = 12_270 - png(16).length;
  assert.deepEqual([filled(most).length, isLogo(filled(most))], [16_382, true]);
  assert.deepEqual([filled(most + 3).length, isLogo(filled(most + 3))], [16_386, false]);
});
test('anything else is not a logo', () => {
  const square = png(16), text = square.toString('base64'), svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"/>');
  const cases: [string, unknown][] = [
    ['not square', address(png(32, 31))], ['a JPEG that is not square', address(jpegHead(144, 143), 'jpeg')], ['too small', address(png(15))], ['too wide', address(png(513))], ['a JPEG that is too wide', address(jpegHead(1024), 'jpeg')],
    ['a PNG that says JPEG', address(square, 'jpeg')], ['a JPEG that says PNG', address(jpegHead(144))], ['a GIF inside', address(Buffer.from('GIF89a\x10\x00\x10\x00'.padEnd(60), 'latin1'))],
    ['SVG', `data:image/svg+xml;base64,${svg.toString('base64')}`], ['SVG that says PNG', address(svg)], ['a web page', `data:text/html;base64,${text}`], ['WebP', `data:image/webp;base64,${text}`],
    ['an address on the web', 'https://example.test/logo.png'], ['a path', '/logo.png'], ['a script', `javascript:alert(1)//data:image/png;base64,${text}`], ['a blob', 'blob:https://example.test/1'],
    ['no base64', `data:image/png,${text}`], ['more words in it', `data:image/png;charset=utf-8;base64,${text}`], ['capitals', LOGO.replace('data:', 'DATA:')],
    ['a space before', ` ${LOGO}`], ['a space after', `${LOGO} `], ['a line after', `${LOGO}\n`], ['a space within', LOGO.replace('base64,', 'base64, ')], ['another alphabet', `${LOGO.slice(0, -8)}-_-_-_-_`], ['a quote', `${LOGO}" onerror="x`],
    ['one character left over', `${address(Buffer.concat([square, Buffer.alloc((3 - square.length % 3) % 3)]))}A`], ['three equals signs', `${LOGO}===`],
    ['nothing in it', 'data:image/png;base64,'], ['only its beginning', address(square.subarray(0, 20))], ['a JPEG that ends before its size', address(jpegHead(144).subarray(0, 12), 'jpeg')], ['a JPEG without a frame', address(Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2, 0, 0, 0, 0, 0, 0xff, 0xd9]), 'jpeg')],
    ['a JPEG with a part of no length', address(jpegHead(144, 144, [0xff, 0xe1, 0, 0]), 'jpeg')], ['empty', ''], ['a number', 5], ['null', null], ['a list', [LOGO]],
  ];
  for (const [what, value] of cases) assert.equal(isLogo(value), false, what);
  // The same bytes can be written in more than one way. Only one of them is taken.
  const padded = [png(16), png(17), png(18), png(19)].map(picture => address(picture)).find(logo => logo.endsWith('=')) ?? address(Buffer.concat([square, Buffer.alloc(1 + (3 - square.length % 3) % 3)]));
  assert.ok(isLogo(padded));
  const last = padded.replace(/=+$/, '').at(-1) as string, letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', other = letters[letters.indexOf(last) + 1];
  assert.equal(isLogo(padded.replace(new RegExp(`${last.replace(/[+/]/, '\\$&')}(=+)$`), `${other}$1`)), false);
  assert.equal(isLogo(padded.replace(/=+$/, '')), false);
});
