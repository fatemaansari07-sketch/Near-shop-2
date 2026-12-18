import React, { useEffect, useRef, useState } from "react";
import { supabase } from "../../supabaseClient";
import { usePlatformFeatures } from "../../lib/platform";
import GoogleAd from "./GoogleAd";
import { trackAdEvent } from "./adFrequency";

// Live ads come from the admin panel (table app_ads). RLS hides expired / paused ads.
let cache = { t: 0, rows: null, p: null };
export function loadLiveAds() {
  if (cache.rows && Date.now() - cache.t < 120000) return Promise.resolve(cache.rows);
  if (!cache.p) cache.p = supabase.from("app_ads").select("*").then(({ data, error }) => {
    if (error) throw error;
    cache = { t: Date.now(), rows: data || [], p: null };
    return cache.rows;
  }).catch(() => { cache.p = null; return []; });
  return cache.p;
}
export const isLiveAd = (a) => a.active && new Date(a.starts_at) <= new Date() && new Date(a.ends_at) > new Date();
const live = isLiveAd;

export async function trackAd(ad, event, placement) {
  return trackAdEvent(ad, event, placement || ad?.delivery_placement || "feed");
}

export function useAd(placement, seed = 0) { return useAdState(placement, seed).ad; }
export function useAdState(placement, seed = 0) {
  const [state, setState] = useState({ ad: null, loaded: false });
  useEffect(() => {
    let alive = true;
    Promise.all([
      loadLiveAds(),
      Promise.resolve(supabase.rpc("live_advertiser_campaigns", { p_placement: placement })).catch(() => ({ data: [] }))
    ]).then(([rows, externalResult]) => {
      if (!alive) return;
      const regular = (rows || []).filter((a) => live(a) && a.kind !== "sponsored_shop" && (a.placements || []).includes(placement));
      const external = (externalResult?.data || []).map(c => ({
        id: c.id, _source: "advertiser", kind: "external", title: c.title, body: c.body,
        image_url: c.image_url, video_url: c.video_url, link_url: c.destination_url ||
          (c.whatsapp_number ? `https://wa.me/${String(c.whatsapp_number).replace(/[^0-9]/g, "")}` : ""),
        button_text: c.button_text, brand_name: c.brand_name, delivery_placement: placement, active: true,
        starts_at: new Date(0).toISOString(), ends_at: new Date(Date.now() + 86400000).toISOString(),
        placements: [placement]
      }));
      const list = [...external, ...regular];
      const ad = list.length ? list[Math.floor((Date.now() / 60000 + seed) % list.length)] : null;
      setState({ ad, loaded: true });
    }).catch(() => { if (alive) setState({ ad: null, loaded: true }); });
    return () => { alive = false; };
  }, [placement, seed]);
  return state;
}

export const openAd = (ad, placement) => {
  const url = ad?.link_url;
  // Open synchronously to avoid mobile popup blockers; click counting is verified separately.
  if (url && /^https:\/\//i.test(url)) window.open(url, "_blank", "noopener,noreferrer");
  trackAd(ad, "click", placement).catch(() => {});
};


function GoogleAdGate({ placement, className = "" }) {
  const [allowed, setAllowed] = useState(false);
  const anchor = useRef(null);
  const attempted = useRef(false);
  useEffect(() => {
    const node = anchor.current;
    if (!node || attempted.current) return undefined;
    const approve = async () => {
      if (attempted.current) return;
      attempted.current = true;
      const ok = await trackAdEvent({ id: "00000000-0000-0000-0000-000000000001", _source: "network" }, "view", placement);
      setAllowed(ok);
    };
    if (typeof IntersectionObserver === "undefined") { approve(); return undefined; }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5)) approve();
    }, { threshold: [0.5] });
    observer.observe(node);
    return () => observer.disconnect();
  }, [placement]);
  return <div ref={anchor} className={`min-h-px ${className}`}>{allowed ? <GoogleAd placement={placement} /> : null}</div>;
}

function AdSlotInner({ placement, seed = 0, className = "" }) {
  const { ad, loaded } = useAdState(placement, seed);
  const [authorized, setAuthorized] = useState(false);
  const [checked, setChecked] = useState(false);
  const anchor = useRef(null);
  const attempted = useRef(false);

  useEffect(() => {
    if (!loaded || !ad || !anchor.current || attempted.current) return;
    const node = anchor.current;
    let timer;
    const approve = async () => {
      if (attempted.current) return;
      attempted.current = true;
      const ok = await trackAd(ad, "view", placement);
      setAuthorized(ok);
      setChecked(true);
    };
    if (typeof IntersectionObserver === "undefined") { approve(); return undefined; }
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5) || attempted.current) return;
      timer = window.setTimeout(approve, 1000);
    }, { threshold: [0.5] });
    observer.observe(node);
    return () => { observer.disconnect(); if (timer) window.clearTimeout(timer); };
  }, [loaded, ad, placement]);

  if (!loaded) return null;
  if (!ad) return <GoogleAdGate placement={placement} className={className} />;
  if (!checked || !authorized) return <div ref={anchor} className={`min-h-px ${className}`} aria-hidden="true" />;
  return (
    <div ref={anchor} className={`bg-white rounded-2xl border border-gray-100 overflow-hidden ${className}`}>
      <div className="flex items-center justify-between px-4 pt-3 text-[10px] text-gray-400"><span className="font-bold tracking-wide">AD · {ad._source === "advertiser" ? `Sponsored · ${ad.brand_name || "Brand"}` : ad.kind === "affiliate" ? "Sponsored link" : "Promoted"}</span></div>
      {ad.image_url && <img src={ad.image_url} alt="" loading="lazy" className="w-full h-auto block mt-2" />}
      {!ad.image_url && ad.video_url && <video src={ad.video_url} controls playsInline className="w-full max-h-56 bg-black mt-2" />}
      <div className="px-4 py-3">
        <div className="font-bold text-sm text-gray-800">{ad.title}</div>
        {ad.body && <div className="text-xs text-gray-500 mt-1">{ad.body}</div>}
        <button onClick={() => openAd(ad, placement)} className="mt-3 w-full bg-violet-600 text-white text-sm font-bold py-2.5 rounded-xl">{ad.button_text || "Dekhein"}</button>
        {ad.kind === "affiliate" && <div className="text-[9px] text-gray-400 mt-1.5">Is link se kharidne par humein commission mil sakta hai.</div>}
      </div>
    </div>
  );
}

export default function AdSlot(props) { const { isOn } = usePlatformFeatures(); return isOn("ads_show") ? <AdSlotInner {...props} /> : null; }
