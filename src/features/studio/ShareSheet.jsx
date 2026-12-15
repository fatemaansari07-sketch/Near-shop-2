import React, { useMemo, useState } from "react";
import { Copy, Send, Share2, X } from "lucide-react";
import { supabase } from "../../supabaseClient";
import { uploadProductImage } from "../../lib/uploadImage";
import { isPromotionActive } from "../promotions/promotionService";
import PromotionPanel from "../promotions/PromotionPanel";
import { useFeedProPrice, useFeedPro, usePlatformFeatures } from "../../lib/platform";
import { FEED_POST_TAGS, buildFeedPostText } from "../feed/postOptions";

// Shown after a photo / reel is ready and the owner taps Share: pick the product, optionally put an offer on it (flash deal, discount…),
// then post to Feed (product card = tap opens the product) or share the file with a link that opens the product inside NearShop.
const inr = (v) => `₹${Number(v || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
export function livePrice(p) {
  const old = Number(p?.price || 0); const promo = p?.promotion;
  if (!p || !isPromotionActive(promo) || !["discount", "flash"].includes(promo.type)) return { old, now: old, pct: 0, flash: false };
  const pct = Number(promo.discount) || 0; const now = pct > 0 ? +(old * (1 - pct / 100)).toFixed(2) : promo.newPrice != null ? Number(promo.newPrice) : old;
  return { old, now, pct: now < old ? Math.round((1 - now / old) * 100) : 0, flash: promo.type === "flash" };
}
export const productLink = (shopId, productId) => `${window.location.origin}/?shop=${encodeURIComponent(shopId)}${productId ? `&product=${encodeURIComponent(productId)}` : ""}`;

// first-ish frame of a video file as a JPEG file (used as the Feed cover for reels / videos)
async function videoCover(file) {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error("Video cover nahi bana")); setTimeout(res, 8000); });
    v.currentTime = Math.min(0.5, (v.duration || 1) / 2); await new Promise((r) => { v.onseeked = r; setTimeout(r, 3000); });
    const c = document.createElement("canvas"); const s = Math.min(1, 1080 / Math.max(v.videoWidth || 1, v.videoHeight || 1)); c.width = Math.max(2, Math.round(v.videoWidth * s)); c.height = Math.max(2, Math.round(v.videoHeight * s));
    c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9)); if (!blob) throw new Error("Video cover nahi bana");
    return new File([blob], "cover.jpg", { type: "image/jpeg" });
  } finally { URL.revokeObjectURL(url); }
}

function ShareSheetInner({ spec, shop, user, onPromote, onPosted, onClose }) {
  const products = useMemo(() => (shop?.products || []).filter((p) => !p.archived_at), [shop]);
  const [productId, setProductId] = useState(spec.productId || "");
  const [caption, setCaption] = useState(spec.caption || "");
  const [postTag, setPostTag] = useState(FEED_POST_TAGS[0].value);
  const feedPro = useFeedPro(user?.id).active;
  const FEED_PRO_PRICE = useFeedProPrice();
  const [q, setQ] = useState("");
  const [showPromo, setShowPromo] = useState(false);
  const [offerMsg, setOfferMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const product = products.find((p) => p.id === productId) || null;
  const lp = livePrice(product); const hide = !!shop?.hideProductPrices;
  const shown = products.filter((p) => !q || String(p.name).toLowerCase().includes(q.toLowerCase())).slice(0, 40);
  const link = productLink(shop?.id, product?.id);
  const priceLine = product ? `${product.name}${hide ? "" : ` — ${inr(lp.now)}${lp.pct ? ` (${inr(lp.old)} se ${lp.pct}% OFF${lp.flash ? " · FLASH DEAL ⚡" : ""})` : ""}`}` : "";

  const applyOffer = async (x) => { const ok = await onPromote?.({ ...x, productId }); if (ok) { setOfferMsg("Offer lag gaya ✓ — ab neeche Post ya Share karein."); setShowPromo(false); } return ok; };

  const postToFeed = async () => {
    if (!user?.id) return setMsg("Login zaroori hai."); if (!shop?.id) return setMsg("Shop select karein.");
    setBusy("post"); setMsg("");
    try {
      const file = spec.kind === "video" ? await videoCover(await spec.getFile()) : await spec.getFile();
      const imageUrl = await uploadProductImage(shop.id, file); if (!imageUrl) throw new Error("Photo upload nahi hui. Internet / storage check karein.");
      const text = buildFeedPostText({ premium: feedPro, caption, tag: postTag });
      const { error } = await supabase.from("feed_posts").insert({ shop_id: shop.id, text, v2: true, image_url: imageUrl, video_url: null, product_id: product?.id || null });
      if (error) throw error;
      setMsg("Feed par post ho gaya ✓"); onPosted?.();
    } catch (e) { setMsg(e?.message || "Post nahi hua."); } finally { setBusy(""); }
  };
  const text = [caption.trim(), priceLine, `${shop?.name || ""} · NearShop`, link].filter(Boolean).join("\n");
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } };
  const share = async () => {
    setBusy("share"); setMsg("");
    try {
      const file = await spec.getFile();
      if (navigator.share && navigator.canShare?.({ files: [file] })) { await copy(text); await navigator.share({ files: [file], text, title: shop?.name || "NearShop" }); setMsg("Share ho gaya. Caption + link copy bhi hai — chahiye to paste karein."); }
      else { const u = URL.createObjectURL(file); const a = document.createElement("a"); a.href = u; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); setMsg((await copy(text)) ? "File save ho gayi aur caption + link copy ho gaya. Ab kahin bhi paste karein." : "File save ho gayi. Link neeche se copy karein."); }
    } catch (e) { if (e?.name !== "AbortError") setMsg(e?.message || "Share nahi hua."); } finally { setBusy(""); }
  };
  const copyLink = async () => setMsg((await copy(link)) ? "Link copy ho gaya ✓ (click karne par product khulega)" : link);

  return <div className="fixed inset-0 z-[90] flex items-end bg-black/60" onClick={onClose} data-testid="share-sheet">
    <div className="max-h-[92dvh] w-full max-w-md mx-auto overflow-y-auto rounded-t-3xl bg-white p-5 text-gray-900" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center justify-between"><div className="font-extrabold">Share karne se pehle</div><button onClick={onClose} aria-label="Close"><X size={20} /></button></div>
      <p className="mt-1 text-[11px] text-gray-500">Product chuno aur chaho to offer lagao. Customer click karega to seedha wahi product khulega.</p>
      <div className="mt-3">
        <div className="mb-2 text-xs font-bold text-gray-600">Feed post label</div>
        <div className="flex flex-wrap gap-1.5">{FEED_POST_TAGS.map((tag) => <button type="button" key={tag.value} onClick={() => setPostTag(tag.value)} className={`rounded-full px-3 py-1.5 text-[10px] font-bold ${postTag === tag.value ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-600"}`}>{tag.label}</button>)}</div>
      </div>
      {feedPro ? <textarea value={caption} onChange={(e) => setCaption(e.target.value)} rows={2} maxLength={300} placeholder="Premium Post caption (optional)" className="mt-3 w-full rounded-xl border border-gray-200 p-3 text-sm outline-none" /> : <div className="mt-3 rounded-xl bg-amber-50 border border-amber-100 p-3 text-[11px] text-amber-800">Free Post mein custom caption nahi. Custom text aur non-followers discovery ke liye Premium Post ₹{FEED_PRO_PRICE}/month chahiye.</div>}
      <div className="mt-3 text-xs font-bold text-gray-600">🏷️ Product ({products.length})</div>
      {products.length > 6 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Product dhundo…" className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm outline-none" />}
      <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto" data-testid="product-list">
        <button onClick={() => { setProductId(""); setShowPromo(false); }} className={`w-full rounded-xl border px-3 py-2 text-left text-xs font-bold ${!productId ? "border-emerald-500 bg-emerald-50" : "border-gray-100"}`}>Koi product nahi (sirf dukaan ka link)</button>
        {shown.map((p) => { const l = livePrice(p); return <button key={p.id} data-testid={`pick-${p.id}`} onClick={() => { setProductId(p.id); setOfferMsg(""); }} className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left ${productId === p.id ? "border-emerald-500 bg-emerald-50" : "border-gray-100"}`}>
          {p.imageUrl ? <img src={p.imageUrl} alt="" className="h-9 w-9 rounded-lg object-cover" /> : <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100">🛍️</div>}
          <div className="min-w-0 flex-1"><div className="truncate text-xs font-bold">{p.name}</div><div className="text-[11px] text-gray-500">{hide ? "Price hidden" : inr(l.now)}{l.pct ? <span className="ml-1 font-bold text-orange-600">{l.pct}% OFF{l.flash ? " ⚡" : ""}</span> : null}</div></div></button>; })}
        {!products.length && <div className="rounded-xl bg-gray-50 p-3 text-center text-[11px] text-gray-400">Is dukaan me abhi product nahi hai.</div>}
      </div>
      {product && onPromote && <div className="mt-3">
        <button type="button" onClick={() => setShowPromo((v) => !v)} data-testid="offer-toggle" className="w-full rounded-xl border border-violet-100 bg-violet-50 px-3 py-2.5 text-left text-sm font-bold text-violet-700">{showPromo ? "▾" : "▸"} 🚀 Offer lagao (Flash Deal, Discount…) — optional</button>
        {showPromo && <div className="mt-2"><PromotionPanel productOnly shops={[shop]} onPromote={applyOffer} initialProductId={productId} /></div>}
        {offerMsg && <div className="mt-2 rounded-lg bg-emerald-50 p-2 text-[11px] font-bold text-emerald-800">{offerMsg}</div>}
      </div>}
      <div className="mt-3 rounded-xl bg-gray-50 p-3 text-[11px] text-gray-600" data-testid="preview-text"><div className="font-bold text-gray-800">Feed post par ye label dikhega:</div><div className="mt-1 whitespace-pre-line break-all">{buildFeedPostText({ premium: feedPro, caption, tag: postTag })}</div></div>
      {msg && <div className="mt-3 rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-900" data-testid="share-msg">{msg}</div>}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button disabled={!!busy} onClick={postToFeed} data-testid="post-feed" className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-3 text-xs font-extrabold text-white disabled:opacity-50"><Send size={14} />{busy === "post" ? "Ruko…" : spec.kind === "video" ? "Feed (cover)" : "Feed par post"}</button>
        <button disabled={!!busy} onClick={share} data-testid="share-now" className="flex items-center justify-center gap-1.5 rounded-xl bg-gray-900 py-3 text-xs font-extrabold text-white disabled:opacity-50"><Share2 size={14} />{busy === "share" ? "Ruko…" : "WhatsApp / Share"}</button>
      </div>
      <button onClick={copyLink} className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl bg-gray-100 py-2.5 text-xs font-bold text-gray-700"><Copy size={14} />Product link copy karo</button>
      {spec.kind === "video" && <p className="mt-2 text-[10px] text-gray-400">Feed me abhi video ka cover (photo) jata hai, product card ke saath. Poori video "Share" se WhatsApp / Instagram par bhejein.</p>}
    </div>
  </div>;
}

export default function ShareSheet(props) { const { isOn } = usePlatformFeatures(); return isOn("studio_share") ? <ShareSheetInner {...props} /> : null; }
