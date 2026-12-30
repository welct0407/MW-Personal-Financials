// Pictures for the tests, made here: no logo of anyone is in this repository.
import {crc32, deflateSync} from 'node:zlib';

export type Colour = readonly [red: number, green: number, blue: number, alpha?: number];
/** A PNG where `paint` says the colour of each point. */
export function png(width: number, height = width, paint: (x: number, y: number) => Colour = () => [200, 30, 40]): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]), length = Buffer.alloc(4), sum = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const head = Buffer.alloc(13), rows = Buffer.alloc(height * (width * 4 + 1));
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6], 8);
  for (let y = 0, at = 0; y < height; y++) {
    at++;
    for (let x = 0; x < width; x++, at += 4) {const [red, green, blue, alpha = 255] = paint(x, y); rows.set([red, green, blue, alpha], at)}
  }
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
/** The parts of a JPEG that say how large it is, with nothing in it. */
export function jpegHead(width: number, height = width, before: number[] = []): Buffer {
  return Buffer.from([0xff, 0xd8, ...before, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xdb, 0, 3, 0, 0xff, 0xc2, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0, 0xff, 0xda, 0, 2, 0, 0xff, 0xd9]);
}
export const address = (picture: Buffer, type: 'png' | 'jpeg' = 'png') => `data:image/${type};base64,${picture.toString('base64')}`;
/** A round logo with a white ground, in two colours. */
export const LOGO = address(png(96, 96, (x, y) => {
  const far = Math.hypot(x - 47.5, y - 47.5);
  return far > 40 ? [255, 255, 255] : far > 18 ? [22, 78, 140] : [250, 190, 40];
}));
