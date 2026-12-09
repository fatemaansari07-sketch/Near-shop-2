import React, { useState } from "react";
import { ArrowLeft, Image as ImageIcon, Video } from "lucide-react";
import PhotoStudio from "./PhotoStudio";
import VideoEditor from "./VideoEditor";
import ShareSheet from "./ShareSheet";
import { usePlatformFeatures } from "../../lib/platform";

// NearShop Studio: ONE photo studio (enhance + poster + product ads) and ONE video studio (photos + videos + product ads). Free.
export default function NearShopStudio({ user, shop: initialShop, shops = [], onBack, onPostSuccess, onPromote }) {
  const [shopId, setShopId] = useState(initialShop?.id || shops[0]?.id || "");
  const shop = shops.find((s) => s.id === shopId) || initialShop || shops[0] || null;
  const [tab, setTab] = useState("photo");
  const [sheet, setSheet] = useState(null);
  const { isOn } = usePlatformFeatures();
  const photoOn = isOn("studio_photo"), videoOn = isOn("studio_video");
  const eff = tab === "video" ? (videoOn || !photoOn ? "video" : "photo") : (photoOn || !videoOn ? "photo" : "video");
  const top = (id, label, icon) => <button onClick={() => setTab(id)} data-testid={`group-${id}`} className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold ${eff === id ? "bg-white text-slate-950" : "bg-white/5 text-slate-300"}`}>{icon}{label}</button>;
  return <div className="fixed inset-0 z-[80] flex h-[100dvh] w-full flex-col overflow-hidden bg-[#090b12] text-white">
    <header className="z-20 flex shrink-0 items-center gap-3 border-b border-white/10 bg-[#10131d] px-3 py-3">
      <button onClick={onBack} aria-label="Back" className="rounded-xl bg-white/10 p-2.5 text-white"><ArrowLeft size={19} /></button>
      <div className="min-w-0 flex-1"><div className="text-base font-black tracking-tight">NearShop Studio <span className="ml-1 rounded bg-violet-500/20 px-1.5 py-0.5 text-[9px] text-violet-200">V4</span></div><div className="truncate text-[10px] text-slate-400">{shop?.name || "Free creative studio"}</div></div>
      {shops.length > 1 && <select value={shop?.id || ""} onChange={(e) => setShopId(e.target.value)} className="max-w-[120px] rounded-lg bg-white/10 px-2 py-2 text-[10px] text-white">{shops.map((s) => <option className="text-black" key={s.id} value={s.id}>{s.name}</option>)}</select>}
    </header>
    <div className="flex shrink-0 gap-2 border-b border-white/10 bg-[#10131d] px-3 py-2">{photoOn && top("photo", "Photo", <ImageIcon size={15} />)}{videoOn && top("video", "Video", <Video size={15} />)}</div>
    <div className={eff === "photo" ? "flex min-h-0 flex-1 flex-col" : "hidden"}><PhotoStudio key={`p${shop?.id}`} shop={shop} user={user} onShare={setSheet} /></div>
    <div className={eff === "video" ? "flex min-h-0 flex-1 flex-col" : "hidden"}><VideoEditor key={`v${shop?.id}`} shop={shop} onShare={setSheet} /></div>
    {sheet && <ShareSheet spec={sheet} shop={shop} user={user} onPromote={onPromote} onPosted={() => { setSheet(null); onPostSuccess?.(); }} onClose={() => setSheet(null)} />}
  </div>;
}
