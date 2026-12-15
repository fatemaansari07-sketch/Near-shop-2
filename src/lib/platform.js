import { useEffect, useState } from "react";
import { supabase } from "../supabaseClient";

// Feature keys the admin can switch Live/Off (missing key = Live, so old data keeps working).
// Grouped for the admin screen. Add a new [key, label] here and gate it with isOn(key) where it is shown.
export const FEATURE_GROUPS = [
  { title: "📢 Promote (shopkeeper)", items: [
    ["shop_boost", "Promote Shop"], ["product_boost", "Promote Product"], ["discount", "Discount Deal"], ["flash", "Flash Deal"],
    ["nearby_first", "Nearby Me First"], ["top_shop", "Top Shop"], ["announcement", "Announcement"], ["new_stock", "New Stock"],
    ["coupon", "Coupon"], ["reward_wheel", "Spin & Win"], ["broadcast", "Product Broadcast"] ] },
  { title: "📊 Insights (shopkeeper)", items: [
    ["demand_alert", "Demand Alert Unlock"], ["competitor_price_insight", "Competitor Price Insight"], ["wholesale_market_intelligence", "Wholesale Market Intelligence"] ] },
  { title: "📱 App ke Tabs / Screens", items: [
    ["tab_deals", "Deals tab"], ["tab_feed", "Feed tab"], ["tab_services", "Services tab"], ["tab_bid", "Bid tab"],
    ["tab_needit", "Need It tab"], ["tab_studio", "Studio tab"], ["tab_emergency", "Emergency tab"], ["khata", "Udhar Khata (poora)"] ] },
  { title: "🛠️ Shop Owner Tools", items: [
    ["tool_producttools", "Product Menu & Alerts"], ["tool_localmenu", "Quick Menu (Local Business)"], ["tool_import", "PC / Software Import"],
    ["tool_delivery", "Home Delivery"], ["tool_privacy", "Product Visibility / Privacy"], ["tool_pro", "NearShop Pro Shop"] ] },
  { title: "📷 Scan / Camera / Voice", items: [
    ["barcode_scan", "Barcode Scan (sab jagah)"], ["camera_add", "Camera se Product Add (Fast Add + Photo Scan)"], ["voice_input", "Voice / Mic (sab jagah)"] ] },
  { title: "🧩 Baaki Features (chhote bade)", items: [
    ["home_strips", "Home ki Top strips (deals/ads)"], ["price_alert", "Price Alert"], ["daily_reward", "Daily Reward"], ["checkin", "Daily Check-in / Streak"],
    ["tab_leaderboard", "Leaderboard"], ["price_check", "Price Check / Compare"], ["follow", "Shop Follow button"], ["reviews", "Reviews (dukaan par)"],
    ["claim_shop", "Claim Shop"], ["broadcast_view", "Broadcast cards (customer)"], ["deal_notify", "Deal notification"], ["ads_show", "Ads dikhana (sab jagah)"], ["advertiser_portal", "Advertiser Portal (users ads laga sakein)"], ["ads_search", "Search me Sponsored Dukaan"], ["ads_google", "Google Ads (AdSense)"],
    ["orders", "Orders (customer + shopkeeper)"], ["studio_share", "Studio Share / Post"] ] },
  { title: "👥 Shopkeeper ke baaki Tools", items: [
    ["tool_dealinterest", "Deal Interest Inbox"], ["tool_staff", "Staff Manager"], ["tool_multishop", "Multi-shop Switcher"], ["tool_csv", "CSV Import"], ["tool_marketplace", "Marketplace / Bid panel"] ] },
  { title: "🎨 Studio", items: [["studio_photo", "Photo Studio"], ["studio_video", "Video Studio"]] },
  { title: "🍽️ Local Business", items: [
    ["lb_notify", "Notify Me / Restock Alert"], ["lb_special", "Today's Special"], ["lb_bulk", "Bulk Menu Management"],
    ["lb_contact", "Call & WhatsApp buttons"], ["lb_khata", "Khata (Local Business)"], ["lb_follow_feed", "Follow / Feed / Share"] ] },
  { title: "🛒 Customer actions", items: [["order_online", "Order button"], ["report", "Report (shop / item)"]] },
];
export const FEATURE_LIST = FEATURE_GROUPS.flatMap((g) => g.items);
export const DEFAULT_PLANS = {
  free: { label: "Free", price: 0, max_shops: 1 },
  multi_shop: { label: "Premium", price: 499, max_shops: 10 },
  business_pro: { label: "Business Pro", price: 4999, max_shops: 100 },
};
// Premium (multi_shop, ₹499) = sab kuch unlock, isliye rank 2 (Business Pro jaisa). Business Pro sirf zyada shops (100) ke liye.
export const planRank = (p) => (p === "business_pro" || p === "multi_shop" ? 2 : 0);

// Live/Off flags. UI hides; the database ALSO rejects new broadcasts/promotions when Off (see migration).
// One shared copy for the whole app (fetched once, refreshed every 60s and when the app comes back to the foreground).
const store = { flags: {}, at: 0, subs: new Set(), timer: null };
const emit = () => store.subs.forEach((f) => f(store.flags));
export function setFeatureFlags(flags) { store.flags = flags || {}; store.at = Date.now(); emit(); }
export async function refreshFeatureFlags(force = false) {
  if (!force && Date.now() - store.at < 30000) return;
  store.at = Date.now();
  try {
    const { data } = await supabase.from("platform_settings").select("settings").eq("id", "features").maybeSingle();
    if (data?.settings) { store.flags = data.settings; emit(); }
  } catch { /* keep last known flags */ }
}
const onVisible = () => { if (document.visibilityState === "visible") refreshFeatureFlags(); };
export function usePlatformFeatures() {
  const [flags, setFlags] = useState(store.flags);
  useEffect(() => {
    store.subs.add(setFlags); setFlags(store.flags); refreshFeatureFlags();
    if (store.subs.size === 1) { store.timer = setInterval(() => refreshFeatureFlags(true), 60000); document.addEventListener("visibilitychange", onVisible); }
    return () => {
      store.subs.delete(setFlags);
      if (store.subs.size === 0) { clearInterval(store.timer); document.removeEventListener("visibilitychange", onVisible); }
    };
  }, []);
  return { flags, isOn: (key) => flags[key] !== false };
}

// Current owner's plan (read-only; activated by admin) + editable plan prices.
export function useMyPlan(userId) {
  const [plan, setPlan] = useState("free");
  const [plans, setPlans] = useState(DEFAULT_PLANS);
  useEffect(() => {
    let live = true;
    supabase.from("platform_settings").select("settings").eq("id", "plans").maybeSingle()
      .then(({ data }) => { if (live && data?.settings) setPlans({ ...DEFAULT_PLANS, ...data.settings }); }).catch(() => {});
    if (userId) {
      supabase.from("owner_subscriptions").select("plan,status,valid_until").eq("owner_id", userId).maybeSingle()
        .then(({ data }) => {
          if (!live || !data) return;
          const ok = data.status === "active" && (!data.valid_until || new Date(data.valid_until) > new Date());
          setPlan(ok ? data.plan : "free");
        }).catch(() => {});
    }
    return () => { live = false; };
  }, [userId]);
  return { plan, plans, rank: planRank(plan) };
}

// Feed Pro membership (admin-activated after payment). Free shops: posts reach followers only. Feed Pro: posts reach everyone + shop can reply to comments.
export const FEED_PRO_PRICE = 149;
// Premium Post ki price admin se badalti hai (plans.feed_pro_price). Default 149.
let _fpPrice = { v: FEED_PRO_PRICE, at: 0, p: null };
export function useFeedProPrice() {
  const [price, setPrice] = useState(_fpPrice.v);
  useEffect(() => {
    let live = true;
    if (Date.now() - _fpPrice.at > 60000 || !_fpPrice.p) {
      _fpPrice.at = Date.now();
      _fpPrice.p = supabase.from("platform_settings").select("settings").eq("id", "plans").maybeSingle()
        .then(({ data }) => { const n = Number(data?.settings?.feed_pro_price); if (Number.isFinite(n) && n >= 0) _fpPrice.v = n; return _fpPrice.v; }).catch(() => _fpPrice.v);
    }
    _fpPrice.p.then((v) => { if (live) setPrice(v); });
    return () => { live = false; };
  }, []);
  return price;
}
// Premium Post active: ya to alag se activate hua ho, ya owner ka Premium/Business plan chal raha ho (usme free milta hai).
export function useFeedPro(userId) {
  const [state, setState] = useState({ active: false, validUntil: null });
  useEffect(() => {
    let live = true;
    if (!userId) { setState({ active: false, validUntil: null }); return; }
    const valid = (d) => !!d && (!d.valid_until || new Date(d.valid_until) > new Date());
    Promise.all([
      supabase.from("feed_pro").select("valid_until").eq("owner_id", userId).maybeSingle(),
      supabase.from("owner_subscriptions").select("plan,status,valid_until").eq("owner_id", userId).maybeSingle(),
    ]).then(([fp, sub]) => {
      if (!live) return;
      const viaPlan = valid(sub.data) && sub.data.status === "active" && planRank(sub.data.plan) >= 1;
      setState({ active: valid(fp.data) || viaPlan, validUntil: fp.data?.valid_until || null, viaPlan });
    }).catch(() => {});
    return () => { live = false; };
  }, [userId]);
  return state;
}
