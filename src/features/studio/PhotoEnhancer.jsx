import React, { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Download, Image as ImageIcon, RotateCcw, RotateCw, FlipHorizontal, Share2, Sparkles, Wand2 } from "lucide-react";
import { DEFAULT_ADJUST, adjust, autoLevels, denoise, sharpen } from "./enhanceCore";

// Remini-style photo enhancer, 100% in the browser and free: HD upscale (x2 / x4), auto enhance, clarity, denoise, tone/colour, crop, before/after.
// Honest note: this is classic image processing (no AI face-restore model), so it improves sharpness/colour but does not "invent" detail.
const PREVIEW_SIDE = 900, MAX_OUT_SIDE = 4096;
const ASPECTS = [["Original", 0], ["1:1", 1], ["4:5", 4 / 5], ["9:16", 9 / 16], ["16:9", 16 / 9]];
const LOOKS = [
  { id: "none", name: "Original", adj: {} },
  { id: "vivid", name: "Vivid", adj: { vibrance: 35, contrast: 10, saturation: 10 } },
  { id: "glow", name: "Portrait Glow", adj: { warmth: 12, shadows: 22, highlights: -10, vibrance: 12, contrast: -4 } },
  { id: "cine", name: "Cinematic", adj: { contrast: 22, saturation: -12, warmth: -8, shadows: -10 } },
  { id: "warm", name: "Warm", adj: { warmth: 30, vibrance: 10 } },
  { id: "bw", name: "B&W", adj: { saturation: -100, contrast: 14 } },
];
export const DEFAULT_OPTS = { auto: false, autoAmount: 80, scale: 1, clarity: 0, denoise: 0, adj: { ...DEFAULT_ADJUST }, look: "none", rotate: 0, flip: false, aspect: 0, zoom: 100 };

const loadBitmap = async (file) => {
  if (window.createImageBitmap) { try { return await createImageBitmap(file); } catch { /* fall through */ } }
  const url = URL.createObjectURL(file);
  try { return await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("Photo open nahi hui")); im.src = url; }); } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
};
const mk = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

// rotate / flip / crop to the chosen aspect, optionally downscaled so the long side <= maxSide
export function geometry(src, o, maxSide) {
  const sw = src.width, sh = src.height; const quarter = (o.rotate / 90) % 2 !== 0;
  const rw = quarter ? sh : sw, rh = quarter ? sw : sh;
  let cw = rw, ch = rh;
  if (o.aspect) { if (rw / rh > o.aspect) cw = rh * o.aspect; else ch = rw / o.aspect; }
  const z = Math.max(100, o.zoom || 100) / 100; cw /= z; ch /= z;
  let k = 1; const long = Math.max(cw, ch); if (maxSide && long > maxSide) k = maxSide / long;
  const out = mk(cw * k, ch * k); const g = out.getContext("2d"); g.imageSmoothingQuality = "high";
  g.translate(out.width / 2, out.height / 2); g.rotate((o.rotate * Math.PI) / 180); if (o.flip) g.scale(-1, 1);
  g.drawImage(src, -sw * k / 2, -sh * k / 2, sw * k, sh * k); // centre crop = canvas clipping
  return out;
}
const upscaleSteps = (c, factor) => { // doubling steps keep edges cleaner than one big jump
  let cur = c; let f = factor;
  while (f > 1) { const s = f >= 2 ? 2 : f; const n = mk(cur.width * s, cur.height * s); const g = n.getContext("2d"); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(cur, 0, 0, n.width, n.height); cur = n; f /= s; }
  return cur;
};
export function pipeline(src, o, { preview }) {
  let scale = o.scale || 1;
  if (!preview) { const base = geometry(src, o, 0); const long = Math.max(base.width, base.height); if (long * scale > MAX_OUT_SIDE) scale = Math.max(1, MAX_OUT_SIDE / long); }
  const geo = geometry(src, o, preview ? PREVIEW_SIDE : MAX_OUT_SIDE / Math.max(1, scale));
  let c = geo; let g = c.getContext("2d");
  if (o.denoise > 0 || o.auto) { const im = g.getImageData(0, 0, c.width, c.height); if (o.auto) autoLevels(im, (o.autoAmount / 100) * 0.9); denoise(im, Math.min(1, (o.denoise + (o.auto ? 30 : 0)) / 100)); g.putImageData(im, 0, 0); }
  if (!preview && scale > 1) { c = upscaleSteps(c, scale); g = c.getContext("2d"); }
  const look = LOOKS.find((l) => l.id === o.look)?.adj || {};
  const total = { ...DEFAULT_ADJUST }; for (const k of Object.keys(total)) total[k] = (o.adj[k] || 0) + (look[k] || 0);
  if (o.auto) { total.vibrance += 18 * (o.autoAmount / 100); total.contrast += 6 * (o.autoAmount / 100); total.shadows += 12 * (o.autoAmount / 100); }
  const amount = (o.clarity / 100) * 1.6 + (o.auto ? 0.6 * (o.autoAmount / 100) : 0) + (!preview && scale > 1 ? 0.35 : 0);
  const needs = amount > 0 || Object.values(total).some(Boolean);
  if (needs) { const im = g.getImageData(0, 0, c.width, c.height); if (amount > 0) sharpen(im, amount, c.width > 2200 ? 2 : 1); adjust(im, total); g.putImageData(im, 0, 0); }
  return c;
}

const Slider = ({ label, value, onChange, min = -100, max = 100 }) => <label className="block text-[10px] font-semibold text-slate-300"><div className="flex justify-between"><span>{label}</span><span className="text-slate-500">{value}</span></div><input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-violet-500" /></label>;

export default function PhotoEnhancer({ onShare }) {
  const [src, setSrc] = useState(null);
  const [name, setName] = useState("photo");
  const [o, setO] = useState(DEFAULT_OPTS);
  const [tab, setTab] = useState("enhance");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [cmp, setCmp] = useState(50);
  const [dims, setDims] = useState(null);
  const after = useRef(null), before = useRef(null), pick = useRef(null), cam = useRef(null);
  const set = (patch) => setO((p) => ({ ...p, ...patch }));
  const setAdj = (k, v) => setO((p) => ({ ...p, adj: { ...p.adj, [k]: v } }));

  const onFile = async (f) => {
    if (!f || !f.type.startsWith("image/")) { setNote("Sirf photo (JPG/PNG) choose karein."); return; }
    setBusy(true); setNote("");
    try { const b = await loadBitmap(f); setSrc(b); setName((f.name || "photo").replace(/\.[^.]+$/, "")); setO(DEFAULT_OPTS); setCmp(50); }
    catch (e) { setNote(e.message || "Photo open nahi hui."); } finally { setBusy(false); }
  };

  // live preview (debounced)
  useEffect(() => {
    if (!src) return;
    const t = setTimeout(() => {
      try {
        const res = pipeline(src, o, { preview: true }); const a = after.current; if (!a) return;
        a.width = res.width; a.height = res.height; a.getContext("2d").drawImage(res, 0, 0);
        const orig = pipeline(src, { ...DEFAULT_OPTS, rotate: o.rotate, flip: o.flip, aspect: o.aspect, zoom: o.zoom }, { preview: true }); const b = before.current;
        if (b) { b.width = orig.width; b.height = orig.height; b.getContext("2d").drawImage(orig, 0, 0); }
        const base = geometry(src, o, 0); const long = Math.max(base.width, base.height); const sc = Math.min(o.scale, Math.max(1, MAX_OUT_SIDE / long));
        setDims([Math.round(base.width * sc), Math.round(base.height * sc)]);
      } catch (e) { setNote(e.message); }
    }, 90);
    return () => clearTimeout(t);
  }, [src, o]);

  const exportBlob = useCallback((type) => new Promise((resolve, reject) => {
    setBusy(true); setNote("HD photo ban rahi hai…");
    setTimeout(() => { try { const c = pipeline(src, o, { preview: false }); c.toBlob((b) => { setBusy(false); setNote(""); b ? resolve(b) : reject(new Error("Export nahi hua")); }, type, 0.95); } catch (e) { setBusy(false); reject(e); } }, 30);
  }), [src, o]);
  const download = async (type = "image/jpeg") => { try { const b = await exportBlob(type); const u = URL.createObjectURL(b); const a = document.createElement("a"); a.href = u; a.download = `${name}-nearshop-hd.${type === "image/png" ? "png" : "jpg"}`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); setNote("Photo save ho gayi."); } catch (e) { setNote(e.message); } };
  const share = async () => { if (onShare) { onShare({ kind: "photo", caption: "", getFile: async () => new File([await exportBlob("image/jpeg")], `${name}-nearshop-hd.jpg`, { type: "image/jpeg" }) }); return; } try { const b = await exportBlob("image/jpeg"); const f = new File([b], `${name}-nearshop-hd.jpg`, { type: "image/jpeg" }); if (navigator.share && navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: "NearShop Studio" }); else { await download(); } } catch (e) { if (e.name !== "AbortError") setNote(e.message || "Share nahi hua"); } };
  const changed = JSON.stringify(o) !== JSON.stringify(DEFAULT_OPTS);

  return <div className="flex min-h-0 flex-1 flex-col bg-[#0d1018]" data-testid="photo-enhancer">
    <input ref={pick} type="file" accept="image/*" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
    <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
    <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3">
      {!src ? <div className="px-6 text-center"><div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-fuchsia-500 to-violet-600"><Sparkles size={36} /></div>
        <div className="mt-4 text-xl font-black">Photo Enhancer</div><p className="mt-2 text-xs text-slate-400">HD upscale, auto enhance, clarity aur colour fix. Sab free, phone ke andar hi — photo kahin upload nahi hoti.</p>
        <div className="mt-5 flex justify-center gap-3"><button onClick={() => pick.current?.click()} className="flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-xs font-black text-slate-950"><ImageIcon size={16} />Gallery</button><button onClick={() => cam.current?.click()} className="flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-xs font-black"><Camera size={16} />Camera</button></div></div>
        : <div className="relative max-h-full max-w-full" style={{ aspectRatio: after.current ? `${after.current.width}/${after.current.height}` : undefined }}>
          <canvas ref={after} className="block max-h-[46dvh] max-w-full rounded-xl object-contain" data-testid="after-canvas" />
          <canvas ref={before} className="pointer-events-none absolute inset-0 h-full w-full rounded-xl object-contain" style={{ clipPath: `inset(0 ${100 - cmp}% 0 0)` }} data-testid="before-canvas" />
          <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${cmp}%` }} />
          <span className="pointer-events-none absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[9px] font-black">BEFORE</span><span className="pointer-events-none absolute right-2 top-2 rounded bg-violet-600/80 px-2 py-0.5 text-[9px] font-black">AFTER</span>
          <input aria-label="Before After" type="range" min="0" max="100" value={cmp} onChange={(e) => setCmp(Number(e.target.value))} className="absolute inset-x-0 bottom-1 w-full accent-white" data-testid="cmp" />
        </div>}
      {busy && <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60"><div className="rounded-2xl bg-[#171b28] px-6 py-5 text-center"><div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-violet-400" /><div className="mt-3 text-xs font-bold">{note || "Ruko…"}</div></div></div>}
    </div>
    {src && <section className="shrink-0 border-t border-white/10 bg-[#10131d] pb-[max(env(safe-area-inset-bottom),10px)]">
      {note && !busy && <div className="mx-3 mt-2 rounded-lg bg-violet-500/15 px-3 py-2 text-[10px] font-semibold text-violet-200">{note}</div>}
      {dims && <div className="px-3 pt-2 text-[10px] text-slate-400">Output: {dims[0]}×{dims[1]} px{o.scale > 1 && dims[0] / (o.scale) < 1 ? "" : ""}</div>}
      <div className="flex gap-1 overflow-x-auto px-3 pt-2">{[["enhance", "✨ Enhance"], ["tone", "Tone"], ["looks", "Looks"], ["crop", "Crop"]].map(([id, l]) => <button key={id} onClick={() => setTab(id)} className={`shrink-0 rounded-full px-3 py-2 text-[10px] font-extrabold ${tab === id ? "bg-white text-slate-950" : "bg-white/5 text-slate-300"}`}>{l}</button>)}</div>
      <div className="max-h-[26dvh] min-h-[110px] overflow-y-auto px-3 pb-2 pt-3">
        {tab === "enhance" && <div className="space-y-3">
          <button onClick={() => set({ auto: !o.auto })} data-testid="auto" className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-black ${o.auto ? "bg-fuchsia-500 text-white" : "bg-fuchsia-500/15 text-fuchsia-200"}`}><Wand2 size={16} />{o.auto ? "Auto Enhance ON" : "Auto Enhance (1 tap)"}</button>
          {o.auto && <Slider label="Auto strength" value={o.autoAmount} min={0} max={100} onChange={(v) => set({ autoAmount: v })} />}
          <div><div className="mb-1 text-[10px] font-semibold text-slate-300">HD Upscale</div><div className="grid grid-cols-3 gap-2">{[1, 2, 4].map((s) => <button key={s} onClick={() => set({ scale: s })} data-testid={`scale-${s}`} className={`rounded-xl py-2.5 text-xs font-black ${o.scale === s ? "bg-violet-600" : "bg-white/5 text-slate-300"}`}>{s === 1 ? "Original" : `${s}× HD`}</button>)}</div></div>
          <Slider label="Clarity / Sharpness" value={o.clarity} min={0} max={100} onChange={(v) => set({ clarity: v })} />
          <Slider label="Denoise (grain kam)" value={o.denoise} min={0} max={100} onChange={(v) => set({ denoise: v })} />
        </div>}
        {tab === "tone" && <div className="grid grid-cols-2 gap-x-4 gap-y-2">{[["brightness", "Brightness"], ["contrast", "Contrast"], ["saturation", "Saturation"], ["vibrance", "Vibrance"], ["warmth", "Warmth"], ["shadows", "Shadows"], ["highlights", "Highlights"]].map(([k, l]) => <Slider key={k} label={l} value={o.adj[k]} onChange={(v) => setAdj(k, v)} />)}</div>}
        {tab === "looks" && <div className="grid grid-cols-3 gap-2">{LOOKS.map((l) => <button key={l.id} onClick={() => set({ look: l.id })} className={`rounded-xl border px-2 py-4 text-center text-[10px] font-black ${o.look === l.id ? "border-violet-400 bg-violet-500/15" : "border-white/10 bg-white/5"}`}>{l.name}</button>)}</div>}
        {tab === "crop" && <div className="space-y-3">
          <div className="grid grid-cols-5 gap-2">{ASPECTS.map(([l, v]) => <button key={l} onClick={() => set({ aspect: v })} className={`rounded-xl py-2.5 text-[10px] font-black ${o.aspect === v ? "bg-violet-600" : "bg-white/5 text-slate-300"}`}>{l}</button>)}</div>
          <Slider label="Zoom" value={o.zoom} min={100} max={300} onChange={(v) => set({ zoom: v })} />
          <div className="grid grid-cols-3 gap-2"><button onClick={() => set({ rotate: (o.rotate + 270) % 360 })} className="flex items-center justify-center gap-1 rounded-xl bg-white/5 py-2.5 text-[10px] font-black"><RotateCcw size={14} />Left</button><button onClick={() => set({ rotate: (o.rotate + 90) % 360 })} className="flex items-center justify-center gap-1 rounded-xl bg-white/5 py-2.5 text-[10px] font-black"><RotateCw size={14} />Right</button><button onClick={() => set({ flip: !o.flip })} className="flex items-center justify-center gap-1 rounded-xl bg-white/5 py-2.5 text-[10px] font-black"><FlipHorizontal size={14} />Flip</button></div>
        </div>}
      </div>
      <div className="grid grid-cols-4 gap-2 px-3 pt-1">
        <button onClick={() => pick.current?.click()} className="rounded-xl bg-white/5 py-2.5 text-[10px] font-black">Nayi photo</button>
        <button disabled={!changed} onClick={() => setO(DEFAULT_OPTS)} className="rounded-xl bg-white/5 py-2.5 text-[10px] font-black disabled:opacity-40">Reset</button>
        <button disabled={busy} onClick={() => download()} data-testid="download" className="flex items-center justify-center gap-1 rounded-xl bg-emerald-500 py-2.5 text-[10px] font-black text-emerald-950 disabled:opacity-40"><Download size={14} />Save</button>
        <button disabled={busy} onClick={share} className="flex items-center justify-center gap-1 rounded-xl bg-white/10 py-2.5 text-[10px] font-black disabled:opacity-40"><Share2 size={14} />Share</button>
      </div>
    </section>}
  </div>;
}
