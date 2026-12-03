// G.lz: the packer gives exactly what the plain LZW of v1.0 gave (a Map as its dictionary), so
// saves stay byte for byte the same, and unpack restores the text, across dictionary resets.
function reference(s) {
  const LIMIT = 65535, n = s.length, chunk = [(n & 0x7fff) + 32, ((n >>> 15) & 0x7fff) + 32];
  let buf = 0, nbits = 0, width = 9, count = 0, prefix = n ? s.charCodeAt(0) & 255 : 0;
  const dict = new Map();
  const emit = (code) => {
    while ((1 << width) < 256 + count) width++;
    buf |= code << nbits; nbits += width;
    while (nbits >= 15) { chunk.push((buf & 0x7fff) + 32); buf >>>= 15; nbits -= 15; }
    count++;
  };
  if (!n) return '';                    // (nothing to pack: no header either)
  for (let i = 1; i < n; i++) {
    const c = s.charCodeAt(i) & 255, key = prefix * 256 + c, code = dict.get(key);
    if (code !== undefined) prefix = code;
    else {
      emit(prefix);
      if (256 + count >= LIMIT) { dict.clear(); count = 0; width = 9; } else dict.set(key, 256 + count - 1);
      prefix = c;
    }
  }
  emit(prefix);
  if (nbits > 0) chunk.push((buf & 0x7fff) + 32);
  let out = '';
  for (let i = 0; i < chunk.length; i += 8192) out += String.fromCharCode.apply(null, chunk.slice(i, i + 8192));
  return out;
}

export default async function (G, t) {
  let seed = 12345;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
  const texts = ['', 'a', 'abababababababab', 'TOBEORNOTTOBEORTOBEORNOT#'];
  // 600,000 chars of noise over 256 codes (several dictionary resets), and JSON-like text (long matches)
  texts.push(Array.from({ length: 600000 }, () => String.fromCharCode(Math.floor(rnd() * 256))).join(''));
  const words = ['{"id":', '"x":', '"hap":', '"inv":{}', ',', '}', '[', ']', '0.25', '1', '17', '"walk"', 'null'];
  texts.push(Array.from({ length: 200000 }, () => words[Math.floor(rnd() * rnd() * words.length)]).join(''));
  for (const s of texts) {
    const z = G.lz.pack(s);
    t.eq(z, reference(s), 'the same output as the plain LZW for ' + s.length + ' chars');
    t.eq(G.lz.unpack(z), s, 'and back');
    const p = G.lz.packer(s);
    while (!p.step(7777)) { /* in slices, as the autosave runs */ }
    t.eq(p.result(), z, 'sliced');
  }
}
