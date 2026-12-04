// Pure timeline model for the video editor (no DOM). Times are in seconds.
export const MIN_CLIP = 0.3;
export const FILTERS = [
  { id: "none", name: "Original", css: "none" }, { id: "vivid", name: "Vivid", css: "contrast(1.12) saturate(1.35)" },
  { id: "warm", name: "Warm", css: "sepia(.2) saturate(1.2) brightness(1.03)" }, { id: "cool", name: "Cool", css: "saturate(.95) hue-rotate(10deg) brightness(1.02)" },
  { id: "cine", name: "Cinematic", css: "contrast(1.2) saturate(.85) brightness(.95)" }, { id: "fade", name: "Fade", css: "contrast(.88) brightness(1.1) saturate(.85)" },
  { id: "bw", name: "B&W", css: "grayscale(1) contrast(1.1)" },
];
export const TRANSITIONS = [["none", "None"], ["fade", "Fade"], ["slide", "Slide"], ["zoom", "Zoom"], ["flash", "Flash"]];
export const SPEEDS = [0.5, 0.75, 1, 1.5, 2, 3];
export const ASPECTS = { "9:16": [720, 1280], "1:1": [1080, 1080], "16:9": [1280, 720], "4:5": [864, 1080] };

let uid = 0; export const newId = (p = "c") => `${p}${Date.now().toString(36)}${(uid++).toString(36)}`;
export const makeVideoClip = ({ url, name, duration }) => ({ id: newId(), kind: "video", url, name, srcDur: duration, inT: 0, outT: duration, speed: 1, volume: 1, filter: "none", trans: "none", transDur: 0.5 });
export const makeImageClip = ({ url, name, dur = 3 }) => ({ id: newId(), kind: "image", url, name, dur, speed: 1, volume: 0, filter: "none", trans: "none", transDur: 0.5 });

export const makeBgClip = ({ dur = 2.2, variant = "dark", name = "Ad scene" }) => ({ id: newId(), kind: "bg", variant, name, dur, speed: 1, volume: 0, filter: "none", trans: "none", transDur: 0.5, ad: true });
export const clipDur = (c) => (c.kind === "video" ? (c.outT - c.inT) / c.speed : c.dur);
export const totalDur = (clips) => clips.reduce((s, c) => s + clipDur(c), 0);
export const clipStart = (clips, i) => clips.slice(0, i).reduce((s, c) => s + clipDur(c), 0);

// which clip is playing at timeline time t
export function locate(clips, t) {
  if (!clips.length) return null; let acc = 0;
  for (let i = 0; i < clips.length; i++) { const d = clipDur(clips[i]); if (t < acc + d || i === clips.length - 1) return { i, clip: clips[i], local: Math.min(Math.max(0, t - acc), d), start: acc }; acc += d; }
  return null;
}
export const sourceTime = (c, local) => (c.kind === "video" ? c.inT + local * c.speed : 0);

// split at a timeline-local position; returns [a, b] or null when too close to an edge
export function splitClip(c, local) {
  const d = clipDur(c); if (local < MIN_CLIP || d - local < MIN_CLIP) return null;
  if (c.kind !== "video") return [{ ...c, dur: local }, { ...c, id: newId(), dur: d - local, trans: "none" }];
  const mid = c.inT + local * c.speed;
  return [{ ...c, outT: mid }, { ...c, id: newId(), inT: mid, trans: "none" }];
}
export function trimClip(c, patch) {
  if (c.kind !== "video") return { ...c, dur: Math.min(30, Math.max(MIN_CLIP, patch.dur ?? c.dur)) };
  let inT = patch.inT ?? c.inT, outT = patch.outT ?? c.outT; const minSrc = MIN_CLIP * c.speed;
  inT = Math.max(0, Math.min(inT, c.srcDur - minSrc)); outT = Math.min(c.srcDur, Math.max(outT, inT + minSrc));
  if (outT - inT < minSrc) { if (patch.inT !== undefined) inT = outT - minSrc; else outT = inT + minSrc; }
  return { ...c, inT, outT };
}
export const moveClip = (clips, i, dir) => { const j = i + dir; if (j < 0 || j >= clips.length) return clips; const n = clips.slice(); [n[i], n[j]] = [n[j], n[i]]; return n; };

// "in" transition at the start of a clip. local = seconds since clip start. Returns draw params.
export function transitionFx(trans, local, dur = 0.5) {
  const fx = { alpha: 1, dx: 0, scale: 1, flash: 0 }; if (!trans || trans === "none" || local >= dur) return fx;
  const p = Math.max(0, local / dur); const e = 1 - Math.pow(1 - p, 3);
  if (trans === "fade") fx.alpha = e; else if (trans === "slide") fx.dx = 1 - e; else if (trans === "zoom") { fx.scale = 1.35 - 0.35 * e; fx.alpha = 0.4 + 0.6 * e; } else if (trans === "flash") fx.flash = 1 - e;
  return fx;
}
export const fmtTime = (t) => { t = Math.max(0, t || 0); const m = Math.floor(t / 60); return `${m}:${(t - m * 60).toFixed(1).padStart(4, "0")}`; };
