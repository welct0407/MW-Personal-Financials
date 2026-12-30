/** The limit of the database, for the whole address. */
const MAX_LENGTH = 16_384, LEAST = 16, MOST = 512;
type Size = {width: number; height: number};

/** From the first part of the file, which has to be this one. */
function pngSize(bytes: Buffer): Size | null {
  if (bytes.length < 33 || bytes.toString('latin1', 0, 8) !== '\x89PNG\r\n\x1a\n' || bytes.readUInt32BE(8) !== 13 || bytes.toString('latin1', 12, 16) !== 'IHDR') return null;
  return {width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20)};
}
/** From the start of the frame, after whatever parts come before it. */
function jpegSize(bytes: Buffer): Size | null {
  if (bytes.length < 4 || bytes.readUInt16BE(0) !== 0xffd8) return null;
  for (let at = 2; at + 9 <= bytes.length;) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    // A part may have more of these before it.
    if (marker === 0xff) {at += 1; continue;}
    // C0 to CF are frames, except for three that hold tables.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return {height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7)};
    // The picture itself, or its end, without a frame before it.
    if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xda)) return null;
    const length = bytes.readUInt16BE(at + 2);
    if (length < 2) return null;
    at += 2 + length;
  }
  return null;
}
/** The address of a small square PNG or JPEG that holds the whole image. Whatever else an address can be is not one. */
export function isLogo(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_LENGTH) return false;
  const [, type, base64] = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value) ?? [];
  if (!base64) return false;
  const bytes = Buffer.from(base64, 'base64'), size = type === 'png' ? pngSize(bytes) : jpegSize(bytes);
  // One way only to write the same bytes.
  return bytes.toString('base64') === base64 && size !== null && size.width === size.height && size.width >= LEAST && size.width <= MOST;
}
