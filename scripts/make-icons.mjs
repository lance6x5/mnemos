/* Mnemos · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Draws the app icons (two stacked cards on indigo) as SVG and PNG, with
// Node built-ins only. The PNGs are committed; run this again after changing
// the design.
//   node scripts/make-icons.mjs
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { ROOT } from "./serve.mjs";

const OUT = path.join(ROOT, "icons");
const BRAND_TOP = [0x5c, 0x56, 0xe0];
const BRAND_BOTTOM = [0x3b, 0x35, 0xb8];

// Shapes in a 0..1 square: [x0, y0, x1, y1, radius, rgb, alpha]
/** @typedef {[number, number, number, number, number, number[], number]} Shape */
/** @type {Shape[]} */
const SHAPES = [
  [0.31, 0.22, 0.77, 0.62, 0.06, [255, 255, 255], 0.45],
  [0.23, 0.34, 0.69, 0.78, 0.06, [255, 255, 255], 1],
  [0.31, 0.47, 0.61, 0.52, 0.025, BRAND_BOTTOM, 1],
  [0.31, 0.58, 0.52, 0.63, 0.025, [0x9a, 0x96, 0xe8], 1],
];

/** @param {number} x @param {number} y @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {number} r */
function inRoundRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/**
 * @param {number} size
 * @param {{ maskable?: boolean }} opts maskable: full-bleed background, artwork inside the safe zone
 */
function render(size, { maskable = false } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const SS = 4;
  const scale = maskable ? 0.78 : 1;
  for (let py = 0; py < size; py++) {
    for (let pxi = 0; pxi < size; pxi++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (pxi + (sx + 0.5) / SS) / size;
          const y = (py + (sy + 0.5) / SS) / size;
          if (!maskable && !inRoundRect(x, y, 0, 0, 1, 1, 0.22)) continue;
          const t = (x + y) / 2;
          let c = BRAND_TOP.map((v, i) => v + (BRAND_BOTTOM[i] - v) * t);
          const ax = (x - 0.5) / scale + 0.5;
          const ay = (y - 0.5) / scale + 0.5;
          for (const [x0, y0, x1, y1, rad, rgb, alpha] of SHAPES) {
            if (inRoundRect(ax, ay, x0, y0, x1, y1, rad)) c = c.map((v, i) => v + (rgb[i] - v) * alpha);
          }
          r += c[0]; g += c[1]; b += c[2]; a += 255;
        }
      }
      const n = SS * SS;
      const o = (py * size + pxi) * 4;
      const cover = a / n / 255;
      // Store un-premultiplied colour.
      px[o] = cover ? Math.round(r / n / cover) : 0;
      px[o + 1] = cover ? Math.round(g / n / cover) : 0;
      px[o + 2] = cover ? Math.round(b / n / cover) : 0;
      px[o + 3] = Math.round(a / n);
    }
  }
  return encodePng(size, size, px);
}

/** @param {number} w @param {number} h @param {Buffer} rgba */
function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  /** @param {string} type @param {Buffer} body */
  const chunk = (type, body) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const td = Buffer.concat([Buffer.from(type, "ascii"), body]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function svgIcon() {
  const hex = (/** @type {number[]} */ c) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
  const f = (/** @type {number} */ v) => +(v * 512).toFixed(1);
  const rects = SHAPES.map(([x0, y0, x1, y1, r, rgb, alpha]) =>
    `  <rect x="${f(x0)}" y="${f(y0)}" width="${f(x1 - x0)}" height="${f(y1 - y0)}" rx="${f(r)}" fill="${hex(rgb)}"${alpha < 1 ? ` fill-opacity="${alpha}"` : ""}/>`,
  ).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <!-- Mnemos · © 2026 Silverlight DevTech. All rights reserved. -->
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${hex(BRAND_TOP)}"/>
      <stop offset="1" stop-color="${hex(BRAND_BOTTOM)}"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${f(0.22)}" fill="url(#g)"/>
${rects}
</svg>
`;
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "icon.svg"), svgIcon());
fs.writeFileSync(path.join(OUT, "icon-180.png"), render(180, { maskable: true }));
fs.writeFileSync(path.join(OUT, "icon-192.png"), render(192));
fs.writeFileSync(path.join(OUT, "icon-512.png"), render(512));
fs.writeFileSync(path.join(OUT, "icon-maskable-512.png"), render(512, { maskable: true }));
console.log("Wrote icons/icon.svg, icon-180.png, icon-192.png, icon-512.png, icon-maskable-512.png");
