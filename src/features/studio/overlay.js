// Shared by the photo studio and the video studio: draggable text / badge layers, premium poster templates, and the product-ad generators.
// Layer: {id, kind:'text'|'badge', text, x, y (centre, 0..1), size (font px as a fraction of canvas WIDTH), color, bg, font, bold, italic, rotate, shape, strike, glow, start?, end?}
// Colours may be tokens: "$accent", "$ink", "$onAccent", "$bg" resolved with the active theme.
let n = 0; export const lid = () => `L${Date.now().toString(36)}${(n++).toString(36)}`;

export const FONTS = [
  { id: "sans", name: "Sans", css: "Arial, Helvetica, sans-serif" },
  { id: "serif", name: "Serif", css: "Georgia, 'Times New Roman', serif" },
  { id: "impact", name: "Impact", css: "Impact, 'Arial Black', 'Arial Narrow Bold', sans-serif" },
  { id: "script", name: "Script", css: "'Brush Script MT', 'Segoe Script', cursive" },
  { id: "mono", name: "Mono", css: "'Courier New', monospace" },
];
export const ACCENTS = [["gold", "#d4a94f"], ["red", "#e11d48"], ["orange", "#ea580c"], ["green", "#16a34a"], ["blue", "#2563eb"], ["pink", "#db2777"], ["violet", "#7c3aed"]];
export const SHAPES = [["burst", "Burst"], ["circle", "Circle"], ["pill", "Pill"], ["ribbon", "Ribbon"]];
export const SWATCHES = ["#ffffff", "#111111", "#fde047", "#ef4444", "#22c55e", "#3b82f6", "#ec4899", "$accent"];
export const BG_SWATCHES = [null, "#000000", "#ffffff", "#fde047", "#ef4444", "#16a34a", "$accent"];

export const shade = (hex, amt) => { // amt -1..1
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex || ""); if (!m) return hex;
  const c = [1, 2, 3].map((i) => { const v = parseInt(m[i], 16); return Math.round(Math.min(255, Math.max(0, amt < 0 ? v * (1 + amt) : v + (255 - v) * amt))); });
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};
export const makeTheme = (accent = "#d4a94f") => ({ accent, ink: "#ffffff", onAccent: "#111111", bg: "#111111" });
const tok = (c, th) => (c === "$accent" ? th.accent : c === "$ink" ? th.ink : c === "$onAccent" ? th.onAccent : c === "$bg" ? th.bg : c);

export function rr(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
const burstPath = (g, r, spikes = 16, inner = 0.82) => { g.beginPath(); for (let i = 0; i < spikes * 2; i++) { const a = (Math.PI * i) / spikes; const rad = i % 2 ? r * inner : r; g[i ? "lineTo" : "moveTo"](Math.cos(a) * rad, Math.sin(a) * rad); } g.closePath(); };

// Draw one layer. Returns its hit box {cx, cy, hw, hh, rot} in canvas pixels (rot in radians) for drag / select.
export function drawLayer(g, w, h, L, th) {
  const fs = Math.max(4, L.size * w); const font = FONTS.find((f) => f.id === L.font)?.css || FONTS[0].css;
  g.save(); g.translate(L.x * w, L.y * h); const rot = ((L.rotate || 0) * Math.PI) / 180; g.rotate(rot);
  g.font = `${L.italic ? "italic " : ""}${L.bold ? 800 : 500} ${fs}px ${font}`; g.textAlign = "center"; g.textBaseline = "middle";
  const lines = String(L.text ?? "").split("\n"); const lh = fs * 1.14; const tw = Math.max(fs * 0.5, ...lines.map((t) => g.measureText(t).width)); const thh = lines.length * lh;
  let hw = tw / 2, hh = thh / 2; const bg = tok(L.bg, th), color = tok(L.color || "#ffffff", th);
  if (L.kind === "badge") {
    const r = Math.max(tw, thh) / 2 * (L.shape === "burst" ? 1.45 : L.shape === "circle" ? 1.2 : 1);
    g.fillStyle = bg || th.accent; g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = fs * 0.35; g.shadowOffsetY = fs * 0.12;
    if (L.shape === "circle") { g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); hw = hh = r; }
    else if (L.shape === "pill") { const pw = tw + fs * 1.1, ph = thh + fs * 0.6; rr(g, -pw / 2, -ph / 2, pw, ph, ph / 2); g.fill(); hw = pw / 2; hh = ph / 2; }
    else if (L.shape === "ribbon") { const pw = tw + fs * 1.4, ph = thh + fs * 0.5; g.beginPath(); g.moveTo(-pw / 2, -ph / 2); g.lineTo(pw / 2, -ph / 2); g.lineTo(pw / 2 - fs * 0.45, 0); g.lineTo(pw / 2, ph / 2); g.lineTo(-pw / 2, ph / 2); g.closePath(); g.fill(); hw = pw / 2; hh = ph / 2; }
    else { burstPath(g, r); g.fill(); hw = hh = r; }
    g.shadowColor = "transparent"; g.shadowBlur = 0; g.shadowOffsetY = 0;
  } else if (bg) {
    const pw = tw + fs * 0.9, ph = thh + fs * 0.45; g.fillStyle = bg; rr(g, -pw / 2, -ph / 2, pw, ph, Math.min(ph / 2, fs * 0.35)); g.fill(); hw = pw / 2; hh = ph / 2;
  } else if (L.glow) { g.shadowColor = tok(L.glow, th); g.shadowBlur = fs * 0.55; }
  else { g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = fs * 0.14; g.shadowOffsetY = fs * 0.04; }
  g.fillStyle = color;
  lines.forEach((t, i) => g.fillText(t, 0, (i - (lines.length - 1) / 2) * lh));
  g.shadowColor = "transparent"; g.shadowBlur = 0; g.shadowOffsetY = 0;
  if (L.strike) { g.strokeStyle = color; g.lineWidth = Math.max(2, fs * 0.07); g.beginPath(); g.moveTo(-tw / 2 - 2, 0); g.lineTo(tw / 2 + 2, 0); g.stroke(); }
  g.restore();
  return { id: L.id, cx: L.x * w, cy: L.y * h, hw: Math.max(hw, 12), hh: Math.max(hh, 12), rot };
}
export function drawSelection(g, box) {
  g.save(); g.translate(box.cx, box.cy); g.rotate(box.rot); g.strokeStyle = "#a78bfa"; g.lineWidth = 3; g.setLineDash([10, 7]); g.strokeRect(-box.hw - 6, -box.hh - 6, box.hw * 2 + 12, box.hh * 2 + 12); g.restore();
}
export function hitTest(boxes, px, py) { // topmost first
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i]; const dx = px - b.cx, dy = py - b.cy; const c = Math.cos(-b.rot), s = Math.sin(-b.rot);
    const lx = dx * c - dy * s, ly = dx * s + dy * c; if (Math.abs(lx) <= b.hw + 8 && Math.abs(ly) <= b.hh + 8) return b.id;
  }
  return null;
}

const T = (text, x, y, size, o = {}) => ({ id: lid(), kind: "text", text, x, y, size, color: "#ffffff", font: "sans", bold: true, rotate: 0, ...o });
const B = (text, x, y, size, o = {}) => ({ id: lid(), kind: "badge", text, x, y, size, color: "$onAccent", font: "sans", bold: true, rotate: 0, shape: "burst", ...o });
const inr = (v) => `₹${Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
// d = {name, price, old, pct, flash, shop, hidePrice}
const priceLayers = (d, x, y, size, o = {}) => (d.hidePrice ? [] : [T(d.price ? inr(d.price) : "₹999", x, y, size, { color: "$accent", font: "impact", ...o }), ...(d.old > d.price ? [T(inr(d.old), x, y + size * 1.5, size * 0.45, { color: "#cbd5e1", strike: true, bold: false })] : [])]);
const pctBadge = (d, x, y, size, o = {}) => (d.pct > 0 ? [B(`${d.pct}%\nOFF`, x, y, size, { bg: "$accent", rotate: 10, ...o })] : []);
const flashTag = (d, x, y, size) => (d.flash ? [T("⚡ FLASH DEAL", x, y, size, { bg: "#ef4444", color: "#ffffff" })] : []);
const nm = (d) => d.name || "Product name";

// ---- Premium poster templates (canvas width 1080; height = width / aspect) ----
const grad = (g, w, h, a, b, dir = "v") => { const q = dir === "d" ? g.createLinearGradient(0, 0, w, h) : g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, 0, w, h); };
export const TEMPLATES = [
  { id: "plain", name: "Plain", aspect: 0, photo: { x: 0, y: 0, w: 1, h: 1, r: 0 }, bg: () => {}, layers: () => [] },
  { id: "luxury", name: "Luxury Gold", aspect: 0.8, photo: { x: 0.1, y: 0.2, w: 0.8, h: 0.5, r: 0.03 }, back: "#17141c",
    bg: (g, w, h, th) => { grad(g, w, h, "#0a0a0f", "#2a2430", "d"); g.strokeStyle = th.accent; g.lineWidth = 3; g.strokeRect(w * 0.035, w * 0.035, w * 0.93, h - w * 0.07); g.globalAlpha = 0.5; g.strokeRect(w * 0.05, w * 0.05, w * 0.9, h - w * 0.1); g.globalAlpha = 1; },
    layers: (d) => [T((d.shop || "YOUR SHOP").toUpperCase().slice(0, 28), 0.5, 0.075, 0.03, { color: "$accent", font: "serif", bold: false }), T("NEW COLLECTION", 0.5, 0.13, 0.062, { color: "#ffffff", font: "serif" }), T(nm(d).slice(0, 30), 0.5, 0.775, 0.05, { font: "serif" }), ...priceLayers(d, 0.5, 0.855, 0.082), ...pctBadge(d, 0.8, 0.27, 0.042), ...flashTag(d, 0.5, 0.2, 0.03), T("SHOP LOCAL · DISCOVER ON NEARSHOP", 0.5, 0.938, 0.02, { color: "#94a3b8", bold: false })] },
  { id: "sale", name: "Big Sale", aspect: 0.8, photo: { x: 0.08, y: 0.25, w: 0.84, h: 0.48, r: 0.05 }, back: "rgba(255,255,255,.14)",
    bg: (g, w, h, th) => grad(g, w, h, th.accent, shade(th.accent, -0.55), "d"),
    layers: (d) => [T("MEGA SALE", 0.5, 0.1, 0.13, { font: "impact", rotate: -3 }), T(d.shop ? `${d.shop.slice(0, 26)} · Limited time` : "Limited time offer", 0.5, 0.18, 0.032, { bold: false }), ...pctBadge(d, 0.82, 0.3, 0.072, { bg: "#fde047" }), T(nm(d).slice(0, 30), 0.5, 0.79, 0.05), ...(d.hidePrice ? [] : [T(d.price ? inr(d.price) : "₹999", 0.5, 0.875, 0.085, { font: "impact", bg: "#fde047", color: "#111111" }), ...(d.old > d.price ? [T(`was ${inr(d.old)}`, 0.5, 0.945, 0.032, { strike: true, bold: false, color: "#fee2e2" })] : [])]), ...flashTag(d, 0.5, 0.235, 0.032)] },
  { id: "fresh", name: "Fresh Minimal", aspect: 0.8, photo: { x: 0.06, y: 0.06, w: 0.88, h: 0.64, r: 0.05 }, back: "#eef2ee",
    bg: (g, w, h) => { g.fillStyle = "#fbfbf8"; g.fillRect(0, 0, w, h); },
    layers: (d) => [T(nm(d).slice(0, 30), 0.5, 0.775, 0.056, { color: "#1f2937" }), ...(d.hidePrice ? [] : [T(d.price ? inr(d.price) : "₹999", 0.5, 0.855, 0.082, { color: "$accent", font: "impact" }), ...(d.old > d.price ? [T(inr(d.old), 0.5, 0.915, 0.034, { color: "#9ca3af", strike: true, bold: false })] : [])]), B("NEW", 0.2, 0.12, 0.04, { shape: "pill", bg: "$accent", color: "#ffffff", rotate: -6 }), ...pctBadge(d, 0.84, 0.14, 0.04), ...flashTag(d, 0.5, 0.095, 0.03), T((d.shop || "NearShop").slice(0, 30), 0.5, 0.965, 0.026, { color: "#6b7280", bold: false })] },
  { id: "neon", name: "Neon Night", aspect: 0.8, photo: { x: 0.1, y: 0.22, w: 0.8, h: 0.48, r: 0.06 }, back: "#150a30",
    bg: (g, w, h, th) => { grad(g, w, h, "#0a0420", "#1d0b3d", "d"); g.save(); g.shadowColor = th.accent; g.shadowBlur = 40; g.strokeStyle = th.accent; g.lineWidth = 5; rr(g, w * 0.09, h * 0.213, w * 0.82, h * 0.495, w * 0.06); g.stroke(); g.restore(); },
    layers: (d) => [T("HOT DEAL", 0.5, 0.12, 0.1, { font: "impact", glow: "$accent", color: "#ffffff" }), T(nm(d).slice(0, 28), 0.5, 0.775, 0.05, { glow: "$accent" }), ...priceLayers(d, 0.5, 0.86, 0.085, { glow: "$accent" }), ...pctBadge(d, 0.82, 0.25, 0.045), ...flashTag(d, 0.5, 0.185, 0.03), T((d.shop || "NearShop").slice(0, 30), 0.5, 0.965, 0.024, { color: "#a78bfa", bold: false })] },
  { id: "festive", name: "Festive", aspect: 0.8, photo: { x: 0.13, y: 0.23, w: 0.74, h: 0.47, r: 0.22 }, back: "rgba(255,255,255,.2)",
    bg: (g, w, h, th) => { const q = g.createRadialGradient(w / 2, h * 0.45, w * 0.1, w / 2, h * 0.45, w * 0.95); q.addColorStop(0, shade(th.accent, 0.35)); q.addColorStop(1, shade(th.accent, -0.6)); g.fillStyle = q; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(255,255,255,.22)"; for (let i = 0; i < 40; i++) { const x = (i * 197) % w, y = (i * 331) % h; g.beginPath(); g.arc(x, y, 3 + (i % 4) * 2, 0, 7); g.fill(); } },
    layers: (d) => [T("Festive Offer", 0.5, 0.1, 0.1, { font: "script", color: "#fff7d6" }), T((d.shop || "").slice(0, 28), 0.5, 0.17, 0.03, { bold: false }), T(nm(d).slice(0, 28), 0.5, 0.77, 0.052), ...priceLayers(d, 0.5, 0.855, 0.085, { color: "#fff7d6" }), ...pctBadge(d, 0.8, 0.26, 0.045, { bg: "#ffffff", color: "#b91c1c" }), ...flashTag(d, 0.5, 0.215, 0.03), T("Shubh Utsav ✨", 0.5, 0.955, 0.034, { font: "script", bold: false })] },
  { id: "story", name: "Story 9:16", aspect: 9 / 16, photo: { x: 0.06, y: 0.2, w: 0.88, h: 0.46, r: 0.05 }, back: "rgba(255,255,255,.12)",
    bg: (g, w, h, th) => grad(g, w, h, shade(th.accent, -0.3), "#0b0b12", "v"),
    layers: (d) => [T((d.shop || "NEARSHOP").toUpperCase().slice(0, 24), 0.5, 0.07, 0.035, { color: "$accent" }), T("TODAY\nONLY", 0.5, 0.135, 0.09, { font: "impact", rotate: -2 }), T(nm(d).slice(0, 26), 0.5, 0.72, 0.058), ...(d.hidePrice ? [] : [B(d.price ? inr(d.price) : "₹999", 0.5, 0.81, 0.07, { shape: "pill", bg: "$accent", color: "#111111", font: "impact" })]), ...pctBadge(d, 0.84, 0.23, 0.06), ...flashTag(d, 0.5, 0.67, 0.036), B("Order on NearShop", 0.5, 0.92, 0.036, { shape: "pill", bg: "#ffffff", color: "#111111" })] },
  { id: "tag", name: "Price Tag", aspect: 0.8, photo: { x: 0, y: 0, w: 1, h: 1, r: 0 }, back: null,
    bg: () => {}, deco: (g, w, h) => { const q = g.createLinearGradient(0, h * 0.55, 0, h); q.addColorStop(0, "rgba(0,0,0,0)"); q.addColorStop(1, "rgba(0,0,0,.82)"); g.fillStyle = q; g.fillRect(0, h * 0.55, w, h * 0.45); },
    layers: (d) => [T(nm(d).slice(0, 26), 0.5, 0.82, 0.062), ...(d.hidePrice ? [] : [B(d.price ? inr(d.price) : "₹999", 0.28, 0.9, 0.065, { shape: "ribbon", bg: "$accent", color: "#111111", font: "impact" })]), ...pctBadge(d, 0.84, 0.12, 0.06), ...flashTag(d, 0.5, 0.06, 0.034), T((d.shop || "NearShop").slice(0, 28), 0.74, 0.91, 0.03, { bold: false })] },
];
export const templateById = (id) => TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];

// ---- Product video ads (overlay layers shown for the whole video) ----
export const AD_STYLES = [["bar", "Bottom Bar"], ["story", "Big Price"], ["flash", "Flash Deal"]];
export function videoAdLayers(style, d) {
  const all = { start: 0, end: 1e6 }; const add = (L) => ({ ...L, ...all });
  const price = d.hidePrice ? [] : [add(T(d.price ? inr(d.price) : "₹999", style === "story" ? 0.5 : 0.28, style === "story" ? 0.78 : 0.915, style === "story" ? 0.13 : 0.085, { font: "impact", bg: "$accent", color: "$onAccent" })), ...(d.old > d.price ? [add(T(inr(d.old), style === "story" ? 0.5 : 0.62, style === "story" ? 0.86 : 0.915, 0.04, { strike: true, color: "#e5e7eb", bold: false }))] : [])];
  if (style === "story") return [add(T((d.shop || "NEARSHOP").toUpperCase().slice(0, 24), 0.5, 0.07, 0.04, { bg: "rgba(0,0,0,.55)" })), add(T(nm(d).slice(0, 26), 0.5, 0.68, 0.07, { bg: "rgba(0,0,0,.45)" })), ...price, ...(d.pct > 0 ? [add(B(`${d.pct}%\nOFF`, 0.82, 0.2, 0.07, { bg: "$accent", rotate: 10 }))] : []), add(B("Order on NearShop", 0.5, 0.94, 0.04, { shape: "pill", bg: "#ffffff", color: "#111111" }))];
  if (style === "flash") return [add(T("⚡ FLASH DEAL", 0.5, 0.09, 0.085, { font: "impact", bg: "#ef4444", rotate: -2 })), add(T(nm(d).slice(0, 26), 0.5, 0.78, 0.065, { bg: "rgba(0,0,0,.55)" })), ...price, ...(d.pct > 0 ? [add(B(`${d.pct}%\nOFF`, 0.84, 0.25, 0.075, { bg: "#fde047", rotate: 10 }))] : []), add(T((d.shop || "NearShop").slice(0, 26), 0.5, 0.97, 0.034, { bg: "rgba(0,0,0,.5)", bold: false }))];
  return [add(T((d.shop || "NearShop").slice(0, 26), 0.5, 0.06, 0.04, { bg: "rgba(0,0,0,.55)" })), add(T(nm(d).slice(0, 26), 0.5, 0.835, 0.062, { bg: "rgba(0,0,0,.55)" })), ...price, ...(d.pct > 0 ? [add(B(`${d.pct}%\nOFF`, 0.84, 0.17, 0.06, { bg: "$accent", rotate: 10 }))] : []), ...(d.flash ? [add(T("⚡ FLASH DEAL", 0.5, 0.115, 0.045, { bg: "#ef4444" }))] : [])];
}
export const newTextLayer = (extra = {}) => T("Apna text", 0.5, 0.5, 0.08, { ...extra });
export const newBadgeLayer = (text, extra = {}) => B(text, 0.5, 0.4, 0.06, { bg: "$accent", ...extra });
export const BADGE_PRESETS = ["50% OFF", "NEW", "FLASH DEAL ⚡", "BEST SELLER", "FREE DELIVERY", "LIMITED"];
