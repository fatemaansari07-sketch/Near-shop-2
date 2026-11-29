import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Camera, Check, Download, Image as ImageIcon, Plus, RotateCcw, Share2, SlidersHorizontal, Video, X } from "lucide-react";

const BACKDROPS = [
  { id: "cream", label: "Cream", value: "#f5eee2" },
  { id: "white", label: "White", value: "#ffffff" },
  { id: "dark", label: "Dark", value: "#18202c" },
  { id: "pink", label: "Pink", value: "#fce7f3" },
  { id: "mint", label: "Mint", value: "#d9f5e9" },
  { id: "blue", label: "Blue", value: "#dbeafe" },
];

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});

export default function NearShopStudio({ user, onBack }) {
  const [mode, setMode] = useState("photo");
  const [files, setFiles] = useState([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [title, setTitle] = useState("New Arrival");
  const [subtitle, setSubtitle] = useState("Available at our shop");
  const [shopName, setShopName] = useState(user?.name ? `${user.name}'s Shop` : "NearShop Store");
  const [backdrop, setBackdrop] = useState(BACKDROPS[0].value);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [videoUrl, setVideoUrl] = useState("");
  const [videoSupported, setVideoSupported] = useState(false);
  const fileInput = useRef(null);
  const videoInput = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    setVideoSupported(typeof MediaRecorder !== "undefined" && !!HTMLCanvasElement.prototype.captureStream);
  }, []);
  useEffect(() => () => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
  }, [videoUrl]);

  const previews = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);
  const currentPreview = previews[activeIndex] || "";
  const filter = `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`;

  const addFiles = (list, forVideo = false) => {
    const picked = Array.from(list || []).filter((f) => f.type.startsWith("image/")).slice(0, forVideo ? 8 : 1);
    if (!picked.length) return;
    if (forVideo) {
      setFiles(picked);
      setActiveIndex(0);
      setMode("reel");
      setNotice(`${picked.length} photos ready. Reel bana sakte ho.`);
    } else {
      setFiles([picked[0]]);
      setActiveIndex(0);
      setMode("photo");
      setNotice("Photo ready. Ab edit ya export karo.");
    }
    setVideoUrl("");
  };

  const drawProductCard = async (targetCanvas) => {
    if (!currentPreview) throw new Error("Pehle product photo choose karo.");
    const img = await loadImage(currentPreview);
    const ctx = targetCanvas.getContext("2d");
    targetCanvas.width = 1080;
    targetCanvas.height = 1350;
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
    const dark = ["#18202c"].includes(backdrop);
    ctx.fillStyle = dark ? "#ffffff" : "#18202c";
    ctx.textAlign = "center";
    ctx.font = "bold 58px Arial";
    ctx.fillText(title.trim().slice(0, 34) || "New Arrival", 540, 105);
    ctx.font = "30px Arial";
    ctx.globalAlpha = 0.78;
    ctx.fillText(subtitle.trim().slice(0, 58), 540, 155);
    ctx.globalAlpha = 1;
    const box = { x: 70, y: 205, w: 940, h: 930 };
    const scale = Math.min(box.w / img.width, box.h / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.save();
    ctx.filter = filter;
    ctx.drawImage(img, box.x + (box.w - w) / 2, box.y + (box.h - h) / 2, w, h);
    ctx.restore();
    ctx.fillStyle = dark ? "#ffffff" : "#18202c";
    ctx.font = "bold 34px Arial";
    ctx.fillText(shopName.trim().slice(0, 38) || "NearShop Store", 540, 1220);
    ctx.font = "24px Arial";
    ctx.globalAlpha = 0.72;
    ctx.fillText("Discover local shops on NearShop", 540, 1270);
    ctx.globalAlpha = 1;
  };

  const downloadPhoto = async () => {
    setBusy(true); setNotice("");
    try {
      const canvas = document.createElement("canvas");
      await drawProductCard(canvas);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
      if (!blob) throw new Error("Image export nahi ho paya.");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = "nearshop-product-creative.jpg"; a.click();
      URL.revokeObjectURL(url);
      setNotice("Creative download ho gaya.");
    } catch (e) { setNotice(e.message || "Export failed."); }
    finally { setBusy(false); }
  };

  const sharePhoto = async () => {
    setBusy(true); setNotice("");
    try {
      const canvas = document.createElement("canvas"); await drawProductCard(canvas);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
      const file = new File([blob], "nearshop-product-creative.jpg", { type: "image/jpeg" });
      if (navigator.canShare?.({ files: [file] }) && navigator.share) await navigator.share({ files: [file], title, text: `${title} — ${shopName}` });
      else { await downloadPhoto(); setNotice("Is phone/browser mein direct share available nahi; image download kar di hai. Gallery se WhatsApp par share kar lena."); }
    } catch (e) { if (e.name !== "AbortError") setNotice(e.message || "Share nahi ho paya."); }
    finally { setBusy(false); }
  };

  const makeReel = async () => {
    if (!files.length) { setNotice("Reel ke liye 2 ya zyada photos choose karo."); return; }
    if (!videoSupported) { setNotice("Is browser mein video recording supported nahi. Photo creative export use karo."); return; }
    setBusy(true); setNotice("Reel render ho raha hai. Is screen ko khula rakho…");
    try {
      const canvas = canvasRef.current || document.createElement("canvas");
      canvas.width = 720; canvas.height = 1280;
      const ctx = canvas.getContext("2d");
      const stream = canvas.captureStream(24);
      const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
      if (!mime) throw new Error("Video format is not supported in this browser.");
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      const chunks = [];
      recorder.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
      const stopped = new Promise((resolve, reject) => { recorder.onstop = resolve; recorder.onerror = () => reject(new Error("Video recording failed.")); });
      recorder.start();
      for (let i = 0; i < files.length; i++) {
        const src = URL.createObjectURL(files[i]);
        const img = await loadImage(src);
        URL.revokeObjectURL(src);
        const start = performance.now();
        while (performance.now() - start < 2200) {
          ctx.fillStyle = backdrop; ctx.fillRect(0, 0, 720, 1280);
          ctx.fillStyle = "#18202c"; ctx.textAlign = "center"; ctx.font = "bold 42px Arial";
          ctx.fillText(title.trim().slice(0, 25) || "New Arrival", 360, 100);
          const scale = Math.min(640 / img.width, 900 / img.height);
          const w = img.width * scale, h = img.height * scale;
          ctx.save(); ctx.filter = filter; ctx.drawImage(img, (720 - w) / 2, 170 + (900 - h) / 2, w, h); ctx.restore();
          ctx.fillStyle = "#18202c"; ctx.font = "bold 30px Arial"; ctx.fillText(shopName.trim().slice(0, 30), 360, 1160);
          ctx.font = "22px Arial"; ctx.fillText("Discover local shops on NearShop", 360, 1210);
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
      }
      recorder.stop(); await stopped; stream.getTracks().forEach((track) => track.stop());
      const blob = new Blob(chunks, { type: mime });
      const url = URL.createObjectURL(blob);
      setVideoUrl((old) => { if (old) URL.revokeObjectURL(old); return url; });
      setNotice("Reel ready! Preview karo aur download karo. (Video mein audio nahi hai.)");
    } catch (e) { setNotice(e.message || "Reel create nahi hua."); }
    finally { setBusy(false); }
  };

  const downloadVideo = () => {
    if (!videoUrl) return;
    const a = document.createElement("a"); a.href = videoUrl; a.download = "nearshop-product-reel.webm"; a.click();
  };

  const resetEdits = () => { setBackdrop(BACKDROPS[0].value); setBrightness(100); setContrast(100); setSaturation(100); setTitle("New Arrival"); setSubtitle("Available at our shop"); };

  return (
    <div className="min-h-screen bg-slate-50 pb-28">
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-100 px-4 pt-4 pb-3">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="p-2 rounded-xl bg-slate-100 text-slate-700" aria-label="Back"><ArrowLeft size={19}/></button>
          <div className="min-w-0 flex-1"><div className="font-extrabold text-lg text-slate-900">NearShop Studio</div><div className="text-[11px] text-slate-500">Free tools · Photo aur simple reel maker</div></div>
          <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 px-2.5 py-1.5 rounded-full">ON DEVICE</span>
        </div>
        <div className="grid grid-cols-2 gap-2 mt-4 bg-slate-100 p-1 rounded-xl">
          <button onClick={() => setMode("photo")} className={`py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 ${mode === "photo" ? "bg-white shadow text-violet-700" : "text-slate-500"}`}><ImageIcon size={15}/> Photo Studio</button>
          <button onClick={() => setMode("reel")} className={`py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 ${mode === "reel" ? "bg-white shadow text-violet-700" : "text-slate-500"}`}><Video size={15}/> Reel Maker</button>
        </div>
      </div>

      {notice && <div className="mx-4 mt-3 rounded-xl bg-violet-50 text-violet-800 border border-violet-100 p-3 text-xs font-medium">{notice}</div>}

      {mode === "photo" ? <div className="p-4 space-y-4">
        <div className="rounded-2xl border-2 border-dashed border-violet-200 bg-white p-4 text-center">
          {currentPreview ? <div className="relative"><img src={currentPreview} alt="Selected product" className="mx-auto max-h-64 max-w-full object-contain rounded-xl" style={{filter}}/><button onClick={() => {setFiles([]);setActiveIndex(0);}} className="absolute top-2 right-2 bg-black/65 text-white rounded-full p-1.5"><X size={15}/></button></div> : <div className="py-7"><Camera size={32} className="mx-auto text-violet-500"/><div className="font-bold text-sm mt-2">Product ki photo choose karo</div><div className="text-xs text-slate-500 mt-1">Camera se lo ya gallery se upload karo</div></div>}
          <button onClick={() => fileInput.current?.click()} className="mt-3 w-full rounded-xl bg-violet-600 text-white py-3 text-sm font-bold flex items-center justify-center gap-2"><Plus size={17}/> {currentPreview ? "Change Photo" : "Choose Product Photo"}</button>
          <input ref={fileInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => addFiles(e.target.files)}/>
        </div>

        {currentPreview && <>
          <div className="bg-white rounded-2xl border p-4 space-y-3">
            <div className="flex items-center justify-between"><div className="font-bold text-sm flex items-center gap-2"><SlidersHorizontal size={16}/> Photo adjustments</div><button onClick={resetEdits} className="text-xs text-violet-700 font-bold flex items-center gap-1"><RotateCcw size={13}/> Reset</button></div>
            {[ ["Brightness", brightness, setBrightness], ["Contrast", contrast, setContrast], ["Colour", saturation, setSaturation] ].map(([label, value, setter]) => <label key={label} className="block"><div className="flex justify-between text-xs text-slate-600 mb-1"><span>{label}</span><b>{value}%</b></div><input type="range" min="50" max="150" value={value} onChange={(e) => setter(Number(e.target.value))} className="w-full accent-violet-600"/></label>)}
          </div>
          <div className="bg-white rounded-2xl border p-4 space-y-3">
            <div className="font-bold text-sm">Creative background</div><div className="grid grid-cols-6 gap-2">{BACKDROPS.map((b) => <button key={b.id} onClick={() => setBackdrop(b.value)} title={b.label} className={`aspect-square rounded-xl border-2 ${backdrop === b.value ? "border-violet-600 ring-2 ring-violet-100" : "border-slate-200"}`} style={{background:b.value}}/> )}</div>
            <div className="text-[10px] text-slate-500">Ye product photo ke peeche creative card ka background badalta hai. Original photo ka background remove nahi hota.</div>
          </div>
          <div className="bg-white rounded-2xl border p-4 space-y-3">
            <div className="font-bold text-sm">Promotion text</div>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={34} placeholder="Heading e.g. New Arrival" className="w-full border rounded-xl px-3 py-3 text-sm"/>
            <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} maxLength={58} placeholder="Short offer / details" className="w-full border rounded-xl px-3 py-3 text-sm"/>
            <input value={shopName} onChange={(e) => setShopName(e.target.value)} maxLength={38} placeholder="Shop name" className="w-full border rounded-xl px-3 py-3 text-sm"/>
          </div>
          <div className="rounded-2xl p-4 text-white bg-gradient-to-r from-violet-700 to-indigo-600"><div className="font-bold text-sm">Ready to share?</div><div className="text-xs text-white/80 mt-1">High-quality product creative banakar WhatsApp, Instagram ya Feed par share karo.</div><div className="grid grid-cols-2 gap-2 mt-3"><button disabled={busy} onClick={downloadPhoto} className="bg-white text-violet-700 rounded-xl py-3 text-xs font-extrabold flex justify-center items-center gap-2 disabled:opacity-50"><Download size={15}/> Download</button><button disabled={busy} onClick={sharePhoto} className="bg-violet-950/30 border border-white/30 rounded-xl py-3 text-xs font-extrabold flex justify-center items-center gap-2 disabled:opacity-50"><Share2 size={15}/> Share</button></div></div>
        </>}
      </div> : <div className="p-4 space-y-4">
        <div className="bg-white rounded-2xl border p-4">
          <div className="font-bold text-sm">Photos se product reel banao</div><p className="text-xs text-slate-500 mt-1">2–8 photos select karo. Studio unhe simple vertical slideshow video mein badlega.</p>
          <button onClick={() => videoInput.current?.click()} className="mt-3 w-full rounded-xl bg-violet-600 text-white py-3 text-sm font-bold flex items-center justify-center gap-2"><Plus size={17}/> Select 2–8 Photos</button>
          <input ref={videoInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => addFiles(e.target.files, true)}/>
          <div className="grid grid-cols-4 gap-2 mt-3">{previews.map((src, i) => <button key={src} onClick={() => setActiveIndex(i)} className={`relative aspect-square rounded-lg overflow-hidden border-2 ${activeIndex === i ? "border-violet-600" : "border-transparent"}`}><img src={src} className="w-full h-full object-cover" alt={`Reel photo ${i+1}`}/><span className="absolute bottom-1 right-1 bg-black/60 text-white text-[9px] rounded px-1">{i+1}</span></button>)}</div>
        </div>
        <div className="bg-white rounded-2xl border p-4 space-y-3">
          <div className="font-bold text-sm">Reel branding</div>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={25} placeholder="Heading" className="w-full border rounded-xl px-3 py-3 text-sm"/>
          <input value={shopName} onChange={(e) => setShopName(e.target.value)} maxLength={30} placeholder="Shop name" className="w-full border rounded-xl px-3 py-3 text-sm"/>
          <div className="flex gap-2">{BACKDROPS.slice(0,5).map((b) => <button key={b.id} onClick={() => setBackdrop(b.value)} className={`w-9 h-9 rounded-full border-2 ${backdrop === b.value ? "border-violet-600" : "border-slate-200"}`} style={{background:b.value}}/>)}</div>
        </div>
        {videoUrl && <div className="bg-white rounded-2xl border p-3"><video src={videoUrl} controls playsInline className="w-full rounded-xl bg-black"/><button onClick={downloadVideo} className="w-full mt-3 bg-emerald-600 text-white rounded-xl py-3 text-sm font-bold flex justify-center items-center gap-2"><Download size={16}/> Download Reel (.webm)</button></div>}
        <button disabled={busy || files.length < 2} onClick={makeReel} className="w-full rounded-xl bg-violet-700 text-white py-3.5 font-extrabold text-sm disabled:opacity-40">{busy ? "Creating…" : "Create Product Reel"}</button>
        {!videoSupported && <p className="text-[11px] text-amber-700 bg-amber-50 rounded-xl p-3">Aapke current browser mein local video recording supported nahi dikh rahi. Photo Studio phir bhi kaam karega.</p>}
        <p className="text-[10px] text-slate-500">Reel local browser mein banti hai; audio, transitions aur AI effects abhi shamil nahi hain. Output WebM format mein hoga.</p>
        <canvas ref={canvasRef} className="hidden"/>
      </div>}
      <div className="mx-4 mb-4 text-[10px] text-slate-400 text-center">Photos aapke device par process hoti hain. Studio abhi AI background removal ya cloud AI use nahi karta.</div>
    </div>
  );
}
