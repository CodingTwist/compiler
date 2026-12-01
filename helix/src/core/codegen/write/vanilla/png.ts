// Decodes and encodes the PNGs vanilla ships, as 8-bit RGBA.
import zlib from "zlib";

/** An image as 8-bit RGBA rows. */
export interface Rgba {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

interface Header {
  width: number;
  height: number;
  depth: number;
  type: number;
}

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
/** Samples per pixel by colour type: gray, RGB, palette, gray+alpha, RGBA. */
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/** Decodes a non-interlaced PNG of any colour type and any bit depth but 16. */
export function decodePng(png: Buffer): Rgba {
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw new Error("not a PNG");
  const chunks = readChunks(png);
  const ihdr = chunks.get("IHDR")![0];
  const h: Header = {
    width: ihdr.readUInt32BE(0),
    height: ihdr.readUInt32BE(4),
    depth: ihdr[8],
    type: ihdr[9],
  };
  if (ihdr[12]) throw new Error("interlaced PNGs aren't supported");
  if (h.depth === 16) throw new Error("16-bit PNGs aren't supported");

  const rows = unfilter(
    h,
    zlib.inflateSync(Buffer.concat(chunks.get("IDAT")!)),
  );
  const palette = chunks.get("PLTE")?.[0];
  // Palette alphas, or for gray and RGB the one colour that is transparent.
  const alpha = chunks.get("tRNS")?.[0];
  const stride = rows.length / h.height;
  const scale = 255 / ((1 << h.depth) - 1);
  const data = new Uint8Array(h.width * h.height * 4);
  for (let y = 0; y < h.height; y++) {
    const row = rows.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < h.width; x++) {
      const s = samples(row, x, h);
      let px: number[];
      if (h.type === 3)
        px = [
          ...palette!.subarray(s[0] * 3, s[0] * 3 + 3),
          alpha?.[s[0]] ?? 255,
        ];
      else if (h.type === 0 || h.type === 4) {
        const g = Math.round(s[0] * scale);
        px = [
          g,
          g,
          g,
          s[1] ?? (alpha && s[0] === alpha.readUInt16BE(0) ? 0 : 255),
        ];
      } else
        px = [
          s[0],
          s[1],
          s[2],
          s[3] ??
            (alpha && s.every((v, i) => v === alpha.readUInt16BE(i * 2))
              ? 0
              : 255),
        ];
      data.set(px, (y * h.width + x) * 4);
    }
  }
  return { width: h.width, height: h.height, data };
}

/** Encodes RGBA as a PNG with no row filters. */
export function encodePng(img: Rgba): Buffer {
  const stride = img.width * 4;
  const raw = Buffer.alloc((stride + 1) * img.height);
  for (let y = 0; y < img.height; y++)
    raw.set(
      img.data.subarray(y * stride, (y + 1) * stride),
      y * (stride + 1) + 1,
    );
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.width, 0);
  ihdr.writeUInt32BE(img.height, 4);
  ihdr.set([8, 6], 8);
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** Each chunk's bodies by kind, in file order. */
function readChunks(png: Buffer): Map<string, Buffer[]> {
  const chunks = new Map<string, Buffer[]>();
  for (let at = 8; at < png.length; ) {
    const len = png.readUInt32BE(at);
    const kind = png.toString("latin1", at + 4, at + 8);
    chunks.set(kind, [
      ...(chunks.get(kind) ?? []),
      png.subarray(at + 8, at + 8 + len),
    ]);
    at += 12 + len;
  }
  return chunks;
}

/** Undoes each row's filter, returning the rows packed with no filter bytes. */
function unfilter(h: Header, raw: Buffer): Uint8Array {
  const bits = CHANNELS[h.type] * h.depth;
  const stride = Math.ceil((h.width * bits) / 8);
  // Filters look back one whole pixel, or one byte when pixels are smaller than a byte.
  const back = Math.max(1, bits >> 3);
  const rows = new Uint8Array(stride * h.height);
  for (let y = 0; y < h.height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const at = y * stride;
    for (let i = 0; i < stride; i++) {
      const left = i >= back ? rows[at + i - back] : 0;
      const up = y ? rows[at + i - stride] : 0;
      const upLeft = y && i >= back ? rows[at + i - stride - back] : 0;
      rows[at + i] = raw[src + i] + predict(filter, left, up, upLeft);
    }
  }
  return rows;
}

function predict(
  filter: number,
  left: number,
  up: number,
  upLeft: number,
): number {
  switch (filter) {
    case 0:
      return 0;
    case 1:
      return left;
    case 2:
      return up;
    case 3:
      return (left + up) >> 1;
    default:
      return paeth(left, up, upLeft);
  }
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a),
    pb = Math.abs(p - b),
    pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Pixel `x`'s samples from an unfiltered row. */
function samples(row: Uint8Array, x: number, h: Header): number[] {
  const n = CHANNELS[h.type];
  if (h.depth === 8) return [...row.subarray(x * n, x * n + n)];
  // Below 8 bits there's one sample per pixel, packed high bits first.
  const bit = x * h.depth;
  return [(row[bit >> 3] >> (8 - h.depth - (bit & 7))) & ((1 << h.depth) - 1)];
}

function chunk(kind: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(kind, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}
