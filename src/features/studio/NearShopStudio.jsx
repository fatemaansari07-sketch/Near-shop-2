import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Camera, Check, Download, Image as ImageIcon, Plus, RotateCcw, Share2, SlidersHorizontal, Video, X, Wand2, Sparkles, Store, Send, Music2, Layers, Palette } from "lucide-react";
import { supabase } from "../../supabaseClient";
import { uploadProductImage } from "../../lib/uploadImage";
import { isPromotionActive } from "../promotions/promotionService";

const THEMES = [
  { id: "ivory", name: "Luxury Ivory", bg: "#f5efe5", ink: "#29231d", accent: "#b58a4b" },
  { id: "black", name: "Premium Black", bg: "#111827", ink: "#ffffff", accent: "#e7bd72" },
  { id: "rose", name: "Rose Gold", bg: "#f8e9e8", ink: "#542d38", accent: "#bd7882" },
  { id: "mint", name: "Fresh Mint", bg: "#e3f2ec", ink: "#163d32", accent: "#39836b" },
  { id: "blue", name: "Royal Blue", bg: "#e8eef9", ink: "#172c55", accent: "#5579c8" },
  { id: "sunset", name: "Festive", bg: "#fff0d9", ink: "#672d16", accent: "#d66b32" },
];
const FILTERS = [
  { id: "normal", name: "Original", css: "none" },
  { id: "bright", name: "Bright", css: "brightness(1.12) saturate(1.12)" },
  { id: "warm", name: "Warm", css: "sepia(.18) saturate(1.2)" },
  { id: "cool", name: "Cool", css: "saturate(.9) hue-rotate(8deg)" },
  { id: "pop", name: "Pop", css: "contrast(1.16) saturate(1.28)" },
  { id: "mono", name: "Mono", css: "grayscale(1) contrast(1.08)" },
];
const money = (v) => `₹${Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const imgFrom = (src) => new Promise((resolve, reject) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => resolve(im); im.onerror = reject; im.src = src; });
const fileFromBlob = (blob, name, type) => new File([blob], name, { type });

export default function NearShopStudio({ user, shop: initialShop, shops = [], onBack, onPostSuccess }) {
  const [shopId, setShopId] = useState(initialShop?.id || shops[0]?.id || "");
  const shop = shops.find((s) => s.id === shopId) || initialShop || shops[0] || null;
  const products = (shop?.products || []).filter((p) => !p.archived_at);
  const [productId, setProductId] = useState("");
  const selectedProduct = products.find((p) => p.id === productId) || null;
  const promo = selectedProduct?.promotion;
  const oldPrice = Number(selectedProduct?.price || 0);
  const pct = isPromotionActive(promo) && ["discount", "flash"].includes(promo.type) ? Number(promo.discount || 0) : 0;
  const newPrice = selectedProduct ? (pct > 0 ? oldPrice * (1 - pct / 100) : (isPromotionActive(promo) && ["discount", "flash"].includes(promo.type) && promo.newPrice != null ? Number(promo.newPrice) : oldPrice)) : 0;
  const hasDiscount = !!selectedProduct && newPrice < oldPrice;

  const [mode, setMode] = useState("photo");
  const [files, setFiles] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [subjectUrl, setSubjectUrl] = useState("");
  const [themeId, setThemeId] = useState("ivory");
  const [template, setTemplate] = useState("hero");
  const [headline, setHeadline] = useState("NEW ARRIVAL");
  const [subline, setSubline] = useState("Just landed · Shop now");
  const [manualPrice, setManualPrice] = useState("");
  const [manualOldPrice, setManualOldPrice] = useState("");
  const [filterId, setFilterId] = useState("normal");
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [transition, setTransition] = useState("crossfade");
  const [reelFilter, setReelFilter] = useState("pop");
  const [duration, setDuration] = useState(2.8);
  const [musicFile, setMusicFile] = useState(null);
  const [musicName, setMusicName] = useState("");
  const [cutoutReady, setCutoutReady] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const fileInput = useRef(null);
  const cameraInput = useRef(null);
  const reelInput = useRef(null);
  const musicInput = useRef(null);
  const canvasRef = useRef(null);
  const previewUrls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  const currentPreview = previewUrls[activeIndex] || "";
  const theme = THEMES.find((t) => t.id === themeId) || THEMES[0];
  const filter = FILTERS.find((f) => f.id === filterId)?.css || "none";

  useEffect(() => () => previewUrls.forEach((u) => URL.revokeObjectURL(u)), [previewUrls]);
  useEffect(() => { setShopId(initialShop?.id || shops[0]?.id || ""); }, [initialShop?.id]);
  useEffect(() => { setProductId(""); }, [shopId]);
  useEffect(() => { setSubjectUrl(""); setCutoutReady(false); }, [currentPreview]);
  useEffect(() => () => { if (videoUrl) URL.revokeObjectURL(videoUrl); }, [videoUrl]);

  const chooseFiles = (list, reel = false) => {
    const picked = Array.from(list || []).filter((f) => f.type.startsWith("image/")).slice(0, reel ? 8 : 1);
    if (!picked.length) return;
    setFiles(picked); setActiveIndex(0); setMode(reel ? "reel" : "photo"); setVideoUrl(""); setNotice(`${picked.length} photo${picked.length > 1 ? "s" : ""} ready.`);
  };

  const removeBg = async () => {
    if (!files[activeIndex]) return;
    setBusy(true); setNotice("AI background remove ho raha hai. Pehli baar model download hone me time lag sakta hai…");
    try {
      const mod = await import("@imgly/background-removal");
      const remove = mod.default || mod;
      const blob = await remove(files[activeIndex], { model: "isnet_quint8", output: { format: "image/png", quality: 0.95 } });
      const url = URL.createObjectURL(blob);
      setSubjectUrl((old) => { if (old) URL.revokeObjectURL(old); return url; });
      setCutoutReady(true); setNotice("Background remove ho gaya. Ab premium background choose karo.");
    } catch (e) {
      setNotice(`Background remove nahi ho paya: ${e?.message || "model load failed"}. Internet connection check karke dobara try karein.`);
    } finally { setBusy(false); }
  };

  const drawCreative = async (canvas) => {
    const src = subjectUrl || currentPreview;
    if (!src) throw new Error("Pehle Gallery ya Camera se photo choose karo.");
    const im = await imgFrom(src);
    const ctx = canvas.getContext("2d");
    canvas.width = 1080; canvas.height = 1350;
    const grad = ctx.createLinearGradient(0, 0, 1080, 1350);
    grad.addColorStop(0, theme.bg); grad.addColorStop(1, theme.id === "black" ? "#273449" : "#ffffff");
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 1080, 1350);
    ctx.fillStyle = theme.accent; ctx.fillRect(72, 68, 92, 7);
    ctx.fillStyle = theme.ink; ctx.textAlign = "left";
    ctx.font = "700 30px Arial"; ctx.fillText((shop?.name || "NEARSHOP STORE").toUpperCase().slice(0, 35), 72, 125);
    ctx.font = "800 66px Arial"; ctx.fillText(headline.toUpperCase().slice(0, 24), 72, 218);
    ctx.font = "30px Arial"; ctx.globalAlpha = .76; ctx.fillText(subline.slice(0, 48), 72, 270); ctx.globalAlpha = 1;
    ctx.save(); ctx.filter = `${filter} brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
    const maxW = 900, maxH = 780, scale = Math.min(maxW / im.width, maxH / im.height);
    const w = im.width * scale, h = im.height * scale;
    if (cutoutReady || subjectUrl) {
      ctx.shadowColor = "rgba(20,25,35,.22)"; ctx.shadowBlur = 34; ctx.shadowOffsetY = 22;
      ctx.drawImage(im, (1080 - w) / 2, 310 + (maxH - h) / 2, w, h);
    } else {
      ctx.fillStyle = "rgba(255,255,255,.65)"; ctx.fillRect(72, 310, 936, 780);
      ctx.drawImage(im, 90 + (900 - w) / 2, 320 + (760 - h) / 2, w, h);
    }
    ctx.restore();
    if ((selectedProduct || manualPrice || manualOldPrice) && !shop?.hideProductPrices) {
      const now = selectedProduct ? newPrice : Number(manualPrice || 0);
      const was = selectedProduct ? oldPrice : Number(manualOldPrice || 0);
      const y = 1130;
      ctx.fillStyle = theme.id === "black" ? "#f5d99b" : theme.accent;
      ctx.beginPath(); ctx.roundRect(72, y - 56, 936, 118, 26); ctx.fill();
      ctx.fillStyle = theme.id === "black" ? "#171717" : "#fff";
      ctx.font = "700 27px Arial"; ctx.textAlign = "left";
      ctx.fillText(selectedProduct?.name?.slice(0, 34) || "SPECIAL PRICE", 105, y - 12);
      ctx.font = "800 54px Arial"; ctx.fillText(money(now), 105, y + 42);
      if (was > now) { ctx.font = "28px Arial"; ctx.globalAlpha = .75; ctx.fillText(money(was), 400, y + 35); ctx.globalAlpha = 1; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(395, y + 15); ctx.lineTo(520, y + 15); ctx.stroke(); }
      if (was > now) { ctx.textAlign = "right"; ctx.font = "bold 27px Arial"; ctx.fillText(`${Math.round((1 - now / was) * 100)}% OFF`, 970, y + 28); }
    } else {
      ctx.fillStyle = theme.ink; ctx.font = "bold 34px Arial"; ctx.textAlign = "center"; ctx.fillText((shop?.name || "NearShop Store").slice(0, 36), 540, 1190);
    }
    ctx.fillStyle = theme.ink; ctx.globalAlpha = .65; ctx.font = "22px Arial"; ctx.textAlign = "center"; ctx.fillText("SHOP LOCAL · DISCOVER ON NEARSHOP", 540, 1290); ctx.globalAlpha = 1;
  };

  const exportBlob = async () => {
    const c = document.createElement("canvas"); await drawCreative(c);
    const blob = await new Promise((resolve) => c.toBlob(resolve, "image/jpeg", .94));
    if (!blob) throw new Error("Creative export nahi hua.");
    return blob;
  };
  const downloadPhoto = async () => {
    setBusy(true); setNotice("");
    try { const blob = await exportBlob(); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "nearshop-premium-creative.jpg"; a.click(); URL.revokeObjectURL(url); setNotice("Premium creative download ho gaya."); }
    catch (e) { setNotice(e.message); } finally { setBusy(false); }
  };
  const sharePhoto = async () => {
    setBusy(true); setNotice("");
    try { const blob = await exportBlob(); const file = fileFromBlob(blob, "nearshop-creative.jpg", "image/jpeg");
      if (navigator.share && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: headline, text: `${headline} · ${shop?.name || "NearShop"}` });
      else { const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = file.name; a.click(); URL.revokeObjectURL(url); setNotice("Image download ho gayi. Gallery se share kar sakte ho."); }
    } catch (e) { if (e.name !== "AbortError") setNotice(e.message || "Share failed."); } finally { setBusy(false); }
  };
  const postToShop = async () => {
    if (!user?.id) { setNotice("Post karne ke liye login zaroori hai."); return; }
    if (!shop?.id) { setNotice("Pehle apni shop select karein."); return; }
    setBusy(true); setNotice("Shop Feed par post upload ho raha hai…");
    try {
      const blob = await exportBlob();
      const file = fileFromBlob(blob, `nearshop-${Date.now()}.jpg`, "image/jpeg");
      const imageUrl = await uploadProductImage(shop.id, file);
      if (!imageUrl) throw new Error("Photo upload nahi hui. Product Images storage bucket / internet check karein.");
      const caption = [headline, subline, selectedProduct?.name || "", (selectedProduct || manualPrice) && !shop?.hideProductPrices ? `Price: ${money(selectedProduct ? newPrice : manualPrice)}` : "", !shop?.hideProductPrices && (hasDiscount || Number(manualOldPrice) > Number(manualPrice)) ? `Was ${money(selectedProduct ? oldPrice : manualOldPrice)}` : ""].filter(Boolean).join(" · ");
      const row = { shop_id: shop.id, text: caption, v2: true, image_url: imageUrl, video_url: null, product_id: selectedProduct?.id || null };
      const { error } = await supabase.from("feed_posts").insert(row);
      if (error) throw error;
      setNotice(`Post ${shop.name} ke Feed par publish ho gaya.`); onPostSuccess?.();
    } catch (e) { setNotice(e?.message || "Post publish nahi hua."); }
    finally { setBusy(false); }
  };

  const makeReel = async () => {
    if (files.length < 2) { setNotice("Reel ke liye kam se kam 2 photos choose karo."); return; }
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { setNotice("Is browser me reel rendering supported nahi. Photo Studio use kar sakte ho."); return; }
    setBusy(true); setNotice("Reel render ho rahi hai… screen khuli rakhein.");
    let stream;
    try {
      const canvas = canvasRef.current || document.createElement("canvas"); canvas.width = 720; canvas.height = 1280;
      const ctx = canvas.getContext("2d"); stream = canvas.captureStream(30);
      let audioCtx, audioSource, audioDest;
      if (musicFile && window.AudioContext) {
        audioCtx = new AudioContext(); const buf = await musicFile.arrayBuffer(); const decoded = await audioCtx.decodeAudioData(buf);
        audioSource = audioCtx.createBufferSource(); audioSource.buffer = decoded; audioSource.loop = true;
        audioDest = audioCtx.createMediaStreamDestination(); audioSource.connect(audioDest); audioSource.start(0);
        audioDest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      }
      const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
      if (!mime) throw new Error("WebM recording supported nahi hai.");
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5000000 }); const chunks = [];
      rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
      const stopped = new Promise((resolve, reject) => { rec.onstop = resolve; rec.onerror = () => reject(new Error("Reel recording failed.")); });
      const images = await Promise.all(files.map(async (f) => { const u = URL.createObjectURL(f); try { return await imgFrom(u); } finally { URL.revokeObjectURL(u); } }));
      const totalPer = Number(duration) * 1000; const transMs = 650;
      const drawImage = (im, alpha, offset, scaleExtra, filterCss) => {
        const fit = Math.max(650 / im.width, 890 / im.height) * scaleExtra; const w = im.width * fit, h = im.height * fit;
        ctx.save(); ctx.globalAlpha = alpha; ctx.filter = filterCss; ctx.drawImage(im, (720 - w) / 2 + offset, 165 + (890 - h) / 2, w, h); ctx.restore();
      };
      rec.start();
      const startAt = performance.now();
      for (let i = 0; i < images.length; i++) {
        const next = images[(i + 1) % images.length]; const sceneStart = performance.now();
        while (performance.now() - sceneStart < totalPer) {
          const t = performance.now() - sceneStart; const remain = totalPer - t;
          ctx.fillStyle = theme.bg; ctx.fillRect(0, 0, 720, 1280);
          ctx.fillStyle = theme.ink; ctx.textAlign = "center"; ctx.font = "bold 34px Arial"; ctx.fillText((shop?.name || "NEARSHOP").slice(0, 30), 360, 66);
          ctx.font = "800 42px Arial"; ctx.fillText(headline.slice(0, 24), 360, 125);
          const css = FILTERS.find((f) => f.id === reelFilter)?.css || "none";
          const progress = Math.min(1, t / totalPer);
          const zoom = 1.02 + Math.sin(progress * Math.PI) * .055;
          if (remain < transMs && i < images.length - 1) {
            const p = 1 - remain / transMs;
            if (transition === "slide") { drawImage(images[i], 1, -p * 720, 1.04, css); drawImage(next, 1, (1 - p) * 720, 1.04, css); }
            else if (transition === "zoom") { drawImage(images[i], 1 - p, 0, 1 + p * .25, css); drawImage(next, p, 0, .78 + p * .22, css); }
            else { drawImage(images[i], 1 - p, 0, zoom, css); drawImage(next, p, 0, 1.06, css); }
          } else drawImage(images[i], 1, 0, zoom, css);
          ctx.fillStyle = theme.accent; ctx.fillRect(70, 1090, 580, 4);
          ctx.fillStyle = theme.ink; ctx.font = "bold 31px Arial"; ctx.fillText(selectedProduct?.name || subline.slice(0, 34), 360, 1150);
          if (selectedProduct || manualPrice) { ctx.font = "bold 42px Arial"; ctx.fillText(money(selectedProduct ? newPrice : manualPrice), 360, 1210); }
          await new Promise((r) => requestAnimationFrame(r));
        }
      }
      rec.stop(); await stopped; audioSource?.stop(); await audioCtx?.close();
      const blob = new Blob(chunks, { type: mime }); const url = URL.createObjectURL(blob);
      setVideoUrl((old) => { if (old) URL.revokeObjectURL(old); return url; }); setNotice(`Reel ready (${Math.round((performance.now() - startAt) / 1000)} sec). Preview karke download karo.`);
    } catch (e) { setNotice(e.message || "Reel create nahi hui."); }
    finally { stream?.getTracks().forEach((t) => t.stop()); setBusy(false); }
  };
  const downloadVideo = () => { if (!videoUrl) return; const a = document.createElement("a"); a.href = videoUrl; a.download = "nearshop-premium-reel.webm"; a.click(); };

  return <div className="min-h-screen bg-[#f7f7fb] pb-28 text-slate-900">
    <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/95 px-4 pb-3 pt-4 backdrop-blur">
      <div className="flex items-center gap-3"><button onClick={onBack} className="rounded-xl bg-slate-100 p-2"><ArrowLeft size={19}/></button><div className="min-w-0 flex-1"><div className="text-lg font-black">NearShop Studio</div><div className="text-[11px] text-slate-500">Shop Marketing Studio · Photo + Reels</div></div><span className="rounded-full bg-violet-50 px-2.5 py-1.5 text-[10px] font-bold text-violet-700">V2</span></div>
      {shops.length > 1 && <select value={shop?.id || ""} onChange={(e) => setShopId(e.target.value)} className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold">{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}
      <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1"><button onClick={() => setMode("photo")} className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-bold ${mode === "photo" ? "bg-white text-violet-700 shadow-sm" : "text-slate-500"}`}><ImageIcon size={15}/> Photo Studio</button><button onClick={() => setMode("reel")} className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-bold ${mode === "reel" ? "bg-white text-violet-700 shadow-sm" : "text-slate-500"}`}><Video size={15}/> Reel Maker</button></div>
    </header>
    {notice && <div className="mx-4 mt-3 rounded-xl border border-violet-100 bg-violet-50 p-3 text-xs font-semibold text-violet-800">{notice}</div>}
    {mode === "photo" ? <main className="space-y-4 p-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center gap-2 text-sm font-extrabold"><Camera size={17} className="text-violet-600"/> Product photo</div>
        {currentPreview ? <div className="relative overflow-hidden rounded-xl bg-slate-100 p-2"><img src={subjectUrl || currentPreview} alt="Product preview" className="mx-auto max-h-72 max-w-full object-contain" style={{ filter: `${filter} brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)` }}/><button onClick={() => { setFiles([]); setActiveIndex(0); setSubjectUrl(""); setCutoutReady(false); }} className="absolute right-3 top-3 rounded-full bg-black/70 p-2 text-white"><X size={15}/></button>{cutoutReady && <span className="absolute bottom-3 left-3 rounded-full bg-emerald-600 px-2 py-1 text-[10px] font-bold text-white">Background removed</span>}</div> : <div className="rounded-xl border-2 border-dashed border-violet-200 bg-violet-50/50 py-8 text-center"><ImageIcon size={34} className="mx-auto text-violet-500"/><div className="mt-2 text-sm font-bold">Gallery ya Camera se photo lo</div><div className="mt-1 text-xs text-slate-500">Product photo, fashion, food ya shop item</div></div>}
        <div className="mt-3 grid grid-cols-2 gap-2"><button onClick={() => fileInput.current?.click()} className="flex items-center justify-center gap-2 rounded-xl border border-violet-200 bg-violet-50 py-3 text-xs font-extrabold text-violet-700"><ImageIcon size={16}/> Gallery</button><button onClick={() => cameraInput.current?.click()} className="flex items-center justify-center gap-2 rounded-xl bg-violet-600 py-3 text-xs font-extrabold text-white"><Camera size={16}/> Camera</button></div>
        <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => chooseFiles(e.target.files)}/><input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => chooseFiles(e.target.files)}/>
        {currentPreview && <button disabled={busy} onClick={removeBg} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-fuchsia-200 bg-fuchsia-50 py-3 text-xs font-extrabold text-fuchsia-700 disabled:opacity-50"><Wand2 size={16}/> {busy ? "Processing…" : cutoutReady ? "Remove Background Again" : "AI Remove Background"}</button>}
        <p className="mt-2 text-[10px] leading-relaxed text-slate-500">AI cutout phone/browser par process hota hai. Pehli baar approx 40 MB model download ho sakta hai; internet aur phone memory chahiye.</p>
      </section>
      {currentPreview && <>
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="mb-3 flex items-center gap-2 text-sm font-extrabold"><Palette size={16}/> Premium background & style</div><div className="grid grid-cols-3 gap-2">{THEMES.map((t) => <button key={t.id} onClick={() => setThemeId(t.id)} className={`rounded-xl border-2 p-2 text-left ${themeId === t.id ? "border-violet-600 ring-2 ring-violet-100" : "border-slate-100"}`}><span className="mb-1 block h-8 rounded-lg" style={{ background: `linear-gradient(135deg,${t.bg},${t.accent})` }}/><span className="text-[10px] font-bold">{t.name}</span></button>)}</div><div className="mt-3 flex gap-2 overflow-x-auto pb-1">{FILTERS.map((f) => <button key={f.id} onClick={() => setFilterId(f.id)} className={`shrink-0 rounded-full px-3 py-2 text-[10px] font-bold ${filterId === f.id ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>{f.name}</button>)}</div></section>
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="text-sm font-extrabold">Offer & product details</div>
          {products.length > 0 && <select value={productId} onChange={(e) => setProductId(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm"><option value="">Product select karo (auto name + price)</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name} · {money(p.price)}</option>)}</select>}
          {selectedProduct && <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-xs"><div className="font-bold text-emerald-900">{selectedProduct.name}</div><div className="mt-1 flex items-center gap-2"><span className="font-extrabold text-emerald-700">{money(newPrice)}</span>{hasDiscount && <><span className="text-slate-400 line-through">{money(oldPrice)}</span><span className="rounded-full bg-orange-100 px-2 py-1 font-bold text-orange-700">{Math.round((1-newPrice/oldPrice)*100)}% OFF</span></>}</div></div>}
          <input value={headline} onChange={(e) => setHeadline(e.target.value)} maxLength={24} className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm" placeholder="Heading e.g. NEW ARRIVAL"/><input value={subline} onChange={(e) => setSubline(e.target.value)} maxLength={48} className="w-full rounded-xl border border-slate-200 px-3 py-3 text-sm" placeholder="Short details / offer"/>
          {!selectedProduct && <div className="grid grid-cols-2 gap-2"><input value={manualPrice} onChange={(e) => setManualPrice(e.target.value.replace(/[^0-9.]/g,""))} placeholder="Offer price ₹" className="min-w-0 rounded-xl border border-slate-200 px-3 py-3 text-sm"/><input value={manualOldPrice} onChange={(e) => setManualOldPrice(e.target.value.replace(/[^0-9.]/g,""))} placeholder="Old price ₹" className="min-w-0 rounded-xl border border-slate-200 px-3 py-3 text-sm"/></div>}
          <div className="text-[10px] text-slate-500">Shop name automatic: {shop?.name || "Shop select nahi hai"}{shop?.hideProductPrices ? " · Shop price privacy ON: creative me price hide rahega." : ""}</div>
        </section>
        <section className="rounded-2xl bg-gradient-to-br from-violet-700 to-indigo-800 p-4 text-white shadow-lg"><div className="flex items-center gap-2 text-sm font-extrabold"><Sparkles size={17}/> Premium creative ready karo</div><div className="mt-1 text-[11px] text-white/75">High-resolution JPG · Shop branding · Product price</div><div className="mt-3 grid grid-cols-3 gap-2"><button disabled={busy} onClick={downloadPhoto} className="flex flex-col items-center gap-1 rounded-xl bg-white py-3 text-[10px] font-extrabold text-violet-700"><Download size={17}/> Download</button><button disabled={busy} onClick={sharePhoto} className="flex flex-col items-center gap-1 rounded-xl border border-white/30 bg-white/10 py-3 text-[10px] font-extrabold"><Share2 size={17}/> Share</button><button disabled={busy || !shop?.id} onClick={postToShop} className="flex flex-col items-center gap-1 rounded-xl bg-emerald-400 py-3 text-[10px] font-extrabold text-emerald-950"><Send size={17}/> Post Feed</button></div></section>
      </>}
    </main> : <main className="space-y-4 p-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="text-sm font-extrabold">Cinematic product reel</div><p className="mt-1 text-xs text-slate-500">2–8 photos select karo. Smooth transitions, motion zoom, filters aur optional music.</p><button onClick={() => reelInput.current?.click()} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 py-3 text-sm font-extrabold text-white"><Plus size={17}/> Gallery se 2–8 photos choose karo</button><input ref={reelInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => chooseFiles(e.target.files, true)}/><div className="mt-3 grid grid-cols-4 gap-2">{previewUrls.map((u, i) => <button key={u} onClick={() => setActiveIndex(i)} className={`relative aspect-square overflow-hidden rounded-xl border-2 ${activeIndex === i ? "border-violet-600" : "border-transparent"}`}><img src={u} alt="Reel frame" className="h-full w-full object-cover"/><span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 text-[9px] text-white">{i+1}</span></button>)}</div></section>
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-2 text-sm font-extrabold"><Layers size={16}/> Edit your reel</div><label className="block text-xs font-semibold">Transition<select value={transition} onChange={(e) => setTransition(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-3"><option value="crossfade">Smooth Crossfade</option><option value="slide">Slide Cut</option><option value="zoom">Zoom Transition</option></select></label><label className="block text-xs font-semibold">Video filter<select value={reelFilter} onChange={(e) => setReelFilter(e.target.value)} className="mt-1 w-full rounded-xl border px-3 py-3">{FILTERS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label><label className="block text-xs font-semibold">Each photo duration: {duration}s<input type="range" min="2" max="5" step="0.5" value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="mt-2 w-full accent-violet-600"/></label><button onClick={() => musicInput.current?.click()} className="flex w-full items-center gap-2 rounded-xl border border-slate-200 px-3 py-3 text-xs font-bold"><Music2 size={16}/>{musicName || "Add music from phone (optional)"}</button><input ref={musicInput} type="file" accept="audio/*" className="hidden" onChange={(e) => { const f=e.target.files?.[0]; setMusicFile(f || null); setMusicName(f?.name || ""); }}/><input value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="Reel heading" className="w-full rounded-xl border px-3 py-3 text-sm"/><div className="text-[10px] text-slate-500">Shop branding: {shop?.name || "NearShop"}</div></section>
      {videoUrl && <section className="rounded-2xl border bg-white p-3"><video src={videoUrl} controls playsInline className="w-full rounded-xl bg-black"/><button onClick={downloadVideo} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-extrabold text-white"><Download size={16}/> Download Reel (.webm)</button></section>}
      <button disabled={busy || files.length < 2} onClick={makeReel} className="w-full rounded-xl bg-violet-700 py-4 text-sm font-extrabold text-white disabled:opacity-40">{busy ? "Creating reel…" : "Create Cinematic Reel"}</button>
      <p className="text-[10px] leading-relaxed text-slate-500">Reel output WebM hai. Music aapke phone se add hota hai. Video export browser/device capability par depend karta hai.</p><canvas ref={canvasRef} className="hidden"/>
    </main>}
    <div className="mx-4 mb-4 flex items-center justify-center gap-2 text-center text-[10px] text-slate-400"><Store size={12}/> {shop?.name || "No shop selected"} · Made for NearShop</div>
  </div>;
}
