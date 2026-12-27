import React, { useState, useEffect, useRef } from "react";
import { supabase } from "../../supabaseClient";
import VoiceInput from "../../components/VoiceInput";
import { parseProductVoice, parseExpiry } from "../../lib/voiceParser";
import { formatINR, CATEGORIES, AREAS, BARCODE_DB, genId } from "../../data/mockData";
import { Search, MapPin, ScanLine, Flame, Megaphone, Trophy, HomeIcon, User, Plus, Store, Phone, MessageCircle, Navigation, Star, TrendingUp, Gavel, Gift, UsersIcon, ShieldCheck, X, ChevronRight, Check, Ban, Unlock, Zap, Calendar, Award, Share2, ArrowLeft, Camera, IndianRupee, BarChart3, PieIcon, Package, Clock, Send, Lock, Trash2, Printer, Receipt, ShoppingCart, History, Key, Database, Download, LogOut, Minus, Mic, Wifi, Bell, Timer, CircleDollarSign, BadgePercent } from "../../shared/icons";
import { pickCity } from "../needIt/needItUtils";

export function AddShopForm({ onBack, onSubmit, blockCheck, existingShopCount = 0, plan = "free", plans = {} }) {
  const planInfo = plans?.[plan] || { label: plan === "business_pro" ? "Business Pro" : plan === "multi_shop" ? "Multi-Shop" : "Free", price: plan === "business_pro" ? 4999 : plan === "multi_shop" ? 499 : 0, max_shops: plan === "business_pro" ? 100 : plan === "multi_shop" ? 10 : 1 };
  const maxShops = Math.max(1, Number(planInfo.max_shops) || 1);
  const limitReached = existingShopCount >= maxShops;
  const [form, setForm] = useState({ name: "", category: CATEGORIES[0], shopType: "retail", businessType: "", area: "", address: "", phone: "", city: "", state: "", country: "" });
  const [coords, setCoords] = useState(null); // { lat, lng } — captured via GPS, sent through on submit
  const [locating, setLocating] = useState(false);
  const [locateMsg, setLocateMsg] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const useMyLocation = () => {
    if (!navigator.geolocation) { setLocateMsg("GPS is device pe available nahi hai — address khud type kariye."); return; }
    setLocating(true);
    setLocateMsg("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude, lng = pos.coords.longitude;
        setCoords({ lat, lng });
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=18&addressdetails=1&lat=${lat}&lon=${lng}`);
          const data = await res.json();
          const auto = data?.display_name || "";
          const a = data?.address || {};
          const areaGuess = a.suburb || a.neighbourhood || a.city_district || a.town || a.village || "";
          const cityGuess = pickCity(a, "");
          const stateGuess = a.state || "";
          const countryGuess = a.country || "";
          setForm((f) => ({
            ...f, address: auto, area: areaGuess || f.area,
            city: cityGuess || f.city, state: stateGuess || f.state, country: countryGuess || f.country,
          }));
          setLocateMsg("Address bhar diya — gali no./room no./landmark add karke sahi kar lijiye. Agar address adhoora lage, phone ki Location setting me 'High Accuracy' mode on karke dobara try kariye.");
        } catch {
          setLocateMsg("Location mil gayi, lekin address text nahi nikal paya — khud type kar dijiye.");
        }
        setLocating(false);
      },
      () => { setLocateMsg("Location permission nahi mili — address khud type kariye."); setLocating(false); },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const submit = async () => {
    const isLocalBusiness = form.category === "Local Business";
    if (!form.name.trim()) { setError("Dukaan ka naam likhiye."); return; }
    if (isLocalBusiness && !form.businessType.trim()) { setError("Batayiye aap kya bechte ho (jaise: Sabji wala)."); return; }
    if (!isLocalBusiness && (!form.address.trim() || !form.area.trim() || form.phone.length !== 10)) { setError("Area, poora address aur 10 digit contact number bhariye."); return; }
    if (form.phone && form.phone.length !== 10) { setError("Contact number 10 digit ka hona chahiye."); return; }
    const blocked = blockCheck(form.phone, form.address);
    if (blocked) { setError("Yeh number ya address admin dwara block kiya gaya hai. Naya shop add nahi ho sakta."); return; }
    if (limitReached) {
      setError(`${planInfo.label} plan mein maximum ${maxShops} shop allowed hain. Upgrade request ke liye NearShop admin se contact karein. Online payment abhi available nahi hai.`);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await onSubmit({ ...form, coords });
      if (result !== true && result?.ok !== true) {
        const reason = result?.error || "Shop save nahi hui. Error check karke dobara try karein.";
        setError(reason.includes("PLAN_SHOP_LIMIT") ? "Aapke active plan ki shop limit poori ho gayi hai. Upgrade admin activation ke baad hi extra shop add hogi." : reason);
      }
    } catch (e) {
      setError(e?.message || "Shop save nahi hui. Dobara try karein.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="pb-24 min-h-screen bg-gray-50">
      <div className="bg-gradient-to-br from-violet-500 to-purple-600 px-5 pt-6 pb-6 rounded-b-3xl text-white">
        <button onClick={onBack} className="mb-3"><ArrowLeft size={20} /></button>
        <div className="text-2xl font-extrabold">Add Your Shop</div>
        <div className="text-white/80 text-sm mt-1">{limitReached ? "Aapke current plan ki shop limit poori ho gayi hai" : `${planInfo.label} plan · ${existingShopCount}/${maxShops} shops used`}</div>
      </div>
      <div className="px-5 mt-4 space-y-3">
        {limitReached && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
            <div className="font-bold text-sm text-amber-800">{planInfo.label} plan limit reached</div>
            <div className="text-xs text-amber-700 mt-1">Is plan mein {maxShops} shop tak allowed hain. Multi-Shop / Business Pro subscription monthly plan hai. App mein online payment abhi connect nahi hai; plan admin activation ke baad hi extra shop add hogi.</div>
          </div>
        )}
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Shop ka naam" className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm outline-none bg-white" />
        <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm outline-none bg-white">
          {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
        {form.category === "Local Business" && <div className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-xs text-emerald-800"><b>Local Business — bina sub-category ke.</b><br/>Fruit, sabji, Frankie, Manchurian, chai, bakery ya koi bhi local business add karein. Abhi sirf dukaan ka naam zaroori hai; area, address aur phone baad mein bhi bhar sakte hain.</div>}
        {form.category === "Local Business" && <div><label className="text-xs text-gray-500 font-medium">Aap kya bechte ho? (zaroori — search, Bid aur Need It isi se aapko dhoondhenge)</label><input data-testid="biz-type" value={form.businessType} onChange={(e) => setForm({ ...form, businessType: e.target.value })} placeholder="e.g. Sabji wala, Fruit shop, Momos, Chai" className="w-full border rounded-xl px-3 py-2.5 text-sm mt-1" /></div>}
        {form.category !== "Local Business" && <div className="rounded-xl border border-gray-200 bg-white p-3">
          <div className="text-xs font-bold text-gray-600 mb-2">Dukaan ka business type</div>
          <div className="grid grid-cols-3 gap-2">
            {[["retail","Retail"],["wholesale","Wholesale"],["both","Retail + Wholesale"]].map(([v,label]) => <button type="button" key={v} onClick={() => setForm({ ...form, shopType: v })} className={`rounded-lg border px-2 py-2 text-[11px] font-bold ${form.shopType===v?"bg-violet-600 text-white border-violet-600":"bg-white text-gray-600"}`}>{label}</button>)}
          </div>
          <div className="text-[10px] text-gray-400 mt-2">Product category alag rahegi; ye batata hai ki dukaan retail, wholesale ya dono karti hai.</div>
        </div>}

        <button
          type="button" disabled={locating} onClick={useMyLocation}
          className="w-full flex items-center justify-center gap-2 bg-emerald-50 disabled:opacity-60 text-emerald-700 font-semibold py-3 rounded-xl text-sm"
        >
          <Navigation size={15} /> {locating ? "Location le rahe hain..." : "📍 Use My Current Location"}
        </button>
        {locateMsg && <div className="text-xs text-gray-500">{locateMsg}</div>}

        <div>
          <label className="text-xs text-gray-500 font-medium">Area / Mohalla {form.category === "Local Business" ? "(optional — baad mein bhi bhar sakte hain)" : ""}</label>
          <input
            value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value })}
            placeholder="e.g. Rasulabad, Bhatar Road" className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm outline-none bg-white mt-1"
          />
        </div>

        <div>
          <label className="text-xs text-gray-500 font-medium">Poora address {form.category === "Local Business" ? "(optional — baad mein bhi bhar sakte hain)" : ""}</label>
          <textarea
            value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })}
            placeholder="Gali no., room/dukan no., landmark — sab yaha add/edit kar sakte hain"
            rows={2} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm outline-none bg-white mt-1"
          />
        </div>

        <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })} placeholder={form.category === "Local Business" ? "Contact number (optional)" : "Shop contact number"} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm outline-none bg-white" />
        {error && <div className="text-red-500 text-sm">{error}</div>}
        <button disabled={saving || limitReached} onClick={submit} className="w-full bg-violet-600 disabled:opacity-50 text-white font-semibold py-3.5 rounded-xl">
          {saving ? "Adding..." : limitReached ? "Plan Upgrade Required" : "Add Shop — Go Live Instantly"}
        </button>
      </div>
    </div>
  );
}

/* ============================================================================
   FILE: components/BarcodeScanModal.jsx
============================================================================ */

export function BarcodeScanModal({ onClose, onDetected, subtitle }) {
  const [status, setStatus] = useState("starting"); // starting | scanning | error
  const [errMsg, setErrMsg] = useState("");
  const regionId = useRef(`scan-region-${Math.random().toString(36).slice(2)}`).current;
  const scannerRef = useRef(null);
  const stoppedRef = useRef(false);

  const safeStop = async () => {
    if (stoppedRef.current || !scannerRef.current) return;
    stoppedRef.current = true;
    try { await scannerRef.current.stop(); } catch {}
    try { await scannerRef.current.clear(); } catch {}
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        const scanner = new Html5Qrcode(regionId);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 250, height: 150 } },
          async (decodedText) => {
            if (cancelled) return;
            cancelled = true;
            await safeStop();
            const known = BARCODE_DB.find((b) => b.code === decodedText);
            onDetected(known || { code: decodedText, name: "", suggestedPrice: "" });
          },
          () => {},
        );
        if (!cancelled) setStatus("scanning");
      } catch (err) {
        if (!cancelled) { setStatus("error"); setErrMsg("Camera access nahi mila — permission diya hai ya check kariye, ya neeche se number khud daaliye."); }
      }
    })();
    return () => {
      cancelled = true;
      safeStop();
    };
  }, []);

  const manualEntry = async () => {
    const code = prompt("Barcode number daaliye:");
    if (!code) return;
    await safeStop();
    const known = BARCODE_DB.find((b) => b.code === code);
    onDetected(known || { code, name: "", suggestedPrice: "" });
  };

  const handleClose = async () => {
    await safeStop();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-6">
      <div className="w-72 h-72 rounded-2xl overflow-hidden relative bg-black">
        <div id={regionId} className="w-full h-full [&_video]:object-cover [&_video]:w-full [&_video]:h-full" />
        {status === "starting" && (
          <div className="absolute inset-0 flex items-center justify-center text-white text-sm">Camera khul rahi hai...</div>
        )}
      </div>
      <div className="text-white mt-4 text-sm text-center">{subtitle || "Barcode ko frame ke andar rakhiye..."}</div>
      {status === "error" && <div className="text-red-300 text-xs mt-2 text-center max-w-xs">{errMsg}</div>}
      <button onClick={manualEntry} className="mt-4 text-white/70 text-xs underline">Barcode number khud type karo</button>
      <button onClick={handleClose} className="mt-3 bg-white/20 text-white px-6 py-2 rounded-full text-sm">Cancel</button>
    </div>
  );
}

/* ============================================================================
   FILE: screens/MyShopDashboard.jsx
============================================================================ */

