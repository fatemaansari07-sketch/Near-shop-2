import React, { useEffect, useMemo, useState } from "react";
import { loadLiveAds, isLiveAd, trackAd } from "./AdSlot";
import { usePlatformFeatures } from "../../lib/platform";
import { distanceKm, formatKm, formatINR } from "../../data/mockData";

// Search ads: admin links a shop to keywords (e.g. "paracetamol, dawai"); when a customer searches that word the shop shows on top as "AD · Sponsored".
function SponsoredShopsInner({ q, shops, userCoords, onOpenShop }) {
  const [ads, setAds] = useState([]);
  useEffect(() => { let alive = true; loadLiveAds().then((rows) => { if (alive) setAds((rows || []).filter((a) => a.kind === "sponsored_shop" && isLiveAd(a) && a.shop_id)); }); return () => { alive = false; }; }, []);
  const term = (q || "").trim().toLowerCase();
  const list = useMemo(() => {
    if (term.length < 2) return [];
    const seenShop = new Set();
    return ads
      .filter((a) => (a.keywords || []).some((k) => k && (term.includes(k) || (term.length >= 3 && k.includes(term)))))
      .sort((a, b) => (b.priority || 0) - (a.priority || 0))
      .map((ad) => { const shop = (shops || []).find((s) => s.id === ad.shop_id); if (!shop || shop.isBlocked || seenShop.has(shop.id)) return null; seenShop.add(shop.id);
        const product = !shop.hideProductPrices ? (shop.products || []).find((p) => !p.archived_at && String(p.name || "").toLowerCase().includes(term) && Number(p.price) > 0) : null;
        return { ad, shop, product, dist: distanceKm(userCoords?.lat, userCoords?.lng, shop.lat, shop.lng) }; })
      .filter(Boolean).slice(0, 2);
  }, [ads, term, shops, userCoords]);
  const key = list.map((x) => x.ad.id).join(",");
  useEffect(() => { list.forEach((x) => trackAd(x.ad, "view")); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!list.length) return null;
  return <div className="space-y-2 mb-3" data-testid="sponsored-shops">
    {list.map(({ ad, shop, product, dist }) => <button key={ad.id} type="button" onClick={() => { trackAd(ad, "click"); onOpenShop?.(shop); }} data-testid="sponsored-card" className="w-full text-left bg-amber-50 border border-amber-200 rounded-2xl p-3 flex items-center gap-3">
      <div className="w-11 h-11 rounded-xl bg-white flex items-center justify-center text-xl shrink-0">🏪</div>
      <div className="min-w-0 flex-1">
        <span className="text-[9px] font-extrabold bg-amber-200 text-amber-800 px-1.5 py-0.5 rounded">AD · Sponsored</span>
        <div className="font-bold text-sm truncate mt-0.5">{shop.name}</div>
        <div className="text-[11px] text-gray-500 truncate">{dist != null && Number.isFinite(dist) ? `${formatKm(dist)} · ` : ""}{shop.area || shop.city || ""}{product ? ` · ${product.name} ${formatINR(product.price)}` : ""}</div>
        {ad.body && <div className="text-[11px] text-amber-800 truncate">{ad.body}</div>}
      </div>
      <span className="text-xs font-bold text-violet-700 shrink-0">Dekho →</span></button>)}
  </div>;
}
export default function SponsoredShops(props) { const { isOn } = usePlatformFeatures(); return isOn("ads_show") && isOn("ads_search") ? <SponsoredShopsInner {...props} /> : null; }
