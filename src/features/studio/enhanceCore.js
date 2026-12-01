// Pure pixel tools for the photo enhancer. Work on {data: Uint8ClampedArray(RGBA), width, height} (ImageData-like). No DOM needed.
const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

// Stretch each channel so the darkest/brightest 0.5% become black/white. `mix` 0..1 blends with the original.
export function autoLevels(img, mix = 0.8, clipPct = 0.005) {
  const { data, width, height } = img; const n = width * height; const out = [];
  const step = Math.max(1, Math.floor(n / 60000)); // sample for speed
  for (let c = 0; c < 3; c++) {
    const hist = new Uint32Array(256); let total = 0;
    for (let i = 0; i < n; i += step) { hist[data[i * 4 + c]]++; total++; }
    let lo = 0, hi = 255, acc = 0;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > total * clipPct) { lo = v; break; } }
    acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > total * clipPct) { hi = v; break; } }
    if (hi - lo < 40) { lo = 0; hi = 255; } // nearly flat channel: do not blow it up
    out.push([lo, hi]);
  }
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
    const [lo, hi] = out[c]; const o = data[i * 4 + c]; const s = ((o - lo) * 255) / (hi - lo);
    data[i * 4 + c] = clamp(o * (1 - mix) + s * mix);
  }
  return img;
}

// Edge-preserving smoothing: each pixel is averaged only with 3x3 neighbours that are similar in colour.
export function denoise(img, strength = 0.5) {
  const { data, width: w, height: h } = img; if (strength <= 0) return img;
  const src = new Uint8ClampedArray(data); const thr = 10 + strength * 40; const thr2 = thr * thr * 3;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = (y * w + x) * 4; let r = 0, g = 0, b = 0, k = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const q = p + (dy * w + dx) * 4; const dr = src[q] - src[p], dg = src[q + 1] - src[p + 1], db = src[q + 2] - src[p + 2];
      if (dr * dr + dg * dg + db * db <= thr2) { r += src[q]; g += src[q + 1]; b += src[q + 2]; k++; }
    }
    data[p] = src[p] + (r / k - src[p]) * strength; data[p + 1] = src[p + 1] + (g / k - src[p + 1]) * strength; data[p + 2] = src[p + 2] + (b / k - src[p + 2]) * strength;
  }
  return img;
}

// Unsharp mask with a separable box blur (radius px). amount 0..2.
export function sharpen(img, amount = 0.8, radius = 1) {
  const { data, width: w, height: h } = img; if (amount <= 0) return img;
  const n = w * h; const tmp = new Float32Array(n * 3), blur = new Float32Array(n * 3); const r = Math.max(1, Math.round(radius)); const d = 2 * r + 1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let s = 0; for (let k = -r; k <= r; k++) { const xx = Math.min(w - 1, Math.max(0, x + k)); s += data[(y * w + xx) * 4 + c]; } tmp[(y * w + x) * 3 + c] = s / d;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) {
    let s = 0; for (let k = -r; k <= r; k++) { const yy = Math.min(h - 1, Math.max(0, y + k)); s += tmp[(yy * w + x) * 3 + c]; } blur[(y * w + x) * 3 + c] = s / d;
  }
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const o = data[i * 4 + c]; data[i * 4 + c] = clamp(o + (o - blur[i * 3 + c]) * amount); }
  return img;
}

export const DEFAULT_ADJUST = { brightness: 0, contrast: 0, saturation: 0, vibrance: 0, warmth: 0, shadows: 0, highlights: 0 }; // all -100..100
export const isDefaultAdjust = (a) => Object.keys(DEFAULT_ADJUST).every((k) => !a[k]);

// Per-pixel tone/colour adjustments.
export function adjust(img, a) {
  if (isDefaultAdjust(a)) return img;
  const { data } = img; const n = data.length / 4;
  const br = (a.brightness || 0) * 1.6, ct = 1 + (a.contrast || 0) / 100, sat = 1 + (a.saturation || 0) / 100, vib = (a.vibrance || 0) / 100, warm = (a.warmth || 0) / 100;
  const sh = (a.shadows || 0) / 100, hi = (a.highlights || 0) / 100;
  for (let i = 0; i < n; i++) {
    const p = i * 4; let r = data[p], g = data[p + 1], b = data[p + 2];
    let l = 0.299 * r + 0.587 * g + 0.114 * b; const ln = l / 255;
    if (sh) { const w = (1 - ln) * (1 - ln); const add = sh * 70 * w; r += add; g += add; b += add; }          // lift / crush shadows
    if (hi) { const w = ln * ln; const add = hi * 70 * w; r += add; g += add; b += add; }                         // highlights
    r += br; g += br; b += br;
    r = (r - 128) * ct + 128; g = (g - 128) * ct + 128; b = (b - 128) * ct + 128;
    l = 0.299 * r + 0.587 * g + 0.114 * b;
    let s = sat; if (vib) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); const cur = mx === 0 ? 0 : (mx - mn) / mx; s *= 1 + vib * (1 - cur); }
    r = l + (r - l) * s; g = l + (g - l) * s; b = l + (b - l) * s;
    if (warm) { r += warm * 24; b -= warm * 24; g += warm * 4; }
    data[p] = clamp(r); data[p + 1] = clamp(g); data[p + 2] = clamp(b);
  }
  return img;
}

// One-tap "Auto Enhance" recipe (no AI): levels + gentle denoise + clarity + a little colour.
export const AUTO_RECIPE = { levels: 0.8, denoise: 0.35, sharpen: 0.7, adjust: { vibrance: 18, contrast: 6, shadows: 12 } };
export function autoEnhance(img, recipe = AUTO_RECIPE) {
  autoLevels(img, recipe.levels); denoise(img, recipe.denoise); sharpen(img, recipe.sharpen, 1); adjust(img, { ...DEFAULT_ADJUST, ...recipe.adjust }); return img;
}
