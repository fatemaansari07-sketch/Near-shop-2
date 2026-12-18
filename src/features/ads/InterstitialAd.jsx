import React, { useState, useEffect, useRef } from "react";
import { X } from "../../shared/icons";
import { supabase } from "../../supabaseClient";
import { useAdState, openAd, trackAd } from "./AdSlot";
import { DEFAULT_PLATFORM_PRICING, mergePricingSettings } from "../promotions/pricingConfig";
import { usePlatformFeatures } from "../../lib/platform";

function InterstitialAdInner({ onClose }) {
  const [secondsLeft, setSecondsLeft] = useState(3);
  const [monthlyPrice, setMonthlyPrice] = useState(DEFAULT_PLATFORM_PRICING.misc.ad_free_monthly);
  const [authorized, setAuthorized] = useState(false);
  const [checking, setChecking] = useState(true);
  const { ad, loaded: adLoaded } = useAdState("popup");
  const attempted = useRef(false);

  useEffect(() => {
    let live = true;
    supabase.from("platform_settings").select("settings").eq("id", "pricing").maybeSingle().then(({ data }) => {
      if (live && data?.settings) setMonthlyPrice(mergePricingSettings(data.settings).misc.ad_free_monthly);
    });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!adLoaded) return;
    if (!ad) { setChecking(false); return; }
    if (attempted.current) return;
    attempted.current = true;
    let live = true;
    trackAd(ad, "view", "popup").then((ok) => {
      if (live) { setAuthorized(ok); setChecking(false); }
    }).catch(() => { if (live) { setAuthorized(false); setChecking(false); } });
    return () => { live = false; };
  }, [ad, adLoaded]);

  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [secondsLeft]);

  if (!adLoaded || (checking && ad)) return null;
  if (ad && !authorized) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6">
      <div className="w-full max-w-sm rounded-3xl overflow-hidden bg-white shadow-2xl">
        <div className="relative bg-gradient-to-br from-indigo-500 via-violet-500 to-purple-600 p-8 text-white text-center">
          <span className="absolute top-3 left-3 text-[10px] bg-white/25 px-2 py-0.5 rounded-full tracking-wide">SPONSORED</span>
          {secondsLeft > 0 ? (
            <span className="absolute top-3 right-3 text-xs bg-black/30 w-6 h-6 rounded-full flex items-center justify-center">{secondsLeft}</span>
          ) : (
            <button onClick={onClose} className="absolute top-3 right-3 bg-black/30 w-6 h-6 rounded-full flex items-center justify-center"><X size={14} /></button>
          )}
          {ad ? <>
            {ad.image_url ? <img src={ad.image_url} alt="" className="w-full max-h-48 object-contain rounded-xl mb-3 bg-white/10" /> : ad.video_url ? <video src={ad.video_url} controls playsInline className="w-full max-h-48 rounded-xl mb-3 bg-black" /> : <div className="text-5xl mb-3">📢</div>}
            <div className="text-xl font-bold">{ad.title}</div>
            {ad.body && <div className="text-sm opacity-90 mt-1">{ad.body}</div>}
            <button onClick={() => openAd(ad, "popup")} className="mt-4 bg-white text-violet-700 font-bold px-5 py-2 rounded-xl text-sm">{ad.button_text || "Dekhein"}</button>
          </> : <>
            <div className="text-5xl mb-3">🛍️</div>
            <div className="text-xl font-bold">NearShop Premium</div>
            <div className="text-sm opacity-90 mt-1">Remove ads &amp; unlock owner reply on reviews — ₹{monthlyPrice}/month</div>
          </>}
        </div>
        <div className="p-4"><button disabled={secondsLeft > 0} onClick={onClose} className="w-full py-3 rounded-xl bg-gray-100 disabled:opacity-50 font-semibold text-gray-500">{secondsLeft > 0 ? `Continue in ${secondsLeft}s` : "Continue to app"}</button></div>
      </div>
    </div>
  );
}

export function InterstitialAd(props) { const { isOn } = usePlatformFeatures(); return isOn("ads_show") ? <InterstitialAdInner {...props} /> : null; }
