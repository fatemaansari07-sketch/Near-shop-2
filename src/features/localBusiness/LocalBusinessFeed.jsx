import React, { useEffect, useMemo, useState } from "react";
import PromotionPanel from "../promotions/PromotionPanel";
import { supabase } from "../../supabaseClient";
import { formatINR } from "../../data/mockData";
import { uploadProductImage } from "../../lib/uploadImage";
import ShopFollowButton from "../discover/ShopFollowButton";
import { useFeedProPrice, useFeedPro, usePlatformFeatures } from "../../lib/platform";
import { FEED_POST_TAGS, buildFeedPostText } from "../feed/postOptions";

// Follow & Feed for Local Business: customers follow the shop (special / restock / offer alerts), shopkeeper posts updates to the Feed, products are shareable.
export const lbProductLink = (shop, p) => `${window.location.origin}/?shop=${encodeURIComponent(shop.id)}${p ? `&product=${encodeURIComponent(p.id)}` : ""}`;
const menuOf = (p) => p?.categoryData?.localBusiness || p?.category_data?.localBusiness || {};
const fromPrice = (p) => { const v = menuOf(p).variants; const nums = (Array.isArray(v) && v.length ? v.map((x) => Number(x.price)) : [Number(p.price)]).filter((n) => Number.isFinite(n) && n > 0); return nums.length ? Math.min(...nums) : 0; };

function LbFollowBarInner({ shop, user }) {
  if (!user?.id || !shop?.id || shop.owner_id === user.id) return null;
  return <div className="rounded-2xl bg-violet-50 border border-violet-100 p-3 flex items-center gap-3" data-testid="follow-bar">
    <div className="flex-1 min-w-0"><div className="text-xs font-extrabold text-violet-900">🔔 {shop.name} ko follow karo</div><div className="text-[10px] text-violet-700">Aaj ka Special, offers aur item wapas aane ka alert milega.</div></div>
    <ShopFollowButton shopId={shop.id} userId={user.id} compact />
  </div>;
}

function LbShareButtonInner({ shop, product, className = "" }) {
  const [done, setDone] = useState("");
  const share = async () => {
    const url = lbProductLink(shop, product); const text = `${product.name} — ${shop.name || "NearShop"}${shop.hideProductPrices || !fromPrice(product) ? "" : ` (${formatINR(fromPrice(product))} se)`}`;
    try { if (navigator.share) { await navigator.share({ title: product.name, text, url }); return; } } catch (e) { if (e?.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); setDone("Link copy ho gaya ✓"); setTimeout(() => setDone(""), 2500); } catch { setDone(url); }
  };
  return <button onClick={share} data-testid="share-btn" className={className}>{done || "🔗 Share"}</button>;
}

// Shopkeeper: quick post to the Feed (shows to followers; product card opens the item)
function LbFeedComposerInner({ shop, products = [], onPromote }) {
  const [showPromo, setShowPromo] = useState(false);
  const [followers, setFollowers] = useState(null);
  const feedPro = useFeedPro(shop?.owner_id).active;
  const FEED_PRO_PRICE = useFeedProPrice();
  const [postTag, setPostTag] = useState(FEED_POST_TAGS[0].value);
  const [pid, setPid] = useState("");
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { let on = true; supabase.rpc("shop_follower_counts").then((r) => { if (on) setFollowers(Number((r?.data || []).find((x) => x.shop_id === shop.id)?.followers || 0)); }).catch(() => {}); return () => { on = false; }; }, [shop.id]);
  const product = products.find((p) => p.id === pid) || null;
  const post = async () => {
    if (feedPro && !text.trim() && !postTag) return setMsg("Caption ya label chuniye.");
    if (!photo && !product?.imageUrl) return setMsg("Photo chuno ya photo wala item select karein.");
    setBusy(true); setMsg("");
    try {
      const imageUrl = photo ? await uploadProductImage(shop.id, photo) : product.imageUrl; if (!imageUrl) throw new Error("Photo upload nahi hui.");
      const postText = buildFeedPostText({ premium: feedPro, caption: text, tag: postTag });
      const { error } = await supabase.from("feed_posts").insert({ shop_id: shop.id, text: postText, v2: true, image_url: imageUrl, video_url: null, product_id: product?.id || null });
      if (error) throw error;
      setMsg("Feed par post ho gaya ✓"); setPhoto(null); setPid("");
    } catch (e) { setMsg(e?.message || "Post nahi hua."); } finally { setBusy(false); }
  };
  return <div className="bg-white border border-violet-100 rounded-2xl p-4 space-y-2" data-testid="feed-composer">
    <div className="flex items-center justify-between"><div className="font-extrabold">📣 Feed par update daalo</div><div className="text-[11px] text-gray-500">👥 {followers == null ? "…" : followers} followers</div></div>
    <div className="text-[11px] font-bold text-gray-600">Post ka label</div>
    <div className="flex flex-wrap gap-1.5">{FEED_POST_TAGS.map((tag) => <button key={tag.value} onClick={() => setPostTag(tag.value)} data-testid={`feed-tag-${FEED_POST_TAGS.indexOf(tag)}`} className={`rounded-full px-3 py-1.5 text-[10px] font-bold ${postTag === tag.value ? "bg-violet-600 text-white" : "bg-gray-100 text-gray-600"}`}>{tag.label}</button>)}</div>
    <select value={pid} onChange={(e) => setPid(e.target.value)} data-testid="feed-product" className="w-full rounded-lg border px-3 py-2 text-xs"><option value="">Item chuno (optional)</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
    {feedPro ? <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={300} data-testid="feed-text" placeholder="Premium Post caption likhiye…" className="w-full rounded-lg border px-3 py-2 text-xs" /> : <div className="rounded-lg bg-amber-50 border border-amber-100 p-2 text-[10px] text-amber-800">Free Post mein ready-made labels hi rahenge. Custom text ke liye Premium Post ₹{FEED_PRO_PRICE}/month chahiye.</div>}
    <label className="flex items-center gap-2 text-[11px] text-gray-600"><input type="file" accept="image/*" onChange={(e) => setPhoto(e.target.files?.[0] || null)} className="text-[11px]" />{!photo && product?.imageUrl ? "Item ki photo lagegi" : ""}</label>
    <button disabled={busy} onClick={post} data-testid="feed-post" className="w-full rounded-lg bg-violet-600 text-white text-xs font-bold py-2.5 disabled:opacity-50">{busy ? "Ruko…" : "Feed par post karo"}</button>
    {msg && <div className="text-[11px] font-bold text-violet-800" data-testid="feed-msg">{msg}</div>}
    {onPromote && product && <div className="pt-2 border-t border-violet-100">
      <button type="button" data-testid="feed-promo-toggle" onClick={() => setShowPromo((v) => !v)} className="w-full rounded-lg bg-orange-50 text-orange-700 text-xs font-bold py-2.5">{showPromo ? "▲ Promotion band karo" : `🔥 "${product.name}" par Discount / Flash Deal bhi lagao`}</button>
      {showPromo && <div className="mt-2"><PromotionPanel key={product.id} shops={[shop]} onPromote={onPromote} initialProductId={product.id} productOnly /><div className="text-[10px] text-gray-400 mt-1">Premium / Pro Shop me jitna free quota hai wo yahin apne aap lagta hai.</div></div>}
    </div>}
  </div>;
}

const REASONS = [["fake_listing", "Nakli / fake listing"], ["wrong_price", "Galat price"], ["spam", "Spam"], ["abusive", "Gandi / galat baat"], ["closed", "Dukaan band hai"], ["other", "Kuch aur"]];
// Customer: report a listing or the whole shop (admin reviews it)
function LbReportButtonInner({ shop, product, user }) {
  const [open, setOpen] = useState(false); const [reason, setReason] = useState("fake_listing"); const [note, setNote] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  if (!user?.id || !shop?.id || shop.owner_id === user.id) return null;
  const send = async () => {
    setBusy(true); setMsg("");
    const { error } = await supabase.from("local_business_reports").insert({ shop_id: shop.id, product_id: product?.id || null, reporter_id: user.id, reason, note: note.trim() || null });
    setBusy(false);
    if (error) return setMsg(error.code === "23505" ? "Aap ye report pehle hi bhej chuke hain." : error.message || "Report nahi gayi.");
    setMsg("Report mil gayi — hum jaanch karenge. Shukriya 🙏"); setNote("");
  };
  return <>
    <button onClick={() => { setOpen(true); setMsg(""); }} data-testid="report-btn" className="text-[10px] text-gray-400 underline">⚠️ Report</button>
    {open && <div className="fixed inset-0 z-[80] bg-black/50 flex items-end" onClick={() => setOpen(false)}><div className="w-full max-w-md mx-auto bg-white rounded-t-3xl p-5 space-y-3" onClick={(e) => e.stopPropagation()} data-testid="report-sheet">
      <div className="flex justify-between items-center"><div className="font-extrabold">Report karein</div><button onClick={() => setOpen(false)} aria-label="Close" className="text-xl text-gray-400">×</button></div>
      <div className="text-[11px] text-gray-500">{product ? `Item: ${product.name}` : `Dukaan: ${shop.name}`}</div>
      <div className="flex flex-wrap gap-1.5">{REASONS.map(([k, l]) => <button key={k} onClick={() => setReason(k)} className={`rounded-full px-3 py-1.5 text-[11px] font-bold ${reason === k ? "bg-rose-600 text-white" : "bg-gray-100 text-gray-600"}`}>{l}</button>)}</div>
      <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={3} placeholder="Kya galat hai? (optional)" className="w-full rounded-lg border px-3 py-2 text-xs" />
      <button disabled={busy} onClick={send} data-testid="report-send" className="w-full rounded-lg bg-rose-600 text-white text-xs font-bold py-2.5 disabled:opacity-50">{busy ? "Ruko…" : "Report bhejo"}</button>
      {msg && <div className="text-[11px] font-bold text-rose-800" data-testid="report-msg">{msg}</div>}
    </div></div>}
  </>;
}

// Har type ki dukaan ke liye (sirf Local Business nahi): shop menu se "Feed me Post".
export const ShopFeedComposer = LbFeedComposerInner;
export function LbFollowBar(props) { const { isOn } = usePlatformFeatures(); return isOn("lb_follow_feed") ? <LbFollowBarInner {...props} /> : null; }

export function LbShareButton(props) { const { isOn } = usePlatformFeatures(); return isOn("lb_follow_feed") ? <LbShareButtonInner {...props} /> : null; }

export function LbFeedComposer(props) { const { isOn } = usePlatformFeatures(); return isOn("lb_follow_feed") ? <LbFeedComposerInner {...props} /> : null; }

export function LbReportButton(props) { const { isOn } = usePlatformFeatures(); return isOn("report") ? <LbReportButtonInner {...props} /> : null; }
