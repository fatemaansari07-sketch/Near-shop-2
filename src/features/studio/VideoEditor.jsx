import React, { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Download, Film, Music2, Pause, Play, Plus, Scissors, Share2, Trash2, Type, X } from "lucide-react";
import { ACCENTS, AD_STYLES, BADGE_PRESETS, VIDEO_ADS, drawAdBg, drawLayer, drawSelection, hitTest, makeTheme, newBadgeLayer, newTextLayer, videoAdLayers, videoAdPlan } from "./overlay";
import LayerEditor from "./LayerEditor";
import { livePrice } from "./ShareSheet";
import { ASPECTS, FILTERS, MIN_CLIP, SPEEDS, TRANSITIONS, clipDur, clipStart, fmtTime, locate, makeBgClip, makeImageClip, makeVideoClip, moveClip, newId, sourceTime, splitClip, totalDur, transitionFx, trimClip } from "./timeline";

// VN-style video editor, free and fully in the browser: multi-clip timeline, trim, split, speed, volume, filters, transitions, text, music, export.
// Export is recorded in real time from a canvas (MediaRecorder), so a 30s video takes ~30s and the screen must stay on.
const PX = 46; // timeline pixels per second
const raf = () => new Promise((r) => requestAnimationFrame(r));
const once = (el, ev, ms = 6000) => new Promise((res) => { let d = false; const f = () => { if (!d) { d = true; el.removeEventListener(ev, f); res(); } }; el.addEventListener(ev, f); setTimeout(f, ms); });

async function readVideo(file) {
  const url = URL.createObjectURL(file); const v = document.createElement("video"); v.preload = "auto"; v.muted = true; v.playsInline = true; v.src = url;
  await once(v, "loadedmetadata", 10000);
  let d = v.duration;
  if (!Number.isFinite(d)) { v.currentTime = 1e6; await once(v, "timeupdate", 4000); d = v.duration; }
  if (!Number.isFinite(d) || d <= 0) { URL.revokeObjectURL(url); throw new Error(`${file.name}: ye video is browser me open nahi hua`); }
  const thumb = await frameThumb(v, Math.min(0.2, d / 2));
  return { url, duration: d, thumb, w: v.videoWidth, h: v.videoHeight };
}
async function frameThumb(v, t) {
  try { v.currentTime = t; await once(v, "seeked", 3000); const c = document.createElement("canvas"); c.width = 96; c.height = 96; const g = c.getContext("2d"); const s = Math.max(96 / v.videoWidth, 96 / v.videoHeight); g.drawImage(v, (96 - v.videoWidth * s) / 2, (96 - v.videoHeight * s) / 2, v.videoWidth * s, v.videoHeight * s); return c.toDataURL("image/jpeg", 0.6); } catch { return ""; }
}
const readImage = (file) => new Promise((res, rej) => { const url = URL.createObjectURL(file); const im = new Image(); im.onload = () => res({ url, im, thumb: url }); im.onerror = () => rej(new Error(`${file.name}: photo open nahi hui`)); im.src = url; });

export default function VideoEditor({ onShare, shop }) {
  const [clips, setClips] = useState([]);
  const [texts, setTexts] = useState([]);
  const [music, setMusic] = useState(null); // {url,name,volume}
  const [aspect, setAspect] = useState("9:16");
  const [sel, setSel] = useState(null);
  const [selText, setSelText] = useState(null);
  const [accent, setAccent] = useState(ACCENTS[1][1]);
  const [adStyle, setAdStyle] = useState("bar");
  const [adProduct, setAdProduct] = useState(""); const [adTpl, setAdTpl] = useState("new"); const [brand, setBrand] = useState(true);
  const boxes = useRef([]); const dragL = useRef(null);
  const [panel, setPanel] = useState(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [exp, setExp] = useState(null); // {progress} | {url,name,type}
  const [thumbs, setThumbs] = useState({});

  const S = useRef({}); S.current = { clips, texts, music, aspect, t, playing, accent, selText, brand };
  const cv = useRef(null), vid = useRef(null), aud = useRef(null), fileIn = useRef(null), musicIn = useRef(null);
  const imgs = useRef(new Map()); const eng = useRef({ ctx: null, dest: null, vGain: null, mGain: null, loaded: null, token: 0, running: false });
  const total = totalDur(clips);
  const [W, H] = ASPECTS[aspect];

  // ---------- drawing ----------
  const draw = useCallback((tt, g, w, h, withSel = true) => {
    const { clips: cs, texts: tx } = S.current; g.save(); g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    const loc = locate(cs, tt); const th = makeTheme(S.current.accent);
    if (loc && loc.clip.kind === "bg") {
      const { clip, local } = loc; const fx = transitionFx(clip.trans, local, clip.transDur);
      g.save(); g.globalAlpha = fx.alpha; g.translate(w / 2 + fx.dx * w, h / 2); g.scale(fx.scale, fx.scale); g.translate(-w / 2, -h / 2); drawAdBg(g, w, h, th, tt, clip.variant); g.restore();
      if (fx.flash > 0) { g.fillStyle = `rgba(255,255,255,${fx.flash})`; g.fillRect(0, 0, w, h); }
    } else if (loc) {
      const { clip, local } = loc; const fx = transitionFx(clip.trans, local, clip.transDur);
      const el = clip.kind === "video" ? vid.current : imgs.current.get(clip.id);
      const sw = clip.kind === "video" ? el?.videoWidth : el?.naturalWidth, sh = clip.kind === "video" ? el?.videoHeight : el?.naturalHeight;
      const ready = el && sw && (clip.kind === "image" || (el.readyState >= 2 && eng.current.loaded === clip.id));
      if (ready) {
        const kb = clip.kind === "image" ? 1 + 0.06 * (local / Math.max(0.5, clipDur(clip))) : 1; // slow zoom on photos
        const s = Math.max(w / sw, h / sh) * fx.scale * kb; g.globalAlpha = fx.alpha; g.filter = FILTERS.find((f) => f.id === clip.filter)?.css || "none";
        g.drawImage(el, w / 2 + fx.dx * w - (sw * s) / 2, h / 2 - (sh * s) / 2, sw * s, sh * s); g.filter = "none"; g.globalAlpha = 1;
      }
      if (fx.flash > 0) { g.fillStyle = `rgba(255,255,255,${fx.flash})`; g.fillRect(0, 0, w, h); }
    }
    const bx = [];
    for (const x of tx) { if (tt < x.start || tt > x.end || (!x.text && x.kind !== "brand")) continue; bx.push(drawLayer(g, w, h, x, th, x.anim ? (tt - x.start) / 0.45 : 1)); }
    if (S.current.brand && loc && loc.clip.kind !== "bg") drawLayer(g, w, h, { id: "wm", kind: "brand", x: 0.2, y: 0.05, size: 0.03 }, th); // NearShop logo on every video
    boxes.current = bx; if (withSel) { const b = bx.find((q) => q.id === S.current.selText); if (b) drawSelection(g, b); }
    g.restore();
  }, []);
  const paint = useCallback((tt) => { const c = cv.current; if (c) draw(tt, c.getContext("2d"), c.width, c.height); }, [draw]);
  useEffect(() => { paint(t); }, [aspect, clips, texts, W, H, accent, selText, brand]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- audio graph (needs a user gesture) ----------
  const ensureAudio = () => {
    const e = eng.current; if (e.ctx) { if (e.ctx.state === "suspended") e.ctx.resume(); return e; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return e;
    try {
      e.ctx = new AC(); e.dest = e.ctx.createMediaStreamDestination();
      e.vGain = e.ctx.createGain(); e.ctx.createMediaElementSource(vid.current).connect(e.vGain); e.vGain.connect(e.ctx.destination); e.vGain.connect(e.dest);
      e.mGain = e.ctx.createGain(); e.ctx.createMediaElementSource(aud.current).connect(e.mGain); e.mGain.connect(e.ctx.destination); e.mGain.connect(e.dest);
    } catch { e.ctx = null; }
    return e;
  };

  // load right clip into the single <video>, seek and (optionally) start playback
  const prepare = useCallback(async (clip, local, play) => {
    const e = eng.current; const v = vid.current;
    if (clip.kind !== "video") { v.pause(); return; }
    if (e.loaded !== clip.id) { e.loaded = null; v.src = clip.url; await once(v, "loadeddata", 8000); e.loaded = clip.id; }
    v.playbackRate = Math.min(16, Math.max(0.0625, clip.speed)); if (e.vGain) e.vGain.gain.value = clip.volume;
    const want = sourceTime(clip, local);
    if (!play || Math.abs(v.currentTime - want) > 0.3) { v.currentTime = want; await once(v, "seeked", 3000); }
    v.muted = !e.ctx && clip.volume === 0; if (play) { try { await v.play(); } catch { /* autoplay blocked */ } } else v.pause();
  }, []);
  const syncMusic = (tt, play) => {
    const m = S.current.music, a = aud.current; if (!m || !a) return; const e = eng.current; if (e.mGain) e.mGain.gain.value = m.volume;
    if (a.src !== m.url) { a.src = m.url; a.loop = true; }
    try { if (play && a.duration) { a.currentTime = tt % a.duration; a.play().catch(() => {}); } else a.pause(); } catch { /* ignore */ }
  };

  // ---------- playback / export loop ----------
  const run = useCallback(async (from, rec) => {
    const e = eng.current; const token = ++e.token; e.running = true; setPlaying(true);
    const total0 = totalDur(S.current.clips); let tt = from >= total0 - 0.05 ? 0 : from; let lastId = null; let base = performance.now() - tt * 1000;
    syncMusic(tt, true);
    while (e.token === token) {
      const loc = locate(S.current.clips, tt); if (!loc) break;
      if (loc.clip.id !== lastId) { lastId = loc.clip.id; await prepare(loc.clip, loc.local, true); base = performance.now() - tt * 1000; if (e.token !== token) break; }
      else if (loc.clip.kind === "video") { const v = vid.current; if (v.paused && !v.ended) v.play().catch(() => {}); }
      const c = cv.current; draw(tt, c.getContext("2d"), c.width, c.height, !rec); setT(tt);
      if (rec) rec.onProgress?.(tt / total0);
      if (tt >= total0) break; await raf(); tt = Math.min(total0, (performance.now() - base) / 1000);
    }
    if (e.token === token) { e.running = false; vid.current?.pause(); aud.current?.pause(); setPlaying(false); if (!rec) setT(Math.min(tt, total0)); }
    return e.token === token;
  }, [draw, prepare]);
  const stop = () => { eng.current.token++; eng.current.running = false; vid.current?.pause(); aud.current?.pause(); setPlaying(false); };
  const togglePlay = () => { if (!clips.length) return; if (playing) { stop(); return; } ensureAudio(); run(t, null); };
  const seek = async (tt) => {
    if (playing) stop(); setT(tt); const loc = locate(S.current.clips, tt); if (!loc) return;
    await prepare(loc.clip, loc.local, false); paint(tt);
  };
  useEffect(() => () => { eng.current.token++; imgs.current.clear(); }, []);

  // ---------- importing ----------
  const addFiles = async (files) => {
    const list = Array.from(files || []).filter((f) => /^(video|image)\//.test(f.type)); if (!list.length) { setNote("Video ya photo choose karein."); return; }
    setBusy("Clips add ho rahi hain…"); setNote(""); const added = [];
    for (const f of list.slice(0, 12)) {
      try {
        if (f.type.startsWith("video/")) { const r = await readVideo(f); const c = makeVideoClip({ url: r.url, name: f.name, duration: r.duration }); added.push(c); setThumbs((p) => ({ ...p, [c.id]: r.thumb })); }
        else { const r = await readImage(f); const c = makeImageClip({ url: r.url, name: f.name }); imgs.current.set(c.id, r.im); added.push(c); setThumbs((p) => ({ ...p, [c.id]: r.thumb })); }
      } catch (e) { setNote(e.message); }
    }
    setBusy(""); if (!added.length) return;
    const first = S.current.clips.length === 0; setClips((p) => [...p, ...added]); setSel(added[0].id);
    if (first) { const c = added[0]; await prepare(c, 0, false); setT(0); setTimeout(() => paint(0), 50); }
  };

  // ---------- editing ----------
  const idx = clips.findIndex((c) => c.id === sel); const cur = clips[idx];
  const patch = (p) => setClips((cs) => cs.map((c) => (c.id === sel ? { ...c, ...p } : c)));
  const doSplit = () => { const loc = locate(clips, t); if (!loc) return; const r = splitClip(loc.clip, loc.local); if (!r) { setNote("Split ke liye playhead clip ke beech me rakhein."); return; } setClips((cs) => cs.flatMap((c) => (c.id === loc.clip.id ? r : [c]))); if (r[1].kind === "image") imgs.current.set(r[1].id, imgs.current.get(loc.clip.id)); setThumbs((p) => ({ ...p, [r[1].id]: p[loc.clip.id] })); setSel(r[1].id); };
  const doDup = () => { if (!cur) return; const n = { ...cur, id: newId() }; if (cur.kind === "image") imgs.current.set(n.id, imgs.current.get(cur.id)); setThumbs((p) => ({ ...p, [n.id]: p[cur.id] })); setClips((cs) => { const a = cs.slice(); a.splice(idx + 1, 0, n); return a; }); setSel(n.id); };
  const doDel = () => { if (!cur) return; const rest = clips.filter((c) => c.id !== cur.id); setClips(rest); setSel(rest[Math.min(idx, rest.length - 1)]?.id || null); setT(0); eng.current.loaded = eng.current.loaded === cur.id ? null : eng.current.loaded; };
  const addText = () => { const st = Math.min(t, Math.max(0, total - 0.5)); const n = { ...newTextLayer(), start: st, end: Math.max(st + 3, Math.min(total, st + 4)) }; setTexts((p) => [...p, n]); setSelText(n.id); setPanel("text"); };
  const addBadge = (label) => { const n = { ...newBadgeLayer(label), start: 0, end: 1e6 }; setTexts((p) => [...p, n]); setSelText(n.id); setPanel("text"); };
  const tx = texts.find((x) => x.id === selText); const patchText = (nl) => setTexts((a) => a.map((x) => (x.id === nl.id ? nl : x)));
  const products = (shop?.products || []).filter((q) => !q.archived_at); const adProd = products.find((q) => q.id === adProduct) || null;
  const makeAd = () => { const lp = livePrice(adProd); const d = { name: adProd?.name || "", price: adProd ? lp.now : 0, old: adProd ? lp.old : 0, pct: lp.pct, flash: lp.flash, shop: shop?.name || "", hidePrice: !!shop?.hideProductPrices }; const ls = videoAdLayers(adStyle, d); setTexts((p) => [...p.filter((x) => !x.ad), ...ls.map((l) => ({ ...l, ad: true }))]); setSelText(null); setNote("Ad ke text lag gaye ✓ — kisi text ko ungli se khiskao ya Text tool se badlo."); };
  const makeAdVideo = async () => {
    if (busy) return; const plan = videoAdPlan(adTpl, { name: adProd?.name || "", price: adProd ? livePrice(adProd).now : 0, old: adProd ? livePrice(adProd).old : 0, pct: adProd ? livePrice(adProd).pct : 0, flash: adProd ? livePrice(adProd).flash : false, shop: shop?.name || "", phone: shop?.phone || "", hidePrice: !!shop?.hideProductPrices });
    let media = S.current.clips.filter((c) => !c.ad);
    if (!media.length && !adProd) { setNote("Pehle product chuno, ya apni video / photos jodo."); return; }
    setBusy("Ad ban raha hai…"); setNote("");
    try {
      if (!media.length && adProd?.imageUrl) {
        try { const r = await fetch(adProd.imageUrl, { mode: "cors" }); if (!r.ok) throw new Error("x"); const b = await r.blob(); const im = await readImage(new File([b], `${adProd.name}.jpg`, { type: b.type || "image/jpeg" })); const c = { ...makeImageClip({ url: im.url, name: adProd.name, dur: 2.8 }), ad: true }; imgs.current.set(c.id, im.im); setThumbs((p) => ({ ...p, [c.id]: im.thumb })); media = [c]; }
        catch { setNote("Product photo nahi aayi — sirf text-ad ban gaya. Apni photo jodkar dobara banayein."); }
      }
      const tr = ["zoom", "slide", "fade", "flash"]; const intro = makeBgClip({ dur: plan.intro.dur, variant: plan.variant, name: "Intro" });
      const mids = media.map((c, i) => ({ ...c, trans: tr[i % tr.length], filter: c.filter === "none" ? "vivid" : c.filter, ...(c.kind === "image" ? { dur: 2.6 } : {}) }));
      const price = plan.price ? { ...makeBgClip({ dur: plan.price.dur, variant: plan.variant, name: "Price" }), trans: "slide" } : null; const outro = { ...makeBgClip({ dur: plan.outro.dur, variant: plan.variant, name: "Outro" }), trans: "fade" };
      const all = [intro, ...mids, ...(price ? [price] : []), outro]; let acc = 0; const at = (c) => { const a = acc; acc += clipDur(c); return [a, acc]; };
      const win = (ls, [a, b]) => ls.map((l) => ({ ...l, id: `${l.id}`, start: a, end: b, ad: true }));
      const tx = [...win(plan.intro.layers, at(intro)), ...(() => { const a0 = acc; mids.forEach((c) => at(c)); return mids.length ? win(plan.media.layers, [a0, acc]) : []; })(), ...(price ? win(plan.price.layers, at(price)) : []), ...win(plan.outro.layers, at(outro))];
      setClips(all); setTexts((p) => [...p.filter((x) => !x.ad), ...tx]); setAccent(plan.accent); setAspect("9:16"); setSel(intro.id); setSelText(null); setT(0); setPanel("ad");
      eng.current.loaded = null; setNote((n) => n || "Ad ban gaya ✓ — Play dabao. Kisi bhi text ko khiskao / badlo, phir Export.");
      setTimeout(() => seek(0), 80);
    } catch (e) { setNote(e?.message || "Ad nahi bana."); } finally { setBusy(""); }
  };
  const autoReel = () => { const tr = ["zoom", "fade", "slide", "flash"]; setClips((cs) => cs.map((c, i) => ({ ...c, trans: i === 0 ? "none" : tr[i % tr.length], filter: c.filter === "none" ? "vivid" : c.filter, ...(c.kind === "image" ? { dur: 2.5 } : {}) }))); setNote("Auto Reel lag gaya: transitions + filter + photo 2.5s."); };
  const toCv = (e) => { const r = cv.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * cv.current.width, ((e.clientY - r.top) / r.height) * cv.current.height]; };
  const pDown = (e) => { if (!clips.length || exp?.progress !== undefined) return; const [px, py] = toCv(e); const id = hitTest(boxes.current, px, py); if (!id) { setSelText(null); return; } const l = texts.find((q) => q.id === id); cv.current.setPointerCapture?.(e.pointerId); setSelText(id); setPanel("text"); dragL.current = { id, dx: px - l.x * cv.current.width, dy: py - l.y * cv.current.height }; };
  const pMove = (e) => { const d = dragL.current; if (!d) return; const [px, py] = toCv(e); const W0 = cv.current.width, H0 = cv.current.height; setTexts((a) => a.map((x) => (x.id === d.id ? { ...x, x: Math.min(1, Math.max(0, (px - d.dx) / W0)), y: Math.min(1, Math.max(0, (py - d.dy) / H0)) } : x))); };
  const pUp = () => { dragL.current = null; };
  const pickMusic = (f) => { if (!f || !f.type.startsWith("audio/")) return; if (music?.url) URL.revokeObjectURL(music.url); setMusic({ url: URL.createObjectURL(f), name: f.name, volume: 0.8 }); setPanel("music"); };

  // ---------- export ----------
  const doExport = async () => {
    if (!clips.length) return; if (!window.MediaRecorder || !window.HTMLCanvasElement.prototype.captureStream) { setNote("Is browser me video export supported nahi. Chrome use karein."); return; }
    stop(); const e = ensureAudio(); const c = cv.current;
    const mime = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    if (!mime) { setNote("Video recording is browser me supported nahi."); return; }
    setExp({ progress: 0 }); setPanel("export");
    const stream = c.captureStream(30); if (e.dest) e.dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    const chunks = []; const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
    rec.ondataavailable = (ev) => { if (ev.data?.size) chunks.push(ev.data); }; const stopped = new Promise((r) => { rec.onstop = r; });
    rec.start(500);
    let completed = false;
    try { completed = await run(0, { onProgress: (p) => setExp({ progress: p }) }); } finally { await new Promise((r) => setTimeout(r, 300)); if (rec.state !== "inactive") rec.stop(); await stopped; stream.getTracks().forEach((tr) => tr.stop()); }
    if (!completed) { setExp(null); setNote("Export beech me ruk gaya."); return; }
    const type = mime.startsWith("video/mp4") ? "video/mp4" : "video/webm"; const blob = new Blob(chunks, { type });
    if (!blob.size) { setExp(null); setNote("Export khali raha. Dobara try karein."); return; }
    setExp({ url: URL.createObjectURL(blob), type, name: `nearshop-video.${type === "video/mp4" ? "mp4" : "webm"}`, size: blob.size });
  };
  const saveExp = () => { const a = document.createElement("a"); a.href = exp.url; a.download = exp.name; a.click(); };
  const shareExp = async () => { if (onShare) { onShare({ kind: "video", caption: "", getFile: async () => new File([await (await fetch(exp.url)).blob()], exp.name, { type: exp.type }) }); return; } try { const b = await (await fetch(exp.url)).blob(); const f = new File([b], exp.name, { type: exp.type }); if (navigator.share && navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: "NearShop video" }); else saveExp(); } catch (err) { if (err.name !== "AbortError") setNote("Share nahi hua."); } };

  const Chip = ({ on, children, ...p }) => <button {...p} className={`shrink-0 rounded-full px-3 py-2 text-[10px] font-extrabold ${on ? "bg-white text-slate-950" : "bg-white/5 text-slate-300"}`}>{children}</button>;
  const Range = ({ label, value, min, max, step = 0.1, onChange, fmt = (v) => v }) => <label className="block text-[10px] font-semibold text-slate-300"><div className="flex justify-between"><span>{label}</span><span className="text-slate-500">{fmt(value)}</span></div><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-violet-500" /></label>;
  const tool = (id, icon, label, fn, off) => <button key={id} disabled={off} onClick={fn || (() => setPanel(panel === id ? null : id))} className={`flex min-w-[58px] shrink-0 flex-col items-center gap-1 rounded-xl px-2 py-2 text-[9px] font-black disabled:opacity-30 ${panel === id ? "bg-violet-600" : "bg-white/5"}`}>{icon}{label}</button>;

  return <div className="flex min-h-0 flex-1 flex-col bg-[#0d1018]" data-testid="video-editor">
    <input ref={fileIn} type="file" accept="video/*,image/*" multiple className="hidden" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} data-testid="clip-input" />
    <input ref={musicIn} type="file" accept="audio/*" className="hidden" onChange={(e) => { pickMusic(e.target.files?.[0]); e.target.value = ""; }} data-testid="music-input" />
    <video ref={vid} playsInline preload="auto" className="hidden" />
    <audio ref={aud} className="hidden" />
    <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-3 py-2">
      <canvas ref={cv} width={W} height={H} data-testid="preview" onPointerDown={pDown} onPointerMove={pMove} onPointerUp={pUp} onPointerCancel={pUp} className="max-h-full max-w-full rounded-xl bg-black object-contain shadow-2xl" style={{ aspectRatio: `${W}/${H}`, touchAction: "none" }} />
      {!clips.length && <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center"><div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-orange-500 to-pink-600"><Film size={30} /></div><div className="mt-3 text-lg font-black">Video Editor</div><p className="mt-1 text-[11px] text-slate-400">Video ya photos jodo, trim/split karo, text aur music lagao, phir export. Sab free, phone me hi.</p><button onClick={() => fileIn.current?.click()} className="mt-4 rounded-xl bg-white px-5 py-3 text-xs font-black text-slate-950">+ Video / Photos chuno</button><button onClick={() => setPanel("ad")} data-testid="open-admaker" className="mt-2 rounded-xl bg-gradient-to-r from-orange-500 to-pink-600 px-5 py-3 text-xs font-black">🎬 Ad Maker — product se video ad</button></div>}
      {busy && <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60 text-xs font-bold">{busy}</div>}
    </div>
    {(clips.length > 0 || panel === "ad") && <section className="shrink-0 border-t border-white/10 bg-[#10131d] pb-[max(env(safe-area-inset-bottom),8px)]">
      {note && <div className="mx-3 mt-2 flex justify-between rounded-lg bg-violet-500/15 px-3 py-2 text-[10px] font-semibold text-violet-200"><span>{note}</span><button onClick={() => setNote("")}><X size={12} /></button></div>}
      <div className="flex items-center gap-2 px-3 pt-2">
        <button onClick={togglePlay} data-testid="play" className="rounded-full bg-white p-2.5 text-slate-950">{playing ? <Pause size={16} /> : <Play size={16} />}</button>
        <div className="font-mono text-[11px]" data-testid="time">{fmtTime(t)} / {fmtTime(total)}</div>
        <div className="ml-auto flex gap-1">{Object.keys(ASPECTS).map((a) => <button key={a} onClick={() => setAspect(a)} className={`rounded-lg px-2 py-1.5 text-[9px] font-black ${aspect === a ? "bg-violet-600" : "bg-white/5 text-slate-400"}`}>{a}</button>)}</div>
      </div>
      <input type="range" min="0" max={Math.max(0.1, total)} step="0.01" value={Math.min(t, total)} onChange={(e) => seek(Number(e.target.value))} aria-label="Timeline" data-testid="scrub" className="mt-1 w-full px-3 accent-red-500" />
      <div className="overflow-x-auto px-3 pb-1">
        <div className="relative flex gap-0.5" style={{ width: Math.max(total * PX + 70, 120) }} data-testid="timeline">
          {clips.map((c, i) => <button key={c.id} onClick={() => { setSel(c.id); seek(clipStart(clips, i)); }} data-testid={`clip-${i}`} className={`relative h-14 shrink-0 overflow-hidden rounded-lg border-2 ${sel === c.id ? "border-violet-400" : "border-transparent"}`} style={{ width: Math.max(28, clipDur(c) * PX), background: thumbs[c.id] ? `url(${thumbs[c.id]}) center/cover` : c.kind === "bg" ? `linear-gradient(135deg,${accent},#111)` : "#222" }}>{c.kind === "bg" && <span className="absolute inset-0 flex items-center justify-center text-[9px] font-black text-white/90">{c.name}</span>}<span className="absolute bottom-0 left-0 rounded-tr bg-black/70 px-1 text-[8px] font-bold">{clipDur(c).toFixed(1)}s{c.speed !== 1 ? ` · ${c.speed}×` : ""}</span>{c.trans !== "none" && <span className="absolute left-0 top-0 bg-violet-600/80 px-1 text-[7px] font-black">{c.trans}</span>}</button>)}
          <button onClick={() => fileIn.current?.click()} data-testid="add-clip" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-white/30"><Plus size={18} /></button>
          <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-red-500" style={{ left: Math.min(t, total) * PX }} />
        </div>
        {(texts.length > 0 || music) && <div className="relative mt-1 h-5" style={{ width: Math.max(total * PX + 70, 120) }}>
          {texts.map((x) => <button key={x.id} onClick={() => { setSelText(x.id); setPanel("text"); }} className={`absolute h-4 truncate rounded px-1 text-[8px] font-black ${selText === x.id ? "bg-amber-400 text-black" : "bg-amber-500/60"}`} style={{ left: x.start * PX, width: Math.max(24, (x.end - x.start) * PX) }}>T {x.text}</button>)}
          {music && <div className="absolute bottom-0 h-1.5 rounded bg-emerald-500/70" style={{ left: 0, width: total * PX }} />}
        </div>}
      </div>
      <div className="flex gap-1 overflow-x-auto px-3 pb-2">
        {tool("add", <Plus size={16} />, "Add", () => fileIn.current?.click())}
        {tool("trim", <Scissors size={16} />, "Trim", null, !cur)}
        {tool("split", <Scissors size={16} className="rotate-90" />, "Split", doSplit, !cur)}
        {tool("speed", <span className="text-sm leading-4">⚡</span>, "Speed", null, !cur || cur.kind !== "video")}
        {tool("volume", <span className="text-sm leading-4">🔊</span>, "Volume", null, !cur || cur.kind !== "video")}
        {tool("filter", <span className="text-sm leading-4">🎨</span>, "Filter", null, !cur)}
        {tool("trans", <span className="text-sm leading-4">✨</span>, "Transition", null, !cur)}
        {tool("ad", <span className="text-sm leading-4">🎬</span>, "Ad Maker", null)}
        {tool("brand", <span className="text-sm leading-4">📍</span>, brand ? "Logo ON" : "Logo OFF", () => setBrand((b) => !b))}
        {tool("auto", <span className="text-sm leading-4">⚡</span>, "Auto Reel", autoReel)}
        {tool("text", <Type size={16} />, "Text", addText)}
        {tool("music", <Music2 size={16} />, "Music", () => (music ? setPanel(panel === "music" ? null : "music") : musicIn.current?.click()))}
        {tool("move", <span className="text-sm leading-4">↔</span>, "Move", null, !cur)}
        {tool("dup", <Copy size={16} />, "Copy", doDup, !cur)}
        {tool("del", <Trash2 size={16} />, "Delete", doDel, !cur)}
        <button onClick={doExport} disabled={!!exp && exp.progress !== undefined} data-testid="export" className="ml-1 flex min-w-[64px] shrink-0 flex-col items-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-[9px] font-black text-emerald-950 disabled:opacity-50"><Download size={16} />Export</button>
      </div>
      {panel && <div className="max-h-[24dvh] overflow-y-auto border-t border-white/10 px-3 py-3" data-testid={`panel-${panel}`}>
        {panel === "trim" && cur && (cur.kind === "video"
          ? <div className="space-y-3"><Range label="Start" value={+cur.inT.toFixed(2)} min={0} max={cur.srcDur} step={0.05} fmt={(v) => `${v.toFixed(1)}s`} onChange={(v) => setClips((cs) => cs.map((c) => (c.id === sel ? trimClip(c, { inT: v }) : c)))} /><Range label="End" value={+cur.outT.toFixed(2)} min={0} max={cur.srcDur} step={0.05} fmt={(v) => `${v.toFixed(1)}s`} onChange={(v) => setClips((cs) => cs.map((c) => (c.id === sel ? trimClip(c, { outT: v }) : c)))} /><div className="text-[10px] text-slate-500">Clip length: {clipDur(cur).toFixed(1)}s (min {MIN_CLIP}s)</div></div>
          : <Range label="Photo duration" value={cur.dur} min={MIN_CLIP} max={15} step={0.1} fmt={(v) => `${v.toFixed(1)}s`} onChange={(v) => setClips((cs) => cs.map((c) => (c.id === sel ? trimClip(c, { dur: v }) : c)))} />)}
        {panel === "speed" && cur && <div className="flex gap-2 overflow-x-auto">{SPEEDS.map((s) => <Chip key={s} on={cur.speed === s} onClick={() => patch({ speed: s })}>{s}×</Chip>)}</div>}
        {panel === "volume" && cur && <div className="space-y-2"><Range label="Clip volume" value={Math.round(cur.volume * 100)} min={0} max={100} step={1} fmt={(v) => `${v}%`} onChange={(v) => patch({ volume: v / 100 })} /><Chip on={cur.volume === 0} onClick={() => patch({ volume: cur.volume === 0 ? 1 : 0 })}>{cur.volume === 0 ? "Unmute" : "Mute"}</Chip></div>}
        {panel === "filter" && cur && <div className="flex gap-2 overflow-x-auto">{FILTERS.map((f) => <Chip key={f.id} on={cur.filter === f.id} onClick={() => patch({ filter: f.id })}>{f.name}</Chip>)}</div>}
        {panel === "trans" && cur && <div><div className="mb-2 text-[10px] text-slate-400">Is clip ke shuru me lagega</div><div className="flex gap-2 overflow-x-auto">{TRANSITIONS.map(([id, l]) => <Chip key={id} on={cur.trans === id} onClick={() => patch({ trans: id })}>{l}</Chip>)}</div></div>}
        {panel === "move" && cur && <div className="flex gap-2"><Chip onClick={() => setClips((cs) => moveClip(cs, idx, -1))}>◀ Pehle</Chip><Chip onClick={() => setClips((cs) => moveClip(cs, idx, 1))}>Baad me ▶</Chip></div>}
        {panel === "text" && <div className="space-y-3"><div className="flex gap-1.5 overflow-x-auto pb-1">{BADGE_PRESETS.map((q) => <button key={q} onClick={() => addBadge(q.replace(" ", "\n").slice(0, 14))} className="shrink-0 rounded-full bg-white/10 px-3 py-2 text-[10px] font-black">+ {q}</button>)}</div><LayerEditor layer={tx || null} total={total} onChange={patchText} onDelete={() => { setTexts((a2) => a2.filter((x) => x.id !== selText)); setSelText(null); }} onDuplicate={() => { const c = { ...tx, id: `${tx.id}c${Date.now() % 1e5}`, x: Math.min(0.9, tx.x + 0.05), y: Math.min(0.9, tx.y + 0.05) }; setTexts((a2) => [...a2, c]); setSelText(c.id); }} /></div>}
        {panel === "ad" && <div className="space-y-3" data-testid="panel-ad"><div className="text-[11px] font-bold text-slate-200">🎬 Ad Maker — intro, product, price aur outro (NearShop logo ke saath) khud ban jayega</div>
          <select value={adProduct} onChange={(e) => setAdProduct(e.target.value)} data-testid="ad-product" className="w-full rounded-xl bg-white/10 px-3 py-2.5 text-xs text-white">{[<option key="" value="" className="text-black">Product chuno…</option>, ...products.map((q) => <option key={q.id} value={q.id} className="text-black">{q.name}</option>)]}</select>
          <div className="flex gap-2 overflow-x-auto">{VIDEO_ADS.map((a) => <Chip key={a.id} on={adTpl === a.id} data-testid={`adtpl-${a.id}`} onClick={() => { setAdTpl(a.id); setAccent(a.accent); }}>{a.name}</Chip>)}</div>
          <div className="flex items-center gap-1.5 overflow-x-auto"><span className="text-[10px] text-slate-400">Colour</span>{ACCENTS.map(([id, c]) => <button key={id} onClick={() => setAccent(c)} aria-label={id} className={`h-7 w-7 shrink-0 rounded-full border-2 ${accent === c ? "border-white" : "border-transparent"}`} style={{ background: c }} />)}</div>
          <button onClick={makeAdVideo} disabled={!!busy} data-testid="make-ad-video" className="w-full rounded-xl bg-gradient-to-r from-orange-500 to-pink-600 py-3 text-xs font-black disabled:opacity-50">🎬 Ad banao</button>
          <p className="text-[10px] text-slate-400">Apni video / photos pehle jodi hain to wahi ad ke beech me lagengi, nahi to product ki photo li jayegi.</p>
          <details className="rounded-xl bg-white/5 p-2"><summary className="text-[10px] font-bold text-slate-300">Sirf price / offer overlay lagana hai</summary><div className="mt-2 space-y-2"><div className="flex gap-2 overflow-x-auto">{AD_STYLES.map(([id, l]) => <Chip key={id} on={adStyle === id} onClick={() => setAdStyle(id)}>{l}</Chip>)}</div><button onClick={makeAd} data-testid="make-ad" className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-black text-emerald-950">Overlay lagao</button></div></details></div>}
        {panel === "music" && music && <div className="space-y-2"><div className="truncate text-[11px] font-bold">🎵 {music.name}</div><Range label="Music volume" value={Math.round(music.volume * 100)} min={0} max={100} step={1} fmt={(v) => `${v}%`} onChange={(v) => { setMusic((m) => ({ ...m, volume: v / 100 })); if (eng.current.mGain) eng.current.mGain.gain.value = v / 100; }} /><div className="flex gap-2"><Chip onClick={() => musicIn.current?.click()}>Badlo</Chip><Chip onClick={() => { URL.revokeObjectURL(music.url); setMusic(null); setPanel(null); aud.current?.pause(); }}>Hatao</Chip></div></div>}
        {panel === "export" && exp && (exp.progress !== undefined
          ? <div className="text-center"><div className="text-xs font-black">Video ban rahi hai… {Math.round(exp.progress * 100)}%</div><div className="mt-2 h-2 overflow-hidden rounded bg-white/10"><div className="h-full bg-emerald-500" style={{ width: `${exp.progress * 100}%` }} /></div><p className="mt-2 text-[10px] text-slate-400">Real-time recording hai: screen on rakhein aur is tab ko band na karein.</p><button onClick={stop} className="mt-2 text-[10px] font-black text-red-400">Cancel</button></div>
          : <div className="space-y-2"><video src={exp.url} controls playsInline className="mx-auto max-h-[16dvh] rounded-lg bg-black" data-testid="result" /><div className="text-center text-[10px] text-slate-400">{exp.name} · {(exp.size / 1048576).toFixed(1)} MB</div><div className="grid grid-cols-2 gap-2"><button onClick={saveExp} data-testid="save-result" className="flex items-center justify-center gap-1 rounded-xl bg-emerald-500 py-3 text-xs font-black text-emerald-950"><Download size={14} />Save</button><button onClick={shareExp} className="flex items-center justify-center gap-1 rounded-xl bg-white/10 py-3 text-xs font-black"><Share2 size={14} />Share + Product</button></div></div>)}
      </div>}
    </section>}
  </div>;
}
