// 02-lz.js -- small LZW string compressor used for save games.
// Output is a string of 15-bit code units offset by 32 (no control characters,
// no surrogates), safe for localStorage. SIM LAYER: no DOM access.
(function () {
  'use strict';
  var G = globalThis.G;

  var LIMIT = 65535; // dictionary reset threshold
  var SLOTS = 1 << 17, MASK = SLOTS - 1, SHIFT = 32 - 17;      // packer's hash table

  /** Escape non-Latin-1 characters as \uXXXX (keeps JSON valid). */
  function toAscii(s) {
    if (!/[^\x00-\xff]/.test(s)) return s;
    return s.replace(/[Ā-￿]/g, function (ch) {
      var h = ch.charCodeAt(0).toString(16);
      return '\\u' + '0000'.slice(h.length) + h;
    });
  }

  /**
   * Resumable compressor for a string whose char codes are all < 256:
   *   var p = G.lz.packer(text);
   *   while (!p.step(20000)) { ... come back later ... }
   *   var z = p.result();
   * step(maxChars) consumes up to maxChars more input characters and returns
   * true once the whole input is compressed. Used to spread the autosave
   * over several frames. The output is identical to pack(text).
   */
  function packer(s) {
    var n = s.length, done = n === 0, result = '', i = 1;
    // Two header units carry the input length (30 bits) so the decoder knows
    // where to stop (the final unit is zero-padded).
    var out = [], chunk = [(n & 0x7fff) + 32, ((n >>> 15) & 0x7fff) + 32];
    var buf = 0, nbits = 0, width = 9, count = 0;
    // The dictionary: (prefix code, next char) -> code, as an open-addressing hash table in typed
    // arrays (with a Map it ran nearly three times as long). Keys are stored + 1, 0 marks a free slot; at
    // most LIMIT entries in 2^17 slots, so the probe sequences stay short.
    var keys = new Int32Array(SLOTS), codes = new Uint16Array(SLOTS);
    var prefix = done ? 0 : s.charCodeAt(0) & 255;
    function emit(code) {
      while ((1 << width) < 256 + count) width++;
      buf |= code << nbits;
      nbits += width;
      while (nbits >= 15) {
        chunk.push((buf & 0x7fff) + 32);
        buf >>>= 15;
        nbits -= 15;
        if (chunk.length >= 8192) { out.push(String.fromCharCode.apply(null, chunk)); chunk.length = 0; }
      }
      count++;
    }
    return {
      step: function (maxChars) {
        if (done) return true;
        var end = Math.min(n, i + maxChars);
        for (; i < end; i++) {
          var c = s.charCodeAt(i) & 255;
          var key = prefix * 256 + c + 1, h = Math.imul(key, -1640531535) >>> SHIFT, k;
          while ((k = keys[h]) !== 0 && k !== key) h = (h + 1) & MASK;
          if (k !== 0) {
            prefix = codes[h];
          } else {
            emit(prefix);
            if (256 + count >= LIMIT) { keys.fill(0); count = 0; width = 9; }
            else { keys[h] = key; codes[h] = 256 + count - 1; }
            prefix = c;
          }
        }
        if (i < n) return false;
        emit(prefix);
        if (nbits > 0) chunk.push((buf & 0x7fff) + 32);
        out.push(String.fromCharCode.apply(null, chunk));
        result = out.join('');
        done = true;
        keys = codes = null;
        return true;
      },
      /** The compressed text ('' until step() has returned true). */
      result: function () { return result; },
    };
  }
  /**
   * Compress a string whose char codes are all < 256.
   * Use G.lz.packJson for arbitrary JSON text.
   */
  function pack(s) {
    var p = packer(s);
    p.step(Infinity);
    return p.result();
  }

  function unpack(z) {
    if (!z || z.length < 2) return '';
    var total = (z.charCodeAt(0) - 32) | ((z.charCodeAt(1) - 32) << 15), produced = 0;
    var pos = 2, buf = 0, nbits = 0, width = 9, count = 0;
    var zl = z.length;
    // Dictionary as prefix/char pairs; strings are rebuilt on demand.
    var dPrefix = new Int32Array(LIMIT + 2), dChar = new Uint8Array(LIMIT + 2);
    var out = [], piece = new Uint16Array(8192), pLen = 0;
    var stack = new Uint8Array(LIMIT + 2);
    var prev = -1, prevFirst = 0;
    function read() {
      while ((1 << width) < 256 + count) width++;
      while (nbits < width) {
        if (pos >= zl) return -1;
        buf |= (z.charCodeAt(pos++) - 32) << nbits;
        nbits += 15;
      }
      var code = buf & ((1 << width) - 1);
      buf >>>= width;
      nbits -= width;
      return code;
    }
    while (produced < total) {
      var c0 = count;
      var code = read();
      if (code < 0) break;
      count++;
      var cur = code, sp = 0, first;
      if (prev >= 0 && code === 256 + c0 - 1) {
        // KwKwK: the entry being defined right now = prev + first(prev)
        stack[sp++] = prevFirst;
        cur = prev;
      }
      while (cur >= 256) { stack[sp++] = dChar[cur]; cur = dPrefix[cur]; }
      first = cur;
      stack[sp++] = cur;
      produced += sp;
      if (pLen + sp < 8192) {
        while (sp > 0) piece[pLen++] = stack[--sp];
      } else {
        while (sp > 0) {
          piece[pLen++] = stack[--sp];
          if (pLen === 8192) { out.push(String.fromCharCode.apply(null, piece)); pLen = 0; }
        }
      }
      if (prev >= 0) {
        var idx = 256 + c0 - 1;
        dPrefix[idx] = prev;
        dChar[idx] = first;
      }
      prev = code;
      prevFirst = first;
      if (256 + count >= LIMIT) { count = 0; width = 9; prev = -1; }
    }
    if (pLen > 0) out.push(String.fromCharCode.apply(null, pLen === 8192 ? piece : piece.subarray(0, pLen)));
    return out.join('');
  }

  G.lz = {
    pack: pack,
    packer: packer,
    unpack: unpack,
    toAscii: toAscii,
    /** Compress JSON text (non-ASCII is \u-escaped first, which JSON allows). */
    packJson: function (json) { return pack(toAscii(json)); },
    /** Inverse of packJson; returns JSON text. */
    unpackJson: function (z) { return unpack(z); },
  };
})();
