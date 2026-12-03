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
  const header: Header = {
    width: ihdr.readUInt32BE(0),
    height: ihdr.readUInt32BE(4),
    depth: ihdr[8],
    type: ihdr[9],
  };
  if (ihdr[12]) throw new Error("interlaced PNGs aren't supported");
  if (header.depth === 16) throw new Error("16-bit PNGs aren't supported");

  const rows = unfilter(
    header,
    zlib.inflateSync(Buffer.concat(chunks.get("IDAT")!)),
  );
  const palette = chunks.get("PLTE")?.[0];
  // Palette alphas, or for gray and RGB the one colour that is transparent.
  const alpha = chunks.get("tRNS")?.[0];
  const stride = rows.length / header.height;
  const scale = 255 / ((1 << header.depth) - 1);
  const data = new Uint8Array(header.width * header.height * 4);
  for (let y = 0; y < header.height; y++) {
    const row = rows.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < header.width; x++) {
      const pixel = samples(row, x, header);
      let px: number[];
      if (header.type === 3)
        px = [
          ...palette!.subarray(pixel[0] * 3, pixel[0] * 3 + 3),
          alpha?.[pixel[0]] ?? 255,
        ];
      else if (header.type === 0 || header.type === 4) {
        const gray = Math.round(pixel[0] * scale);
        px = [
          gray,
          gray,
          gray,
          pixel[1] ?? (alpha && pixel[0] === alpha.readUInt16BE(0) ? 0 : 255),
        ];
      } else
        px = [
          pixel[0],
          pixel[1],
          pixel[2],
          pixel[3] ??
            (alpha && pixel.every((sample, i) => sample === alpha.readUInt16BE(i * 2))
              ? 0
              : 255),
        ];
      data.set(px, (y * header.width + x) * 4);
    }
  }
  return { width: header.width, height: header.height, data };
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
function unfilter(header: Header, raw: Buffer): Uint8Array {
  const bits = CHANNELS[header.type] * header.depth;
  const stride = Math.ceil((header.width * bits) / 8);
  // Filters look back one whole pixel, or one byte when pixels are smaller than a byte.
  const back = Math.max(1, bits >> 3);
  const rows = new Uint8Array(stride * header.height);
  for (let y = 0; y < header.height; y++) {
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

function paeth(left: number, up: number, upLeft: number): number {
  const guess = left + up - upLeft;
  const pa = Math.abs(guess - left),
    pb = Math.abs(guess - up),
    pc = Math.abs(guess - upLeft);
  return pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
}

/** Pixel `x`'s samples from an unfiltered row. */
function samples(row: Uint8Array, x: number, header: Header): number[] {
  const channels = CHANNELS[header.type];
  if (header.depth === 8) return [...row.subarray(x * channels, x * channels + channels)];
  // Below 8 bits there's one sample per pixel, packed high bits first.
  const bit = x * header.depth;
  return [(row[bit >> 3] >> (8 - header.depth - (bit & 7))) & ((1 << header.depth) - 1)];
}

function chunk(kind: string, body: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length, 0);
  head.write(kind, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), body])), 0);
  return Buffer.concat([head, body, crc]);
}
