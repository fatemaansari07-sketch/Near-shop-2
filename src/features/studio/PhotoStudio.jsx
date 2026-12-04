import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Download, Image as ImageIcon, Plus, RotateCcw, RotateCw, FlipHorizontal, Share2, Wand2, Scissors } from "lucide-react";
import { DEFAULT_ADJUST, adjust, autoLevels, denoise, sharpen } from "./enhanceCore";
import { ACCENTS, ONECLICK, TEMPLATES, drawLayer, drawSelection, hitTest, makeTheme, newBadgeLayer, newTextLayer, rr, templateById, BADGE_PRESETS } from "./overlay";
import LayerEditor from "./LayerEditor";
import { livePrice } from "./ShareSheet";

// ONE photo studio: enhance (HD, auto, tone, crop) + premium poster / product-ad templates + draggable text and badges + remove background.
const PREVIEW_W = 720, MAX_SIDE = 4096, EXPORT_W = 1080;
const CANVAS_ASPECTS = [["Original", 0], ["1:1", 1], ["4:5", 4 / 5], ["9:16", 9 / 16], ["16:9", 16 / 9]];
const LOOKS = [
  { id: "none", name: "Original", adj: {} }, { id: "vivid", name: "Vivid", adj: { vibrance: 35, contrast: 10, saturation: 10 } },
  { id: "glow", name: "Portrait Glow", adj: { warmth: 12, shadows: 22, highlights: -10, vibrance: 12, contrast: -4 } }, { id: "cine", name: "Cinematic", adj: { contrast: 22, saturation: -12, warmth: -8, shadows: -10 } },
  { id: "warm", name: "Warm", adj: { warmth: 30, vibrance: 10 } }, { id: "bw", name: "B&W", adj: { saturation: -100, contrast: 14 } },
];
export const DEFAULT_OPTS = { auto: false, autoAmount: 80, scale: 1, clarity: 0, denoise: 0, adj: { ...DEFAULT_ADJUST }, look: "none", rotate: 0, flip: false, canvasAspect: 0, zoom: 100, panX: 0, panY: 0 };

const mk = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const loadBitmap = async (file) => {
  if (window.createImageBitmap) { try { return await createImageBitmap(file); } catch { /* fall back */ } }
  const url = URL.createObjectURL(file);
  try { return await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("Photo open nahi hui")); im.src = url; }); } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const srcDims = (src, o) => { const q = (o.rotate / 90) % 2 !== 0; return q ? [src.height, src.width] : [src.width, src.height]; };
// crop window (in rotated-source pixels) for a target aspect (0 = whole photo)
const windowOf = (src, o, aspect) => { const [rw, rh] = srcDims(src, o); let cw = rw, ch = rh; if (aspect) { if (rw / rh > aspect) cw = rh * aspect; else ch = rw / aspect; } const z = Math.max(100, o.zoom) / 100; return { rw, rh, cw: cw / z, ch: ch / z }; };

// rotate / flip / zoom / pan, producing a canvas whose width is outW
export function geometry(src, o, aspect, outW) {
  const { rw, rh, cw, ch } = windowOf(src, o, aspect); const k = outW / cw; const out = mk(cw * k, ch * k); const g = out.getContext("2d"); g.imageSmoothingQuality = "high";
  const ox = Math.max(0, (rw - cw) / 2) * k, oy = Math.max(0, (rh - ch) / 2) * k;
  g.translate(out.width / 2 + clamp(o.panX * out.width, -ox, ox), out.height / 2 + clamp(o.panY * out.height, -oy, oy));
  g.rotate((o.rotate * Math.PI) / 180); if (o.flip) g.scale(-1, 1); g.drawImage(src, (-src.width * k) / 2, (-src.height * k) / 2, src.width * k, src.height * k);
  return out;
}
export const photoCanvas = (src, o, aspect, outW, { preview, sharpBoost = 0 }) => {
  let c = geometry(src, o, aspect, outW); const g = c.getContext("2d");
  if (o.denoise > 0 || o.auto) { const im = g.getImageData(0, 0, c.width, c.height); if (o.auto) autoLevels(im, (o.autoAmount / 100) * 0.9); denoise(im, Math.min(1, (o.denoise + (o.auto ? 30 : 0)) / 100)); g.putImageData(im, 0, 0); }
  const look = LOOKS.find((l) => l.id === o.look)?.adj || {}; const total = { ...DEFAULT_ADJUST }; for (const k of Object.keys(total)) total[k] = (o.adj[k] || 0) + (look[k] || 0);
  if (o.auto) { const a = o.autoAmount / 100; total.vibrance += 18 * a; total.contrast += 6 * a; total.shadows += 12 * a; }
  const amount = (o.clarity / 100) * 1.6 + (o.auto ? 0.6 * (o.autoAmount / 100) : 0) + sharpBoost;
  if (amount > 0 || Object.values(total).some(Boolean)) { const im = c.getContext("2d").getImageData(0, 0, c.width, c.height); if (amount > 0) sharpen(im, amount, c.width > 2200 ? 2 : 1); adjust(im, total); c.getContext("2d").putImageData(im, 0, 0); }
  void preview; return c;
};

// layout of the finished picture for a template
function layoutOf(src, o, tpl, mode /* 'preview' | 'export' */) {
  if (tpl.aspect > 0) {
    const W = mode === "preview" ? PREVIEW_W : EXPORT_W * (o.scale > 1 ? 2 : 1); const H = Math.round(W / tpl.aspect); const r = tpl.photo;
    return { W, H, rect: { x: r.x * W, y: r.y * H, w: r.w * W, h: r.h * H, r: r.r * W }, pAspect: (r.w * W) / (r.h * H), plain: false };
  }
  const { cw, ch } = windowOf(src, o, o.canvasAspect); const asp = cw / ch; let W, H;
  if (mode === "preview") { if (asp >= 1) { W = 900; H = Math.round(900 / asp); } else { H = 900; W = Math.round(900 * asp); } }
  else { const k = Math.min(Math.max(1, o.scale), MAX_SIDE / Math.max(cw, ch)); W = Math.round(cw * k); H = Math.round(ch * k); }
  return { W, H, rect: { x: 0, y: 0, w: W, h: H, r: 0 }, pAspect: o.canvasAspect || 0, plain: true };
}
const hasAnyLook = (o) => o.auto || o.clarity > 0 || o.denoise > 0 || o.look !== "none" || Object.values(o.adj).some(Boolean);

const Range = ({ label, value, min = -100, max = 100, step = 1, onChange, fmt = (v) => v }) => <label className="block text-[10px] font-semibold text-slate-300"><div className="flex justify-between"><span>{label}</span><span className="text-slate-500">{fmt(value)}</span></div><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-violet-500" /></label>;

export default function PhotoStudio({ shop, user, onShare }) {
  const products = useMemo(() => (shop?.products || []).filter((p) => !p.archived_at), [shop]);
  const [src, setSrc] = useState(null); const [orig, setOrig] = useState(null); const [cut, setCut] = useState(null); const [file, setFile] = useState(null);
  const [name, setName] = useState("photo"); const [o, setO] = useState(DEFAULT_OPTS);
  const [tplId, setTplId] = useState("plain"); const [accent, setAccent] = useState(ACCENTS[0][1]);
  const [productId, setProductId] = useState(""); const [layers, setLayers] = useState([]); const [selId, setSelId] = useState(null);
  const [brandOn, setBrandOn] = useState(true); const [oneIdx, setOneIdx] = useState(0); const [oneBg, setOneBg] = useState(false);
  const [tab, setTab] = useState("design"); const [busy, setBusy] = useState(""); const [note, setNote] = useState("");
  const cv = useRef(null), pick = useRef(null), cam = useRef(null), boxes = useRef([]), cache = useRef({ key: "", canvas: null }), drag = useRef(null), last = useRef({ W: 1, H: 1, rect: null });
  const tpl = templateById(tplId); const th = useMemo(() => makeTheme(accent), [accent]);
  const product = products.find((p) => p.id === productId) || null;
  const set = (patch) => setO((p) => ({ ...p, ...patch })); const setAdj = (k, v) => setO((p) => ({ ...p, adj: { ...p.adj, [k]: v } }));

  const dataOf = useCallback(() => { const lp = livePrice(product); return { name: product?.name || "", price: product ? lp.now : 0, old: product ? lp.old : 0, pct: lp.pct, flash: lp.flash, shop: shop?.name || "", hidePrice: !!shop?.hideProductPrices, phone: shop?.phone || "", brand: brandOn }; }, [product, shop, brandOn]);
  const autoFill = useCallback((t = tpl) => { setLayers(t.layers(dataOf(), makeTheme(accent))); setSelId(null); }, [tpl, dataOf, accent]);
  const prodKey = product ? `${product.id}|${product.price}|${JSON.stringify(product.promotion || null)}` : "";
  useEffect(() => { if (src) autoFill(templateById(tplId)); }, [tplId, prodKey, !!src, brandOn]); // eslint-disable-line

  const onFile = async (f, label) => {
    if (!f || !(f.type || "").startsWith("image/")) { setNote("Sirf photo (JPG/PNG) choose karein."); return; }
    setBusy("Photo khul rahi hai…"); setNote("");
    try { const b = await loadBitmap(f); setOrig(b); setSrc(b); setCut(null); setFile(f); setName((label || f.name || "photo").replace(/\.[^.]+$/, "")); setO(DEFAULT_OPTS); }
    catch (e) { setNote(e.message || "Photo open nahi hui."); } finally { setBusy(""); }
  };
  const useProductPhoto = async () => {
    if (!product?.imageUrl) { setNote("Is product ki photo nahi hai."); return null; }
    setBusy("Product photo la raha hu…");
    try { const r = await fetch(product.imageUrl, { mode: "cors" }); if (!r.ok) throw new Error("Photo nahi mili"); const b = await r.blob(); const f = new File([b], `${product.name}.jpg`, { type: b.type || "image/jpeg" }); await onFile(f, product.name); return f; }
    catch (e) { setNote(`Product photo nahi aayi (${e.message}). Gallery se photo lein.`); setBusy(""); return null; }
  };
  const removeBg = async (f0 = file) => {
    const fl = f0 && f0.name !== undefined && !f0.target ? f0 : file; if (!fl) return; setBusy("AI background remove ho raha hai… pehli baar model download hone me time lagega"); setNote("");
    try { const mod = await import("@imgly/background-removal"); const remove = mod.default || mod; const blob = await remove(fl, { model: "isnet_quint8", output: { format: "image/png", quality: 0.95 } }); const b = await createImageBitmap(blob); setCut(b); setSrc(b); setNote("Background hat gaya ✓ ab koi premium template chuno."); if (tplId === "plain") setTplId("luxury"); return true; }
    catch (e) { setNote(`Background remove nahi hua: ${e?.message || "model load failed"}. Internet check karke dobara try karein.`); return false; } finally { setBusy(""); }
  };
  // ⚡ 1-Click Ad: photo (or the chosen product's photo) -> auto enhance -> ad template + colour + product details + NearShop logo. Tap again for the next style.
  const oneClick = async () => {
    let f = file;
    if (!src) { if (product?.imageUrl) { f = await useProductPhoto(); if (!f) return; } else { setNote("Pehle photo chuno (Gallery / Camera) ya photo wala product select karein, phir ⚡ dabayein."); return; } }
    const [tid, ac] = ONECLICK[oneIdx % ONECLICK.length]; setOneIdx((i) => i + 1);
    set({ auto: true, autoAmount: 80, panX: 0, panY: 0 }); setAccent(ac); setTplId(tid); setTab("design");
    if (oneBg && !cut && f) { const ok = await removeBg(f); if (ok) setTplId(tid); }
    setNote("Ad ban gaya ✓ — pasand na aaye to ⚡ dobara dabao (naya style). Text ko ungli se khiskao, phir Save / Share.");
  };
  const restoreBg = () => { setCut(null); setSrc(orig); };

  // ---- rendering ----
  const render = useCallback((mode = "preview", target = cv.current, withSel = true) => {
    if (!src || !target) return null; const L = layoutOf(src, o, tpl, mode);
    const key = JSON.stringify([mode, o, tpl.id, L.W, L.H, src.width, src.height, !!cut, L.pAspect]);
    let ph = mode === "preview" && cache.current.key === key ? cache.current.canvas : null;
    if (!ph) { ph = photoCanvas(src, o, L.pAspect, L.rect.w, { preview: mode === "preview", sharpBoost: mode === "export" && L.plain && o.scale > 1 ? 0.35 : 0 }); if (mode === "preview") cache.current = { key, canvas: ph }; }
    target.width = L.W; target.height = L.H; const g = target.getContext("2d"); g.clearRect(0, 0, L.W, L.H);
    tpl.bg(g, L.W, L.H, th);
    if (tpl.back) { g.fillStyle = tpl.back; rr(g, L.rect.x, L.rect.y, L.rect.w, L.rect.h, L.rect.r); g.fill(); }
    g.save(); rr(g, L.rect.x, L.rect.y, L.rect.w, L.rect.h, L.rect.r); g.clip(); g.drawImage(ph, L.rect.x, L.rect.y, L.rect.w, L.rect.h); g.restore();
    tpl.deco?.(g, L.W, L.H, th);
    const bx = layers.map((l) => drawLayer(g, L.W, L.H, l, th)); if (mode === "preview") { boxes.current = bx; last.current = { W: L.W, H: L.H, rect: L.rect }; }
    if (withSel && mode === "preview") { const b = bx.find((x) => x.id === selId); if (b) drawSelection(g, b); }
    return L;
  }, [src, o, tpl, th, layers, selId, cut]);
  const [dims, setDims] = useState(null);
  useEffect(() => { if (!src) return; const t = setTimeout(() => { try { render("preview"); const L = layoutOf(src, o, tpl, "export"); setDims([L.W, L.H]); } catch (e) { setNote(e.message); } }, 40); return () => clearTimeout(t); }, [render, src, o, tpl]);

  const exportBlob = useCallback((type = "image/jpeg") => new Promise((resolve, reject) => {
    setBusy("HD photo ban rahi hai…"); setNote("");
    setTimeout(() => { try { const c = mk(2, 2); render("export", c, false); c.toBlob((b) => { setBusy(""); b ? resolve(b) : reject(new Error("Export nahi hua")); }, type, 0.95); } catch (e) { setBusy(""); reject(e); } }, 30);
  }), [render]);
  const download = async () => { try { const b = await exportBlob(); const u = URL.createObjectURL(b); const a = document.createElement("a"); a.href = u; a.download = `${name}-nearshop.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); setNote("Photo save ho gayi ✓"); } catch (e) { setNote(e.message); } };
  const share = () => onShare?.({ kind: "photo", productId, caption: "", getFile: async () => new File([await exportBlob()], `${name}-nearshop.jpg`, { type: "image/jpeg" }) });

  // ---- touch / mouse: drag text, or drag the photo inside its frame ----
  const toCanvas = (e) => { const r = cv.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * cv.current.width, ((e.clientY - r.top) / r.height) * cv.current.height]; };
  const down = (e) => {
    if (!src) return; const [px, py] = toCanvas(e); const id = hitTest(boxes.current, px, py); cv.current.setPointerCapture?.(e.pointerId);
    if (id) { const l = layers.find((x) => x.id === id); setSelId(id); setTab("text"); drag.current = { type: "layer", id, dx: px - l.x * last.current.W, dy: py - l.y * last.current.H }; }
    else { setSelId(null); const r = last.current.rect; if (r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) drag.current = { type: "pan", px, py, panX: o.panX, panY: o.panY, w: r.w, h: r.h }; }
  };
  const move = (e) => {
    const d = drag.current; if (!d) return; const [px, py] = toCanvas(e);
    if (d.type === "layer") setLayers((ls) => ls.map((l) => (l.id === d.id ? { ...l, x: clamp((px - d.dx) / last.current.W, 0, 1), y: clamp((py - d.dy) / last.current.H, 0, 1) } : l)));
    else set({ panX: d.panX + (px - d.px) / d.w, panY: d.panY + (py - d.py) / d.h });
  };
  const up = () => { drag.current = null; };

  const sel = layers.find((l) => l.id === selId) || null;
  const patchLayer = (nl) => setLayers((ls) => ls.map((l) => (l.id === nl.id ? nl : l)));
  const addLayer = (l) => { setLayers((ls) => [...ls, l]); setSelId(l.id); setTab("text"); };
  const changed = JSON.stringify(o) !== JSON.stringify(DEFAULT_OPTS);

  return <div className="flex min-h-0 flex-1 flex-col bg-[#0d1018]" data-testid="photo-studio">
    <input ref={pick} type="file" accept="image/*" className="hidden" data-testid="photo-input" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
    <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
    <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3">
      {!src ? <div className="px-6 text-center"><div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-gradient-to-br from-fuchsia-500 to-violet-600"><Wand2 size={34} /></div>
        <div className="mt-4 text-xl font-black">Photo Studio</div><p className="mt-2 text-xs text-slate-400">Photo sudharo (HD, auto enhance), premium poster / product ad banao, text kahin bhi rakho. Sab free, phone me hi.</p>
        <div className="mt-5 flex justify-center gap-3"><button onClick={() => pick.current?.click()} className="flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-xs font-black text-slate-950"><ImageIcon size={16} />Gallery</button><button onClick={() => cam.current?.click()} className="flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-xs font-black"><Camera size={16} />Camera</button></div>
        {products.some((p) => p.imageUrl) && <div className="mx-auto mt-4 max-w-xs"><div className="mb-1 text-[10px] text-slate-400">ya apne product se shuru karein</div><select value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full rounded-xl bg-white/10 px-3 py-2.5 text-xs text-white">{[<option key="" value="" className="text-black">Product chuno…</option>, ...products.filter((p) => p.imageUrl).map((p) => <option key={p.id} value={p.id} className="text-black">{p.name}</option>)]}</select>{productId && <button onClick={oneClick} data-testid="one-click-empty" className="mt-2 w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-black text-emerald-950">Is product ki photo se Ad banao (1-Click)</button>}</div>}
        {note && <div className="mt-3 text-[11px] text-amber-300">{note}</div>}</div>
        : <canvas ref={cv} data-testid="canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} style={{ touchAction: "none", aspectRatio: `${cv.current?.width || 1}/${cv.current?.height || 1}` }} className="max-h-full max-w-full rounded-xl bg-black object-contain shadow-2xl" />}
      {busy && <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60 px-8"><div className="rounded-2xl bg-[#171b28] px-6 py-5 text-center"><div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-violet-400" /><div className="mt-3 text-xs font-bold">{busy}</div></div></div>}
    </div>
    {src && <section className="shrink-0 border-t border-white/10 bg-[#10131d] pb-[max(env(safe-area-inset-bottom),10px)]">
      {note && !busy && <div className="mx-3 mt-2 rounded-lg bg-violet-500/15 px-3 py-2 text-[10px] font-semibold text-violet-200">{note}</div>}
      {dims && <div className="px-3 pt-2 text-[10px] text-slate-400">Output: {dims[0]}×{dims[1]} px · text/photo ko ungli se khiskao</div>}
      <div className="flex gap-1 overflow-x-auto px-3 pt-2">{[["design", "🎨 Design"], ["text", "✍️ Text"], ["enhance", "✨ Enhance"], ["tone", "Tone"], ["crop", "Crop"]].map(([id, l]) => <button key={id} onClick={() => setTab(id)} data-testid={`tab-${id}`} className={`shrink-0 rounded-full px-3 py-2 text-[10px] font-extrabold ${tab === id ? "bg-white text-slate-950" : "bg-white/5 text-slate-300"}`}>{l}</button>)}</div>
      <div className="max-h-[27dvh] min-h-[110px] overflow-y-auto px-3 pb-2 pt-3">
        {tab === "design" && <div className="space-y-3">
          <div><button onClick={oneClick} disabled={!!busy} data-testid="one-click" className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-pink-600 py-3.5 text-sm font-black disabled:opacity-50">⚡ {oneIdx ? "Dusra style" : "1-Click Ad banao"}</button>
            <label className="mt-1.5 flex items-center gap-2 text-[10px] text-slate-300"><input type="checkbox" checked={oneBg} onChange={(e) => setOneBg(e.target.checked)} data-testid="one-bg" />Background bhi hatao (AI — pehli baar slow, internet chahiye)</label></div>
          <div><div className="mb-1 text-[10px] font-semibold text-slate-300">🛍️ Product Ad — product chuno, template khud bhar dega</div>
            <select value={productId} onChange={(e) => setProductId(e.target.value)} data-testid="product-select" className="w-full rounded-xl bg-white/10 px-3 py-2.5 text-xs text-white">{[<option key="" value="" className="text-black">Koi product nahi</option>, ...products.map((p) => <option key={p.id} value={p.id} className="text-black">{p.name}{p.imageUrl ? "" : " (no photo)"}</option>)]}</select>
            {product?.imageUrl && <button onClick={useProductPhoto} className="mt-2 w-full rounded-xl bg-white/10 py-2 text-[10px] font-black">Is product ki photo use karo</button>}</div>
          <div className="flex gap-2 overflow-x-auto pb-1">{TEMPLATES.map((t) => <button key={t.id} onClick={() => setTplId(t.id)} data-testid={`tpl-${t.id}`} className={`shrink-0 rounded-xl border px-3 py-3 text-[10px] font-black ${tplId === t.id ? "border-violet-400 bg-violet-500/20" : "border-white/10 bg-white/5"}`}>{t.name}</button>)}</div>
          <div className="flex items-center gap-1.5 overflow-x-auto"><span className="text-[10px] text-slate-400">Colour</span>{ACCENTS.map(([id, c]) => <button key={id} onClick={() => setAccent(c)} aria-label={id} className={`h-7 w-7 shrink-0 rounded-full border-2 ${accent === c ? "border-white" : "border-transparent"}`} style={{ background: c }} />)}</div>
          {tplId === "plain" && <div className="flex gap-1.5 overflow-x-auto">{CANVAS_ASPECTS.map(([l, v]) => <button key={l} onClick={() => set({ canvasAspect: v, panX: 0, panY: 0 })} className={`shrink-0 rounded-full px-3 py-2 text-[10px] font-black ${o.canvasAspect === v ? "bg-violet-600" : "bg-white/5 text-slate-300"}`}>{l}</button>)}</div>}
          <button onClick={() => setBrandOn((b) => !b)} data-testid="brand-toggle" className={`w-full rounded-xl py-2 text-[10px] font-black ${brandOn ? "bg-emerald-500/20 text-emerald-200" : "bg-white/10 text-slate-300"}`}>📍 NearShop logo: {brandOn ? "ON" : "OFF"}</button>
          {tplId !== "plain" && <button onClick={() => autoFill()} className="w-full rounded-xl bg-white/10 py-2 text-[10px] font-black">↺ Text dobara auto-bharo</button>}
        </div>}
        {tab === "text" && <div className="space-y-3">
          <div className="flex gap-1.5 overflow-x-auto pb-1"><button onClick={() => addLayer(newTextLayer())} data-testid="add-text" className="flex shrink-0 items-center gap-1 rounded-full bg-violet-600 px-3 py-2 text-[10px] font-black"><Plus size={12} />Text</button>{BADGE_PRESETS.map((t) => <button key={t} onClick={() => addLayer(newBadgeLayer(t.replace(" ", "\n").slice(0, 14)))} className="shrink-0 rounded-full bg-white/10 px-3 py-2 text-[10px] font-black">{t}</button>)}</div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">{layers.map((l) => <button key={l.id} onClick={() => setSelId(l.id)} className={`max-w-[110px] shrink-0 truncate rounded-lg px-2.5 py-1.5 text-[10px] font-bold ${l.id === selId ? "bg-amber-400 text-black" : "bg-white/5 text-slate-300"}`}>{String(l.text).replace(/\n/g, " ") || "—"}</button>)}</div>
          <LayerEditor layer={sel} onChange={patchLayer} onDelete={() => { setLayers((ls) => ls.filter((l) => l.id !== selId)); setSelId(null); }} onDuplicate={() => { const c = { ...sel, id: `${sel.id}c${Date.now() % 1e5}`, x: Math.min(0.9, sel.x + 0.05), y: Math.min(0.9, sel.y + 0.05) }; setLayers((ls) => [...ls, c]); setSelId(c.id); }} />
        </div>}
        {tab === "enhance" && <div className="space-y-3">
          <button onClick={() => set({ auto: !o.auto })} data-testid="auto" className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-black ${o.auto ? "bg-fuchsia-500 text-white" : "bg-fuchsia-500/15 text-fuchsia-200"}`}><Wand2 size={16} />{o.auto ? "Auto Enhance ON" : "Auto Enhance (1 tap)"}</button>
          {o.auto && <Range label="Auto strength" value={o.autoAmount} min={0} max={100} onChange={(v) => set({ autoAmount: v })} />}
          <div><div className="mb-1 text-[10px] font-semibold text-slate-300">HD Upscale (save karte waqt)</div><div className="grid grid-cols-3 gap-2">{[1, 2, 4].map((s) => <button key={s} onClick={() => set({ scale: s })} data-testid={`scale-${s}`} className={`rounded-xl py-2.5 text-xs font-black ${o.scale === s ? "bg-violet-600" : "bg-white/5 text-slate-300"}`}>{s === 1 ? "Original" : `${s}× HD`}</button>)}</div></div>
          <Range label="Clarity / Sharpness" value={o.clarity} min={0} max={100} onChange={(v) => set({ clarity: v })} />
          <Range label="Denoise (grain kam)" value={o.denoise} min={0} max={100} onChange={(v) => set({ denoise: v })} />
          <div className="grid grid-cols-2 gap-2"><button onClick={removeBg} disabled={!file || !!cut} data-testid="remove-bg" className="flex items-center justify-center gap-1 rounded-xl bg-white/10 py-3 text-[10px] font-black disabled:opacity-40"><Scissors size={14} />{cut ? "Background hata hua" : "Remove Background"}</button>{cut && <button onClick={restoreBg} className="rounded-xl bg-white/5 py-3 text-[10px] font-black">Original wapas</button>}</div>
        </div>}
        {tab === "tone" && <div className="space-y-3"><div className="grid grid-cols-2 gap-x-4 gap-y-2">{[["brightness", "Brightness"], ["contrast", "Contrast"], ["saturation", "Saturation"], ["vibrance", "Vibrance"], ["warmth", "Warmth"], ["shadows", "Shadows"], ["highlights", "Highlights"]].map(([k, l]) => <Range key={k} label={l} value={o.adj[k]} onChange={(v) => setAdj(k, v)} />)}</div>
          <div className="grid grid-cols-3 gap-2">{LOOKS.map((l) => <button key={l.id} onClick={() => set({ look: l.id })} className={`rounded-xl border px-2 py-3 text-center text-[10px] font-black ${o.look === l.id ? "border-violet-400 bg-violet-500/15" : "border-white/10 bg-white/5"}`}>{l.name}</button>)}</div></div>}
        {tab === "crop" && <div className="space-y-3">
          <Range label="Zoom (photo)" value={o.zoom} min={100} max={300} onChange={(v) => set({ zoom: v })} />
          <div className="grid grid-cols-4 gap-2"><button onClick={() => set({ rotate: (o.rotate + 270) % 360, panX: 0, panY: 0 })} className="flex items-center justify-center gap-1 rounded-xl bg-white/5 py-2.5 text-[10px] font-black"><RotateCcw size={14} />L</button><button onClick={() => set({ rotate: (o.rotate + 90) % 360, panX: 0, panY: 0 })} className="flex items-center justify-center gap-1 rounded-xl bg-white/5 py-2.5 text-[10px] font-black"><RotateCw size={14} />R</button><button onClick={() => set({ flip: !o.flip })} className="flex items-center justify-center gap-1 rounded-xl bg-white/5 py-2.5 text-[10px] font-black"><FlipHorizontal size={14} />Flip</button><button onClick={() => set({ panX: 0, panY: 0 })} className="rounded-xl bg-white/5 py-2.5 text-[10px] font-black">Centre</button></div>
          <div className="text-[10px] text-slate-400">Zoom karke photo ko ungli se khiskao (text par nahi, photo par).</div>
        </div>}
      </div>
      <div className="grid grid-cols-4 gap-2 px-3 pt-1">
        <button onClick={() => pick.current?.click()} className="rounded-xl bg-white/5 py-2.5 text-[10px] font-black">Nayi photo</button>
        <button disabled={!changed && !hasAnyLook(o)} onClick={() => setO(DEFAULT_OPTS)} className="rounded-xl bg-white/5 py-2.5 text-[10px] font-black disabled:opacity-40">Reset</button>
        <button disabled={!!busy} onClick={download} data-testid="download" className="flex items-center justify-center gap-1 rounded-xl bg-emerald-500 py-2.5 text-[10px] font-black text-emerald-950 disabled:opacity-40"><Download size={14} />Save</button>
        <button disabled={!!busy} onClick={share} data-testid="share" className="flex items-center justify-center gap-1 rounded-xl bg-white/10 py-2.5 text-[10px] font-black disabled:opacity-40"><Share2 size={14} />Share</button>
      </div>
    </section>}
  </div>;
}
