import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Camera, Check, Download, Image as ImageIcon, Plus, RotateCcw, Share2, SlidersHorizontal, Video, X, Wand2, Sparkles, Store, Send, Music2, Layers, Palette } from "lucide-react";
import { supabase } from "../../supabaseClient";
import { uploadProductImage } from "../../lib/uploadImage";
import { isPromotionActive } from "../promotions/promotionService";
import PhotoEnhancer from "./PhotoEnhancer";
import VideoEditor from "./VideoEditor";
import ShareSheet from "./ShareSheet";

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

export default function NearShopStudio({ user, shop: initialShop, shops = [], onBack, onPostSuccess, onPromote }) {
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
  const [toolTab, setToolTab] = useState("background");
  const [zoom, setZoom] = useState(100);
  const [template, setTemplate] = useState("editorial");
  const [files, setFiles] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [subjectUrl, setSubjectUrl] = useState("");
  const [themeId, setThemeId] = useState("ivory");
  const [headline, setHeadline] = useState("NEW ARRIVAL");
  const [subline, setSubline] = useState("Just landed · Shop now");
  const [manualPrice, setManualPrice] = useState("");
  const [manualOldPrice, setManualOldPrice] = useState("");
  const [filterId, setFilterId] = useState("normal");
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(null); // share sheet spec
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
    const bgStops = theme.id === "black" ? ["#080b12", "#303849"] : theme.id === "rose" ? ["#f8e2e4", "#fff8f2"] : theme.id === "mint" ? ["#d7eee5", "#fbfff9"] : theme.id === "blue" ? ["#dce6f8", "#f8faff"] : theme.id === "sunset" ? ["#ffe1b8", "#fff8e8"] : ["#e8dfd1", "#fffdf8"];
    grad.addColorStop(0, bgStops[0]); grad.addColorStop(1, bgStops[1]);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 1080, 1350);
    ctx.fillStyle = theme.accent; ctx.fillRect(72, 68, 92, 7);
    ctx.fillStyle = theme.ink; ctx.textAlign = "left";
    ctx.font = "700 26px Arial"; ctx.fillText((shop?.name || "CREATED WITH NEARSHOP").toUpperCase().slice(0, 35), 72, 118);
    ctx.font = template === "minimal" ? "800 54px Arial" : "800 66px Arial"; ctx.fillText(headline.toUpperCase().slice(0, 24), 72, 210);
    ctx.font = "28px Arial"; ctx.globalAlpha = .76; ctx.fillText(subline.slice(0, 48), 72, 260); ctx.globalAlpha = 1;
    ctx.save(); ctx.filter = `${filter} brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;
    const maxW = 900, maxH = 780, scale = Math.min(maxW / im.width, maxH / im.height);
    const w = im.width * scale * (zoom / 100), h = im.height * scale * (zoom / 100);
    if (cutoutReady || subjectUrl) {
      ctx.shadowColor = "rgba(20,25,35,.22)"; ctx.shadowBlur = 34; ctx.shadowOffsetY = 22;
      ctx.drawImage(im, (1080 - w) / 2, 310 + (maxH - h) / 2, w, h);
    } else {
      ctx.fillStyle = theme.id === "black" ? "rgba(0,0,0,.12)" : "rgba(20,24,32,.08)"; ctx.fillRect(72, 310, 936, 780);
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

  return <div className="fixed inset-0 z-[80] flex h-[100dvh] w-full flex-col overflow-hidden bg-[#090b12] text-white">
    <header className="z-20 flex shrink-0 items-center gap-3 border-b border-white/10 bg-[#10131d] px-3 py-3">
      <button onClick={onBack} aria-label="Back" className="rounded-xl bg-white/10 p-2.5 text-white"><ArrowLeft size={19}/></button>
      <div className="min-w-0 flex-1"><div className="text-base font-black tracking-tight">NearShop Studio <span className="ml-1 rounded bg-violet-500/20 px-1.5 py-0.5 text-[9px] text-violet-200">V3</span></div><div className="truncate text-[10px] text-slate-400">{shop?.name || "Free creative studio for everyone"}</div></div>
      <button onClick={() => { setMode("photo"); fileInput.current?.click(); }} className="rounded-xl bg-white/10 p-2.5" title="Gallery"><ImageIcon size={18}/></button>
      <button onClick={() => cameraInput.current?.click()} className="rounded-xl bg-violet-600 p-2.5" title="Camera"><Camera size={18}/></button>
      {shops.length > 1 && <select value={shop?.id || ""} onChange={(e) => setShopId(e.target.value)} className="max-w-[105px] rounded-lg bg-white/10 px-2 py-2 text-[10px] text-white">{shops.map((s) => <option className="text-black" key={s.id} value={s.id}>{s.name}</option>)}</select>}
    </header>
    <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => chooseFiles(e.target.files)}/>
    <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => chooseFiles(e.target.files)}/>
    <input ref={reelInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => chooseFiles(e.target.files, true)}/>
    <input ref={musicInput} type="file" accept="audio/*" className="hidden" onChange={(e) => { const f=e.target.files?.[0]; setMusicFile(f || null); setMusicName(f?.name || ""); }}/>

    {(() => { const grp = mode === "photo" || mode === "enhance" ? "photo" : "video";
      const top = (id, label, icon, to) => <button onClick={() => grp !== id && setMode(to)} data-testid={`group-${id}`} className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold ${grp === id ? "bg-white text-slate-950" : "bg-white/5 text-slate-300"}`}>{icon}{label}</button>;
      const sub = (id, label, testid) => <button onClick={() => setMode(id)} data-testid={testid} className={`flex-1 rounded-lg py-2 text-[11px] font-bold ${mode === id ? "bg-violet-600 text-white" : "bg-white/5 text-slate-400"}`}>{label}</button>;
      return <div className="shrink-0 border-b border-white/10 bg-[#10131d] px-3 py-2">
        <div className="flex gap-2">{top("photo", "Photo", <ImageIcon size={15}/>, "photo")}{top("video", "Video", <Video size={15}/>, "reel")}</div>
        <div className="mt-2 flex gap-2">{grp === "photo" ? <>{sub("photo", "🎨 Poster", "mode-poster")}{sub("enhance", "✨ Enhance", "mode-enhance")}</> : <>{sub("reel", "🎞️ Quick Reel", "mode-reel")}{sub("video", "🎬 Editor", "mode-video")}</>}</div>
      </div>; })()}

    {mode === "enhance" ? <PhotoEnhancer onShare={setSheet} /> : mode === "video" ? <VideoEditor onShare={setSheet} /> : mode === "photo" ? <>
      <main className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-3 py-3">
        <div className="relative flex h-full max-h-full w-full max-w-[620px] items-center justify-center overflow-hidden rounded-[24px] shadow-2xl" style={{ background: theme.id === "black" ? "radial-gradient(circle at 50% 35%,#303746,#11151e 78%)" : theme.id === "rose" ? "radial-gradient(circle at 50% 35%,#f3dfe1,#c99ca5)" : theme.id === "mint" ? "radial-gradient(circle at 50% 35%,#d8eee4,#9bbfb0)" : theme.id === "blue" ? "radial-gradient(circle at 50% 35%,#d7e0f0,#9aaccb)" : theme.id === "sunset" ? "radial-gradient(circle at 50% 35%,#f3dfc5,#c99361)" : "radial-gradient(circle at 50% 35%,#e5dfd4,#b8aa96)" }}>
          {currentPreview ? <>
            <img src={subjectUrl || currentPreview} alt="Full-screen editing preview" className={`max-h-full max-w-full object-contain drop-shadow-[0_24px_30px_rgba(0,0,0,.25)] ${cutoutReady ? "" : "rounded-xl"}`} style={{ filter: `${filter} brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`, transform: `scale(${zoom / 100})`, transition: "transform .18s ease" }}/>
            <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/45 to-transparent px-5 pb-12 pt-5 text-center"><div className="text-[10px] font-black tracking-[.22em] text-white drop-shadow">{(shop?.name || "YOUR BRAND").toUpperCase()}</div><div className="mt-2 text-2xl font-black tracking-tight text-white drop-shadow-lg">{headline || "YOUR PRODUCT"}</div><div className="mt-1 text-xs font-medium text-white/90 drop-shadow">{subline}</div></div>
            {(selectedProduct || manualPrice) && <div className="pointer-events-none absolute inset-x-4 bottom-4 rounded-2xl border border-white/30 bg-black/65 p-3 text-center shadow-xl backdrop-blur-md"><div className="text-[11px] font-bold text-white">{selectedProduct?.name || "SPECIAL OFFER"}</div><div className="mt-1 flex items-center justify-center gap-2"><span className="text-2xl font-black text-amber-300">{money(selectedProduct ? newPrice : manualPrice)}</span>{(hasDiscount || Number(manualOldPrice) > Number(manualPrice)) && <span className="text-xs text-white/60 line-through">{money(selectedProduct ? oldPrice : manualOldPrice)}</span>}</div>{(hasDiscount || Number(manualOldPrice) > Number(manualPrice)) && <span className="mt-1 inline-block rounded-full bg-rose-500 px-2.5 py-1 text-[10px] font-black text-white">{Math.round(100 * (1 - Number(selectedProduct ? newPrice : manualPrice) / Number(selectedProduct ? oldPrice : manualOldPrice)))}% OFF</span>}</div>}
            {cutoutReady && <span className="absolute bottom-4 left-4 rounded-full bg-emerald-500 px-3 py-1.5 text-[10px] font-black text-white shadow">TRANSPARENT CUTOUT READY</span>}
          </> : <div className="px-8 text-center"><div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-white/20"><ImageIcon size={38}/></div><div className="mt-5 text-xl font-black">Create something beautiful</div><p className="mt-2 text-sm text-white/70">Gallery se photo choose karo ya camera se nayi photo lo.</p><div className="mt-5 flex justify-center gap-2"><button onClick={() => fileInput.current?.click()} className="rounded-xl bg-white px-4 py-3 text-xs font-black text-slate-900">Choose Photo</button><button onClick={() => cameraInput.current?.click()} className="rounded-xl bg-violet-600 px-4 py-3 text-xs font-black text-white">Camera</button></div></div>}
        </div>
        {busy && <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/65 backdrop-blur-sm"><div className="rounded-2xl bg-[#171b28] px-6 py-5 text-center shadow-2xl"><div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-violet-400"/><div className="mt-3 text-sm font-bold">Please wait…</div><div className="mt-1 max-w-[220px] text-[10px] text-slate-400">{notice || "Your creative is processing"}</div></div></div>}
      </main>
      <section className="shrink-0 border-t border-white/10 bg-[#10131d] pb-[max(env(safe-area-inset-bottom),10px)]">
        {notice && <div className="mx-3 mt-2 rounded-lg bg-violet-500/15 px-3 py-2 text-[10px] font-semibold text-violet-200">{notice}</div>}
        {currentPreview && <>
          <div className="flex gap-1 overflow-x-auto px-3 pt-3">
            {[{id:"background",label:"Background"},{id:"templates",label:"Designs"},{id:"filters",label:"Filters"},{id:"adjust",label:"Adjust"},{id:"details",label:"Product & Price"}].map(t => <button key={t.id} onClick={() => setToolTab(t.id)} className={`shrink-0 rounded-full px-3 py-2 text-[10px] font-extrabold ${toolTab === t.id ? "bg-white text-slate-950" : "bg-white/8 text-slate-300"}`}>{t.label}</button>)}
          </div>
          <div className="max-h-[24dvh] min-h-[108px] overflow-y-auto px-3 pb-2 pt-3">
            {toolTab === "background" && <div className="grid grid-cols-3 gap-2">{THEMES.map(t => <button key={t.id} onClick={() => { setThemeId(t.id); if (!cutoutReady) setNotice("Premium background selected. Clean product-only background ke liye pehle Remove Background dabao."); }} className={`rounded-xl border p-2 text-left ${themeId === t.id ? "border-violet-400 bg-violet-500/15" : "border-white/10 bg-white/5"}`}><span className="mb-1 block h-9 rounded-lg" style={{background:`linear-gradient(135deg,${t.bg},${t.accent})`}}/><span className="text-[10px] font-bold">{t.name}</span></button>)}</div>}
            {toolTab === "templates" && <div className="grid grid-cols-3 gap-2">{[{id:"editorial",name:"Editorial"},{id:"minimal",name:"Minimal"},{id:"sale",name:"Big Sale"}].map(t => <button key={t.id} onClick={() => {setTemplate(t.id); setHeadline(t.id === "sale" ? "SPECIAL SALE" : t.id === "minimal" ? "NEW DROP" : "NEW ARRIVAL");}} className={`rounded-xl border px-2 py-4 text-center ${template === t.id ? "border-violet-400 bg-violet-500/15" : "border-white/10 bg-white/5"}`}><div className="text-xs font-black">{t.name}</div><div className="mt-1 text-[9px] text-slate-400">Premium layout</div></button>)}</div>}
            {toolTab === "filters" && <div className="flex gap-2 overflow-x-auto pb-2">{FILTERS.map(f => <button key={f.id} onClick={() => setFilterId(f.id)} className={`min-w-[82px] rounded-xl border p-3 text-center ${filterId === f.id ? "border-violet-400 bg-violet-500/15" : "border-white/10 bg-white/5"}`}><span className="block text-[10px] font-bold">{f.name}</span><span className="mt-1 block text-[9px] text-slate-400">Preview</span></button>)}</div>}
            {toolTab === "adjust" && <div className="grid grid-cols-2 gap-x-4 gap-y-2">{[{label:"Brightness",value:brightness,set:setBrightness},{label:"Contrast",value:contrast,set:setContrast},{label:"Saturation",value:saturation,set:setSaturation},{label:"Zoom",value:zoom,set:setZoom}].map(x => <label key={x.label} className="text-[10px] font-semibold text-slate-300">{x.label} · {x.value}%<input type="range" min={x.label === "Zoom" ? 70 : 50} max={x.label === "Zoom" ? 150 : 160} value={x.value} onChange={e => x.set(Number(e.target.value))} className="mt-1 w-full accent-violet-500"/></label>)}</div>}
            {toolTab === "details" && <div className="space-y-2">{products.length > 0 && <select value={productId} onChange={e => setProductId(e.target.value)} className="w-full rounded-xl bg-white/10 px-3 py-2.5 text-xs text-white"><option value="" className="text-black">Choose shop product · auto name & price</option>{products.map(p => <option className="text-black" key={p.id} value={p.id}>{p.name} · {money(p.price)}</option>)}</select>}<div className="grid grid-cols-2 gap-2"><input value={headline} onChange={e => setHeadline(e.target.value)} maxLength={24} placeholder="Heading" className="min-w-0 rounded-xl bg-white/10 px-3 py-2.5 text-xs"/><input value={subline} onChange={e => setSubline(e.target.value)} maxLength={48} placeholder="Subtitle" className="min-w-0 rounded-xl bg-white/10 px-3 py-2.5 text-xs"/></div>{!selectedProduct && <div className="grid grid-cols-2 gap-2"><input value={manualPrice} onChange={e => setManualPrice(e.target.value.replace(/[^0-9.]/g,""))} placeholder="Offer price ₹" className="min-w-0 rounded-xl bg-white/10 px-3 py-2.5 text-xs"/><input value={manualOldPrice} onChange={e => setManualOldPrice(e.target.value.replace(/[^0-9.]/g,""))} placeholder="Old price ₹" className="min-w-0 rounded-xl bg-white/10 px-3 py-2.5 text-xs"/></div>}<div className="text-[9px] text-slate-400">Brand: {shop?.name || "Personal creative · no shop required"}</div></div>}
          </div>
        </>}
        <div className="grid grid-cols-4 gap-2 px-3 pb-2 pt-1">
          <button disabled={busy || !currentPreview} onClick={removeBg} className="flex flex-col items-center justify-center gap-1 rounded-xl border border-fuchsia-400/30 bg-fuchsia-500/15 py-2.5 text-[9px] font-black text-fuchsia-200 disabled:opacity-40"><Wand2 size={17}/>{cutoutReady ? "Cutout Done" : "Remove BG"}</button>
          <button disabled={busy || !currentPreview} onClick={downloadPhoto} className="flex flex-col items-center justify-center gap-1 rounded-xl bg-white/10 py-2.5 text-[9px] font-black disabled:opacity-40"><Download size={17}/>Download</button>
          <button disabled={busy || !currentPreview} onClick={() => setSheet({ kind: "photo", productId, caption: headline, getFile: async () => fileFromBlob(await exportBlob(), "nearshop-creative.jpg", "image/jpeg") })} className="flex flex-col items-center justify-center gap-1 rounded-xl bg-white/10 py-2.5 text-[9px] font-black disabled:opacity-40"><Share2 size={17}/>Share</button>
          <button disabled={busy || !currentPreview || !shop?.id} onClick={postToShop} className="flex flex-col items-center justify-center gap-1 rounded-xl bg-emerald-500 py-2.5 text-[9px] font-black text-emerald-950 disabled:opacity-40"><Send size={17}/>Post</button>
        </div>
      </section>
    </> : <main className="min-h-0 flex-1 overflow-y-auto bg-[#0d1018] p-3">
      <section className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-white/5 p-3"><div className="text-sm font-black">Cinematic Reel Maker</div><p className="mt-1 text-[10px] text-slate-400">2–8 gallery photos se vertical reel banao, transitions, zoom, filter aur optional music ke saath.</p><button onClick={() => reelInput.current?.click()} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 py-3 text-xs font-black"><Plus size={16}/> Add photos from Gallery</button><div className="mt-3 grid grid-cols-4 gap-2">{previewUrls.map((u,i)=><button key={u} onClick={()=>setActiveIndex(i)} className={`relative aspect-square overflow-hidden rounded-lg border-2 ${activeIndex===i?"border-violet-400":"border-transparent"}`}><img src={u} className="h-full w-full object-cover" alt={`Reel photo ${i+1}`}/><span className="absolute bottom-1 right-1 rounded bg-black/70 px-1.5 text-[9px]">{i+1}</span></button>)}</div></section>
      <section className="mx-auto mt-3 max-w-xl space-y-3 rounded-2xl border border-white/10 bg-white/5 p-3"><div className="text-xs font-black">Edit your reel</div><label className="block text-[10px] font-semibold">Transition<select value={transition} onChange={e=>setTransition(e.target.value)} className="mt-1 w-full rounded-lg bg-white/10 px-3 py-3 text-xs"><option className="text-black" value="crossfade">Smooth Crossfade</option><option className="text-black" value="slide">Slide</option><option className="text-black" value="zoom">Zoom</option></select></label><label className="block text-[10px] font-semibold">Filter<select value={reelFilter} onChange={e=>setReelFilter(e.target.value)} className="mt-1 w-full rounded-lg bg-white/10 px-3 py-3 text-xs">{FILTERS.map(f=><option className="text-black" key={f.id} value={f.id}>{f.name}</option>)}</select></label><label className="block text-[10px] font-semibold">Each photo: {duration}s<input type="range" min="2" max="5" step=".5" value={duration} onChange={e=>setDuration(Number(e.target.value))} className="mt-2 w-full accent-violet-500"/></label><button onClick={()=>musicInput.current?.click()} className="w-full rounded-lg bg-white/10 px-3 py-3 text-left text-xs font-bold"><Music2 size={15} className="mr-2 inline"/>{musicName || "Add music from phone"}</button><input value={headline} onChange={e=>setHeadline(e.target.value)} placeholder="Reel heading" className="w-full rounded-lg bg-white/10 px-3 py-3 text-xs"/><button disabled={busy || files.length<2} onClick={makeReel} className="w-full rounded-xl bg-violet-600 py-3 text-xs font-black disabled:opacity-40">{busy?"Creating reel…":"Create Cinematic Reel"}</button></section>
      {videoUrl && <section className="mx-auto mt-3 max-w-xl rounded-2xl border border-white/10 bg-white/5 p-3"><video src={videoUrl} controls playsInline className="w-full rounded-xl bg-black"/><button onClick={downloadVideo} className="mt-3 w-full rounded-xl bg-emerald-500 py-3 text-xs font-black text-emerald-950"><Download size={16} className="mr-2 inline"/>Download Reel (.webm)</button><button onClick={() => setSheet({ kind: "video", caption: headline, productId, getFile: async () => fileFromBlob(await (await fetch(videoUrl)).blob(), "nearshop-reel.webm", "video/webm") })} data-testid="reel-share" className="mt-2 w-full rounded-xl bg-white/10 py-3 text-xs font-black">Share / Product + Offer lagao</button></section>}
      <canvas ref={canvasRef} className="hidden"/>
    </main>}
    {sheet && <ShareSheet spec={sheet} shop={shop} user={user} onPromote={onPromote} onPosted={() => { setSheet(null); onPostSuccess?.(); }} onClose={() => setSheet(null)} />}
  </div>;
}
