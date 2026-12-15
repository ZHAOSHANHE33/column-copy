// 零依赖生成扩展图标：node scripts/gen-icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'icons');
mkdirSync(outDir, { recursive: true });

/* ---------------- PNG 编码 ---------------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter: none
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------------- 图形绘制（128 单位坐标系） ---------------- */

function insideRounded(x, y, x0, y0, x1, y1, r) {
  const dx = Math.max(x0 + r - x, 0, x - (x1 - r));
  const dy = Math.max(y0 + r - y, 0, y - (y1 - r));
  return dx * dx + dy * dy <= r * r;
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

// 返回 [r, g, b, a]，a 为 0..1
function colorAt(x, y) {
  if (!insideRounded(x, y, 0, 0, 128, 128, 28)) return [0, 0, 0, 0];

  // 深海蓝渐变底
  const t = y / 128;
  let r = mix(28, 10, t);
  let g = mix(126, 76, t);
  let b = mix(242, 176, t);
  let a = 1;

  // 白色选区外框（圆角矩形环）
  const ringOuter = insideRounded(x, y, 21, 23, 107, 105, 15);
  const ringInner = insideRounded(x, y, 28, 30, 100, 98, 9);
  if (ringOuter && !ringInner) {
    r = 255; g = 255; b = 255; a = 0.97;
  }

  // 三根纵向列条
  for (const cx of [46, 64, 82]) {
    if (insideRounded(x, y, cx - 4.5, 41, cx + 4.5, 87, 4.5)) {
      r = 214; g = 235; b = 255; a = 0.98;
    }
  }

  return [r, g, b, a];
}

function render(size) {
  const ss = 4; // 4x4 超采样
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let sr = 0, sg = 0, sb = 0, sa = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const ux = ((px + (sx + 0.5) / ss) / size) * 128;
          const uy = ((py + (sy + 0.5) / ss) / size) * 128;
          const [r, g, b, a] = colorAt(ux, uy);
          sr += r * a; sg += g * a; sb += b * a; sa += a;
        }
      }
      const n = ss * ss;
      const alpha = sa / n;
      const idx = (py * size + px) * 4;
      if (sa > 0) {
        buf[idx] = Math.round(sr / sa);
        buf[idx + 1] = Math.round(sg / sa);
        buf[idx + 2] = Math.round(sb / sa);
      }
      buf[idx + 3] = Math.round(alpha * 255);
    }
  }
  return buf;
}

for (const size of [16, 48, 128]) {
  const png = encodePng(size, size, render(size));
  const file = join(outDir, `icon${size}.png`);
  writeFileSync(file, png);
  console.log(`wrote ${file} (${png.length} bytes)`);
}
