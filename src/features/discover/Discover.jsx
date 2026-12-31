import React, { useState, useEffect, useMemo, useRef } from "react";
import { notifyAlert, toggleWatch } from "../../lib/alerts";
import PromotedCategoryShops from "./PromotedCategoryShops";
import { supabase } from "../../supabaseClient";
import VoiceInput from "../../components/VoiceInput";
import { usePlatformFeatures } from "../../lib/platform";
import TopStrips from "./TopStrips";
import AdSlot from "../ads/AdSlot";
import SponsoredShops from "../ads/SponsoredShops";
import CampaignFeed from "../admin/CampaignFeed";
import { useFollow, FollowButton } from "../feed/followApi";
import ProductDetail from "../product/ProductDetail";
import { LocalBusinessCatalog } from "../localBusiness/LocalBusinessMenu";
import { queryMatchesProduct, VariantChips } from "../localBusiness/lbVariants";
import { parseSearchVoice } from "../../lib/voiceParser";
import { formatINR, formatKm, distanceKm, CATEGORIES, AREAS, SEARCH_AD_PRICING, SEARCH_AD_LEVEL_LABEL, timeAgo, genId } from "../../data/mockData";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip } from "recharts";
import { Search, MapPin, ScanLine, Flame, Megaphone, Trophy, HomeIcon, User, Plus, Store, Phone, MessageCircle, Navigation, Star, TrendingUp, Gavel, Gift, UsersIcon, ShieldCheck, X, ChevronRight, Check, Ban, Unlock, Zap, Calendar, Award, Share2, ArrowLeft, Camera, IndianRupee, BarChart3, PieIcon, Package, Clock, Send, Lock, Trash2, Printer, Receipt, ShoppingCart, History, Key, Database, Download, LogOut, Minus, Mic, Wifi, Bell, Timer, CircleDollarSign, BadgePercent } from "../../shared/icons";
import { BarcodeScanModal } from "../shops/ShopForms";
import { promotionRank, productPromotionRank, isPromotionActive } from "../promotions/promotionService";
import SponsoredLoadingCard from "../ads/SponsoredLoadingCard";
import { UNIT_STOCK_LABELS } from "../../lib/productUnits";
import { displayPackStock } from "../../lib/inventory";

export function ShopCard({ shop, onOpen, distanceLabel, follow, userId }) {
  const call = (e) => { e.stopPropagation(); window.open(`tel:${shop.phone}`); };
  const whatsapp = (e) => { e.stopPropagation(); window.open(`https://wa.me/91${shop.phone}`); };
  const maps = (e) => { e.stopPropagation(); window.open(`https://maps.google.com/?q=${shop.lat},${shop.lng}`); };

  return (
    <div onClick={() => onOpen(shop)} className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 mb-3 active:scale-[0.98] transition-transform">
      <div className="flex justify-between items-start">
        <div>
          <div className="font-bold text-gray-900">{shop.name}</div>
          {shop.username && <div className="text-[11px] text-violet-500 font-semibold">@{shop.username}</div>}
          <div className="text-xs text-gray-400">{shop.category} · {shop.area}</div>{promotionRank(shop.promotion)>0&&<span className="inline-block mt-1 text-[9px] bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-bold">{shop.promotion.badge||"PROMOTED"} · SPONSORED</span>}
          <div className="flex items-center gap-2 mt-1">
            <span className="flex items-center gap-1 text-amber-500 text-xs"><Star size={12} fill="currentColor" /> {shop.rating}</span>
            {distanceLabel && <span className="flex items-center gap-1 text-violet-500 text-xs font-semibold"><MapPin size={11} /> {distanceLabel}</span>}
          </div>
          {shop.homeDeliveryAvailable && <div className="mt-1 rounded-lg bg-emerald-50 border border-emerald-100 p-2 text-[10px] text-emerald-800"><b>🏠 Home Delivery Available</b><div>{Number(shop.deliveryChargePerKm)>0 ? `₹${Number(shop.deliveryChargePerKm)} per km` : "Delivery charge: Free / shopkeeper se confirm karein"}{shop.deliveryRadiusKm ? ` · Up to ${shop.deliveryRadiusKm} km` : ""}</div><div className="text-[9px] text-gray-500 mt-1">Delivery shopkeeper aur customer ke beech hai; NearShop guarantee nahi karta.</div></div>}
        </div>
        {shop.flashDeal && (
          <span className="bg-orange-100 text-orange-600 text-[10px] font-bold px-2 py-1 rounded-full flex items-center gap-1">
            <Zap size={10} /> DEAL
          </span>
        )}
        {shop.isClaimed === false && (
          <span className="bg-amber-100 text-amber-600 text-[10px] font-bold px-2 py-1 rounded-full">UNCLAIMED</span>
        )}
      </div>
      <div className="text-xs text-gray-500 mt-2">
        {shop.products.length > 0
          ? shop.products.filter(p => !p.archived_at && (shop.productVisibilityMode || "public") !== "disabled" && (p.visibilityMode || "public") === "public").slice(0, 2).map((p) => `${p.name}${shop.hideProductPrices ? "" : " · " + formatINR(p.price)}`).join("  |  ")
          : shop.isClaimed === false && "Google se import — products list ke liye owner ko claim karna hoga"}
      </div>
      <div className="flex gap-2 mt-3">
        <button onClick={call} className="flex-1 flex items-center justify-center gap-1 bg-emerald-50 text-emerald-600 text-xs font-semibold py-2 rounded-lg">
          <Phone size={13} /> Call
        </button>
        <button onClick={whatsapp} className="flex-1 flex items-center justify-center gap-1 bg-green-50 text-green-600 text-xs font-semibold py-2 rounded-lg">
          <MessageCircle size={13} /> WhatsApp
        </button>
        <button onClick={maps} className="flex-1 flex items-center justify-center gap-1 bg-blue-50 text-blue-600 text-xs font-semibold py-2 rounded-lg">
          <Navigation size={13} /> Maps
        </button>
        <FollowButton shop={shop} follow={follow} userId={userId} />
      </div>
    </div>
  );
}

export function ProductResultCard({ product, shop, distanceLabel, onOpenShop, user }) {
  const [watching, setWatching] = useState(false);
  const call = (e) => { e.stopPropagation(); window.open(`tel:${shop.phone}`); };
  const whatsapp = (e) => { e.stopPropagation(); window.open(`https://wa.me/91${shop.phone}`); };
  const maps = (e) => { e.stopPropagation(); window.open(`https://maps.google.com/?q=${shop.lat},${shop.lng}`); };

  return (
    <div onClick={() => onOpenShop(shop)} className="bg-white rounded-2xl p-4 shadow-sm border border-gray-100 mb-3 active:scale-[0.98] transition-transform">
      <div className="flex justify-between items-start">
        <div>
          <div className="font-bold text-gray-900">{product.name}</div>{productPromotionRank(product.promotion)>0&&<span className="inline-block mt-1 text-[9px] bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full font-bold">{product.promotion.badge||"FEATURED"} · SPONSORED</span>}
          <div className="text-xs text-gray-400 mt-0.5">Available at <span className="font-semibold text-gray-600">{shop.name}</span></div>
          <VariantChips product={product} className="mt-1.5" />
          {user?.id && shop.owner_id !== user.id && <button type="button" data-testid="price-watch" onClick={async (e) => { e.stopPropagation(); const r = await toggleWatch(product.id, product.price); if (r !== null) setWatching(r); }} className={`mt-1.5 text-[10px] font-bold rounded-full px-2.5 py-1 border ${watching ? "bg-amber-100 border-amber-300 text-amber-700" : "bg-white border-gray-200 text-gray-500"}`}>{watching ? "🔔 Price/deal par batayenge" : "🔔 Price kam ho to batao"}</button>}
          <div className="flex items-center gap-2 mt-1">
            {distanceLabel && <span className="flex items-center gap-1 text-violet-500 text-xs font-semibold"><MapPin size={11} /> {distanceLabel} away</span>}
            <span className="text-xs text-gray-400">{shop.area}</span>
          </div>
        </div>
        <div className="text-right">{isPromotionActive(product.promotion) && product.promotion?.newPrice && <div className="text-[10px] text-gray-400 line-through">{shop.hideProductPrices ? "Contact for price" : formatINR(Number(product.price))}</div>}<div className="font-extrabold text-violet-600">{shop.hideProductPrices ? "Contact for price" : formatINR(Number(isPromotionActive(product.promotion) ? (product.promotion?.newPrice ?? product.price) : product.price))}</div></div>
      </div>
      <div className="flex gap-2 mt-3">
        <button onClick={call} className="flex-1 flex items-center justify-center gap-1 bg-emerald-50 text-emerald-600 text-xs font-semibold py-2 rounded-lg">
          <Phone size={13} /> Call
        </button>
        <button onClick={whatsapp} className="flex-1 flex items-center justify-center gap-1 bg-green-50 text-green-600 text-xs font-semibold py-2 rounded-lg">
          <MessageCircle size={13} /> WhatsApp
        </button>
        <button onClick={maps} className="flex-1 flex items-center justify-center gap-1 bg-blue-50 text-blue-600 text-xs font-semibold py-2 rounded-lg">
          <Navigation size={13} /> Maps
        </button>
      </div>
    </div>
  );
}

/* ============================================================================
   FILE: components/SponsoredLoadingCard.jsx
============================================================================ */

export function DiscoverTab({ shops, user, onOpenShop, onAddShop, onOpenMyShop, onOpenEmergency, location, onLocate, userCoords, onPriceCheck, onLogSearch, broadcasts = [], feedSlot = null }) {
  const follow = useFollow(user?.id);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [showScan, setShowScan] = useState(false);
  const { isOn } = usePlatformFeatures();
  const [searchMode, setSearchMode] = useState("smart");
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    if (!query.trim()) { setIsSearching(false); return; }
    setIsSearching(true);
    const t = setTimeout(() => { setIsSearching(false); if (query.trim()) onLogSearch?.(query.trim(), category); }, 650);
    return () => clearTimeout(t);
  }, [query, searchMode, category]);

  // Search ke baad result seedha samne aaye (niche scroll nahi karna pade).
  const _q = query.trim();
  useEffect(() => {
    if (_q.length < 2) return undefined;
    const t = setTimeout(() => { const el = document.getElementById("nearshop-deals-shortcut"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }, 700);
    return () => clearTimeout(t);
  }, [_q]);
  const liveShops = shops.filter((s) => !s.isBlocked && (category === "All" || s.category === category));
  const productsVisibleToCustomer = (shop, product, queryText = "") => {
    if (product.archived_at || shop.productVisibilityMode === "disabled") return false;
    const mode = product.visibilityMode || "public";
    if (mode === "hidden") return false;
    if (shop.productVisibilityMode === "search_only" || mode === "search_only") {
      const qx = String(queryText || "").trim().toLowerCase();
      return !!qx && (product.name || "").trim().toLowerCase() === qx;
    }
    return true;
  };

  const withDistance = (list) =>
    list
      .map((s) => ({ ...s, _dist: distanceKm(userCoords?.lat, userCoords?.lng, s.lat, s.lng) }))
      .sort((a, b) => (promotionRank(b.promotion, b._dist) - promotionRank(a.promotion, a._dist)) || ((a._dist ?? 999) - (b._dist ?? 999)));

  const q = query.trim().toLowerCase();
  const sentTerms = useRef(new Set());
  useEffect(() => { // shopkeepers ko batao ki log kya dhundh rahe hain (2s ruk ke, ek term ek baar)
    if (!user?.id || q.length < 3 || sentTerms.current.has(q)) return;
    const t = setTimeout(() => { sentTerms.current.add(q); notifyAlert("search", null, q); }, 2000);
    return () => clearTimeout(t);
  }, [q, user?.id]);

  const qh = q.replace(/^@/, "");
  const matchesShop = (s) => s.name.toLowerCase().includes(q) || (!!q && String(s.businessType || "").toLowerCase().includes(q)) || (!!qh && String(s.username || "").toLowerCase().includes(qh));
  let shopResults = [];
  let productResults = [];
  const nearestCity = [...liveShops].map(s => ({ ...s, _dist: distanceKm(userCoords?.lat, userCoords?.lng, s.lat, s.lng) })).sort((a,b)=>(a._dist??999)-(b._dist??999))[0]?.city || 'Surat';
  const cityDeals = liveShops
    .filter(s => s.city === nearestCity)
    .flatMap(s => s.products.filter(p => productsVisibleToCustomer(s,p,q) && productPromotionRank(p.promotion) > 0 && (!q || queryMatchesProduct(p, q))).map(p => ({ product:p, shop:s, _dist:distanceKm(userCoords?.lat,userCoords?.lng,s.lat,s.lng) })))
    .sort((a,b)=>(productPromotionRank(b.product.promotion)-productPromotionRank(a.product.promotion))||((a._dist??999)-(b._dist??999)));

  if (!q) {
    shopResults = withDistance(liveShops);
  } else if (searchMode === "shop") {
    shopResults = withDistance(liveShops.filter(matchesShop));
  } else if (searchMode === "product") {
    liveShops.forEach((s) => s.products.forEach((p) => { if (productsVisibleToCustomer(s,p,q) && queryMatchesProduct(p, q)) productResults.push({ product: p, shop: s }); }));
    productResults = productResults
      .map((r) => ({ ...r, _dist: distanceKm(userCoords?.lat, userCoords?.lng, r.shop.lat, r.shop.lng) }))
      .sort((a, b) => (promotionRank(b.shop.promotion, b._dist) - promotionRank(a.shop.promotion, a._dist)) || (productPromotionRank(b.product.promotion) - productPromotionRank(a.product.promotion)) || ((a._dist ?? 999) - (b._dist ?? 999)));
  } else {
    const shopMatches = liveShops.filter(matchesShop);
    if (shopMatches.length > 0) {
      shopResults = withDistance(shopMatches);
    } else {
      liveShops.forEach((s) => s.products.forEach((p) => { if (productsVisibleToCustomer(s,p,q) && queryMatchesProduct(p, q)) productResults.push({ product: p, shop: s }); }));
      productResults = productResults
        .map((r) => ({ ...r, _dist: distanceKm(userCoords?.lat, userCoords?.lng, r.shop.lat, r.shop.lng) }))
        .sort((a, b) => (promotionRank(b.shop.promotion, b._dist) - promotionRank(a.shop.promotion, a._dist)) || (productPromotionRank(b.product.promotion) - productPromotionRank(a.product.promotion)) || ((a._dist ?? 999) - (b._dist ?? 999)));
    }
  }

  const hasShop = user.myShopIds && user.myShopIds.length > 0;
  const nearestState = (liveShops.find(s => s.city === nearestCity) || {}).state;
  useEffect(() => { if (user?.id && nearestCity) { try { void supabase.rpc("set_my_audience", { p_city: nearestCity, p_state: nearestState || null }); } catch {} } }, [user?.id, nearestCity, nearestState]);

  return (
    <div className="pb-24">
      <div className="bg-gradient-to-br from-violet-500 to-purple-600 px-5 pt-6 pb-8 rounded-b-3xl text-white">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-1 text-white/80 text-sm">
            <MapPin size={14} /> {location}
          </div>
          <button onClick={onLocate} className="bg-white/20 text-xs font-semibold px-3 py-1.5 rounded-full flex items-center gap-1">
            <Navigation size={12} /> Locate Me
          </button>
        </div>
        <div className="text-3xl font-extrabold mt-3">ShopNear</div>
        <div className="text-white/80 text-sm">Find best prices nearby</div>
        <div className="flex items-center gap-2 mt-4">
          <div className="flex-1 min-w-0 flex items-center bg-white rounded-xl px-3 py-3">
            <Search size={16} className="text-gray-400 shrink-0" />
            <input
              value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Product, dukan ka naam ya @username..." className="flex-1 min-w-0 w-full outline-none px-2 text-sm text-gray-700"
            />
          </div>
          <VoiceInput onText={(text) => { const parsed = parseSearchVoice(text); if (parsed.compare && parsed.query) onPriceCheck(parsed.query, ""); else setQuery(parsed.query || text); }} />
          {isOn("barcode_scan") && <button onClick={() => setShowScan(true)} className="bg-indigo-700 w-11 h-11 shrink-0 rounded-xl flex items-center justify-center">
            <ScanLine size={20} />
          </button>}
        </div>

        <div className="flex bg-white/15 rounded-xl p-1 mt-3">
          {[
            { key: "smart", label: "Product ya Shop" },
            { key: "product", label: "Sirf Product" },
            { key: "shop", label: "Sirf Shop" },
          ].map((m) => (
            <button
              key={m.key} onClick={() => setSearchMode(m.key)}
              className={`flex-1 text-[11px] font-semibold py-1.5 rounded-lg ${searchMode === m.key ? "bg-white text-violet-700" : "text-white/80"}`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <button
          onClick={() => onPriceCheck("", "")}
          className="w-full mt-2 bg-emerald-400/90 text-emerald-950 text-xs font-bold py-2.5 rounded-xl flex items-center justify-center gap-2"
        >
          <IndianRupee size={14} /> Scan a purchase — kya kahi sasta hai?
        </button>
      </div>

      <div className="px-5 -mt-4">
        <button
          onClick={hasShop ? onOpenMyShop : onAddShop}
          className="w-full bg-white shadow-lg rounded-2xl p-4 flex items-center justify-between border border-gray-100"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-100 text-violet-600 flex items-center justify-center">
              <Store size={18} />
            </div>
            <div className="text-left">
              <div className="font-bold text-gray-900 text-sm">{hasShop ? "My Shop" : "Add Your Shop"}</div>
              <div className="text-xs text-gray-400">{hasShop ? `Manage ${user.myShopIds.length} shop(s)` : "Start selling to your neighbourhood"}</div>
            </div>
          </div>
          <ChevronRight size={18} className="text-gray-300" />
        </button>
      </div>

      <div className="px-5 mt-3 space-y-2">
        <button onClick={onOpenEmergency} className="w-full bg-red-600 text-white rounded-2xl p-4 text-left shadow-md flex items-center justify-between active:scale-[0.99] transition-transform">
          <div><div className="text-base font-extrabold">🚨 EMERGENCY</div><div className="text-[11px] text-red-100 mt-1">Verified hospital • ambulance • pharmacy • garage • petrol pump</div></div>
          <div className="text-xl">›</div>
        </button>
        <button onClick={() => { const el=document.getElementById('nearshop-deals-shortcut'); el?.scrollIntoView({behavior:'smooth'}); }} className="w-full bg-orange-50 border border-orange-100 rounded-xl p-3 text-left"><div className="text-sm font-extrabold text-orange-600">🔥 Deals</div><div className="text-[10px] text-orange-400 mt-1">City ke active offers dekho</div></button>
      </div>

      <div className="px-5 mt-4 flex gap-2 overflow-x-auto pb-1">
        {["All", ...CATEGORIES].map((c) => (
          <button
            key={c} onClick={() => setCategory(c)}
            className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap ${category === c ? "bg-violet-600 text-white" : "bg-white text-gray-500 border border-gray-200"}`}
          >
            {c}
          </button>
        ))}
      </div>

      {!q && <TopStrips shops={shops} broadcasts={broadcasts} user={user} userCoords={userCoords} category={category} onOpenShop={onOpenShop} />}

      {!q && feedSlot}
      {!q && <div className="px-5 mt-3"><CampaignFeed hasShop={hasShop} city={nearestCity} category={category} /></div>}
      {!q && <div className="px-5 mt-3"><AdSlot placement="home" /></div>}

      <div id="nearshop-deals-shortcut" className="px-5 mt-4 scroll-mt-3">
        {q && <div className="flex items-center justify-between mb-2"><div className="text-xs font-bold text-gray-500">Search: "{query}"</div><button onClick={() => { setQuery(""); window.scrollTo({ top: 0, behavior: "smooth" }); }} data-testid="search-home" className="text-[11px] font-bold text-violet-700 bg-violet-50 px-3 py-1.5 rounded-full">🏠 Home</button></div>}
        {q && isSearching ? (
          <SponsoredLoadingCard />
        ) : (
          <>
            {q && productResults.length > 0 && (
              <div className="text-xs text-gray-400 mb-2">"{query}" dukan naam se nahi mila — yeh product jin dukaano me mila, sabse najdik pehle:</div>
            )}

            {q && <SponsoredShops q={q} shops={liveShops} userCoords={userCoords} onOpenShop={onOpenShop} />}
            {q && <PromotedCategoryShops q={q} shops={liveShops} userCoords={userCoords} onOpenShop={onOpenShop} />}
            {productResults.length > 0
              ? productResults.map((r, i) => (
                  <React.Fragment key={r.product.id + i}>
                    {i === 3 && <AdSlot placement="search_inline" className="mb-3" />}
                    <ProductResultCard product={r.product} shop={r.shop} distanceLabel={formatKm(r._dist)} onOpenShop={onOpenShop} user={user} />
                  </React.Fragment>
                ))
              : shopResults.length === 0
              ? <div className="text-center text-gray-400 text-sm mt-10">Koi result nahi mila. Kuch aur try kariye.</div>
              : shopResults.map((s) => <ShopCard key={s.id} shop={s} onOpen={onOpenShop} distanceLabel={formatKm(s._dist)} follow={follow} userId={user?.id} />)
            }
          </>
        )}
      </div>

      {q && cityDeals.length > 0 && <div className="px-5 mt-5"><div className="flex items-center justify-between mb-2"><div className="font-extrabold text-sm">🔥 Deals in {nearestCity}</div><span className="text-[10px] text-gray-400">Search ke neeche city deals</span></div>{cityDeals.slice(0,10).map(({product,shop,_dist})=><div key={`${shop.id}-${product.id}`} onClick={()=>onOpenShop(shop)} className="bg-white rounded-2xl p-4 border border-orange-100 mb-2 cursor-pointer"><div className="flex justify-between gap-3"><div><div className="font-bold text-sm">{product.name}</div><div className="text-xs text-gray-400">{shop.name} · {shop.area} · {formatKm(_dist)}</div><span className="inline-block mt-1 text-[9px] bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full font-bold">{product.promotion.badge||'DEAL'} · SPONSORED</span></div><div className="text-right">{product.promotion.newPrice!=null&&<div className="text-[10px] text-gray-400 line-through">{shop.hideProductPrices ? "Contact for price" : formatINR(Number(product.price))}</div>}<div className="font-extrabold text-emerald-600">{shop.hideProductPrices ? "Contact for price" : formatINR(Number(product.promotion.newPrice ?? product.price))}</div></div></div></div>)}</div>}

      {showScan && (
        <BarcodeScanModal
          subtitle="Barcode ko frame ke andar rakhiye..."
          onClose={() => setShowScan(false)}
          onDetected={(item) => {
            setShowScan(false);
            if (item.name) { setQuery(item.name); setSearchMode("product"); }
            else alert(`Barcode ${item.code} pehchana nahi gaya. Naam se search kariye.`);
          }}
        />
      )}
    </div>
  );
}

/* ============================================================================
   FILE: screens/ShopDetail.jsx
============================================================================ */

export function ShopDetail({ shop, user, onBack, onAddReview, currentUserName, onClaimShop, userCoords, initialProductId, initialSearch = "", onTargetShown }) {
  const { isOn } = usePlatformFeatures();
  const follow = useFollow(user?.id);
  const [tab, setTab] = useState("products");
  const [viewProduct, setViewProduct] = useState(() => (initialProductId ? shop.products.find((p) => p.id === initialProductId) || null : null));
  useEffect(() => { onTargetShown?.(); }, []); // eslint-disable-line
  const [reviewText, setReviewText] = useState("");
  const [reviewRating, setReviewRating] = useState(5);
  const [productSearch, setProductSearch] = useState(initialSearch || "");
  const [detailProduct, setDetailProduct] = useState(null);
  const viewStorageKey = `nearshop_catalog_view_${shop.id}_${user?.id === shop.owner_id ? "owner" : "customer"}`;
  const [catalogView, setCatalogView] = useState(() => {
    try { return localStorage.getItem(viewStorageKey) || "list"; } catch { return "list"; }
  });
  const changeCatalogView = (next) => {
    setCatalogView(next);
    try { localStorage.setItem(viewStorageKey, next); } catch {}
  };

  const filteredProducts = shop.products.filter((p) => {
    if (p.archived_at || shop.productVisibilityMode === "disabled" || p.visibilityMode === "hidden") return false;
    const exactTarget = initialProductId && p.id === initialProductId;
    const exactShopSearch = !!productSearch.trim() && productSearch.trim().toLowerCase() === p.name.trim().toLowerCase();
    if ((shop.productVisibilityMode === "search_only" || p.visibilityMode === "search_only") && !exactTarget && !exactShopSearch) return false;
    return queryMatchesProduct(p, productSearch);
  });
  const todayLocal = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const productMeta = (p) => p.categoryData?.localBusiness || p.category_data?.localBusiness || {};
  const isSpecialProduct = (p) => !!productMeta(p).special && (!productMeta(p).specialOn || productMeta(p).specialOn === todayLocal);
  const isFeaturedProduct = (p) => !!productMeta(p).featured;
  const todaySpecialProducts = filteredProducts.filter(isSpecialProduct);
  const featuredProducts = filteredProducts.filter(isFeaturedProduct);
  const sortedProducts = [...filteredProducts].sort((a,b) => Number(isSpecialProduct(b)) - Number(isSpecialProduct(a)) || Number(isFeaturedProduct(b)) - Number(isFeaturedProduct(a)));

  return (
    <div className="pb-24 min-h-screen bg-gray-50">
      {viewProduct && <ProductDetail product={viewProduct} shop={shop} user={user} userCoords={userCoords} onClose={() => setViewProduct(null)} />}
      <div className="bg-gradient-to-br from-violet-500 to-purple-600 px-5 pt-6 pb-6 rounded-b-3xl text-white" style={shop.cover_url ? { backgroundImage: `linear-gradient(rgba(91,33,182,.78),rgba(126,34,206,.82)), url(${shop.cover_url})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>
        <button onClick={onBack} className="mb-3"><ArrowLeft size={20} /></button>
        {shop.logo_url && <img src={shop.logo_url} alt="" className="w-16 h-16 rounded-2xl object-cover border-2 border-white/50 mb-2" />}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-2xl font-extrabold">{shop.name}</div>
            {shop.username && <div className="text-white/90 text-sm font-semibold">@{shop.username}{follow.enabled ? ` · ${follow.count(shop.id)} followers` : ""}</div>}
          </div>
          <FollowButton shop={shop} follow={follow} userId={user?.id} />
        </div>
        <div className="text-white/80 text-sm">{shop.category} · {shop.area}</div>
        <div className="flex items-center gap-1 mt-1 text-amber-300 text-sm"><Star size={14} fill="currentColor" /> {shop.rating}{shop.reviews?.length ? <span className="text-white/70 text-xs ml-1">({shop.reviews.length} reviews)</span> : null}</div>
        {shop.opening_hours && <div className="text-white/90 text-xs mt-1">🕘 {shop.opening_hours}</div>}
        {shop.about && <div className="text-white/80 text-xs mt-1">{shop.about}</div>}
        {shop.homeDeliveryAvailable && <div className="mt-2 text-[10px] bg-emerald-400/20 text-emerald-100 inline-block px-2 py-1 rounded-full font-bold">🏠 Home Delivery Available{shop.deliveryRadiusKm?` · ${shop.deliveryRadiusKm} km`:''}</div>}
        {isPromotionActive(shop.promotion) && ['coupon','announcement','new_stock','reward_wheel'].includes(shop.promotion.type) && <div className="mt-3 bg-white text-gray-800 rounded-xl p-3"><div className="text-[10px] font-bold text-pink-600">{shop.promotion.type === 'coupon' ? '🏷️ COUPON' : shop.promotion.type === 'reward_wheel' ? '🎡 SPIN & WIN' : shop.promotion.type === 'new_stock' ? '🆕 NEW STOCK' : '📢 OFFER'}</div><div className="font-extrabold text-sm mt-0.5">{shop.promotion.coupon || shop.promotion.message}</div>{shop.promotion.type === 'coupon' && <div className="text-[10px] text-gray-400 mt-1">Dukaan pe bill ke waqt ye coupon dikhaiye.</div>}</div>}
        <div className="flex gap-2 mt-4">
          <a href={`tel:${shop.phone}`} className="flex-1 flex items-center justify-center gap-1 bg-white/20 text-xs font-semibold py-2.5 rounded-lg"><Phone size={13} /> Call</a>
          <a href={`https://wa.me/${shop.whatsapp ? String(shop.whatsapp).replace(/\D/g, "") : "91" + shop.phone}`} className="flex-1 flex items-center justify-center gap-1 bg-white/20 text-xs font-semibold py-2.5 rounded-lg"><MessageCircle size={13} /> WhatsApp</a>
          <a href={`https://maps.google.com/?q=${shop.lat},${shop.lng}`} className="flex-1 flex items-center justify-center gap-1 bg-white/20 text-xs font-semibold py-2.5 rounded-lg"><Navigation size={13} /> Maps</a>
        </div>
      </div>

      {shop.isClaimed === false && isOn("claim_shop") && (
        <div className="mx-5 mt-4 bg-amber-50 border border-amber-200 rounded-2xl p-4">
          <div className="font-bold text-sm text-amber-800 flex items-center gap-2"><Store size={16} /> Unclaimed Listing</div>
          <div className="text-xs text-amber-700 mt-1">
            Yeh listing public jaankari (jaise Google) se import ki gayi hai — koi products/stock data nahi hai kyuki wo private hai. Kya yeh aapki dukaan hai?
          </div>
          <button
            onClick={() => onClaimShop(shop.id)}
            className="mt-3 w-full bg-amber-500 text-white font-semibold py-2.5 rounded-xl text-sm"
          >
            Claim This Shop — Free me manage kariye
          </button>
        </div>
      )}

      <div className="flex px-5 mt-4 gap-2">
        {["products", "reviews"].filter((t) => t !== "reviews" || isOn("reviews")).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 rounded-full text-xs font-semibold capitalize ${tab === t ? "bg-violet-600 text-white" : "bg-white text-gray-500 border border-gray-200"}`}>{t}</button>
        ))}
      </div>

      {tab === "products" && (
        <div className="px-5 mt-4 space-y-3">
          {String(shop.category || "").trim().toLowerCase() === "local business" ? <LocalBusinessCatalog shop={shop} products={filteredProducts} user={user} view={catalogView} /> : <>
          {shop.products.filter(p=>!p.archived_at&&p.visibilityMode!=="hidden"&&shop.productVisibilityMode!=="disabled"&&productPromotionRank(p.promotion)>0).length>0 && <div className="bg-orange-50 border border-orange-100 rounded-2xl p-4"><div className="font-extrabold text-sm text-orange-700">🔥 Active Deals — pehle dekhiye</div>{shop.products.filter(p=>!p.archived_at&&p.visibilityMode!=="hidden"&&shop.productVisibilityMode!=="disabled"&&productPromotionRank(p.promotion)>0).map(p=><div key={`deal-${p.id}`} className="bg-white rounded-xl p-3 mt-2 flex justify-between items-center"><div><div className="font-bold text-sm">{p.name}</div><div className="text-[10px] text-orange-600 font-bold">{p.promotion.badge||'DEAL'} · SPONSORED</div></div><div className="text-right">{p.promotion.newPrice!=null&&<div className="text-[10px] line-through text-gray-400">{formatINR(Number(p.price))}</div>}<div className="font-extrabold text-emerald-600">{formatINR(Number(p.promotion.newPrice ?? p.price))}</div></div></div>)}</div>}
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0 flex items-center bg-white rounded-xl px-3 py-2.5 border border-gray-100">
              <Search size={15} className="text-gray-400" />
              <input
                value={productSearch} onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Is dukaan me product dhundo..." className="flex-1 min-w-0 outline-none px-2 text-sm text-gray-700"
              />
            </div>
            <div className="flex bg-white border border-gray-200 rounded-xl p-1 shrink-0 shadow-sm" aria-label="Product view">
              <button type="button" onClick={() => changeCatalogView("grid")} title="Catalog grid" aria-pressed={catalogView === "grid"} className={`px-2.5 py-2 rounded-lg text-xs font-bold ${catalogView === "grid" ? "bg-violet-600 text-white shadow" : "text-gray-500"}`}>▦ Grid</button>
              <button type="button" onClick={() => changeCatalogView("list")} title="List view" aria-pressed={catalogView === "list"} className={`px-2.5 py-2 rounded-lg text-xs font-bold ${catalogView === "list" ? "bg-violet-600 text-white shadow" : "text-gray-500"}`}>☰ List</button>
            </div>
          </div>
          {todaySpecialProducts.length > 0 && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3"><div className="font-extrabold text-sm text-amber-800 mb-2">★ Today's Special</div><div className="flex gap-2 overflow-x-auto">{todaySpecialProducts.slice(0,8).map(p=><button key={`special-${p.id}`} onClick={()=>setViewProduct(p)} className="min-w-[118px] max-w-[118px] bg-white rounded-xl border border-amber-100 p-2 text-left">{p.imageUrl?<img src={p.imageUrl} alt="" className="w-full h-20 rounded-lg object-cover"/>:<div className="w-full h-20 rounded-lg bg-amber-100 flex items-center justify-center">★</div>}<div className="text-[11px] font-bold mt-1 line-clamp-2">{p.name}</div><div className="text-xs font-black text-amber-700">{shop.hideProductPrices?"Ask price":formatINR(Number(p.price)||0)}</div></button>)}</div></div>}
          {featuredProducts.length > 0 && <div className="rounded-2xl border border-violet-100 bg-violet-50 p-3"><div className="font-extrabold text-sm text-violet-800 mb-2">✦ Featured Products</div><div className="flex gap-2 overflow-x-auto">{featuredProducts.slice(0,8).map(p=><button key={`featured-${p.id}`} onClick={()=>setViewProduct(p)} className="min-w-[118px] max-w-[118px] bg-white rounded-xl border border-violet-100 p-2 text-left">{p.imageUrl?<img src={p.imageUrl} alt="" className="w-full h-20 rounded-lg object-cover"/>:<div className="w-full h-20 rounded-lg bg-violet-100 flex items-center justify-center">✦</div>}<div className="text-[11px] font-bold mt-1 line-clamp-2">{p.name}</div><div className="text-xs font-black text-violet-700">{shop.hideProductPrices?"Ask price":formatINR(Number(p.price)||0)}</div></button>)}</div></div>}
          {shop.products.length === 0 && (
            <div className="text-center text-gray-400 text-sm mt-6">
              {shop.isClaimed === false ? "Abhi tak koi product list nahi hui — owner ke claim karne ke baad hi dikhega." : "Abhi tak koi product add nahi hua."}
            </div>
          )}
          {shop.products.length > 0 && filteredProducts.length === 0 && (
            <div className="text-center text-gray-400 text-sm mt-6">"{productSearch}" is dukaan me nahi mila.</div>
          )}
          {catalogView === "grid" ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2">
              {sortedProducts.map((p) => {
                const activeOffer = isPromotionActive(p.promotion) && p.promotion?.newPrice != null;
                const currentPrice = Number(activeOffer ? p.promotion.newPrice : p.price);
                const oldPrice = Number(p.price) || 0;
                const discount = activeOffer && oldPrice > currentPrice ? Math.round((oldPrice - currentPrice) / oldPrice * 100) : 0;
                return <button key={p.id} type="button" onClick={() => setViewProduct(p)} className="min-w-0 text-left bg-white rounded-xl border border-gray-100 overflow-hidden shadow-sm active:scale-[.98] transition-transform">
                  <div className="relative aspect-square bg-slate-50">
                    {p.imageUrl ? <img src={p.imageUrl} alt={p.name} loading="lazy" className="w-full h-full object-cover"/> : <div className="w-full h-full flex items-center justify-center text-gray-300"><Package size={25}/></div>}
                    {isSpecialProduct(p) && <span className="absolute top-1 left-1 bg-amber-500 text-white text-[8px] font-black px-1.5 py-1 rounded-md shadow">★ SPECIAL</span>}
                    {!isSpecialProduct(p) && activeOffer && <span className="absolute top-1 left-1 max-w-[90%] truncate bg-rose-600 text-white text-[8px] font-black px-1.5 py-1 rounded-md shadow">{p.promotion.badge || (discount ? `${discount}% OFF` : "OFFER")}</span>}
                    {isFeaturedProduct(p) && <span className="absolute top-7 left-1 bg-violet-600 text-white text-[8px] font-black px-1.5 py-1 rounded-md shadow">FEATURED</span>}
                    {discount > 0 && <span className="absolute bottom-1 right-1 bg-emerald-600 text-white text-[8px] font-black px-1.5 py-1 rounded-md">{discount}% OFF</span>}
                  </div>
                  <div className="p-2">
                    <div className="text-[11px] leading-tight font-bold text-gray-800 line-clamp-2 min-h-[28px]">{p.name}</div>
                    <div className="mt-1 flex flex-wrap items-baseline gap-x-1">
                      <span className="text-xs font-black text-violet-700">{shop.hideProductPrices ? "Ask price" : formatINR(currentPrice)}</span>
                      {activeOffer && oldPrice > currentPrice && <span className="text-[9px] text-gray-400 line-through">{formatINR(oldPrice)}</span>}
                    </div>
                    <div className={`mt-1 text-[9px] font-bold ${Number(p.stock) > 0 ? "text-emerald-600" : "text-rose-500"}`}>{Number(p.stock) > 0 ? "● Available" : "● Sold out"}</div>
                  </div>
                </button>;
              })}
            </div>
          ) : sortedProducts.map((p) => {
            const isOpen = detailProduct === p.id;
            return (
              <div key={p.id} className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm">
                <div className="w-full text-left p-3 flex gap-3 items-center">
                  <button type="button" onClick={() => setViewProduct(p)} className="flex flex-1 min-w-0 gap-3 items-center text-left active:bg-gray-50">
                    {p.imageUrl ? <img src={p.imageUrl} alt={p.name} loading="lazy" className="w-14 h-14 rounded-xl object-cover flex-shrink-0"/> : <div className="w-14 h-14 rounded-xl bg-gray-100 flex items-center justify-center flex-shrink-0 text-gray-300"><Package size={20}/></div>}
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-gray-800 text-sm">{p.name}</div>
                      <div className="text-[11px] text-gray-400 mt-0.5">{p.unit === "pack" ? `${displayPackStock(p.stock, p.packSize || 10)} available` : `${p.stock} ${p.unit === "custom" ? (p.categoryData?.customUnit || "unit") : (UNIT_STOCK_LABELS[p.unit] || "pcs")} available`}</div>
                      {isSpecialProduct(p) && <span className="inline-block mt-1 text-[9px] bg-amber-50 text-amber-700 px-2 py-0.5 rounded font-bold">★ TODAY'S SPECIAL</span>}
                      {isFeaturedProduct(p) && <span className="inline-block mt-1 ml-1 text-[9px] bg-violet-50 text-violet-700 px-2 py-0.5 rounded font-bold">FEATURED</span>}
                      {isPromotionActive(p.promotion) && <span className="inline-block mt-1 ml-1 text-[9px] bg-rose-50 text-rose-600 px-2 py-0.5 rounded font-bold">{p.promotion.badge || "OFFER"}</span>}
                    </div>
                    <div className="font-bold text-violet-600 text-sm">{shop.hideProductPrices ? "Contact for price" : formatINR(isPromotionActive(p.promotion) && p.promotion?.newPrice != null ? Number(p.promotion.newPrice) : p.price)}</div>
                  </button>
                  <button type="button" aria-label="Show stock details" onClick={() => setDetailProduct(isOpen ? null : p.id)} className="p-2 text-gray-400"><ChevronRight size={17} className={`transition-transform ${isOpen ? "rotate-90" : ""}`}/></button>
                </div>
                {isOpen && <div className="px-4 pb-4 border-t border-gray-50 pt-3">
                  <div className="grid grid-cols-2 gap-2 mb-3">
                    <div className="bg-gray-50 rounded-xl p-3"><div className="text-[11px] text-gray-400">Available Stock</div><div className="font-bold text-sm text-gray-800">{p.unit === "pack" ? displayPackStock(p.stock, p.packSize || 10) : `${p.stock} ${p.unit === "custom" ? (p.categoryData?.customUnit || "unit") : (UNIT_STOCK_LABELS[p.unit] || "pcs")}`}</div></div>
                    <div className="bg-gray-50 rounded-xl p-3"><div className="text-[11px] text-gray-400">Price Update</div><div className="font-bold text-sm text-gray-800">{timeAgo(p.lastUpdated)}</div></div>
                  </div>
                  {p.expiryDate && <div className="bg-amber-50 rounded-xl p-3 mb-3 text-xs text-amber-700 font-semibold">Expiry: {new Date(p.expiryDate).toLocaleDateString("en-IN")}</div>}
                  <div className="text-xs text-gray-500 font-medium mb-1">Price History</div>
                  <div className="h-32 mb-3"><ResponsiveContainer width="100%" height="100%"><LineChart data={p.history}><XAxis dataKey="date" tick={{ fontSize: 9 }}/><YAxis hide domain={["dataMin - 5", "dataMax + 5"]}/><Tooltip formatter={(v) => formatINR(v)}/><Line type="monotone" dataKey="price" stroke="#7C3AED" strokeWidth={2} dot={{ r: 3 }}/></LineChart></ResponsiveContainer></div>
                  <div className="flex gap-2"><a href={`tel:${shop.phone}`} className="flex-1 flex items-center justify-center gap-1 bg-emerald-50 text-emerald-600 text-xs font-semibold py-2.5 rounded-lg"><Phone size={13}/> Call</a><a href={`https://wa.me/91${shop.phone}`} className="flex-1 flex items-center justify-center gap-1 bg-green-50 text-green-600 text-xs font-semibold py-2.5 rounded-lg"><MessageCircle size={13}/> WhatsApp</a></div>
                </div>}
              </div>
            );
          })}
          </>}
        </div>
      )}

      {tab === "reviews" && (
        <div className="px-5 mt-4 space-y-3">
          <div className="bg-white rounded-2xl p-4 border border-gray-100">
            <div className="text-xs text-gray-500 mb-2">Apna review likhiye</div>
            <div className="flex gap-1 mb-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} size={18} onClick={() => setReviewRating(n)} className={n <= reviewRating ? "text-amber-400 cursor-pointer" : "text-gray-200 cursor-pointer"} fill={n <= reviewRating ? "currentColor" : "none"} />
              ))}
            </div>
            <textarea value={reviewText} onChange={(e) => setReviewText(e.target.value)} placeholder="Aapka anubhav kaisa raha?" className="w-full border border-gray-200 rounded-xl p-2 text-sm outline-none" rows={2} />
            <button
              onClick={() => { if (reviewText.trim()) { onAddReview(shop.id, { id: genId("r"), user: currentUserName, rating: reviewRating, text: reviewText, reply: null }); setReviewText(""); } }}
              className="mt-2 bg-violet-600 text-white text-xs font-semibold px-4 py-2 rounded-lg"
            >
              Submit Review
            </button>
          </div>
          {shop.reviews.length === 0 && <div className="text-center text-gray-400 text-sm mt-4">Abhi tak koi review nahi.</div>}
          {shop.reviews.map((r) => (
            <div key={r.id} className="bg-white rounded-2xl p-4 border border-gray-100">
              <div className="flex justify-between">
                <div className="font-semibold text-sm text-gray-800">{r.user}</div>
                <div className="flex text-amber-400">{Array.from({ length: r.rating }).map((_, i) => <Star key={i} size={12} fill="currentColor" />)}</div>
              </div>
              <div className="text-sm text-gray-600 mt-1">{r.text}</div>
              {r.reply && (
                <div className="mt-2 bg-violet-50 rounded-lg p-2 text-xs text-violet-700">
                  <span className="font-semibold">Owner reply {shop.premiumReviews && <Lock size={10} className="inline ml-1" />}: </span>{r.reply}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   FILE: screens/PriceCheckScreen.jsx
============================================================================ */

export function PriceCheckScreen({ shops, userCoords, initialProductName, initialPrice, onBack, onOpenShop }) {
  const [productName, setProductName] = useState(initialProductName || "");
  const [paidPrice, setPaidPrice] = useState(initialPrice ? String(initialPrice) : "");
  const [showScan, setShowScan] = useState(false);
  const { isOn } = usePlatformFeatures();

  const q = productName.trim().toLowerCase();
  const matches = [];
  if (q) {
    shops.forEach((s) => {
      if (s.isBlocked) return;
      s.products.forEach((p) => { if (p.archived_at || s.productVisibilityMode === "disabled" || p.visibilityMode === "hidden" || p.visibilityMode === "search_only" || s.productVisibilityMode === "search_only") return; if (queryMatchesProduct(p, q)) matches.push({ product: p, shop: s }); });
    });
  }
  // Hidden prices must never influence public ranking. Sort by distance instead.
  const withDist = matches
    .map((m) => ({ ...m, _dist: distanceKm(userCoords?.lat, userCoords?.lng, m.shop.lat, m.shop.lng) }))
    .sort((a, b) => (a._dist ?? 999) - (b._dist ?? 999));

  const paid = Number(paidPrice) || null;
  const visiblePriceMatches = withDist.filter((m) => !m.shop.hideProductPrices);
  const cheapest = visiblePriceMatches.reduce((best, m) => !best || Number(m.product.price) < Number(best.product.price) ? m : best, null);
  const savingsVsPaid = paid && cheapest ? paid - Number(cheapest.product.price) : null;

  return (
    <div className="pb-24 min-h-screen bg-gray-50">
      <div className="bg-gradient-to-br from-emerald-500 to-teal-600 px-5 pt-6 pb-6 rounded-b-3xl text-white">
        <button onClick={onBack} className="mb-3"><ArrowLeft size={20} /></button>
        <div className="text-2xl font-extrabold flex items-center gap-2"><IndianRupee size={22} /> Price Check</div>
        <div className="text-white/80 text-sm mt-1">Dekhte hain kahi aur sasta to nahi mil raha</div>
      </div>

      <div className="px-5 mt-4 space-y-3">
        <AdSlot placement="price_compare" />
        <div className="bg-white rounded-2xl p-4 border border-gray-100">
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs text-gray-500 font-medium">Product ka naam</label>
            {isOn("barcode_scan") && <button onClick={() => setShowScan(true)} className="flex items-center gap-1 bg-indigo-50 text-indigo-600 text-[11px] font-semibold px-2.5 py-1 rounded-lg">
              <ScanLine size={12} /> Scan
            </button>}
          </div>
          <div className="flex gap-2 mb-2">
            <div className="flex-1">
              <input
                value={productName} onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g. Paracetamol" className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm outline-none"
              />
            </div>
            <VoiceInput onText={(text) => { const parsed = parseSearchVoice(text); setProductName(parsed.query || text); }} />
          </div>
          <label className="text-xs text-gray-500 font-medium">Aapne kitne me liya? (₹) — optional</label>
          <input
            value={paidPrice} onChange={(e) => setPaidPrice(e.target.value.replace(/\D/g, ""))}
            placeholder="e.g. 20" className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm mt-1 outline-none"
          />
        </div>

        {!q && <div className="text-center text-gray-400 text-sm mt-6">Product ka naam daaliye ya upar scan kariye.</div>}

        {q && withDist.length === 0 && (
          <div className="text-center text-gray-400 text-sm mt-6">Yeh product aas-paas kisi registered shop me nahi mila.</div>
        )}

        {withDist.length > 0 && (
          <div className="space-y-2">
            {paid && cheapest && (
              <div className={`rounded-2xl p-4 text-center font-bold ${savingsVsPaid > 0 ? "bg-emerald-100 text-emerald-700" : "bg-gray-100 text-gray-500"}`}>
                {savingsVsPaid > 0
                  ? `🎉 ${cheapest.shop.name} me ${formatINR(savingsVsPaid)} sasta hai!`
                  : "Aapne already sabse acha price liya tha 👍"}
              </div>
            )}
            {withDist.map((m, i) => {
              const priceHidden = Boolean(m.shop.hideProductPrices);
              const diff = !priceHidden && paid ? paid - Number(m.product.price) : null;
              return (
                <div key={m.product.id + i} onClick={() => onOpenShop(m.shop)} className="bg-white rounded-2xl p-4 border border-gray-100 active:scale-[0.98] transition-transform">
                  <div className="flex justify-between items-start">
                    <div>
                      <div className="font-bold text-gray-900 text-sm">{m.shop.name}</div>
                      <div className="text-xs text-gray-400">{m.shop.area} {m._dist != null && `· ${formatKm(m._dist)} away`}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-extrabold text-violet-600">{priceHidden ? "Contact for Price" : formatINR(m.product.price)}</div>
                      {diff != null && diff !== 0 && (
                        <div className={`text-[10px] font-semibold ${diff > 0 ? "text-emerald-600" : "text-red-400"}`}>
                          {diff > 0 ? `${formatINR(diff)} cheaper` : `${formatINR(-diff)} costlier`}
                        </div>
                      )}
                      {i === 0 && <div className="text-[10px] font-semibold text-amber-500 flex items-center gap-0.5 justify-end"><Award size={10} /> Best price</div>}
                    </div>
                  </div>
                  <div className="flex gap-2 mt-3">
                    <a href={`tel:${m.shop.phone}`} onClick={(e) => e.stopPropagation()} className="flex-1 flex items-center justify-center gap-1 bg-emerald-50 text-emerald-600 text-xs font-semibold py-2 rounded-lg"><Phone size={13} /> Call</a>
                    <a href={`https://wa.me/91${m.shop.phone}`} onClick={(e) => e.stopPropagation()} className="flex-1 flex items-center justify-center gap-1 bg-green-50 text-green-600 text-xs font-semibold py-2 rounded-lg"><MessageCircle size={13} /> WhatsApp</a>
                    <a href={`https://maps.google.com/?q=${m.shop.lat},${m.shop.lng}`} onClick={(e) => e.stopPropagation()} className="flex-1 flex items-center justify-center gap-1 bg-blue-50 text-blue-600 text-xs font-semibold py-2 rounded-lg"><Navigation size={13} /> Maps</a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>


      {showScan && (
        <BarcodeScanModal
          subtitle="Jo cheez kharidi (ya kharidne wale hain) uska barcode scan kariye"
          onClose={() => setShowScan(false)}
          onDetected={(item) => {
            setShowScan(false);
            if (item.name) { setProductName(item.name); if (item.suggestedPrice) setPaidPrice(String(item.suggestedPrice)); }
            else alert(`Barcode ${item.code} pehchana nahi gaya. Naam khud daaliye.`);
          }}
        />
      )}
    </div>
  );
}

/* ============================================================================
   FILE: screens/DealsTab.jsx
============================================================================ */

