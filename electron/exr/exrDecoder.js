/**
 * OpenEXR reader for the previews.
 *
 * Neither Chromium nor the bundled image library opens EXR files, and asking Blender to convert them is not
 * possible while it renders. This reads them directly: single- and multi-part files, scanlines or tiles, with any
 * compression except HTJ2K. Only the channels of the requested layer are decoded, and only the header is read to
 * list the layers.
 *
 * The compression schemes follow the OpenEXR file format (https://openexr.com). The wavelet, Huffman and DCT
 * steps are ports of the OpenEXR library, Copyright (c) Contributors to the OpenEXR Project, BSD-3-Clause.
 */
const fs = require('fs');
const zlib = require('zlib');

const MAGIC = 20000630;
const COMPRESSION = ['NONE', 'RLE', 'ZIPS', 'ZIP', 'PIZ', 'PXR24', 'B44', 'B44A', 'DWAA', 'DWAB', 'HTJ2K', 'HTJ2K'];
const LINES_PER_CHUNK = { NONE: 1, RLE: 1, ZIPS: 1, ZIP: 16, PIZ: 32, PXR24: 16, B44: 32, B44A: 32, DWAA: 32, DWAB: 256 };
const UINT = 0;
const HALF = 1;
const FLOAT = 2;
const BYTES = [4, 2, 4];

class ExrError extends Error {
  constructor(message, { incomplete = false } = {}) {
    super(message);
    this.name = 'ExrError';
    this.incomplete = incomplete;   // the file is probably still being written
  }
}

// half -> float, built once
let halfTable = null;
function halfToFloat() {
  if (halfTable) return halfTable;
  halfTable = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) {
    const e = (i >> 10) & 31;
    const m = i & 1023;
    let v;
    if (e === 0) v = m * 2 ** -24;
    else if (e === 31) v = m ? NaN : Infinity;
    else v = (1 + m / 1024) * 2 ** (e - 15);
    halfTable[i] = i & 0x8000 ? -v : v;
  }
  return halfTable;
}

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
function floatToHalf(v) {
  f32[0] = v;
  const x = u32[0];
  const sign = (x >>> 16) & 0x8000;
  const e = ((x >>> 23) & 255) - 112;
  const m = x & 0x7fffff;
  if (e >= 31) return sign | 0x7c00;
  if (e > 0) return sign | ((((e << 10) | (m >>> 13)) + ((m >>> 12) & 1)) & 0x7fff);
  if (e < -10) return sign;
  return sign | (((m | 0x800000) >>> (14 - e)) + (((m | 0x800000) >>> (13 - e)) & 1));
}

// ------------------------------------------------------------------ header

class HeaderTooShort extends Error {}

function parseHeader(buf) {
  const need = (end) => { if (end > buf.length) throw new HeaderTooShort(); };
  let p = 8;
  const text = () => {
    const end = buf.indexOf(0, p);
    if (end === -1) throw new HeaderTooShort();
    const s = buf.toString('utf8', p, end);
    p = end + 1;
    return s;
  };
  need(8);
  if (buf.readUInt32LE(0) !== MAGIC) throw new ExrError('Not an OpenEXR file');
  const version = buf.readUInt32LE(4);
  const flags = { tiled: !!(version & 0x200), deep: !!(version & 0x800), multipart: !!(version & 0x1000) };

  const parts = [];
  for (;;) {
    need(p + 1);
    if (flags.multipart && parts.length && buf[p] === 0) { p += 1; break; }
    const part = { channels: [], compression: 'NONE', name: '', type: '' };
    for (;;) {
      need(p + 1);
      if (buf[p] === 0) { p += 1; break; }
      const name = text();
      const type = text();
      need(p + 4);
      const size = buf.readUInt32LE(p);
      p += 4;
      need(p + size);
      const at = p;
      const end = p + size;
      if (name === 'channels' && type === 'chlist') {
        while (p < end && buf[p] !== 0) {
          const chName = text();
          part.channels.push({
            name: chName, type: buf.readInt32LE(p), linear: buf[p + 4] === 1, xs: buf.readInt32LE(p + 8), ys: buf.readInt32LE(p + 12),
          });
          p += 16;
        }
      } else if (name === 'compression') part.compression = COMPRESSION[buf[at]] || `#${buf[at]}`;
      else if (type === 'box2i') {
        const [x0, y0, x1, y1] = [0, 4, 8, 12].map((o) => buf.readInt32LE(at + o));
        part[name] = { x0, y0, x1, y1, width: x1 - x0 + 1, height: y1 - y0 + 1 };
      } else if (type === 'string') part[name] = buf.toString('utf8', at, end);
      else if (name === 'chromaticities') part.chromaticities = Array.from({ length: 8 }, (_, i) => buf.readFloatLE(at + i * 4));
      else if (name === 'chunkCount') part.chunkCount = buf.readInt32LE(at);
      else if (name === 'tiles') part.tiles = { width: buf.readUInt32LE(at), height: buf.readUInt32LE(at + 4) };
      p = end;
    }
    if (!part.dataWindow || !part.channels.length) throw new ExrError('The EXR header is damaged');
    part.displayWindow = part.displayWindow || part.dataWindow;
    part.tiled = flags.multipart ? part.type === 'tiledimage' : flags.tiled;
    part.deep = flags.multipart ? /^deep/.test(part.type) : flags.deep;
    parts.push(part);
    if (!flags.multipart) break;
  }
  return { parts, multipart: flags.multipart, tableOffset: p };
}

function readAt(fd, offset, length) {
  const buf = Buffer.allocUnsafe(length);
  let done = 0;
  while (done < length) {
    const n = fs.readSync(fd, buf, done, length - done, offset + done);
    if (!n) throw new ExrError('The EXR file is incomplete', { incomplete: true });
    done += n;
  }
  return buf;
}

function readHeader(fd) {
  const { size } = fs.fstatSync(fd);
  if (size < 64) throw new ExrError('The EXR file is incomplete', { incomplete: true });
  for (let length = 32768; ; length *= 4) {
    const take = Math.min(length, size);
    try {
      return { ...parseHeader(readAt(fd, 0, take)), size };
    } catch (error) {
      if (!(error instanceof HeaderTooShort)) throw error;
      if (take === size) throw new ExrError('The EXR file is incomplete', { incomplete: true });
    }
  }
}

// ------------------------------------------------------------------ layers

const CHANNEL_ROLE = {
  r: 'r', red: 'r', g: 'g', green: 'g', b: 'b', blue: 'b', a: 'a', alpha: 'a', x: 'x', y: 'y', z: 'z', w: 'w', v: 'v',
};

/**
 * The layers of a file: [{ id, label, part, kind, channels: [channel index, ...] }], main image first.
 * `id` is the full name in the file ("ViewLayer.Combined"); `label` leaves out a first word they all share.
 */
function listLayers(header) {
  const layers = new Map();
  header.parts.forEach((part, partIndex) => {
    if (part.deep) return;
    part.channels.forEach((channel, index) => {
      const dot = channel.name.lastIndexOf('.');
      const unnamed = header.parts.length > 1 ? part.name || `Part ${partIndex + 1}` : '';
      const id = dot === -1 ? unnamed : channel.name.slice(0, dot);
      const role = CHANNEL_ROLE[channel.name.slice(dot + 1).toLowerCase()];
      if (!layers.has(id)) layers.set(id, { id, part: partIndex, roles: {}, all: [] });
      const layer = layers.get(id);
      if (layer.part !== partIndex) return;   // a later part repeats the name: the first one counts
      layer.all.push(index);
      if (role && layer.roles[role] === undefined) layer.roles[role] = index;
    });
  });

  const list = [...layers.values()].map((layer) => {
    const { r, g, b, a, x, y, z, v } = layer.roles;
    const part = header.parts[layer.part];
    const name = layer.id || 'RGBA';
    let kind = 'grey';
    let channels = [layer.all[0]];
    if (r !== undefined && g !== undefined && b !== undefined) {
      channels = [r, g, b];
      kind = 'colour';
      if (/crypto/i.test(name) && part.channels[r].type === FLOAT) {
        kind = 'crypto';
        if (a !== undefined) channels.push(a);
      }
    } else if (x !== undefined && y !== undefined) {
      channels = z !== undefined ? [x, y, z] : [x, y];
      kind = /normal/i.test(name) ? 'normal' : 'vector';
    } else {
      const one = z ?? v ?? y ?? r;
      if (one !== undefined) channels = [one];
      if (/depth|index|(^|\.)z$/i.test(`${name}.${part.channels[channels[0]].name}`)) kind = 'depth';
    }
    return { id: layer.id, label: name, part: layer.part, kind, channels };
  });

  // every name starts with the same view layer: leave it out ("ViewLayer.Depth" -> "Depth")
  const first = (list[0]?.id || '').split('.')[0];
  if (first && list.length > 1 && list.every((l) => l.id.startsWith(`${first}.`))) {
    for (const l of list) l.label = l.id.slice(first.length + 1);
  }
  const rank = (l) => {
    const last = l.id.split('.').pop().toLowerCase();
    if (last === 'combined') return 0;
    if (last === 'rgba' || last === 'beauty') return 1;
    if (l.id === '') return 2;
    return l.kind === 'colour' ? 3 : 4;
  };
  return list.map((l, i) => [l, i]).sort(([a, i], [b, j]) => rank(a) - rank(b) || i - j).map(([l]) => l);
}

/** The layer to show for a requested name: the full name, then the short label, else the main image. */
function pickLayer(layers, wanted) {
  if (wanted) {
    const w = String(wanted).toLowerCase();
    const hit = layers.find((l) => l.id.toLowerCase() === w) || layers.find((l) => l.label.toLowerCase() === w);
    if (hit) return hit;
  }
  return layers[0];
}

// ------------------------------------------------------------------ decompression

/** Undo the byte predictor and the split into even and odd bytes used by RLE and ZIP. */
function unpredict(src) {
  const n = src.length;
  const out = Buffer.allocUnsafe(n);
  const half = (n + 1) >> 1;
  let prev = src[0];
  out[0] = prev;
  for (let i = 1; i < half; i++) {
    prev = (prev + src[i] - 128) & 255;
    out[i * 2] = prev;
  }
  for (let i = half; i < n; i++) {
    prev = (prev + src[i] - 128) & 255;
    out[(i - half) * 2 + 1] = prev;
  }
  return out;
}

function unRle(src, size) {
  const out = Buffer.allocUnsafe(size);
  let o = 0;
  for (let i = 0; i < src.length && o < size;) {
    const count = (src[i++] << 24) >> 24;
    if (count < 0) {                        // -count bytes as they are
      src.copy(out, o, i, i - count);
      i -= count;
      o -= count;
    } else {
      out.fill(src[i++], o, Math.min(size, o + count + 1));
      o += count + 1;
    }
  }
  return out;
}

const HUF_SYMBOLS = 65537;
const HUF_BITS = 14;
const HUF_MASK = (1 << HUF_BITS) - 1;

/** Huffman decoder shared by PIZ and DWA. Fills `out` with `count` 16-bit values. */
function unHuffman(src, start, length, out, count) {
  if (!length) return;
  const end = start + length;
  const first = src.readUInt32LE(start);
  const last = src.readUInt32LE(start + 4);
  if (first >= HUF_SYMBOLS || last >= HUF_SYMBOLS) throw new ExrError('Damaged EXR data');
  let at = start + 20;
  let bits = 0;
  let have = 0;

  // code lengths: 6 bits each, with run lengths for zeros
  const lengths = new Uint8Array(HUF_SYMBOLS);
  const take = (n) => {
    while (have < n) { bits = (bits << 8) | src[at++]; have += 8; }
    have -= n;
    return (bits >>> have) & ((1 << n) - 1);
  };
  for (let s = first; s <= last; s++) {
    const l = take(6);
    if (l === 63) s += take(8) + 6 - 1;
    else if (l >= 59) s += l - 59 + 2 - 1;
    else lengths[s] = l;
  }

  // canonical codes: per length, the first code and its symbols in order
  const total = new Uint32Array(60);
  for (let s = first; s <= last; s++) total[lengths[s]]++;
  const firstCode = new Float64Array(60);
  const firstIndex = new Uint32Array(60);
  let code = 0;
  for (let l = 58; l > 0; l--) { firstCode[l] = code; code = Math.floor((code + total[l]) / 2); }
  let index = 0;
  for (let l = 1; l < 59; l++) { firstIndex[l] = index; index += total[l]; }
  const symbols = new Uint32Array(index);
  const next = firstIndex.slice();
  for (let s = first; s <= last; s++) if (lengths[s]) symbols[next[lengths[s]]++] = s;

  // short codes take one table lookup: symbol * 64 + length
  const table = new Int32Array(1 << HUF_BITS);
  for (let l = 1; l <= HUF_BITS; l++) {
    const span = 1 << (HUF_BITS - l);
    for (let i = 0; i < total[l]; i++) {
      const from = (firstCode[l] + i) * span;
      table.fill(symbols[firstIndex[l] + i] * 64 + l, from, from + span);
    }
  }

  bits = 0;
  have = 0;
  let o = 0;
  while (o < count) {
    while (have <= 24) { bits = (bits << 8) | (at < end ? src[at] : 0); at++; have += 8; }
    const entry = table[(bits >>> (have - HUF_BITS)) & HUF_MASK];
    let symbol;
    if (entry) {
      have -= entry & 63;
      symbol = entry >>> 6;
    } else {
      let value = (bits >>> (have - HUF_BITS)) & HUF_MASK;
      have -= HUF_BITS;
      symbol = -1;
      for (let l = HUF_BITS + 1; l < 59; l++) {
        if (!have) { bits = at < end ? src[at] : 0; at++; have = 8; }
        have--;
        value = value * 2 + ((bits >>> have) & 1);
        const i = value - firstCode[l];
        if (i >= 0 && i < total[l]) { symbol = symbols[firstIndex[l] + i]; break; }
      }
      if (symbol < 0) throw new ExrError('Damaged EXR data');
    }
    if (at > end + 8) throw new ExrError('Damaged EXR data');
    if (symbol === last) {                  // "repeat the previous value n times"
      while (have < 8) { bits = (bits << 8) | (at < end ? src[at] : 0); at++; have += 8; }
      have -= 8;
      const run = (bits >>> have) & 255;
      const value = out[o - 1];
      for (let i = 0; i < run && o < count; i++) out[o++] = value;
    } else out[o++] = symbol;
  }
}

/** Inverse 2D wavelet transform of PIZ, in place. ox/oy: distance between values in x/y; max: the largest value. */
function unWavelet(buf, j, nx, ox, ny, oy, max) {
  const n = Math.min(nx, ny);
  let a = 0;
  let b = 0;
  const step = max < (1 << 14)
    ? (l, h) => {
      const ls = (l << 16) >> 16;
      const hs = (h << 16) >> 16;
      a = ls + (hs & 1) + (hs >> 1);
      b = a - hs;
    }
    : (l, h) => {
      b = (l - (h >> 1)) & 65535;
      a = (h + b - 32768) & 65535;
    };
  let p = 1;
  while (p <= n) p <<= 1;
  p >>= 1;
  let p2 = p;
  p >>= 1;
  while (p >= 1) {
    const ox1 = ox * p;
    const ox2 = ox * p2;
    const oy1 = oy * p;
    const oy2 = oy * p2;
    let py = j;
    const ey = j + oy * (ny - p2);
    for (; py <= ey; py += oy2) {
      let px = py;
      const ex = py + ox * (nx - p2);
      for (; px <= ex; px += ox2) {
        const p01 = px + ox1;
        const p10 = px + oy1;
        const p11 = p10 + ox1;
        step(buf[px], buf[p10]);
        const i00 = a & 65535;
        const i10 = b & 65535;
        step(buf[p01], buf[p11]);
        const i01 = a & 65535;
        const i11 = b & 65535;
        step(i00, i01);
        buf[px] = a;
        buf[p01] = b;
        step(i10, i11);
        buf[p10] = a;
        buf[p11] = b;
      }
      if (nx & p) {
        const p10 = px + oy1;
        step(buf[px], buf[p10]);
        buf[p10] = b;
        buf[px] = a;
      }
    }
    if (ny & p) {
      let px = py;
      const ex = py + ox * (nx - p2);
      for (; px <= ex; px += ox2) {
        const p01 = px + ox1;
        step(buf[px], buf[p01]);
        buf[p01] = b;
        buf[px] = a;
      }
    }
    p2 = p;
    p >>= 1;
  }
}

function unPiz(src, channels, width, lines, size) {
  const values = new Uint16Array(size / 2);
  const low = src.readUInt16LE(0);
  const high = src.readUInt16LE(2);
  let at = 4;
  const lut = new Uint16Array(65536);
  let k = 1;                                // the value 0 is always present and not stored
  for (let i = low; i <= high; i++) {
    const byte = src[at++];
    for (let bit = 0; bit < 8; bit++) if (byte & (1 << bit) && (i || bit)) lut[k++] = i * 8 + bit;
  }
  const max = k - 1;
  const length = src.readUInt32LE(at);
  unHuffman(src, at + 4, length, values, values.length);
  let start = 0;
  const starts = channels.map((c) => {
    const words = BYTES[c.type] / 2;
    const from = start;
    for (let j = 0; j < words; j++) unWavelet(values, from + j, width, words, lines, width * words, max);
    start += width * lines * words;
    return from;
  });
  for (let i = 0; i < values.length; i++) values[i] = lut[values[i]];
  // channel by channel -> line by line
  const bytes = Buffer.from(values.buffer);
  const out = Buffer.allocUnsafe(size);
  let o = 0;
  for (let y = 0; y < lines; y++) {
    channels.forEach((c, i) => {
      const row = width * BYTES[c.type];
      bytes.copy(out, o, starts[i] * 2 + y * row, starts[i] * 2 + (y + 1) * row);
      o += row;
    });
  }
  return out;
}

function unPxr24(src, channels, width, lines, size) {
  const raw = zlib.inflateSync(src);
  const out = Buffer.allocUnsafe(size);
  let i = 0;
  let o = 0;
  for (let y = 0; y < lines; y++) {
    for (const { type } of channels) {
      let pixel = 0;
      const p0 = i;
      const p1 = p0 + width;
      const p2 = p1 + width;
      const p3 = p2 + width;
      if (type === HALF) {
        for (let x = 0; x < width; x++, o += 2) {
          pixel = (pixel + ((raw[p0 + x] << 8) | raw[p1 + x])) & 65535;
          out[o] = pixel & 255;
          out[o + 1] = pixel >> 8;
        }
        i = p2;
      } else {
        const float = type === FLOAT;       // floats keep 24 bits
        for (let x = 0; x < width; x++, o += 4) {
          pixel = (pixel + ((raw[p0 + x] << 24) | (raw[p1 + x] << 16) | (raw[p2 + x] << 8) | (float ? 0 : raw[p3 + x]))) | 0;
          out.writeInt32LE(pixel, o);
        }
        i = float ? p3 : p3 + width;
      }
    }
  }
  return out;
}

let b44Exp = null;                          // "perceptually linear" channels are stored as 8 * log(x)
function unB44(src, channels, width, lines, size) {
  const out = Buffer.allocUnsafe(size);
  const rowBytes = channels.reduce((n, c) => n + width * BYTES[c.type], 0);
  const s = new Uint16Array(16);
  let i = 0;
  let before = 0;
  for (const c of channels) {
    const row = width * BYTES[c.type];
    if (c.type !== HALF) {
      for (let y = 0; y < lines; y++, i += row) src.copy(out, y * rowBytes + before, i, i + row);
      before += row;
      continue;
    }
    for (let y = 0; y < lines; y += 4) {
      for (let x = 0; x < width; x += 4) {
        const b = src;
        if (b[i + 2] >= 13 << 2) {          // a flat 4x4 block
          s.fill((b[i] << 8) | b[i + 1]);
          i += 3;
        } else {
          const shift = b[i + 2] >> 2;
          const bias = 0x20 << shift;
          const d = (base, six) => (base + ((six & 0x3f) << shift) - bias) & 65535;
          s[0] = (b[i] << 8) | b[i + 1];
          s[4] = d(s[0], (b[i + 2] << 4) | (b[i + 3] >> 4));
          s[8] = d(s[4], (b[i + 3] << 2) | (b[i + 4] >> 6));
          s[12] = d(s[8], b[i + 4]);
          s[1] = d(s[0], b[i + 5] >> 2);
          s[5] = d(s[4], (b[i + 5] << 4) | (b[i + 6] >> 4));
          s[9] = d(s[8], (b[i + 6] << 2) | (b[i + 7] >> 6));
          s[13] = d(s[12], b[i + 7]);
          s[2] = d(s[1], b[i + 8] >> 2);
          s[6] = d(s[5], (b[i + 8] << 4) | (b[i + 9] >> 4));
          s[10] = d(s[9], (b[i + 9] << 2) | (b[i + 10] >> 6));
          s[14] = d(s[13], b[i + 10]);
          s[3] = d(s[2], b[i + 11] >> 2);
          s[7] = d(s[6], (b[i + 11] << 4) | (b[i + 12] >> 4));
          s[11] = d(s[10], (b[i + 12] << 2) | (b[i + 13] >> 6));
          s[15] = d(s[14], b[i + 13]);
          i += 14;
        }
        for (let k = 0; k < 16; k++) s[k] = s[k] & 0x8000 ? s[k] & 0x7fff : ~s[k];
        if (c.linear) {
          b44Exp = b44Exp || Uint16Array.from({ length: 65536 }, (_, h) => {
            const f = halfToFloat()[h];
            if (!Number.isFinite(f)) return 0;
            return f >= 8 * Math.log(65504) ? 0x7bff : floatToHalf(Math.exp(f / 8));
          });
          for (let k = 0; k < 16; k++) s[k] = b44Exp[s[k]];
        }
        for (let yy = 0; yy < 4 && y + yy < lines; yy++) {
          for (let xx = 0; xx < 4 && x + xx < width; xx++) {
            out.writeUInt16LE(s[yy * 4 + xx], (y + yy) * rowBytes + before + (x + xx) * 2);
          }
        }
      }
    }
    before += row;
  }
  return out;
}

// ---- DWA: 8x8 DCT blocks for colour, RLE for alpha, deflate for the rest

const ZIGZAG = [
  0, 1, 5, 6, 14, 15, 27, 28, 2, 4, 7, 13, 16, 26, 29, 42, 3, 8, 12, 17, 25, 30, 41, 43, 9, 11, 18, 24, 31, 40, 44, 53,
  10, 19, 23, 32, 39, 45, 52, 54, 20, 22, 33, 38, 46, 51, 55, 60, 21, 34, 37, 47, 50, 56, 59, 61, 35, 36, 48, 49, 57, 58, 62, 63,
];
// position in the block of the n-th coefficient
const UNZIGZAG = ZIGZAG.reduce((out, n, i) => { out[n] = i; return out; }, new Uint8Array(64));
const DCT = 1;
const RLE = 2;
// files older than version 2 don't say how their channels are stored
const DWA_LEGACY_RULES = [
  ['r', DCT, [HALF, FLOAT], 0], ['g', DCT, [HALF, FLOAT], 1], ['b', DCT, [HALF, FLOAT], 2],
  ['y', DCT, [HALF, FLOAT], -1], ['by', DCT, [HALF, FLOAT], -1], ['ry', DCT, [HALF, FLOAT], -1],
  ['a', RLE, [UINT, HALF, FLOAT], -1],
].flatMap(([suffix, scheme, types, csc]) => types.map((type) => ({ suffix, scheme, type, csc, anyCase: true })));

let dwaLinear = null;                       // DWA's perceptual curve -> linear, indexed by half
function dwaToLinear() {
  if (dwaLinear) return dwaLinear;
  const base = 2.7182818 ** 2.2;
  dwaLinear = halfToFloat().map((v) => {
    if (!Number.isFinite(v)) return 0;
    const abs = Math.abs(v);
    return Math.sign(v) * (abs <= 1 ? abs ** 2.2 : base ** (abs - 1));
  });
  return dwaLinear;
}

const cos16 = (n) => 0.5 * Math.cos((n * 3.14159) / 16);
const [cA, cB, cC, cD, cE, cF, cG] = [4, 1, 2, 3, 5, 6, 7].map(cos16);
function inverseDct1d(d, o, s) {
  const d0 = d[o];
  const d1 = d[o + s];
  const d2 = d[o + 2 * s];
  const d3 = d[o + 3 * s];
  const d4 = d[o + 4 * s];
  const d5 = d[o + 5 * s];
  const d6 = d[o + 6 * s];
  const d7 = d[o + 7 * s];
  const b0 = cB * d1 + cD * d3 + cE * d5 + cG * d7;
  const b1 = cD * d1 - cG * d3 - cB * d5 - cE * d7;
  const b2 = cE * d1 - cB * d3 + cG * d5 + cD * d7;
  const b3 = cG * d1 - cE * d3 + cD * d5 - cB * d7;
  const t0 = cA * (d0 + d4);
  const t3 = cA * (d0 - d4);
  const t1 = cC * d2 + cF * d6;
  const t2 = cF * d2 - cC * d6;
  const g0 = t0 + t1;
  const g1 = t3 + t2;
  const g2 = t3 - t2;
  const g3 = t0 - t1;
  d[o] = g0 + b0;
  d[o + s] = g1 + b1;
  d[o + 2 * s] = g2 + b2;
  d[o + 3 * s] = g3 + b3;
  d[o + 4 * s] = g3 - b3;
  d[o + 5 * s] = g2 - b2;
  d[o + 6 * s] = g1 - b1;
  d[o + 7 * s] = g0 - b0;
}

/**
 * Decode one DWA chunk. Values go straight to the planes: `planes[i]` (Float32Array or null) belongs to channel i,
 * `origin` is the index of the chunk's first pixel and `stride` the width of a plane.
 */
function unDwa(src, channels, width, lines, planes, origin, stride) {
  const header = Array.from({ length: 11 }, (_, i) => Number(src.readBigInt64LE(i * 8)));
  const [version, , unknownSize, acSize, dcSize, rleSize, rleRunSize, rleSizePlain, acCount, dcCount, acMethod] = header;
  let at = 88;
  let rules = DWA_LEGACY_RULES;
  if (version >= 2) {
    const end = at + src.readUInt16LE(at);
    at += 2;
    rules = [];
    while (at < end) {
      const z = src.indexOf(0, at);
      const v = src[z + 1];
      rules.push({ suffix: src.toString('utf8', at, z), scheme: (v >> 2) & 3, csc: (v >> 4) - 1, anyCase: !!(v & 1), type: src[z + 2] });
      at = z + 3;
    }
    at = end;
  }

  // how every channel is stored, and which R, G, B were converted to Y'CbCr together
  const sets = new Map();
  const schemes = channels.map((c, index) => {
    const dot = c.name.lastIndexOf('.');
    const suffix = c.name.slice(dot + 1);
    const prefix = c.name.slice(0, dot + 1);
    let scheme = 0;
    for (const rule of rules) {
      if (rule.type !== c.type) continue;
      if (rule.suffix !== suffix && !(rule.anyCase && rule.suffix.toLowerCase() === suffix.toLowerCase())) continue;
      scheme = rule.scheme;
      if (rule.csc >= 0) {
        if (!sets.has(prefix)) sets.set(prefix, []);
        sets.get(prefix)[rule.csc] = index;
      }
    }
    return scheme;
  });

  const block = (length) => { at += length; return src.subarray(at - length, at); };
  const words = (bytes, count) => new Uint16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + count * 2));
  const unknown = unknownSize ? zlib.inflateSync(block(unknownSize)) : null;
  let ac = null;
  if (acSize && acMethod === 0) {
    ac = new Uint16Array(acCount);
    unHuffman(src, at, acSize, ac, acCount);
    at += acSize;
  } else if (acSize) ac = words(zlib.inflateSync(block(acSize)), acCount);
  const dc = dcSize ? words(unpredict(zlib.inflateSync(block(dcSize))), dcCount) : null;
  const rle = rleSize ? unRle(zlib.inflateSync(block(rleSize)).subarray(0, rleRunSize), rleSizePlain) : null;

  const half = halfToFloat();
  const curve = dwaToLinear();
  const blocksX = Math.ceil(width / 8);
  const blocksY = Math.ceil(lines / 8);
  const blocks = blocksX * blocksY;
  let acAt = 0;
  let dcAt = 0;

  const decodeDct = (group) => {
    const wanted = group.map((i) => planes[i]);
    const any = wanted.some(Boolean);
    const data = group.map(() => new Float32Array(64));
    for (let by = 0; by < blocksY; by++) {
      const rows = Math.min(8, lines - by * 8);
      for (let bx = 0; bx < blocksX; bx++) {
        for (let c = 0; c < group.length; c++) {
          const d = data[c];
          d.fill(0);
          d[0] = half[dc[dcAt + c * blocks + by * blocksX + bx]];
          let flat = true;
          for (let n = 1; n < 64;) {
            const v = ac[acAt++];
            if (v === 0xff00) break;        // only zeros from here
            if (v >> 8 === 0xff) n += v & 255;
            else { d[UNZIGZAG[n++]] = half[v]; flat = false; }
          }
          if (!any) continue;
          if (flat) d.fill(d[0] * cA * cA);
          else {
            for (let i = 0; i < 64; i += 8) inverseDct1d(d, i, 1);
            for (let i = 0; i < 8; i++) inverseDct1d(d, i, 8);
          }
        }
        if (!any) continue;
        if (group.length === 3) {           // Y, Cb, Cr -> R, G, B
          const [d0, d1, d2] = data;
          for (let i = 0; i < 64; i++) {
            const y = d0[i];
            const cb = d1[i];
            const cr = d2[i];
            d0[i] = y + 1.5747 * cr;
            d1[i] = y - 0.1873 * cb - 0.4682 * cr;
            d2[i] = y + 1.8556 * cb;
          }
        }
        const cols = Math.min(8, width - bx * 8);
        for (let c = 0; c < group.length; c++) {
          const plane = wanted[c];
          if (!plane) continue;
          const d = data[c];
          const table = channels[group[c]].linear ? half : curve;
          for (let y = 0; y < rows; y++) {
            let o = origin + (by * 8 + y) * stride + bx * 8;
            for (let x = 0; x < cols; x++) plane[o++] = table[floatToHalf(d[y * 8 + x])];
          }
        }
      }
    }
    dcAt += blocks * group.length;
  };

  const decoded = new Set();
  for (const set of sets.values()) {
    if (set[0] === undefined || set[1] === undefined || set[2] === undefined) continue;
    decodeDct([set[0], set[1], set[2]]);
    set.forEach((i) => decoded.add(i));
  }
  let rleAt = 0;
  let unknownAt = 0;
  channels.forEach((c, i) => {
    if (decoded.has(i)) return;
    const plane = planes[i];
    if (schemes[i] === DCT) { decodeDct([i]); return; }
    const size = BYTES[c.type];
    const count = width * lines;
    let bytes = null;
    if (schemes[i] === RLE) {               // all first bytes, then all second bytes, ...
      if (plane) {
        bytes = Buffer.allocUnsafe(count * size);
        for (let b = 0; b < size; b++) for (let k = 0, o = rleAt + b * count; k < count; k++) bytes[k * size + b] = rle[o++];
      }
      rleAt += count * size;
    } else {
      if (plane) bytes = unknown.subarray(unknownAt, unknownAt + count * size);
      unknownAt += count * size;
    }
    if (plane) for (let y = 0; y < lines; y++) copyRow(bytes, y * width * size, c.type, width, plane, origin + y * stride);
  });
}

// ------------------------------------------------------------------ pixels

/** Convert one row of values to floats. */
function copyRow(src, at, type, width, plane, to) {
  if (type === HALF) {
    const table = halfToFloat();
    for (let x = 0; x < width; x++, at += 2) plane[to + x] = table[src[at] | (src[at + 1] << 8)];
  } else if (type === FLOAT) {
    for (let x = 0; x < width; x++, at += 4) plane[to + x] = src.readFloatLE(at);
  } else {
    for (let x = 0; x < width; x++, at += 4) plane[to + x] = src.readUInt32LE(at);
  }
}

function decodeChunk(src, part, width, lines, planes, origin, stride) {
  const { channels, compression } = part;
  const size = channels.reduce((n, c) => n + BYTES[c.type], 0) * width * lines;
  let raw;
  if (compression === 'NONE' || src.length >= size) raw = src;   // data that would not shrink is stored as it is
  else if (compression === 'RLE') raw = unpredict(unRle(src, size));
  else if (compression === 'ZIP' || compression === 'ZIPS') raw = unpredict(zlib.inflateSync(src));
  else if (compression === 'PIZ') raw = unPiz(src, channels, width, lines, size);
  else if (compression === 'PXR24') raw = unPxr24(src, channels, width, lines, size);
  else if (compression === 'B44' || compression === 'B44A') raw = unB44(src, channels, width, lines, size);
  else { unDwa(src, channels, width, lines, planes, origin, stride); return; }
  if (raw.length < size) throw new ExrError('Damaged EXR data');

  const rowBytes = size / lines;
  let before = 0;
  channels.forEach((c, i) => {
    if (planes[i]) for (let y = 0; y < lines; y++) copyRow(raw, y * rowBytes + before, c.type, width, planes[i], origin + y * stride);
    before += width * BYTES[c.type];
  });
}

const fullSizeTiles = ({ dataWindow: dw, tiles }) => Math.ceil(dw.width / tiles.width) * Math.ceil(dw.height / tiles.height);

/** Read one layer: { width, height, planes: [Float32Array, ...] } covering the part's data window. */
function readLayer(fd, header, layer) {
  const part = header.parts[layer.part];
  const { dataWindow: dw, compression } = part;
  const chunkLines = LINES_PER_CHUNK[compression];
  if (!chunkLines) throw new ExrError(`Previews can't read EXR files with ${compression} compression`);
  if (part.channels.some((c) => c.xs !== 1 || c.ys !== 1)) throw new ExrError("Previews can't read EXR files with subsampled channels");

  // the parts' offset tables follow the header; this part's data ends where the next chunk of another part begins
  const counts = header.parts.map((p) => p.chunkCount ||
    (p.tiled ? fullSizeTiles(p) : Math.ceil(p.dataWindow.height / (LINES_PER_CHUNK[p.compression] || 1))));
  const total = counts.reduce((a, b) => a + b, 0);
  const tableBytes = readAt(fd, header.tableOffset, total * 8);
  const table = Array.from({ length: total }, (_, i) => Number(tableBytes.readBigUInt64LE(i * 8)));
  if (table.some((o) => o <= 0 || o >= header.size)) throw new ExrError('The EXR file is incomplete', { incomplete: true });
  const before = counts.slice(0, layer.part).reduce((a, b) => a + b, 0);
  const mine = table.slice(before, before + (part.tiled ? fullSizeTiles(part) : counts[layer.part]));   // smaller mip levels follow
  const from = mine.reduce((a, b) => Math.min(a, b), Infinity);
  const last = mine.reduce((a, b) => Math.max(a, b), 0);
  const end = table.reduce((a, b) => (b > last && b < a ? b : a), header.size);
  const data = readAt(fd, from, end - from);

  const planes = new Array(part.channels.length).fill(null);
  for (const c of layer.channels) planes[c] = planes[c] || new Float32Array(dw.width * dw.height);
  for (const offset of mine) {
    let p = offset - from + (header.multipart ? 4 : 0);
    let x = 0;
    let y;
    let width = dw.width;
    let lines = chunkLines;
    if (part.tiled) {
      x = data.readInt32LE(p) * part.tiles.width;
      y = data.readInt32LE(p + 4) * part.tiles.height;
      width = Math.min(part.tiles.width, dw.width - x);
      lines = part.tiles.height;
      p += 16;
    } else {
      y = data.readInt32LE(p) - dw.y0;
      p += 4;
    }
    const size = data.readInt32LE(p);
    lines = Math.min(lines, dw.height - y);
    if (y < 0 || lines <= 0 || width <= 0 || size < 0 || p + 4 + size > data.length) {
      throw new ExrError('The EXR file is incomplete', { incomplete: true });
    }
    decodeChunk(data.subarray(p + 4, p + 4 + size), part, width, lines, planes, y * dw.width + x, dw.width);
  }
  return { width: dw.width, height: dw.height, planes: layer.channels.map((c) => planes[c]) };
}

/** Open a file, call `use(fd, header)` and close it again. */
function withExr(file, use) {
  const fd = fs.openSync(file, 'r');
  try {
    return use(fd, readHeader(fd));
  } finally {
    fs.closeSync(fd);
  }
}

module.exports = { withExr, readLayer, listLayers, pickLayer, ExrError };
