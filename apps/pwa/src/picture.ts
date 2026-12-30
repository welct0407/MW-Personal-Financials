/* Makes the logo of an account from a picture that was chosen on this device. The picture itself goes nowhere. */

/** Its width and height, the limit of the API for the whole address, and how good a JPEG is tried. */
const SIDE = 144, LIMIT = 16_384, QUALITIES = [.92, .85, .75, .6, .45, .3];

/** The square in the middle, on white, as an address that holds it. It fails with what is no picture, or is too big for this device. */
export async function logoFrom(file: Blob): Promise<string> {
  // It is turned as the camera says, and it needs no address, which the security policy would refuse.
  const picture = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas'), pen = canvas.getContext('2d'), {width, height} = picture, side = Math.min(width, height);
    if (!pen) throw new Error('No canvas');
    canvas.width = canvas.height = SIDE;
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, SIDE, SIDE);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(picture, (width - side) / 2, (height - side) / 2, side, side, 0, 0, SIDE, SIDE);
    // A drawn logo stays sharp as a PNG. A photo is too big for that.
    const png = canvas.toDataURL('image/png');
    if (png.length <= LIMIT) return png;
    for (const quality of QUALITIES) {
      const jpeg = canvas.toDataURL('image/jpeg', quality);
      if (jpeg.length <= LIMIT) return jpeg;
    }
    throw new Error('Too much in it');
  } finally {
    picture.close();
  }
}
