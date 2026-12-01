// 아이콘 생성기: 외부 패키지 없이 PNG(zlib)와 SVG를 만든다.
// 실행: node tools/make-icons.mjs   (led-board 폴더에서)
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// '빛' 도트 글자 (10 x 12)
const GLYPH = [
  'X....X...X',
  'X....X...X',
  'XXXXXX...X',
  'X....X...X',
  'XXXXXX...X',
  '.........X',
  '..........',
  '....X.....',
  '.XXXXXXX..',
  '....X.....',
  '...X.X....',
  '.XX...XX..',
];
const GW = GLYPH[0].length, GH = GLYPH.length;

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const TOP = hex('#ffd54a'), BOT = hex('#ff5a3d'), UNLIT = hex('#25272e'), BG1 = hex('#17181f'), BG2 = hex('#07080a');

/** grid: 한 변의 점 개수, rounded: 둥근 모서리(투명 바깥) 여부 */
function layout(grid) {
  const ox = Math.floor((grid - GW) / 2), oy = Math.floor((grid - GH) / 2);
  const lit = (c, r) => { const gx = c - ox, gy = r - oy; return gx >= 0 && gy >= 0 && gx < GW && gy < GH && GLYPH[gy][gx] === 'X'; };
  return { ox, oy, lit };
}

function renderPNG(size, grid, rounded) {
  const { lit } = layout(grid);
  const pitch = size / grid, rDot = pitch * 0.38, rad = rounded ? size * 0.22 : 0;
  const px = Buffer.alloc(size * size * 4);
  const SS = 3;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let acc = [0, 0, 0], cover = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const fx = x + (sx + 0.5) / SS, fy = y + (sy + 0.5) / SS;
        // 둥근 사각형 안인지
        if (rad) {
          const cx = Math.min(Math.max(fx, rad), size - rad), cy = Math.min(Math.max(fy, rad), size - rad);
          if ((fx - cx) ** 2 + (fy - cy) ** 2 > rad * rad) continue;
        }
        cover++;
        let col = mix(BG1, BG2, fy / size);
        const c = Math.floor(fx / pitch), r = Math.floor(fy / pitch);
        // 빛 번짐(주변 켜진 점)
        let glow = 0;
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
          if (!lit(c + dc, r + dr)) continue;
          const ccx = (c + dc + 0.5) * pitch, ccy = (r + dr + 0.5) * pitch;
          const d2 = ((fx - ccx) ** 2 + (fy - ccy) ** 2) / (pitch * pitch);
          glow += Math.exp(-d2 / 0.55) * 0.32;
        }
        const tint = mix(TOP, BOT, fy / size);
        col = col.map((v, i) => Math.min(255, v + tint[i] * Math.min(1, glow)));
        const dcx = (c + 0.5) * pitch, dcy = (r + 0.5) * pitch;
        if ((fx - dcx) ** 2 + (fy - dcy) ** 2 <= rDot * rDot) col = lit(c, r) ? mix(tint, [255, 255, 255], 0.12) : UNLIT;
        acc = acc.map((v, i) => v + col[i]);
      }
      const o = (y * size + x) * 4;
      if (cover) { px[o] = acc[0] / cover; px[o + 1] = acc[1] / cover; px[o + 2] = acc[2] / cover; }
      px[o + 3] = Math.round(255 * cover / (SS * SS));
    }
  }
  return encodePNG(size, size, px);
}

/* ---------- PNG 인코더 ---------- */
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/* ---------- SVG ---------- */
function renderSVG(grid = 16) {
  const { lit } = layout(grid);
  const S = 512, p = S / grid, r = (p * 0.38).toFixed(2);
  let unlit = '', on = '';
  for (let row = 0; row < grid; row++) for (let c = 0; c < grid; c++) {
    const cx = ((c + 0.5) * p).toFixed(1), cy = ((row + 0.5) * p).toFixed(1);
    if (lit(c, row)) on += `<circle cx="${cx}" cy="${cy}" r="${r}"/>`; else unlit += `<circle cx="${cx}" cy="${cy}" r="${r}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#17181f"/><stop offset="1" stop-color="#07080a"/></linearGradient>
<linearGradient id="lit" x1="0" y1="0" x2="0" y2="512" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffd54a"/><stop offset="1" stop-color="#ff5a3d"/></linearGradient>
<filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter>
<clipPath id="clip"><rect width="512" height="512" rx="112"/></clipPath>
</defs>
<g clip-path="url(#clip)">
<rect width="512" height="512" fill="url(#bg)"/>
<g fill="#25272e">${unlit}</g>
<g fill="url(#lit)" filter="url(#glow)" opacity="0.75">${on}</g>
<g fill="url(#lit)">${on}</g>
</g>
</svg>
`;
}

mkdirSync(join(ROOT, 'icons'), { recursive: true });
const out = [
  ['icons/icon-192.png', 192, 16, true],
  ['icons/icon-512.png', 512, 16, true],
  ['icons/icon-maskable-192.png', 192, 20, false],
  ['icons/icon-maskable-512.png', 512, 20, false],
  ['icons/apple-touch-icon.png', 180, 18, false],
];
for (const [file, size, grid, rounded] of out) {
  writeFileSync(join(ROOT, file), renderPNG(size, grid, rounded));
  console.log('wrote', file);
}
writeFileSync(join(ROOT, 'icon.svg'), renderSVG(16));
console.log('wrote icon.svg');
