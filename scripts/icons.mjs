// Draws the extension icon (teal rounded square, white chat bubble with a plus) into public/icons/*.png.
// No dependencies: shapes are distance functions, PNG is written by hand with zlib.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (buf) => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };

const roundRect = (x, y, cx, cy, hw, hh, r) => { const qx = Math.abs(x - cx) - hw + r, qy = Math.abs(y - cy) - hh + r; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r; };
const circle = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) - r;
const tri = (x, y, [ax, ay], [bx, by], [cx, cy]) => { // signed distance approx: inside if all edges agree
  const e = (px, py, qx, qy) => ((x - px) * (qy - py) - (y - py) * (qx - px)) / Math.hypot(qx - px, qy - py);
  return Math.max(e(ax, ay, bx, by), e(bx, by, cx, cy), e(cx, cy, ax, ay));
};

function draw(size) {
  const px = Buffer.alloc(size * (size * 4 + 1));
  for (let j = 0; j < size; j++) {
    px[j * (size * 4 + 1)] = 0;
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) / size, y = (j + 0.5) / size, aa = 1 / size;
      const cov = (d) => Math.min(1, Math.max(0, 0.5 - d / aa));
      const bg = cov(roundRect(x, y, 0.5, 0.5, 0.48, 0.48, 0.22));
      const bubble = Math.max(cov(circle(x, y, 0.5, 0.48, 0.27)), cov(tri(x, y, [0.27, 0.6], [0.4, 0.72], [0.22, 0.8])));
      const plus = Math.max(cov(roundRect(x, y, 0.5, 0.48, 0.12, 0.035, 0.03)), cov(roundRect(x, y, 0.5, 0.48, 0.035, 0.12, 0.03)));
      const t = y; // vertical gradient
      let [r, g, b] = [Math.round(20 - 6 * t), Math.round(184 - 68 * t), Math.round(166 + 0 * t)];
      const w = bubble * (1 - plus);
      r = r + (255 - r) * w; g = g + (255 - g) * w; b = b + (255 - b) * w;
      const o = j * (size * 4 + 1) + 1 + i * 4;
      px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = Math.round(255 * bg);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(px)), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync('public/icons', { recursive: true });
for (const s of [16, 32, 48, 128]) writeFileSync(`public/icons/${s}.png`, draw(s));
console.log('icons written');
