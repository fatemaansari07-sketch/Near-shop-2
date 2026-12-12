import React, { useEffect, useRef, useState } from "react";
import { supabase } from "../../supabaseClient";
import { usePlatformFeatures } from "../../lib/platform";

// Google AdSense fallback: shown only when the admin saved a Google ad id (Admin -> Ads -> Google Ads) and turned it ON.
let netCache = { t: 0, v: null };
export async function loadAdNetworks() {
  if (netCache.v && Date.now() - netCache.t < 300000) return netCache.v;
  try { const { data } = await supabase.from("platform_settings").select("settings").eq("id", "ad_networks").maybeSingle(); netCache = { t: Date.now(), v: data?.settings || {} }; } catch { netCache = { t: Date.now(), v: {} }; }
  return netCache.v;
}
const CLIENT_RE = /^ca-pub-[0-9]{10,20}$/, SLOT_RE = /^[0-9]{6,20}$/;
function ensureScript(client) {
  if (document.querySelector("script[data-nearshop-adsense]")) return;
  const s = document.createElement("script"); s.async = true; s.crossOrigin = "anonymous"; s.dataset.nearshopAdsense = "1";
  s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(client); document.head.appendChild(s);
}
function GoogleAdInner({ placement, className = "" }) {
  const [cfg, setCfg] = useState(null); const pushed = useRef(false);
  useEffect(() => { let alive = true; loadAdNetworks().then((v) => { if (alive) setCfg(v); }); return () => { alive = false; }; }, []);
  const ok = !!cfg && cfg.enabled === true && CLIENT_RE.test(cfg.adsense_client || "");
  const slot = ok ? String(cfg.slots?.[placement] || cfg.default_slot || "") : "";
  const show = ok && SLOT_RE.test(slot);
  useEffect(() => { if (!show || pushed.current) return; pushed.current = true; ensureScript(cfg.adsense_client); try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch {} }, [show, cfg]);
  if (!show) return null;
  return <div className={`bg-white rounded-2xl border border-gray-100 overflow-hidden ${className}`} data-testid="google-ad">
    <div className="px-4 pt-2 text-[10px] font-bold tracking-wide text-gray-400">AD · Google</div>
    <ins className="adsbygoogle" style={{ display: "block", minHeight: 60 }} data-ad-client={cfg.adsense_client} data-ad-slot={slot} data-ad-format="auto" data-full-width-responsive="true" />
  </div>;
}
export default function GoogleAd(props) { const { isOn } = usePlatformFeatures(); return isOn("ads_show") && isOn("ads_google") ? <GoogleAdInner {...props} /> : null; }
