/**
 * Turns a decoded EXR layer into 8-bit pixels for the screen.
 *
 * Colour layers are converted from the colour space the file says it uses (scene-linear Rec.709 when it doesn't) and
 * shown either as a plain sRGB picture or through the ACES 2.0 SDR view. Depth, normals, vectors and Cryptomatte get
 * a readable picture of their values instead.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// ------------------------------------------------------------------ colour spaces

const PRIMARIES = {                          // xy of red, green, blue, white
  rec709: [0.64, 0.33, 0.3, 0.6, 0.15, 0.06, 0.3127, 0.329],
  rec2020: [0.708, 0.292, 0.17, 0.797, 0.131, 0.046, 0.3127, 0.329],
  p3d65: [0.68, 0.32, 0.265, 0.69, 0.15, 0.06, 0.3127, 0.329],
  ap0: [0.7347, 0.2653, 0, 1, 0.0001, -0.077, 0.32168, 0.33767],
  ap1: [0.713, 0.293, 0.165, 0.83, 0.128, 0.044, 0.32168, 0.33767],
};
const PRIMARIES_LABEL = { rec709: 'Rec.709', rec2020: 'Rec.2020', p3d65: 'P3-D65', ap0: 'ACES2065-1', ap1: 'ACEScg' };

const CCT_CUT = 0.155251141552511;
const CCT_A = 10.5402377416545;
const CCT_B = 0.0729055341958355;
const cctToLinear = (v) => (v <= CCT_CUT ? (v - CCT_B) / CCT_A : 2 ** (v * 17.52 - 9.72));
const linearToCct = (v) => (v <= 0.0078125 ? CCT_A * v + CCT_B : (Math.log2(v) + 9.72) / 17.52);
const srgbToLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const gamma = (g) => (v) => Math.sign(v) * Math.abs(v) ** g;
const CURVES = { lin: null, acescct: cctToLinear, srgb: srgbToLinear, g18: gamma(1.8), g22: gamma(2.2), g24: gamma(2.4) };
const CURVE_LABEL = { srgb: 'sRGB', g18: 'Gamma 1.8', g22: 'Gamma 2.2', g24: 'Gamma 2.4' };

function makeSpace(curve, primaries, how) {
  let label = primaries === 'ap1' && curve === 'acescct' ? 'ACEScct' : PRIMARIES_LABEL[primaries] || 'custom primaries';
  if (curve === 'lin' && !['ap0', 'ap1'].includes(primaries)) label = `Linear ${label}`;
  else if (CURVE_LABEL[curve]) label = `${CURVE_LABEL[curve]} ${label}`;
  return { curve, primaries, label, how };
}

/** A colour space from a name: an OpenEXR colorInteropID ("lin_ap1_scene") or an OCIO name ("ACES - ACEScct"). */
function spaceFromName(name, how) {
  const n = String(name || '').toLowerCase().replace(/^\w+:/, '');
  if (!n) return null;
  if (/^(data|raw|utility - raw)$/.test(n)) return { data: true, label: 'Data', how };
  const id = n.match(/^(lin|acescct|srgb|g18|g22|g24)_(rec709|rec2020|p3d65|ap0|ap1)_(scene|display)$/);
  if (id) return makeSpace(id[1], id[2], how);
  if (/acescct|compositing_log|color_timing/.test(n)) return makeSpace('acescct', 'ap1', how);
  if (/aces2065|ap0/.test(n)) return makeSpace('lin', 'ap0', how);
  if (/acescg|scene_linear|rendering|compositing_linear/.test(n)) return makeSpace('lin', 'ap1', how);
  if (/lin.*(rec\.?\s?2020)/.test(n)) return makeSpace('lin', 'rec2020', how);
  if (/lin.*p3/.test(n)) return makeSpace('lin', 'p3d65', how);
  if (/lin/.test(n)) return makeSpace('lin', 'rec709', how);
  if (/srgb/.test(n)) return makeSpace('srgb', 'rec709', how);
  return null;
}

const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.002);

/** The primaries named by a file's chromaticities attribute, or the numbers themselves. */
function primariesOf(chromaticities) {
  if (!chromaticities) return null;
  const known = Object.keys(PRIMARIES).find((k) => near(chromaticities, PRIMARIES[k]));
  return known || chromaticities;
}

/**
 * ACEScct stores black as 0.073 and tops out at 1.47, so a picture with (almost) nothing below that is log rather
 * than linear: in a linear picture that would mean no shadows at all.
 */
function looksLikeCct(planes) {
  let count = 0;
  let low = 0;
  for (const plane of planes) {
    const step = Math.max(1, Math.floor(plane.length / 20011));
    for (let i = 0; i < plane.length; i += step) {
      const v = plane[i];
      if (v === 0) continue;                 // overscan and empty areas
      count++;
      if (v > 1.5) return false;
      if (v < 0.07) low++;
    }
  }
  return count > 500 && low / count < 0.005;
}

/**
 * The colour space of a part. In order: what the file says, what the application that rendered it says (`hint`), the
 * setting for files that say nothing (`untagged`), a look at the picture, scene-linear.
 */
function findSpace(part, planes, { hint = '', untagged = 'auto' } = {}) {
  const tagged = spaceFromName(part.colorInteropID, 'tag');
  if (tagged) return tagged;
  const hinted = spaceFromName(hint, 'application');
  if (hinted && !hinted.data) return hinted;
  const primaries = primariesOf(part.chromaticities);
  const chosen = untagged !== 'auto' && spaceFromName(untagged, 'setting');
  if (chosen) return chosen;
  if (planes && (!primaries || primaries === 'ap1') && looksLikeCct(planes)) return makeSpace('acescct', 'ap1', 'guess');
  return makeSpace('lin', primaries || 'rec709', primaries ? 'tag' : 'default');
}

// ---- matrices between primaries

const multiply = (a, b) => [0, 3, 6].flatMap((r) => [0, 1, 2].map((c) => a[r] * b[c] + a[r + 1] * b[c + 3] + a[r + 2] * b[c + 6]));
function invert(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d]
    .map((v) => v / det);
}
const apply = (m, v) => [0, 3, 6].map((r) => m[r] * v[0] + m[r + 1] * v[1] + m[r + 2] * v[2]);
const whiteXyz = ([, , , , , , x, y]) => [x / y, 1, (1 - x - y) / y];
function toXyz(p) {
  const m = [p[0], p[2], p[4], p[1], p[3], p[5], 1 - p[0] - p[1], 1 - p[2] - p[3], 1 - p[4] - p[5]];
  const s = apply(invert(m), whiteXyz(p));
  return m.map((v, i) => v * s[i % 3]);
}
const BRADFORD = [0.8951, 0.2664, -0.1614, -0.7502, 1.7135, 0.0367, 0.0389, -0.0685, 1.0296];

function primariesMatrix(from, to) {
  const a = Array.isArray(from) ? from : PRIMARIES[from];
  const b = PRIMARIES[to];
  if (near(a, b)) return null;
  const wa = apply(BRADFORD, whiteXyz(a));
  const wb = apply(BRADFORD, whiteXyz(b));
  const adapt = multiply(invert(BRADFORD), multiply([wb[0] / wa[0], 0, 0, 0, wb[1] / wa[1], 0, 0, 0, wb[2] / wa[2]], BRADFORD));
  return multiply(invert(toXyz(b)), multiply(adapt, toXyz(a)));
}

// ---- tables indexed by the top 19 bits of a float (sign, exponent, 10 bits of fraction)

const bitsF = new Float32Array(1);
const bitsU = new Uint32Array(bitsF.buffer);
const tables = new Map();
function table(name, Type, fn) {
  if (!tables.has(name)) {
    const out = new Type(1 << 19);
    for (let i = 0; i < out.length; i++) {
      bitsU[0] = ((i << 13) | 0x1000) >>> 0;
      out[i] = Number.isFinite(bitsF[0]) ? fn(bitsF[0]) : fn(bitsF[0] > 0 ? 65504 : 0);
    }
    tables.set(name, out);
  }
  return tables.get(name);
}
const clamp01 = (v) => (v > 0 ? (v < 1 ? v : 1) : 0);

// ---- the ACES 2.0 view (baked by scripts/aces/bake_lut.py)

let view = null;
function acesView() {
  if (view) return view;
  const raw = zlib.inflateSync(fs.readFileSync(path.join(__dirname, 'aces2-sdr-srgb.lut')));
  const data = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  view = { data, size: Math.round(Math.cbrt(data.length / 3)) };
  return view;
}

function colourPixels(planes, count, space, aces, out) {
  const [pr, pg, pb] = planes;
  const curve = CURVES[space.curve];
  const decode = curve && table(`decode ${space.curve}`, Float32Array, (v) => curve(v));
  const m = primariesMatrix(space.primaries, aces ? 'ap1' : 'rec709');
  const f = new Float32Array(3);
  const u = new Uint32Array(f.buffer);

  const lut = aces ? acesView() : null;
  const n = lut ? lut.size : 0;
  const position = lut && table('aces position', Float32Array, (v) => clamp01((linearToCct(v) - CCT_B) / (1 - CCT_B)) * (n - 1));
  const encode = lut ? null : table('srgb', Uint8Array, (v) => Math.round(linearToSrgb(clamp01(v)) * 255));

  for (let i = 0, o = 0; i < count; i++) {
    f[0] = pr[i];
    f[1] = pg[i];
    f[2] = pb[i];
    if (decode) { f[0] = decode[u[0] >>> 13]; f[1] = decode[u[1] >>> 13]; f[2] = decode[u[2] >>> 13]; }
    if (m) {
      const r = f[0];
      const g = f[1];
      const b = f[2];
      f[0] = m[0] * r + m[1] * g + m[2] * b;
      f[1] = m[3] * r + m[4] * g + m[5] * b;
      f[2] = m[6] * r + m[7] * g + m[8] * b;
    }
    if (!lut) {
      out[o++] = encode[u[0] >>> 13];
      out[o++] = encode[u[1] >>> 13];
      out[o++] = encode[u[2] >>> 13];
      continue;
    }
    // tetrahedral interpolation
    const x = position[u[0] >>> 13];
    const y = position[u[1] >>> 13];
    const z = position[u[2] >>> 13];
    const ix = x >= n - 1 ? n - 2 : x | 0;
    const iy = y >= n - 1 ? n - 2 : y | 0;
    const iz = z >= n - 1 ? n - 2 : z | 0;
    const fx = x - ix;
    const fy = y - iy;
    const fz = z - iz;
    const p0 = 3 * (ix + n * (iy + n * iz));
    const dx = 3;
    const dy = 3 * n;
    const dz = 3 * n * n;
    let a;
    let b;
    let w1;
    let w2;
    let w3;
    if (fx >= fy) {
      if (fy >= fz) { a = dx; b = dx + dy; w1 = fx; w2 = fy; w3 = fz; }
      else if (fx >= fz) { a = dx; b = dx + dz; w1 = fx; w2 = fz; w3 = fy; }
      else { a = dz; b = dz + dx; w1 = fz; w2 = fx; w3 = fy; }
    } else if (fz >= fy) { a = dz; b = dz + dy; w1 = fz; w2 = fy; w3 = fx; }
    else if (fz >= fx) { a = dy; b = dy + dz; w1 = fy; w2 = fz; w3 = fx; }
    else { a = dy; b = dy + dx; w1 = fy; w2 = fx; w3 = fz; }
    const k0 = 1 - w1;
    const k1 = w1 - w2;
    const k2 = w2 - w3;
    const p3 = p0 + dx + dy + dz;
    const d = lut.data;
    for (let c = 0; c < 3; c++) {
      out[o++] = (k0 * d[p0 + c] + k1 * d[p0 + a + c] + k2 * d[p0 + b + c] + w3 * d[p3 + c]) / 257 + 0.5;
    }
  }
}

// ------------------------------------------------------------------ other passes

/** Values at the given fractions of the sorted finite values, from a sample of the picture. */
function quantiles(planes, fractions, map = (v) => v) {
  const values = [];
  for (const plane of planes) {
    const step = Math.max(1, Math.floor(plane.length / 30011));
    for (let i = 0; i < plane.length; i += step) {
      const v = plane[i];
      if (Number.isFinite(v) && Math.abs(v) < 1e9) values.push(map(v));   // Blender's empty depth is 1e10
    }
  }
  values.sort((a, b) => a - b);
  return fractions.map((q) => (values.length ? values[Math.round(q * (values.length - 1))] : 0));
}

function passPixels(kind, planes, count, out) {
  const [a, b, c] = planes;
  const grey = (fn) => { for (let i = 0, o = 0; i < count; i++) { const v = fn(a[i]); out[o++] = v; out[o++] = v; out[o++] = v; } };
  if (kind === 'depth') {                    // near is bright
    const [low, high] = quantiles([a], [0.01, 0.99]);
    const range = high - low || 1;
    grey((v) => (Number.isFinite(v) && Math.abs(v) < 1e9 ? (1 - clamp01((v - low) / range)) * 255 : 0));
  } else if (kind === 'normal') {
    for (let i = 0, o = 0; i < count; i++) for (const p of planes) out[o++] = clamp01(p[i] * 0.5 + 0.5) * 255;
  } else if (kind === 'vector') {            // grey is zero
    const [most] = quantiles(planes, [0.99], Math.abs);
    const scale = 0.5 / (most || 1);
    for (let i = 0, o = 0; i < count; i++) {
      out[o++] = clamp01(a[i] * scale + 0.5) * 255;
      out[o++] = clamp01(b[i] * scale + 0.5) * 255;
      out[o++] = c ? clamp01(c[i] * scale + 0.5) * 255 : 128;
    }
  } else if (kind === 'crypto') {            // a colour per object, dimmed by how much of the pixel it covers
    const f = new Float32Array(1);
    const u = new Uint32Array(f.buffer);
    for (let i = 0, o = 0; i < count; i++) {
      f[0] = a[i];
      const h = Math.imul(u[0] ^ (u[0] >>> 15), 0x9e3779b1) >>> 0;
      const cover = u[0] ? clamp01(b[i]) : 0;
      out[o++] = (60 + (h & 255) * 0.7) * cover;
      out[o++] = (60 + ((h >>> 8) & 255) * 0.7) * cover;
      out[o++] = (60 + ((h >>> 16) & 255) * 0.7) * cover;
    }
  } else if (planes.length >= 3) {           // numbers stored as red, green, blue
    for (let i = 0, o = 0; i < count; i++) for (let p = 0; p < 3; p++) out[o++] = clamp01(planes[p][i]) * 255;
  } else grey((v) => clamp01(v) * 255);
}

// ------------------------------------------------------------------ picture

/**
 * Place the data window in the display window, shrunk by a whole factor. Colour is averaged; other passes keep single
 * values, because an average of two ids or normals means nothing.
 */
function fitPlanes(layerData, part, average, maxSize) {
  const { dataWindow: dw, displayWindow: full } = part;
  const factor = maxSize ? Math.max(1, Math.ceil(Math.max(full.width, full.height) / maxSize)) : 1;
  const width = Math.max(1, Math.floor(full.width / factor));
  const height = Math.max(1, Math.floor(full.height / factor));
  const offX = full.x0 - dw.x0;
  const offY = full.y0 - dw.y0;
  if (factor === 1 && !offX && !offY && width === dw.width && height === dw.height) return { width, height, planes: layerData.planes };

  const planes = layerData.planes.map((src) => {
    const out = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        let n = 0;
        const span = average ? factor : 1;
        for (let yy = 0; yy < span; yy++) {
          const sy = y * factor + yy + offY;
          if (sy < 0 || sy >= dw.height) continue;
          for (let xx = 0; xx < span; xx++) {
            const sx = x * factor + xx + offX;
            if (sx < 0 || sx >= dw.width) continue;
            sum += src[sy * dw.width + sx];
            n++;
          }
        }
        out[y * width + x] = n ? sum / n : 0;
      }
    }
    return out;
  });
  return { width, height, planes };
}

/** Nothing in this layer: a black picture, or no values besides zero and Blender's "nothing there" depth (1e10) */
function isEmpty(colour, pixels, planes) {
  if (colour) {
    for (let i = 0; i < pixels.length; i++) if (pixels[i] > 2) return false;
    return true;
  }
  for (const plane of planes) {
    for (let i = 0; i < plane.length; i++) {
      const v = Math.abs(plane[i]);
      if (v > 5e-4 && v < 1e9) return false;
    }
  }
  return true;
}

/** @returns {{ data: Uint8Array, width, height, fullWidth, fullHeight, space: object|null, empty: boolean }} RGB pixels */
function layerToImage(layerData, part, layer, { aces = false, maxSize = 0, hint = '', untagged = 'auto' } = {}) {
  let space = layer.kind === 'colour' ? findSpace(part, layerData.planes, { hint, untagged }) : null;
  if (space?.data) space = null;
  const { width, height, planes } = fitPlanes(layerData, part, !!space || layer.kind === 'grey', maxSize);
  const data = new Uint8Array(width * height * 3);
  if (space) colourPixels(planes, width * height, space, aces, data);
  else passPixels(layer.kind, planes, width * height, data);
  return {
    data, width, height, fullWidth: part.displayWindow.width, fullHeight: part.displayWindow.height, space,
    empty: isEmpty(!!space, data, planes),
  };
}

module.exports = { layerToImage, findSpace, spaceFromName, primariesMatrix };
