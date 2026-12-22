import React, { useState, useEffect, useMemo } from "react";
import { AREAS, CATEGORIES, formatINR, timeAgo } from "../../data/mockData";
import { waLink } from "../khata/khataApi";
import { markCustSeen, useCustSeen, markOwnerSeen, useOwnerSeen, ownerBidAlerts } from "./bidUtils";
import { Gavel, Phone, MessageCircle, Store, Check, ChevronRight, Bell } from "lucide-react";

const input = "w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm mb-2 outline-none";
const chip = { open: "bg-blue-100 text-blue-600", accepted: "bg-emerald-100 text-emerald-600", closed: "bg-gray-100 text-gray-500", expired: "bg-orange-100 text-orange-600" };
const chipText = { open: "🟢 open", accepted: "✅ accepted", closed: "band", expired: "⏱️ expire (1 ghanta)" };
const cityKey = (value) => String(value || "").toLowerCase().replace(/\(.*?\)/g, "").split(",")[0].trim();

export function BidTab({ bids = [], user, shops = [], city = "", onCreateBid, onAcceptOffer, onCloseBid, onUseOffer, onOwnerOffer }) {
  const [item, setItem] = useState("");
  const [budget, setBudget] = useState("");
  const [area, setArea] = useState(AREAS[0]);
  const [category, setCategory] = useState("Electronics");
  const [openIds, setOpenIds] = useState({});
  const [mode, setMode] = useState("customer");
  const [offerInputs, setOfferInputs] = useState({});
  const [offerShopIds, setOfferShopIds] = useState({});
  const seen = useCustSeen();
  const ownerSeen = useOwnerSeen();
  const myShops = useMemo(() => shops.filter((shop) => shop.owner_id === user?.id && !shop.isBlocked), [shops, user?.id]);
  const mine = bids.filter((bid) => bid.customerId === user?.id);
  const cityBids = bids.filter((bid) => cityKey(bid.city) && cityKey(bid.city) === cityKey(city));
  const ownerAlerts = ownerBidAlerts(cityBids, myShops, ownerSeen);

  useEffect(() => { mine.forEach((bid) => markCustSeen(bid.id, bid.offers.length)); }, [bids]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (mode === "owner" && ownerAlerts.count) markOwnerSeen([...ownerAlerts.fresh.map((bid) => "n:" + bid.id), ...ownerAlerts.accepted.map((bid) => "a:" + bid.id)]);
  }, [mode, ownerAlerts.count]); // eslint-disable-line react-hooks/exhaustive-deps

  const newCount = (bid) => Math.max(0, bid.offers.length - (seen[bid.id] || 0));
  const isOpen = (bid) => openIds[bid.id] ?? (newCount(bid) > 0 || bid.status === "accepted");
  const toggle = (bid) => setOpenIds((old) => ({ ...old, [bid.id]: !isOpen(bid) }));
  const offerMsg = (bid, offer) => `Namaste, NearShop pe aapka offer dekha: "${bid.item}" ke liye ${formatINR(offer.price)}. Kya abhi available hai?`;

  const create = async () => {
    if (!item.trim() || !budget) return alert("Item aur budget dono likhiye.");
    const saved = await onCreateBid(item.trim(), Number(budget), area, category);
    if (saved !== false) { setItem(""); setBudget(""); }
  };
  const ownerVisibleBids = cityBids.filter((bid) => bid.status === "open" && bid.customerId !== user?.id && myShops.some((shop) => shop.category === bid.category));
  const shopsForBid = (bid) => myShops.filter((shop) => shop.category === bid.category && cityKey(shop.city) === cityKey(bid.city));
  const submitOffer = async (bid) => {
    const availableShops = shopsForBid(bid);
    const shopId = offerShopIds[bid.id] || availableShops[0]?.id;
    const shop = availableShops.find((candidate) => candidate.id === shopId);
    const price = Number(offerInputs[bid.id]);
    if (!shop) return alert("Is city aur category mein aapki shop nahi mili.");
    if (!(price > 0)) return alert("Valid offer price likhiye.");
    if (bid.offers.some((offer) => offer.shopId === shop.id)) return alert("Is shop se offer pehle hi bheja ja chuka hai.");
    const saved = await onOwnerOffer?.(bid.id, shop.id, price);
    if (saved !== false) setOfferInputs((old) => ({ ...old, [bid.id]: "" }));
  };

  return <div className="pb-24">
    <div className="bg-gradient-to-br from-indigo-500 to-blue-600 px-5 pt-6 pb-6 rounded-b-3xl text-white">
      <div className="text-2xl font-extrabold flex items-center gap-2"><Gavel size={22} /> Live Bidding</div>
      <div className="text-white/80 text-sm mt-1">Customer aur shopkeeper dono yahin request bana aur reply kar sakte hain.</div>
    </div>

    {myShops.length > 0 && <div className="px-5 mt-4 flex gap-2">
      <button onClick={() => setMode("customer")} className={`flex-1 py-3 rounded-xl text-xs font-bold ${mode === "customer" ? "bg-indigo-600 text-white" : "bg-white border"}`}>🙋 My Bids</button>
      <button onClick={() => setMode("owner")} className={`flex-1 py-3 rounded-xl text-xs font-bold ${mode === "owner" ? "bg-indigo-600 text-white" : "bg-white border"}`}>🏪 Shop Requests{ownerAlerts.count ? ` 🔴${ownerAlerts.count}` : ""}</button>
    </div>}

    {/* Shopkeepers can also create their own bid; the composer is visible in both modes. */}
    <div className="px-5 mt-4">
      <div className="bg-white rounded-2xl p-4 border border-gray-100">
        <div className="font-bold text-sm text-gray-800 mb-2">{mode === "owner" ? "Aapko kya chahiye? Nayi Bid banaiye" : "Naya request banaiye"}</div>
        <input value={item} onChange={(e) => setItem(e.target.value)} placeholder="Kya chahiye? (e.g. bluetooth speaker)" className={input} />
        <select value={category} onChange={(e) => setCategory(e.target.value)} className={input + " bg-white"}>{CATEGORIES.map((value) => <option key={value} value={value}>{value}</option>)}</select>
        <input value={budget} onChange={(e) => setBudget(e.target.value.replace(/\D/g, ""))} placeholder="Budget (₹)" className={input} />
        <select value={area} onChange={(e) => setArea(e.target.value)} className={input + " bg-white"}>{AREAS.map((value) => <option key={value} value={value}>{value}</option>)}</select>
        <button onClick={create} className="w-full bg-indigo-600 text-white font-semibold py-2.5 rounded-xl text-sm">Post Request</button>
        <div className="text-[10px] text-gray-400 mt-2 text-center">Request same city ke sabhi matching category shops ko jayegi. Shop select limit nahi hai.</div>
      </div>
    </div>

    {mode === "customer" && <div className="px-5 mt-4 space-y-3">
      {mine.length === 0 && <div className="text-center text-gray-400 text-sm mt-8">Aapne abhi koi request nahi daali.</div>}
      {mine.map((bid) => {
        const open = isOpen(bid), count = newCount(bid);
        const sorted = [...bid.offers].sort((a, b) => a.price - b.price);
        const chosen = bid.offers.find((offer) => offer.shopId === bid.acceptedShopId);
        return <div key={bid.id} className={`bg-white rounded-2xl border ${count > 0 ? "border-indigo-300" : "border-gray-100"}`}>
          <button onClick={() => toggle(bid)} className="w-full text-left p-4 flex justify-between items-start"><div className="min-w-0"><div className="font-semibold text-sm text-gray-800">{bid.item}</div><div className="text-xs text-gray-400">Budget {formatINR(bid.budget)} · {bid.area} · {timeAgo(bid.createdAt)}</div><div className="mt-1.5 text-[11px] font-bold">{bid.offers.length ? <span className={count > 0 ? "text-indigo-600" : "text-gray-500"}>🔔 {bid.offers.length} dukaan interested{count > 0 ? ` · ${count} NEW` : ""}</span> : <span className="text-gray-400">⏳ Abhi kisi dukaan ka offer nahi aaya</span>}</div></div><div className="flex items-center gap-1.5 flex-shrink-0"><span className={`text-[10px] font-bold px-2 py-1 rounded-full ${chip[bid.status] || chip.closed}`}>{chipText[bid.status] || bid.status}</span><ChevronRight size={14} className={`text-gray-300 transition-transform ${open ? "rotate-90" : ""}`} /></div></button>
          {open && <div className="px-4 pb-4 space-y-2">
            {bid.status === "accepted" && chosen && <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3"><div className="text-xs font-bold text-emerald-700">✅ Aapne ye offer chuna</div><div className="font-bold text-sm mt-1">{chosen.shopName} — {formatINR(chosen.price)}</div><div className="flex gap-2 mt-2">{chosen.shopPhone && <a href={`tel:${chosen.shopPhone}`} className="flex-1 text-center bg-white border rounded-lg py-2 text-xs font-bold text-gray-700"><Phone size={12} className="inline mr-1" />Call</a>}{chosen.shopPhone && <a href={waLink(chosen.shopPhone, offerMsg(bid, chosen))} target="_blank" rel="noreferrer" className="flex-1 text-center bg-emerald-600 text-white rounded-lg py-2 text-xs font-bold"><MessageCircle size={12} className="inline mr-1" />WhatsApp</a>}<button onClick={() => onUseOffer?.(chosen)} className="flex-1 bg-white border rounded-lg py-2 text-xs font-bold text-gray-700"><Store size={12} className="inline mr-1" />Dukaan</button></div></div>}
            {bid.status === "open" && sorted.map((offer, index) => { const diff = bid.budget - offer.price; return <div key={offer.id || index} className={`rounded-xl p-3 ${index === 0 && sorted.length > 1 ? "bg-emerald-50 border border-emerald-200" : "bg-indigo-50"}`}><div className="flex justify-between items-start"><div className="min-w-0"><div className="font-bold text-sm text-gray-800">{offer.shopName}{index === 0 && sorted.length > 1 ? " 🏆" : ""}</div><div className="text-[11px] text-gray-500">{[offer.shopArea, offer.message, offer.createdAt ? timeAgo(offer.createdAt) : null].filter(Boolean).join(" · ")}</div></div><div className="text-right"><div className="font-extrabold text-indigo-700">{formatINR(offer.price)}</div><div className={`text-[10px] font-bold ${diff >= 0 ? "text-emerald-600" : "text-orange-500"}`}>{diff >= 0 ? (diff > 0 ? `Budget se ${formatINR(diff)} kam` : "Budget me") : `Budget se ${formatINR(-diff)} zyada`}</div></div></div><div className="flex gap-2 mt-2">{offer.shopPhone && <a href={`tel:${offer.shopPhone}`} className="bg-white border rounded-lg px-3 py-2 text-xs font-bold text-gray-700"><Phone size={12} /></a>}{offer.shopPhone && <a href={waLink(offer.shopPhone, offerMsg(bid, offer))} target="_blank" rel="noreferrer" className="bg-white border border-emerald-300 rounded-lg px-3 py-2 text-xs font-bold text-emerald-700"><MessageCircle size={12} /></a>}<button onClick={() => onUseOffer?.(offer)} className="bg-white border rounded-lg px-3 py-2 text-xs font-bold text-gray-700"><Store size={12} className="inline mr-1" />Dukaan</button><button onClick={() => { if (window.confirm(`${offer.shopName} ka ${formatINR(offer.price)} wala offer chunna hai?`)) onAcceptOffer?.(bid.id, offer.shopId); }} className="flex-1 bg-indigo-600 text-white rounded-lg py-2 text-xs font-bold"><Check size={12} className="inline mr-1" />Ye offer lo</button></div></div>; })}
            {bid.status === "open" && bid.offers.length === 0 && <div className="bg-gray-50 rounded-xl p-3 text-xs text-gray-500">Jaise hi koi dukaan offer degi, yahin dikhega.</div>}
            {bid.status === "open" && <button onClick={() => { if (window.confirm("Ye request band kar dein?")) onCloseBid?.(bid.id); }} className="text-[11px] text-gray-400 underline">Request band karo</button>}
            {bid.status === "closed" && <div className="text-xs text-gray-400">Ye request band hai.</div>}
            {bid.status === "expired" && <div className="text-xs text-orange-500">Ye request 1 ghante baad expire ho gayi. Chahiye to nayi request daalo.</div>}
          </div>}
        </div>;
      })}
    </div>}

    {mode === "owner" && <div className="px-5 mt-4 space-y-3">
      <div className="font-extrabold text-sm">🔔 Same city ki customer bids</div>
      {ownerVisibleBids.length === 0 && <div className="bg-white rounded-2xl p-5 text-center text-xs text-gray-500">📭 Abhi aapki shop category ke liye koi open bid nahi.</div>}
      {ownerVisibleBids.map((bid) => {
        const availableShops = shopsForBid(bid);
        const shopId = offerShopIds[bid.id] || availableShops[0]?.id || "";
        const already = bid.offers.some((offer) => availableShops.some((shop) => shop.id === offer.shopId));
        const selectedShopAlready = bid.offers.some((offer) => offer.shopId === shopId);
        return <div key={bid.id} className="bg-white rounded-2xl border p-4">
          <div className="flex justify-between gap-2"><div><span className="text-[9px] bg-indigo-50 text-indigo-700 px-2 py-1 rounded-full font-bold">{bid.category}</span><div className="font-bold text-sm mt-2">{bid.item}</div><div className="text-[10px] text-gray-400">Budget {formatINR(bid.budget)} · {bid.area} · {timeAgo(bid.createdAt)}</div><div className="text-[10px] text-gray-500 mt-1">Customer: {bid.customer}</div></div><Bell size={18} className="text-indigo-500" /></div>
          {availableShops.length > 1 && <select value={shopId} onChange={(event) => setOfferShopIds((old) => ({ ...old, [bid.id]: event.target.value }))} className="w-full border rounded-xl px-3 py-2 text-xs mt-3">{availableShops.map((shop) => <option key={shop.id} value={shop.id}>{shop.name}</option>)}</select>}
          {already && selectedShopAlready ? <div className="mt-3 bg-emerald-50 text-emerald-700 rounded-xl p-3 text-xs font-bold">✓ Is shop se offer bhej diya.</div> : <div className="flex gap-2 mt-3"><input value={offerInputs[bid.id] || ""} onChange={(event) => setOfferInputs((old) => ({ ...old, [bid.id]: event.target.value.replace(/\D/g, "") }))} placeholder="Aapka offer ₹" className="flex-1 min-w-0 border rounded-xl px-3 py-2 text-xs" /><button onClick={() => submitOffer(bid)} className="bg-indigo-600 text-white rounded-xl px-4 text-xs font-bold">Offer bheje</button></div>}
        </div>;
      })}
    </div>}
  </div>;
}
