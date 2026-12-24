/** A small GIF writer: one palette, and only the pixels that changed since the last frame. */

/** Indices are packed into at most 12 bits; this is the LZW that GIF asks for. */
function compress(indices: Uint8Array, codeSize: number): number[] {
  const clear = 1 << codeSize;
  const bytes: number[] = [];
  let pending = 0;
  let bits = 0;
  let width = codeSize + 1;
  let next = clear + 2;
  let table = new Map<number, number>();

  const write = (code: number) => {
    pending |= code << bits;
    bits += width;
    while (bits >= 8) {
      bytes.push(pending & 255);
      pending >>>= 8;
      bits -= 8;
    }
  };

  write(clear);
  let prefix = indices[0] ?? 0;
  for (let at = 1; at < indices.length; at += 1) {
    const index = indices[at]!;
    const key = (prefix << 8) | index;
    const known = table.get(key);
    if (known !== undefined) {
      prefix = known;
      continue;
    }
    write(prefix);
    if (next === 4096) {
      write(clear);
      table = new Map();
      next = clear + 2;
      width = codeSize + 1;
    } else {
      if (next === 1 << width) width += 1;
      table.set(key, next);
      next += 1;
    }
    prefix = index;
  }
  write(prefix);
  write(clear + 1);
  if (bits > 0) bytes.push(pending & 255);
  return bytes;
}

const word = (value: number) => [value & 255, value >> 8];

export class Gif {
  private readonly parts: Uint8Array[] = [];
  private readonly codeSize: number;
  private readonly transparent: number;
  private shown: Uint8Array | null = null;
  /** The last frame is held back until it is known how long it stays. */
  private held: { header: number[]; data: number[]; delay: number } | null = null;

  /** `palette` holds one colour less than a power of two; the last place means "unchanged". */
  constructor(
    private readonly width: number,
    private readonly height: number,
    palette: [number, number, number][],
  ) {
    this.codeSize = Math.log2(palette.length + 1);
    this.transparent = palette.length;
    this.push([
      ...[...'GIF89a'].map((letter) => letter.charCodeAt(0)),
      ...word(width),
      ...word(height),
      0xf0 | (this.codeSize - 1),
      0,
      0,
      ...palette.flat(),
      ...[0, 0, 0],
      // Repeat for ever.
      ...[0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((letter) => letter.charCodeAt(0))],
      ...[3, 1, 0, 0, 0],
    ]);
  }

  /** `pixels` are palette indices, `delay` hundredths of a second. */
  add(pixels: Uint8Array, delay: number) {
    const { width, height, shown } = this;
    let [left, top, right, bottom] = [width, height, -1, -1];
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (shown && shown[y * width + x] === pixels[y * width + x]) continue;
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < 0 && this.held) {
      this.held.delay += delay;
      return;
    }

    this.release();
    const [w, h] = [right - left + 1, bottom - top + 1];
    const changed = new Uint8Array(w * h);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const at = (top + y) * width + left + x;
        changed[y * w + x] = shown && shown[at] === pixels[at] ? this.transparent : pixels[at]!;
      }
    }
    this.held = {
      header: [0x2c, ...word(left), ...word(top), ...word(w), ...word(h), 0],
      data: compress(changed, this.codeSize),
      delay,
    };
    this.shown = pixels.slice();
  }

  finish(): Blob {
    this.release();
    this.push([0x3b]);
    return new Blob(this.parts as BlobPart[], { type: 'image/gif' });
  }

  private release() {
    if (!this.held) return;
    const { header, data, delay } = this.held;
    // Leave the picture in place, and treat the last palette entry as see-through.
    this.push([
      0x21,
      0xf9,
      4,
      0b101,
      ...word(delay),
      this.transparent,
      0,
      ...header,
      this.codeSize,
    ]);
    for (let at = 0; at < data.length; at += 255) {
      const block = data.slice(at, at + 255);
      this.push([block.length, ...block]);
    }
    this.push([0]);
    this.held = null;
  }

  private push(bytes: number[]) {
    this.parts.push(Uint8Array.from(bytes));
  }
}
