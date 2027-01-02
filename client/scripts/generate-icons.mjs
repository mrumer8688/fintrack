/**
 * Generates the PWA PNG icons at build time (charcoal tile, tangerine
 * logo square, white chart bars — matching favicon.svg) so no binary
 * files need to live in the repo. Pure Node: zlib + a tiny PNG writer.
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const outDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
mkdirSync(outDir, { recursive: true });

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(size, pixelAt) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 3 + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < size; x += 1) {
      const [r, g, b] = pixelAt(x / size, y / size);
      const i = row + 1 + x * 3;
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function roundedRect(x, y, x0, y0, x1, y1, r) {
  const dx = Math.max(x0 + r - x, 0, x - (x1 - r));
  const dy = Math.max(y0 + r - y, 0, y - (y1 - r));
  return x >= x0 && x <= x1 && y >= y0 && y <= y1 && dx * dx + dy * dy <= r * r;
}

function makeIcon(maskable) {
  const pad = maskable ? 0.20 : 0.14;
  return (x, y) => {
    // Enhanced charcoal base with warm corner glows.
    let [r, g, b] = [32, 38, 52];
    const glow = Math.max(0, 1 - Math.hypot(x, y) * 1.6) * 0.35
      + Math.max(0, 1 - Math.hypot(1 - x, 1 - y) * 1.6) * 0.30;
    r += Math.round(120 * glow); g += Math.round(52 * glow); b += Math.round(6 * glow);
    // Tangerine-to-amber logo tile.
    if (roundedRect(x, y, pad, pad, 1 - pad, 1 - pad, 0.16)) {
      const t = (x + y) / 2;
      r = Math.round(232 + 18 * t); g = Math.round(93 + 70 * t); b = Math.round(4 + 3 * t);
      // White chart bars.
      const base = 1 - pad - 0.16;
      const bars = [[0.36, 0.34], [0.50, 0.62], [0.64, 0.46]];
      for (const [bx, h] of bars) {
        if (roundedRect(x, y, bx - 0.0375, base - h * 0.72, bx + 0.0375, base, 0.0375)) {
          return [255, 255, 255];
        }
      }
    }
    return [Math.min(255, r), Math.min(255, g), Math.min(255, b)];
  };
}

for (const [file, size, maskable] of [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
  ['apple-touch-icon.png', 180, false],
]) {
  writeFileSync(join(outDir, file), encodePng(size, makeIcon(maskable)));
}
console.log('[icons] PWA icons generated');
