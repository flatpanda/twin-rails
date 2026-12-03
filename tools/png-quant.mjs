// node tools/png-quant.mjs in.png out.png [colours]: 8-bit RGB(A) PNG -> 256-colour indexed PNG (median cut).
import fs from 'node:fs'; import zlib from 'node:zlib';
const [inp, outp, K = '256'] = process.argv.slice(2);
const buf = fs.readFileSync(inp);
let p = 8, w, h, ct, idat = [];
while (p < buf.length) {
  const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
  if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); if (d[8] !== 8 || d[12]) throw new Error('unsupported'); ct = d[9]; }
  if (type === 'IDAT') idat.push(d);
  p += 12 + len;
}
const bpp = ct === 6 ? 4 : ct === 2 ? 3 : (() => { throw new Error('colour type ' + ct); })();
const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, px = Buffer.alloc(w * h * 3);
let prev = Buffer.alloc(stride);
for (let y = 0; y < h; y++) {
  const f = raw[y * (stride + 1)], line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
  for (let i = 0; i < stride; i++) {
    const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
    let v = line[i];
    if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
    else if (f === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
    line[i] = v & 255;
  }
  for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) px[(y * w + x) * 3 + k] = line[x * bpp + k];
  prev = line;
}
// histogram on 5-bit-per-channel boxes, then median cut
const hist = new Map();
for (let i = 0; i < w * h; i++) { const key = ((px[i*3] >> 3) << 10) | ((px[i*3+1] >> 3) << 5) | (px[i*3+2] >> 3); hist.set(key, (hist.get(key) || 0) + 1); }
let boxes = [[...hist.entries()].map(([k, n]) => [(k >> 10) & 31, (k >> 5) & 31, k & 31, n])];
const range = (b) => { let r = [0, 0, 0]; for (let c = 0; c < 3; c++) { let lo = 99, hi = -1; for (const e of b) { if (e[c] < lo) lo = e[c]; if (e[c] > hi) hi = e[c]; } r[c] = hi - lo; } return r; };
while (boxes.length < +K) {
  let bi = -1, best = 0;
  boxes.forEach((b, i) => { if (b.length < 2) return; const r = Math.max(...range(b)); const n = b.reduce((s, e) => s + e[3], 0); const sc = r * Math.sqrt(n); if (sc > best) { best = sc; bi = i; } });
  if (bi < 0) break;
  const b = boxes[bi], r = range(b), c = r.indexOf(Math.max(...r));
  b.sort((x, y) => x[c] - y[c]);
  const tot = b.reduce((s, e) => s + e[3], 0); let acc = 0, cut = 1;
  for (let i = 0; i < b.length; i++) { acc += b[i][3]; if (acc >= tot / 2) { cut = Math.max(1, Math.min(b.length - 1, i + 1)); break; } }
  boxes.splice(bi, 1, b.slice(0, cut), b.slice(cut));
}
const pal = boxes.map((b) => { let s = [0, 0, 0], n = 0; for (const e of b) { for (let c = 0; c < 3; c++) s[c] += (e[c] * 8 + 4) * e[3]; n += e[3]; } return s.map((v) => Math.round(v / n)); });
const cache = new Map(), idx = Buffer.alloc(w * h);
for (let i = 0; i < w * h; i++) {
  const r = px[i*3], g = px[i*3+1], b = px[i*3+2], key = (r << 16) | (g << 8) | b;
  let k = cache.get(key);
  if (k === undefined) { let bd = 1e9; for (let j = 0; j < pal.length; j++) { const d = (pal[j][0]-r)**2*3 + (pal[j][1]-g)**2*4 + (pal[j][2]-b)**2*2; if (d < bd) { bd = d; k = j; } } cache.set(key, k); }
  idx[i] = k;
}
const rows = Buffer.alloc(h * (w + 1));
for (let y = 0; y < h; y++) { rows[y * (w + 1)] = 0; idx.copy(rows, y * (w + 1) + 1, y * w, (y + 1) * w); }
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 3;
const out = Buffer.concat([buf.subarray(0, 8), chunk('IHDR', ihdr), chunk('PLTE', Buffer.from(pal.flat())), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
fs.writeFileSync(outp, out);
console.log(outp, w + 'x' + h, pal.length + ' colours', out.length + ' bytes');
