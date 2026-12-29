import React, { useMemo } from "react";
import { distanceKm, formatKm, formatINR } from "../../data/mockData";
import { isPromotionActive, promotionRank } from "../promotions/promotionService";
import { queryMatchesProduct } from "../localBusiness/lbVariants";

// Customer jis cheez ko search kare, uski category ke PAID promoted shops (Promote Shop / Top Shop / Nearby First)
// alag card me dikhte hain — chahe unke paas wo product ho ya na ho. Har category me chalta hai.
const CAT_WORDS = {
  Pharmacy: ["medical", "medicine", "dawai", "dawa", "pharmacy", "chemist", "tablet", "goli"],
  Grocery: ["kirana", "grocery", "ration", "atta", "dal", "chawal"],
  Electronics: ["electronics", "mobile", "charger", "tv", "laptop"],
  Clothing: ["kapde", "clothes", "clothing", "shirt", "jeans"],
  Footwear: ["jute", "chappal", "shoes", "footwear"],
  Paint: ["paint", "rang", "colour"],
  Bakery: ["bakery", "cake", "bread"],
};
const SHOP_PROMOS = ["shop_boost", "top_shop", "nearby_first"];

export default function PromotedCategoryShops({ q, shops = [], userCoords, onOpenShop }) {
  const term = String(q || "").trim().toLowerCase();
  const data = useMemo(() => {
    if (term.length < 2) return null;
    const live = shops.filter((s) => !s.isBlocked);
    const count = {};
    live.forEach((s) => { if ((s.products || []).some((p) => !p.archived_at && queryMatchesProduct(p, term))) count[s.category] = (count[s.category] || 0) + 1; });
    Object.entries(CAT_WORDS).forEach(([cat, words]) => { if (words.some((w) => term.includes(w) || (term.length >= 3 && w.includes(term)))) count[cat] = (count[cat] || 0) + 5; });
    const cat = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!cat) return null;
    const list = live
      .filter((s) => s.category === cat && SHOP_PROMOS.includes(s.promotion?.type) && isPromotionActive(s.promotion))
      .map((s) => { const d = distanceKm(userCoords?.lat, userCoords?.lng, s.lat, s.lng); return { shop: s, d, rank: promotionRank(s.promotion, d), product: (s.products || []).find((p) => !p.archived_at && queryMatchesProduct(p, term) && Number(p.price) > 0) }; })
      .filter((x) => x.rank > 0)
      .sort((a, b) => (b.rank - a.rank) || ((a.d ?? 999) - (b.d ?? 999)))
      .slice(0, 3);
    return list.length ? { cat, list } : null;
  }, [term, shops, userCoords]);
  if (!data) return null;
  return <div data-testid="promoted-category" className="mb-3 rounded-2xl border border-yellow-300 bg-yellow-50 p-3">
    <div className="text-[11px] font-bold text-yellow-800 mb-2">⭐ Aap <b>{data.cat}</b> se related search kar rahe ho — in promoted shops ko bhi dekh lijiye</div>
    {data.list.map(({ shop, d, product }) => <div key={shop.id} className="bg-white rounded-xl p-3 mb-2 last:mb-0 border border-yellow-200">
      <div className="flex items-center gap-2"><div className="min-w-0 flex-1"><span className="text-[9px] font-extrabold bg-yellow-200 text-yellow-800 px-1.5 py-0.5 rounded">PROMOTED SHOP</span><div className="font-bold text-sm truncate mt-0.5">{shop.name}</div><div className="text-[11px] text-gray-500 truncate">{d != null && Number.isFinite(d) ? `${formatKm(d)} · ` : ""}{shop.area || shop.city || ""}{product && !shop.hideProductPrices ? ` · ${product.name} ${formatINR(product.price)}` : ""}</div></div></div>
      <div className="flex gap-2 mt-2"><button type="button" onClick={() => onOpenShop?.(shop)} className="flex-1 py-2 rounded-lg bg-violet-600 text-white text-xs font-bold">Shop dekho</button><button type="button" data-testid="promoted-search" onClick={() => onOpenShop?.(shop, undefined, q)} className="flex-1 py-2 rounded-lg bg-violet-50 text-violet-700 text-xs font-bold">🔍 Yahan "{String(q).slice(0, 14)}" search karo</button></div>
    </div>)}
  </div>;
}
