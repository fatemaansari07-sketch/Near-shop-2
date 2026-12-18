import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";
import { PLACEMENTS } from "../ads/placements";
import { DEFAULT_AD_FREQUENCY, loadAdFrequency } from "../ads/adFrequency";

const PhotoStudio = lazy(() => import("../studio/PhotoStudio"));
const STUDIO_SHOP = { id: "nearshop-ad", name: "NearShop", products: [], phone: "" };

const PLACES = PLACEMENTS;
const UNITS = { ghante: 3600000, din: 86400000 };
const blank = { kind: "affiliate", title: "", body: "", image_url: "", link_url: "", button_text: "Dekhein", placements: ["home"], amount: 7, unit: "din", shop_id: "", keywords: "" };
// Phone photo -> max 1000px JPEG (~100-200 KB) kept inside the ad row, so no storage setup is needed.
async function compressImage(file, max = 1000) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  for (const q of [0.8, 0.65, 0.5]) { const u = c.toDataURL("image/jpeg", q); if (u.length < 450000) return u; }
  return c.toDataURL("image/jpeg", 0.4);
}
const state = (a) => { const now = Date.now(); if (!a.active) return ["Band", "bg-gray-100 text-gray-600"]; if (new Date(a.ends_at) <= now) return ["Khatam", "bg-red-100 text-red-600"]; if (new Date(a.starts_at) > now) return ["Aane wala", "bg-amber-100 text-amber-700"]; return ["Chalu", "bg-emerald-100 text-emerald-700"]; };
const left = (a) => { const ms = new Date(a.ends_at) - Date.now(); if (ms <= 0) return ""; const h = Math.floor(ms / 3600000); return h >= 48 ? `${Math.floor(h / 24)} din baaki` : `${h} ghante baaki`; };

export default function AdsAdmin({ adminPassword, shops = [] }) {
  const [ads, setAds] = useState(null);
  const [studio, setStudio] = useState(false);
  const [shopQ, setShopQ] = useState("");
  const [custom, setCustom] = useState("");
  const [g, setG] = useState({ adsense_client: "", default_slot: "", enabled: false });
  const [frequency, setFrequency] = useState(DEFAULT_AD_FREQUENCY);
  const [frequencyBusy, setFrequencyBusy] = useState(false);
  const [securitySummary, setSecuritySummary] = useState(null);
  const [securityBusy, setSecurityBusy] = useState(false);
  useEffect(() => {
    supabase.from("platform_settings").select("settings").eq("id", "ad_networks").maybeSingle().then(({ data }) => { if (data?.settings) setG((x) => ({ ...x, ...data.settings })); }).catch(() => {});
    loadAdFrequency(true).then(setFrequency);
  }, []);
  const saveFrequency = async () => {
    setFrequencyBusy(true);
    const clean = {
      enabled: !!frequency.enabled,
      min_interval_minutes: Math.max(0, Math.min(1440, Number(frequency.min_interval_minutes) || 0)),
      daily_max: Math.max(0, Math.min(500, Number(frequency.daily_max) || 0)),
      placements: { ...DEFAULT_AD_FREQUENCY.placements, ...(frequency.placements || {}) }
    };
    const { data, error } = await supabase.rpc("admin_update_platform_setting", {
      p_password: adminPassword, p_id: "ad_frequency", p_settings: clean
    });
    setFrequencyBusy(false);
    if (error || !data) setMsg("Ad frequency save nahi hui: " + (error?.message || "Admin password check karein."));
    else { setFrequency(clean); setMsg("Advertisement Frequency Manager save ho gaya ✔"); }
  };
  const saveG = async () => {
    const { data, error } = await supabase.rpc("admin_update_platform_setting", { p_password: adminPassword, p_id: "ad_networks", p_settings: { adsense_client: (g.adsense_client || "").trim(), default_slot: (g.default_slot || "").trim(), enabled: !!g.enabled } });
    setMsg(error || !data ? "Google ad save nahi hua: " + (error?.message || "password galat?") : "Google ads save ho gaye ✔");
  };

  const [f, setF] = useState(blank);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("admin_list_ads", { p_password: adminPassword });
    if (error) setMsg("Ads load nahi hue (SQL 20261116 chalaya?): " + error.message); else setAds(data || []);
  }, [adminPassword]);
  const loadSecuritySummary = useCallback(async () => {
    setSecurityBusy(true);
    const { data, error } = await supabase.rpc("admin_ad_security_summary", { p_password: adminPassword });
    setSecurityBusy(false);
    if (!error && data) setSecuritySummary(data);
  }, [adminPassword]);
  useEffect(() => { loadSecuritySummary(); }, [loadSecuritySummary]);
  useEffect(() => { load(); }, [load]);
  const save = async () => {
    setMsg("");
    const sp = f.kind === "sponsored_shop";
    const shopObj = shops.find((x) => x.id === f.shop_id);
    const title = f.title.trim() || (sp && shopObj ? shopObj.name : "");
    const kws = String(f.keywords || "").split(/[,\n]/).map((k) => k.trim().toLowerCase()).filter((k) => k.length >= 2);
    if (!title) return setMsg("Title likhiye.");
    if (sp && !f.shop_id) return setMsg("Dukaan chuniye.");
    if (sp && !kws.length) return setMsg("Kam se kam ek keyword likhiye (jaise: paracetamol, dawai).");
    if (!sp && !/^https:\/\//i.test(f.link_url.trim())) return setMsg("Link https:// se shuru hona chahiye.");
    if (f.image_url.trim() && !/^(https:\/\/|data:image\/)/i.test(f.image_url.trim())) return setMsg("Image link https:// se shuru hona chahiye, ya phone se photo chuniye.");
    if (!sp && !f.placements.length) return setMsg("Kam se kam ek jagah chuniye.");
    const dur = Number(f.amount) * UNITS[f.unit];
    if (!(dur > 0)) return setMsg("Kitne time ke liye lagana hai wo likhiye.");
    setBusy(true);
    const now = new Date();
    const { data, error } = await supabase.rpc("admin_save_ad", { p_password: adminPassword, p_ad: { kind: f.kind, title, body: f.body.trim(), image_url: f.image_url.trim(), link_url: f.link_url.trim(), button_text: f.button_text.trim() || "Dekhein", placements: sp ? ["search"] : f.placements, shop_id: sp ? f.shop_id : null, keywords: sp ? kws : [], starts_at: now.toISOString(), ends_at: new Date(now.getTime() + dur).toISOString(), active: true } });
    setBusy(false);
    if (error || !data) return setMsg("Save nahi hua: " + (error?.message || "password galat?"));
    setMsg("Ad lag gaya ✔ (users ko 2 minute me dikhne lagega)"); setF(blank); load();
  };
  const patch = async (a, p) => { const { error } = await supabase.rpc("admin_save_ad", { p_password: adminPassword, p_ad: { id: a.id, ...p } }); if (error) setMsg(error.message); load(); };
  const extend = (a, days) => patch(a, { ends_at: new Date(Math.max(Date.now(), new Date(a.ends_at).getTime()) + days * 86400000).toISOString() });
  const del = async (a) => { if (!window.confirm(`"${a.title}" delete karein?`)) return; await supabase.rpc("admin_delete_ad", { p_password: adminPassword, p_id: a.id }); load(); };
  const sponsoredForm = f.kind === "sponsored_shop";
  const extraKeys = f.placements.filter((k) => !PLACES.some(([p]) => p === k));
  const addCustom = () => { const k = custom.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30); if (k.length < 2) return setMsg("Naam me kam se kam 2 akshar (a-z, 0-9, _)."); if (!f.placements.includes(k)) setF((x) => ({ ...x, placements: [...x.placements, k] })); setCustom(""); setMsg(`"${k}" jod diya. App me jahan AdSlot placement="${k}" laga hoga wahin dikhega.`); };
  const filteredShops = shops.filter((x) => !shopQ.trim() || String(x.name || "").toLowerCase().includes(shopQ.trim().toLowerCase())).slice(0, 30);
  const inp = "w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm";
  return <div className="px-5 mt-4 space-y-4">
    {studio && <div className="fixed inset-0 z-[90] bg-white flex flex-col" data-testid="studio-modal">
      <div className="flex items-center justify-between px-4 py-3 border-b"><div className="min-w-0"><div className="font-extrabold text-sm">🎨 Studio — ad banao</div><div className="text-[11px] text-gray-500">Photo edit karo, phir neeche Share dabao. Image seedha ad me lag jayegi.</div></div><button onClick={() => setStudio(false)} aria-label="Band karo" className="text-2xl text-gray-400 px-2">×</button></div>
      <div className="flex-1 min-h-0 overflow-y-auto"><Suspense fallback={<div className="p-6 text-sm text-gray-400">Studio khul raha hai…</div>}>
        <PhotoStudio shop={STUDIO_SHOP} user={null} onShare={async (p) => { try { const file = await p.getFile(); const u = await compressImage(file); setF((x) => ({ ...x, image_url: u })); setStudio(false); setMsg("Studio ki image ad me lag gayi ✔"); } catch { setMsg("Studio se image nahi aayi, dobara try karein."); } }} />
      </Suspense></div></div>}
    <div className="bg-white rounded-2xl p-4 border border-violet-100 space-y-3" data-testid="ad-frequency-manager">
      <div><div className="font-extrabold text-sm">⏱️ Advertisement Frequency Manager</div><div className="text-[11px] text-gray-500">Ek user ko ads kitni baar aur kitne gap ke baad dikhne chahiye — yahan se control karein.</div></div>
      <label className="flex items-center gap-2 text-xs font-semibold"><input type="checkbox" className="w-4 h-4" checked={!!frequency.enabled} onChange={(e) => setFrequency((x) => ({ ...x, enabled: e.target.checked }))} />Frequency limit chalu rakhein</label>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] text-gray-600">Minimum gap (minutes)<input type="number" min="0" max="1440" className={inp} value={frequency.min_interval_minutes} onChange={(e) => setFrequency((x) => ({ ...x, min_interval_minutes: e.target.value }))} /></label>
        <label className="text-[11px] text-gray-600">Ek din me maximum ads<input type="number" min="0" max="500" className={inp} value={frequency.daily_max} onChange={(e) => setFrequency((x) => ({ ...x, daily_max: e.target.value }))} /></label>
      </div>
      <div className="text-[11px] font-bold text-gray-600">Alag-alag ad placement ON/OFF</div>
      <div className="grid grid-cols-2 gap-2">{[...PLACES].map(([key, label]) => <label key={key} className="flex items-center gap-2 text-xs"><input type="checkbox" className="w-4 h-4" checked={frequency.placements?.[key] !== false} onChange={(e) => setFrequency((x) => ({ ...x, placements: { ...(x.placements || {}), [key]: e.target.checked } }))} />{label}</label>)}</div>
      <div className="text-[10px] text-gray-500">Limit signed-in account par server se lagti hai, isliye dusre phone/browser par bhi same account ki limit follow hogi. Guest users ke impressions aur advertiser billing server verification ke bina count nahi honge.</div>
      <button onClick={saveFrequency} disabled={frequencyBusy} className="w-full bg-violet-600 disabled:opacity-50 text-white font-bold py-2.5 rounded-xl text-sm">{frequencyBusy ? "Save ho raha hai…" : "Frequency settings save"}</button>
    </div>
    <div className="bg-white rounded-2xl p-4 border border-amber-100 space-y-2" data-testid="ad-security-summary">
      <div className="flex items-center justify-between gap-2"><div className="font-extrabold text-sm">🛡️ Ad Fraud / Bot Protection</div><button onClick={loadSecuritySummary} disabled={securityBusy} className="text-xs font-bold text-violet-700">{securityBusy ? "Loading…" : "Refresh"}</button></div>
      <div className="text-[11px] text-gray-500">Server-side duplicate detection, click-without-view blocking, per-account rate limits aur hard daily safety cap.</div>
      {securitySummary && Number(securitySummary.blocked_24h || 0) >= 20 && <div className="rounded-xl bg-red-50 border border-red-200 p-2 text-xs font-semibold text-red-700">⚠️ Pichhle 24 ghante me suspicious ad activity zyada mili hai. Logs aur advertiser traffic review karein.</div>}
      {securitySummary ? <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl bg-gray-50 p-2"><div className="text-gray-500">Blocked (24h)</div><div className="font-extrabold text-lg">{securitySummary.blocked_24h || 0}</div></div>
        <div className="rounded-xl bg-gray-50 p-2"><div className="text-gray-500">Blocked (7 din)</div><div className="font-extrabold text-lg">{securitySummary.blocked_7d || 0}</div></div>
        <div className="rounded-xl bg-gray-50 p-2"><div className="text-gray-500">Rate / hard limit</div><div className="font-extrabold text-lg">{securitySummary.rate_limited_24h || 0}</div></div>
        <div className="rounded-xl bg-gray-50 p-2"><div className="text-gray-500">Duplicate views/clicks</div><div className="font-extrabold text-lg">{securitySummary.duplicate_24h || 0}</div></div>
        <div className="rounded-xl bg-gray-50 p-2"><div className="text-gray-500">Click without view</div><div className="font-extrabold text-lg">{securitySummary.click_without_view_24h || 0}</div></div>
        <div className="rounded-xl bg-gray-50 p-2"><div className="text-gray-500">Active accounts (7d)</div><div className="font-extrabold text-lg">{securitySummary.active_accounts_7d || 0}</div></div>
      </div> : <div className="text-[11px] text-gray-400">Summary SQL migration apply hone ke baad dikhega.</div>}
      <div className="text-[10px] text-amber-700">Note: ye bot/fraud risk ko kam karta hai, 100% bot-proof guarantee nahi hai. Google AdSense apni invalid-traffic detection khud chalata hai.</div>
    </div>
    <div className="bg-white rounded-2xl p-4 border border-gray-100 space-y-2" data-testid="google-card">
      <div className="font-extrabold text-sm">🌐 Google Ads (AdSense)</div>
      <div className="text-[11px] text-gray-500">Jahan koi local ad nahi hota wahan Google ka ad dikhega. Google account se Publisher ID (ca-pub-…) aur Ad unit ID (sirf number) yahan daalo. Ye tabhi dikhta hai jab "Ads (sab jagah)" aur "Google Ads" switch LIVE ho.</div>
      <input className={inp} placeholder="Publisher ID (ca-pub-1234567890123456)" value={g.adsense_client || ""} onChange={(e) => setG({ ...g, adsense_client: e.target.value })} />
      <input className={inp} placeholder="Ad unit ID (jaise 1234567890)" value={g.default_slot || ""} onChange={(e) => setG({ ...g, default_slot: e.target.value })} />
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" className="w-4 h-4" checked={!!g.enabled} onChange={(e) => setG({ ...g, enabled: e.target.checked })} />Google ads chalu</label>
      <button onClick={saveG} className="w-full bg-gray-800 text-white font-bold py-2.5 rounded-xl text-sm">Google settings save</button>
      <div className="text-[10px] text-amber-700">Dhyan: Google ads user ke device ka data use karte hain. DPDP ke hisaab se privacy policy me likhna aur zaroorat par consent lena padta hai.</div>
    </div>
    <div className="bg-white rounded-2xl p-4 border border-gray-100 space-y-2">
      <div className="font-extrabold text-sm">📢 Naya Ad lagao</div>
      <div className="flex gap-2">{[["affiliate", "Affiliate (Amazon etc.)"], ["app_promo", "App / Promotion"], ["sponsored_shop", "🏪 Sponsored Dukaan"]].map(([k, l]) => <button key={k} onClick={() => setF({ ...f, kind: k })} className={`flex-1 py-2 px-1 rounded-xl text-[11px] font-bold ${f.kind === k ? "bg-violet-600 text-white" : "bg-gray-100 text-gray-600"}`}>{l}</button>)}</div>
      <input className={inp} placeholder="Title (jaise: Amazon Great Sale)" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={120} />
      {sponsoredForm && <div className="space-y-2 bg-amber-50 border border-amber-200 rounded-xl p-3" data-testid="sponsored-form">
        <div className="text-[11px] font-bold text-amber-800">Kaun si dukaan upar dikhani hai?</div>
        <input className={inp} placeholder="Dukaan ka naam dhoondho" value={shopQ} onChange={(e) => setShopQ(e.target.value)} />
        <select className={inp} value={f.shop_id} onChange={(e) => setF({ ...f, shop_id: e.target.value })} data-testid="sponsored-shop"><option value="">— dukaan chuniye —</option>{filteredShops.map((x) => <option key={x.id} value={x.id}>{x.name}{x.city ? ` · ${x.city}` : ""}{x.category ? ` · ${x.category}` : ""}</option>)}</select>
        <div className="text-[11px] font-bold text-amber-800">Kin search par dikhana hai? (comma se alag)</div>
        <input className={inp} placeholder="paracetamol, dawai, medicine, tablet" value={f.keywords} onChange={(e) => setF({ ...f, keywords: e.target.value })} data-testid="sponsored-keywords" />
        <div className="text-[10px] text-amber-700">Customer ye shabd search karega to dukaan "AD · Sponsored" ban kar sabse upar dikhegi, saath me dukaan ka matching product aur price bhi.</div>
      </div>}
      <textarea className={inp} rows={2} placeholder="Chhota description (optional)" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={300} />
      <div className="text-[11px] text-gray-500 font-semibold">Image (optional)</div>
      <button type="button" onClick={() => setStudio(true)} data-testid="open-studio" className="w-full bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200 text-xs font-bold py-2.5 rounded-xl">🎨 Studio se ad banao (photo)</button>
      <input type="file" accept="image/*" className="w-full text-sm" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; try { setF((x) => ({ ...x })); const u = await compressImage(file); setF((x) => ({ ...x, image_url: u })); setMsg(""); } catch { setMsg("Photo padhi nahi gayi, dusri try karein."); } }} />
      {f.image_url.startsWith("data:") ? <div className="relative"><img src={f.image_url} alt="" className="w-full max-h-44 object-contain rounded-xl border border-gray-100" /><button onClick={() => setF({ ...f, image_url: "" })} className="absolute top-1 right-1 bg-black/60 text-white text-xs rounded-full px-2 py-0.5">Hatao</button></div>
        : <input className={inp} placeholder="ya image ka link https://…" value={f.image_url} onChange={(e) => setF({ ...f, image_url: e.target.value })} />}
      {!sponsoredForm && <input className={inp} placeholder="Ad ka link https://… (affiliate link yahan)" value={f.link_url} onChange={(e) => setF({ ...f, link_url: e.target.value })} />}
      <input className={inp} placeholder="Button ka text (Dekhein / Kharidein)" value={f.button_text} onChange={(e) => setF({ ...f, button_text: e.target.value })} maxLength={20} />
      {!sponsoredForm && <div className="text-[11px] text-gray-500 font-semibold">Kahan dikhana hai</div>}
      {!sponsoredForm && <><div className="grid grid-cols-2 gap-2">{[...PLACES, ...extraKeys.map((k) => [k, `${k} (custom)`])].map(([k, l]) => <label key={k} className="flex items-center gap-2 text-xs"><input type="checkbox" className="w-4 h-4" checked={f.placements.includes(k)} onChange={() => setF({ ...f, placements: f.placements.includes(k) ? f.placements.filter((x) => x !== k) : [...f.placements, k] })} />{l}</label>)}</div>
      <div className="flex gap-2"><input className={inp} placeholder="Alag jagah ka naam (jaise: mera_banner)" value={custom} onChange={(e) => setCustom(e.target.value)} data-testid="custom-placement" /><button type="button" onClick={addCustom} className="px-4 rounded-xl bg-gray-100 text-xs font-bold shrink-0">Jodo</button></div></>}
      <div className="text-[11px] text-gray-500 font-semibold">Kitne time ke liye</div>
      <div className="flex gap-2"><input type="number" min="1" className={inp} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
        <select className={inp} value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}><option value="ghante">Ghante</option><option value="din">Din</option></select></div>
      <button onClick={save} disabled={busy} className="w-full bg-violet-600 disabled:opacity-50 text-white font-bold py-3 rounded-xl">{busy ? "Lag raha hai…" : "Ad lagao"}</button>
      {msg && <div className="text-xs text-gray-600">{msg}</div>}
    </div>
    <div className="bg-white rounded-2xl p-4 border border-gray-100">
      <div className="font-extrabold text-sm mb-2">Saare Ads</div>
      {!ads && <div className="text-xs text-gray-400">Loading…</div>}
      {ads && !ads.length && <div className="text-xs text-gray-400">Abhi koi ad nahi.</div>}
      {(ads || []).map((a) => { const [lab, cls] = state(a); const ctr = a.impressions ? ((a.clicks / a.impressions) * 100).toFixed(1) : "0"; return <div key={a.id} className="border-t border-gray-50 py-3">
        <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="font-bold text-sm truncate">{a.title}</div>
          <div className="text-[10px] text-gray-400">{a.kind === "affiliate" ? "Affiliate" : a.kind === "sponsored_shop" ? `Sponsored dukaan · ${(a.keywords || []).join(", ")}` : "App promo"} · {(a.placements || []).join(", ")}{left(a) ? ` · ${left(a)}` : ""}</div></div>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${cls}`}>{lab}</span></div>
        <div className="text-[11px] text-gray-500 mt-1">👁 {a.impressions} views · 👆 {a.clicks} clicks · {ctr}%</div>
        <div className="flex gap-3 mt-2 text-[11px] font-bold">
          <button onClick={() => patch(a, { active: !a.active })} className="text-violet-700">{a.active ? "Pause" : "Chalu karo"}</button>
          <button onClick={() => extend(a, 1)} className="text-emerald-700">+1 din</button>
          <button onClick={() => extend(a, 7)} className="text-emerald-700">+7 din</button>
          <button onClick={() => del(a)} className="text-red-500">Delete</button></div>
      </div>; })}
    </div>
  </div>;
}
