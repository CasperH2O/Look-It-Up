#!/usr/bin/env node
// Development tool, not run on the robot: makes PNGs smaller without changing a pixel. Browsers save
// screenshots with fast compression; this saves the same pixels again with each row filter and the
// strongest zlib settings, keeps the smallest, and checks that it decodes to the same pixels.
// Only 8-bit, non-interlaced PNGs (what Chromium writes); other chunks (text, colour profile) are dropped.
//   node tools/slim-png.mjs icon.png banner.png
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const BYTES_PER_PIXEL = { 0: 1, 2: 3, 4: 2, 6: 4 };     // grey, RGB, grey+alpha, RGBA
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function predict(filter, a, b, c) {
  if (filter === 1) return a;
  if (filter === 2) return b;
  if (filter === 3) return (a + b) >> 1;
  if (filter === 4) {
    const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  }
  return 0;
}

export function decode(png) {
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG');
  const idat = [];
  let header = null;
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at), type = png.toString('ascii', at + 4, at + 8), data = png.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') header = data;
    if (type === 'IDAT') idat.push(data);
    if (type === 'PLTE' || type === 'tRNS') throw new Error('palette PNGs are not handled');
    at += 12 + length;
  }
  const width = header.readUInt32BE(0), height = header.readUInt32BE(4), colourType = header[9], bpp = BYTES_PER_PIXEL[colourType];
  if (header[8] !== 8 || header[12] !== 0 || !bpp) throw new Error('only 8-bit, non-interlaced PNGs are handled');
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = width * bpp, pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], from = y * (stride + 1) + 1, row = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? pixels[row + i - bpp] : 0, b = y ? pixels[row - stride + i] : 0, c = y && i >= bpp ? pixels[row - stride + i - bpp] : 0;
      pixels[row + i] = (raw[from + i] + predict(filter, a, b, c)) & 255;
    }
  }
  return { width, height, colourType, bpp, pixels };
}

function filtered(image, choose) {
  const { width, height, bpp, pixels } = image, stride = width * bpp, out = Buffer.alloc((stride + 1) * height);
  const row = Buffer.alloc(stride + 1);
  for (let y = 0; y < height; y++) {
    let best = Infinity;
    for (const filter of choose) {
      let cost = 0;
      row[0] = filter;
      for (let i = 0; i < stride; i++) {
        const at = y * stride + i, a = i >= bpp ? pixels[at - bpp] : 0, b = y ? pixels[at - stride] : 0, c = y && i >= bpp ? pixels[at - stride - bpp] : 0;
        const value = (pixels[at] - predict(filter, a, b, c)) & 255;
        row[i + 1] = value;
        cost += value < 128 ? value : 256 - value;
      }
      if (cost < best) { best = cost; row.copy(out, y * (stride + 1)); }
    }
  }
  return out;
}

function chunk(type, data) {
  const head = Buffer.alloc(8), tail = Buffer.alloc(4);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

// The smallest PNG with exactly the pixels of `png`; `png` itself when nothing is smaller.
export function slim(png) {
  const image = decode(png), header = Buffer.alloc(13);
  header.writeUInt32BE(image.width, 0);
  header.writeUInt32BE(image.height, 4);
  header[8] = 8;
  header[9] = image.colourType;
  let best = png;
  for (const choose of [[0, 1, 2, 3, 4], [0], [1], [2], [4]]) {
    const rows = filtered(image, choose);
    for (const strategy of [zlib.constants.Z_DEFAULT_STRATEGY, zlib.constants.Z_FILTERED]) {
      const idat = zlib.deflateSync(rows, { level: 9, memLevel: 9, strategy });
      const candidate = Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
      if (candidate.length < best.length) best = candidate;
    }
  }
  if (best !== png && !decode(best).pixels.equals(image.pixels)) throw new Error('slimmed PNG differs; kept the original');
  return best;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const file of process.argv.slice(2)) {
    const before = readFileSync(file), after = slim(before);
    if (after !== before) writeFileSync(file, after);
    console.log(`${file}: ${before.length} -> ${after.length} bytes, same pixels`);
  }
}
