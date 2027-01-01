import { pickCity, sameCity } from "./features/needIt/needItUtils";
import { notifyAlert } from "./lib/alerts";
import React, { useState, useEffect, useMemo, useRef, lazy } from "react";
import { Search, Flame, Megaphone, Gavel, User, Camera, ShieldCheck, Wrench } from "./shared/icons";
const ServicesScreen = lazy(() => import("./features/services/ServicesScreen"));
import { supabase } from "./supabaseClient";
import { genId, shopFromRow, bidFromRow, productFromRow, AREAS, distanceKm } from "./data/mockData";
import { LoginScreen, BottomNav } from "./components/AppChrome";
import { usePlatformFeatures } from "./lib/platform";
import { InterstitialAd } from "./features/ads/InterstitialAd";
import { DiscoverTab, ShopDetail, PriceCheckScreen } from "./features/discover/Discover";
import { FeedTab } from "./features/feed/FeedTab";
import { BidTab } from "./features/bid/BidTab";
import { useOwnerSeen, useCustSeen, ownerBidAlerts, customerNewOffers } from "./features/bid/bidUtils";
import { ProfileTab, LeaderboardScreen } from "./features/profile/Profile";
import { AddShopForm, BarcodeScanModal } from "./features/shops/ShopForms";
import { MyShopDashboard } from "./features/shop/ShopManagement";
const ShopReportScreen = lazy(() => import("./features/shop/ShopReportScreen").then((m) => ({ default: m.ShopReportScreen })));
const SellFlow = lazy(() => import("./features/billing/SellFlow").then((m) => ({ default: m.SellFlow })));
const OwnerDashboard = lazy(() => import("./features/owner/OwnerDashboard").then((m) => ({ default: m.OwnerDashboard })));
import { useMyPlan } from "./lib/platform";
const AdminPanel = lazy(() => import("./features/admin/Admin").then((m) => ({ default: m.AdminPanel })));
const NeedItScreen = lazy(() => import("./features/needIt/NeedItScreen").then((m) => ({ default: m.NeedItScreen })));
import { setInventoryMeta } from "./lib/inventory";
const DealsScreen = lazy(() => import("./features/deals/DealsScreen"));
const LegalScreen = lazy(() => import("./features/legal/LegalScreen"));
import { PHONE_FALLBACK, resolveUserFromAuth, signOutAll } from "./lib/auth";
import { completeSaleRpc, undoSaleRpc } from "./features/billing/billApi";
import DealNotifier from "./features/notifications/DealNotifier";
import RestockNotifier from "./features/localBusiness/RestockNotifier";
import { useDealSeen, markDealsSeen, buildFeed, broadcastFromRow } from "./features/notifications/notifyStore";
import KhataScreen, { useKhataBackground } from "./features/khata/KhataScreen";
import Emergency, { EmergencySuggest } from "./features/emergency/Emergency";
const AdvertiserPortal = lazy(() => import("./features/ads/AdvertiserPortal"));
import { makePromotion, PROMOTION_OPTIONS } from "./features/promotions/promotionService";
const NearShopStudio = lazy(() => import("./features/studio/NearShopStudio"));

// Supabase ek baar me max 1000 row deta hai — isliye page-by-page laate hain taaki kuch silently kat na jaye.
async function fetchAllRows(table, pageSize = 1000, maxPages = 20) {
  const out = [];
  for (let i = 0; i < maxPages; i++) {
    const { data, error } = await supabase.from(table).select("*").order("id").range(i * pageSize, (i + 1) * pageSize - 1);
    if (error) return { data: out.length ? out : null, error };
    out.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return { data: out, error: null };
}

function AppInner() {
  const [user, setUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminPassword, setAdminPassword] = useState("");
  const [screen, setScreen] = useState("discover");
  const [studioShop, setStudioShop] = useState(null);
  const [studioReturnScreen, setStudioReturnScreen] = useState("discover");
  const [activeShop, setActiveShop] = useState(null);
  const [sellShopId, setSellShopId] = useState(null);
  const [reportShopId, setReportShopId] = useState(null);
  const [priceCheckSeed, setPriceCheckSeed] = useState({ name: "", price: "" });
  const [showAd, setShowAd] = useState(false);
  const [tabSwitches, setTabSwitches] = useState(0);
  const [location, setLocation] = useState("Surat, Gujarat (default)");
  const [userCoords, setUserCoords] = useState({ lat: 21.1702, lng: 72.8311 });
  const [needRequests, setNeedRequests] = useState([]);
  const [emergencyServices, setEmergencyServices] = useState([]);
  const [showEmergencySuggest, setShowEmergencySuggest] = useState(false);

  const [shops, setShops] = useState([]);
  const [bids, setBids] = useState([]);
  const [feed, setFeed] = useState([]);
  const [salesLog, setSalesLog] = useState([]);
  const { isOn: featureOn } = usePlatformFeatures();
  const [users, setUsers] = useState([]);
  const [blockedList, setBlockedList] = useState({ phones: [], addresses: [] });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const myPlan = useMyPlan(user?.id);
  const [staffRows, setStaffRows] = useState([]);
  useEffect(() => {
    if (!user?.id) { setStaffRows([]); return; }
    supabase.from("shop_staff").select("shop_id,role,permissions").eq("user_id", user.id).is("revoked_at", null)
      .then(({ data }) => setStaffRows(data || [])).catch(() => setStaffRows([]));
  }, [user?.id]);
  const SESSION_KEY = "shopnear_user_v1";
  useEffect(() => { if (new URLSearchParams(window.location.search).get("emergency")) setScreen("emergency"); }, []);

  // ---- Initial load: pull everything from Supabase once on mount ----
  useEffect(() => {
    // Purana "phone se saved login" sirf test-mode me; warna Google session (Supabase) hi pehchaan hai.
    try { if (PHONE_FALLBACK) { const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); if (saved?.id && !saved.authId) setUser(saved); } else localStorage.removeItem(SESSION_KEY); } catch {}
    async function loadAll() {
      try {
        const [
          { data: shopRows }, { data: productRows }, { data: reviewRows },
          { data: bidRows }, { data: offerRows }, { data: feedRows },
          { data: salesRows }, { data: blockedRows }, { data: userRows }, { data: emergencyRows },
        ] = await Promise.all([
          fetchAllRows("shops"),
          fetchAllRows("products"),
          fetchAllRows("reviews"),
          supabase.from("bids").select("*").order("created_at", { ascending: false }).limit(300),
          supabase.from("bid_offers").select("*").order("created_at", { ascending: false }).limit(1500),
          supabase.from("feed_posts").select("*").order("created_at", { ascending: false }).limit(200),
          supabase.from("sales_log").select("*").order("created_at", { ascending: false }).limit(2000),
          supabase.from("blocked_entities").select("*"),
          supabase.from("users").select("*"),
          supabase.from("emergency_services").select("*").order("created_at", { ascending: false }),
        ]);

        const { data: needRows, error: needErr } = await supabase.from("need_requests").select("*").order("created_at", { ascending: false });
        if (!needErr) {
          const now = Date.now();
          const active = (needRows || []).filter(r => new Date(r.expires_at).getTime() > now && r.status !== "expired");
          setNeedRequests(active);
          const expired = (needRows || []).filter(r => new Date(r.expires_at).getTime() <= now && r.status === "open").map(r => r.id);
          if (expired.length) await supabase.from("need_requests").update({ status: "expired" }).in("id", expired);
        }
        const mergedShops = (shopRows || []).map((r) => shopFromRow(r, productRows, reviewRows));
        const shopsById = Object.fromEntries(mergedShops.map((s) => [s.id, s]));

        setShops(mergedShops);
        setBids((bidRows || []).map((r) => bidFromRow(r, offerRows, shopsById)));
        setFeed((feedRows || []).map((r) => ({ id: r.id, shopName: shopsById[r.shop_id]?.name || "Shop", text: r.text, likes: r.likes, time: new Date(r.created_at).getTime() })));
        setSalesLog((salesRows || []).map((r) => ({
          id: r.id, shopId: r.shop_id, shopName: shopsById[r.shop_id]?.name || "Shop", area: r.area, city: r.city, state: r.state, country: r.country,
          category: r.category, productName: r.product_name, qty: Number(r.qty), revenue: Number(r.revenue), timestamp: new Date(r.created_at).getTime(),
        })));
        setBlockedList({
          phones: (blockedRows || []).filter((b) => b.type === "phone").map((b) => b.value),
          addresses: (blockedRows || []).filter((b) => b.type === "address").map((b) => b.value),
        });
        setUsers((userRows || []).map((r) => ({ id: r.id, name: r.name, phone: r.phone, email: r.email, points: r.points, streak: r.streak, lastCheckIn: r.last_check_in ? new Date(r.last_check_in).getTime() : null, isBlocked: r.is_blocked, referralCode: r.referral_code })));
        setEmergencyServices(emergencyRows || []);
      } catch (err) {
        console.error("Failed to load data from Supabase:", err);
        setLoadError("Database se data load nahi ho paya. Environment variables check kariye.");
      } finally {
        setLoading(false);
      }
    }
    loadAll();
  }, []);

  const openNeedIt = () => { setScreen("needIt"); setShowAd(true); };
  const refreshNeedRequests = async () => {
    const { data } = await supabase.from("need_requests").select("*").order("created_at", { ascending: false });
    if (data) {
      const now = Date.now();
      const expired = data.filter(r => new Date(r.expires_at).getTime() <= now && r.status === "open").map(r => r.id);
      if (expired.length) await supabase.from("need_requests").update({ status: "expired" }).in("id", expired);
      setNeedRequests(data.filter(r => new Date(r.expires_at).getTime() > now && r.status !== "expired"));
    }
  };
  useEffect(() => { if (!user) return; const t=setInterval(refreshNeedRequests,15000); return()=>clearInterval(t); }, [user]);
  const khataPending = useKhataBackground(user, shops);
  const [khataBack, setKhataBack] = useState("profile");
  const [khataShopId, setKhataShopId] = useState(null);
  const [broadcasts, setBroadcasts] = useState([]);
  const [legalDoc, setLegalDoc] = useState(null);
  const dealSeen = useDealSeen();
  const [dealTarget, setDealTarget] = useState(null); // deal se aaye to seedha product khule

  // Campaign product links use this event to open the exact shop/product.
  useEffect(() => {
    const openCampaignProduct = (event) => {
      const { shopId, productId } = event?.detail || {};
      if (!shopId || !productId) return;
      const shop = shops.find((item) => item.id === shopId);
      if (!shop) {
        console.warn("Campaign product shop is not available in the current app data.", shopId);
        return;
      }
      try { sessionStorage.setItem("ns_order_campaign", JSON.stringify({ productId, campaignId: event.detail.campaignId || null })); } catch {}
      setDealTarget({ shopId, productId });
      setActiveShop(shop);
      setScreen("shopDetail");
    };
    window.addEventListener("nearshop:open-product", openCampaignProduct);
    return () => window.removeEventListener("nearshop:open-product", openCampaignProduct);
  }, [shops]);

  // Push notification links can reopen the app directly on a campaign product.
  useEffect(() => {
    const url = new URL(window.location.href);
    const campaignId = url.searchParams.get("campaign");
    if (!campaignId || !user?.id || !shops.length) return;
    let active = true;
    const openFromCampaign = async () => {
      const { data, error } = await supabase.rpc("live_admin_campaigns");
      if (!active) return;
      if (!error) {
        const campaign = (data || []).find((item) => String(item.id) === campaignId);
        if (campaign?.shop_id && campaign?.product_id) {
          const shop = shops.find((item) => item.id === campaign.shop_id);
          if (shop) {
            try { sessionStorage.setItem("ns_order_campaign", JSON.stringify({ productId: campaign.product_id, campaignId: campaign.id })); } catch {}
            setDealTarget({ shopId: campaign.shop_id, productId: campaign.product_id });
            setActiveShop(shop);
            setScreen("shopDetail");
          }
        }
      }
      url.searchParams.delete("campaign");
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
    };
    openFromCampaign().catch((error) => console.warn("Campaign deep link could not be opened:", error));
    return () => { active = false; };
  }, [user?.id, shops]);
  // Shared product links (?shop=<id>&product=<id>) open the shop / product directly after login.
  useEffect(() => {
    const url = new URL(window.location.href);
    const sid = url.searchParams.get("shop"); const pid = url.searchParams.get("product");
    if (!sid || !user?.id || !shops.length) return;
    const shop = shops.find((item) => String(item.id) === sid);
    if (shop) {
      const product = pid ? (shop.products || []).find((p) => String(p.id) === pid) : null;
      setDealTarget(product ? { shopId: shop.id, productId: product.id } : null);
      setActiveShop(shop);
      setScreen("shopDetail");
    }
    url.searchParams.delete("shop"); url.searchParams.delete("product");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }, [user?.id, shops]);
  const ownerSeen = useOwnerSeen();
  // Naya bid aate hi shopkeeper ko upar toast (hooks yahin, kisi early return se pehle)
  const [arrival, setArrival] = useState(null);
  const [ownerNonce, setOwnerNonce] = useState(0);
  const knownFresh = useRef(null);
  const freshBids = ownerBidAlerts(bids, shops.filter((s) => s.owner_id === user?.id), ownerSeen).fresh;
  const freshKey = freshBids.map((b) => b.id).join(",");
  useEffect(() => {
    const ids = freshBids.map((b) => b.id);
    if (knownFresh.current === null) { knownFresh.current = new Set(ids); return; }
    const added = freshBids.filter((b) => !knownFresh.current.has(b.id));
    ids.forEach((i) => knownFresh.current.add(i));
    if (!added.length) return;
    const b = added[0];
    const msg = `🔔 Naya Bid: ${b.item} — ₹${b.budget}${added.length > 1 ? ` (+${added.length - 1} aur)` : ""}`;
    setArrival(msg);
    try { navigator.vibrate?.([200, 100, 200]); } catch {}
    try { if (document.hidden && window.Notification?.permission === "granted") new Notification("NearShop", { body: msg }); } catch {}
    const t = setTimeout(() => setArrival(null), 9000);
    return () => clearTimeout(t);
  }, [freshKey]); // eslint-disable-line
  const custSeen = useCustSeen();
  const refreshBids = async () => {
    const [{ data: b }, { data: o }] = await Promise.all([
      supabase.from("bids").select("*").order("created_at", { ascending: false }),
      supabase.from("bid_offers").select("*"),
    ]);
    if (b) { const byId = Object.fromEntries(shops.map((s) => [s.id, s])); setBids(b.map((r) => bidFromRow(r, o, byId))); }
  };
  useEffect(() => { if (user?.id) refreshBids(); }, [user?.id]);
  useEffect(() => {
    if (!user?.id) return;
    let live = true;
    supabase.from("sales_log").select("*").order("created_at", { ascending: false }).limit(2000).then(({data}) => {
      if (!live || !data) return;
      const byId = Object.fromEntries(shops.map((s) => [s.id, s]));
      setSalesLog(data.map((r) => ({ id:r.id, shopId:r.shop_id, shopName:byId[r.shop_id]?.name || "Shop", area:r.area, city:r.city, state:r.state, country:r.country, category:r.category, productName:r.product_name, qty:Number(r.qty), revenue:Number(r.revenue), timestamp:new Date(r.created_at).getTime() })));
    });
    return () => { live = false; };
  }, [user?.id]);
  // Sabhi users ko naye deals/broadcasts dikhein: promotions + broadcasts har 30s me refresh.
  const refreshPromotions = async () => {
    try {
      const [{ data: sp }, { data: pp }, { data: bc }] = await Promise.all([
        supabase.from("shops").select("id,promotion"),
        supabase.from("products").select("id,promotion,stock"),
        supabase.from("broadcasts").select("*").gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(150),
      ]);
      if (sp && pp) {
        const sm = Object.fromEntries(sp.map((r) => [r.id, r.promotion || null]));
        const pm = Object.fromEntries(pp.map((r) => [r.id, r]));
        setShops((prev) => {
          let changed = false;
          const next = prev.map((x) => {
            const sPromo = x.id in sm ? sm[x.id] : x.promotion;
            let pChanged = false;
            const products = (x.products || []).map((p) => { const row = pm[p.id]; if (!row) return p; const np = row.promotion || null; const ns = row.stock != null ? Number(row.stock) : p.stock; if (JSON.stringify(np) !== JSON.stringify(p.promotion || null) || Math.abs(ns - Number(p.stock)) > 1e-9) { pChanged = true; return { ...p, promotion: np, stock: ns }; } return p; });
            if (pChanged || JSON.stringify(sPromo || null) !== JSON.stringify(x.promotion || null)) { changed = true; return { ...x, promotion: sPromo, products: pChanged ? products : x.products }; }
            return x;
          });
          return changed ? next : prev;
        });
      }
      if (bc) setBroadcasts(bc.map(broadcastFromRow));
    } catch {}
  };
  useEffect(() => { if (!user) return; refreshPromotions(); const t = setInterval(refreshPromotions, 30000); return () => clearInterval(t); }, [user]); // eslint-disable-line
  const dealFeed = useMemo(() => buildFeed({ shops, broadcasts, userCoords, userId: user?.id }), [shops, broadcasts, userCoords, user?.id]);
  const createBroadcast = async (b) => {
    const { data, error } = await supabase.from("broadcasts").insert({ shop_id: b.shopId, product_id: b.productId || null, kind: b.kind, title: b.title, price: b.price, old_price: b.oldPrice || null, message: b.message, images: b.images, amount: Number(b.amount) || 10, audience: b.audience || "everyone", target_scope: b.targetScope || "city" }).select().single();
    if (error) { alert("Broadcast nahi gaya: " + error.message); return false; }
    setBroadcasts((prev) => [broadcastFromRow(data), ...prev]);
    await supabase.from("promotion_events").insert({ shop_id: String(b.shopId), product_id: b.productId ? String(b.productId) : null, promotion_type: "broadcast", type: "broadcast", amount: Number(b.amount) || 19, duration_hours: 48, status: "mock_paid", starts_at: new Date().toISOString(), ends_at: new Date(Date.now() + 48 * 3600000).toISOString() });
    return true;
  };
  const addProduct = async (shopId, name, price, unit, stock, imageUrl, expiryDate, barcode, packSize, categoryData = {}, importSource = "manual") => {
        const baseStock = unit === "pack" ? Number(stock) * Math.max(1, Number(packSize || 10)) : Number(stock);
        const row = { shop_id: shopId, name, price, unit, stock: baseStock, pack_size: unit === "pack" ? Math.max(1, Number(packSize || 10)) : null, history: importSource === "pc_import" ? [] : [{ date: "Today", price }], image_url: imageUrl || null, expiry_date: expiryDate || null, barcode: barcode || null, category_data: categoryData || {}, import_source: importSource, baseline_price: Number(price), imported_at: importSource === "pc_import" ? new Date().toISOString() : null };
        const { data, error } = await supabase.from("products").insert(row).select().single();
        if (error) { alert("Product add nahi hua: " + error.message); return null; }
        const product = { ...productFromRow(data), packSize: unit === "pack" ? Number(packSize || 10) : null };
        if (unit === "pack") setInventoryMeta(data.id, { packSize: Number(packSize || 10) });
        setShops((prev) => prev.map((s) => (s.id !== shopId ? s : { ...s, products: [...s.products, product] })));
        return product;
  };
  const openFeedItem = (it) => {
    const s = shops.find((x) => x.id === it.shopId);
    if (!s) return;
    markDealsSeen([it.id]);
    setDealTarget(it.productId ? { shopId: s.id, productId: it.productId } : null);
    setActiveShop(s); setScreen("shopDetail");
  };
  useEffect(() => { if (!user) return; const t = setInterval(refreshBids, 15000); return () => clearInterval(t); }, [user, shops]); // eslint-disable-line
  const changeTab = (key) => {
    if (key === "needIt") setShowAd(true);
    setTabSwitches((c) => {
      const next = c + 1;
      if (next % 3 === 0) setShowAd(true);
      return next;
    });
    setScreen(key);
  };

  const userRef = React.useRef(null);
  userRef.current = user;
  const loginBusy = React.useRef(null);
  const loginFromAuth = async (au) => {
    if (userRef.current?.authId === au.id || loginBusy.current === au.id) return; // ek saath do baar login na chale
    loginBusy.current = au.id;
    try {
      const r = await resolveUserFromAuth(supabase, au, () => genId("REF").toUpperCase());
      if (r.error) { alert("Login error: " + r.error + "\n(Agar 'column' ka error hai to Supabase me 20261018_google_auth.sql Run kariye.)"); await signOutAll(); return; }
      if (r.blocked) { alert("Aapka account block hai."); await signOutAll(); return; }
      setUsers((x) => (x.some((y) => y.id === r.user.id) ? x : [...x, r.user]));
      setUser(r.user);
      try { localStorage.setItem(SESSION_KEY, JSON.stringify(r.user)); } catch {}
      setShowAd(true);
    } catch (e) { alert("Login fail hua: " + e.message); }
    finally { loginBusy.current = null; }
  };
  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => { if (alive && data?.session?.user) loginFromAuth(data.session.user); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session?.user) loginFromAuth(session.user);
      if (event === "SIGNED_OUT") setUser(null);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []); // eslint-disable-line
  const handleSavePhone = async (phone) => {
    const { error } = await supabase.from("users").update({ phone }).eq("id", user.id);
    if (error) { alert(error.code === "23505" ? "Ye number kisi aur account me hai." : "Save nahi hua: " + error.message); return false; }
    const u = { ...user, phone };
    setUser(u); setUsers((x) => x.map((y) => (y.id === u.id ? { ...y, phone } : y)));
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(u)); } catch {}
    return true;
  };

  const handleLogin = async (phone) => {
    try {
      let existing = users.find((u) => u.phone === phone);
      if (!existing) {
        const { data, error } = await supabase
          .from("users")
          .insert({ phone, name: "Naya User", referral_code: genId("REF").toUpperCase() })
          .select()
          .single();
        if (error) {
          if (error.code === "23505") {
            // User already exists in the DB but our local cache missed it (e.g. loaded
            // before this account was created elsewhere) — just fetch it instead.
            const { data: found, error: findErr } = await supabase.from("users").select("*").eq("phone", phone).single();
            if (findErr || !found) { alert("Login error: " + error.message); return; }
            existing = { id: found.id, name: found.name, phone: found.phone, points: found.points, streak: found.streak, lastCheckIn: found.last_check_in ? new Date(found.last_check_in).getTime() : null, isBlocked: found.is_blocked, referralCode: found.referral_code };
          } else {
            alert("Login error: " + error.message);
            return;
          }
        } else {
          existing = { id: data.id, name: data.name, phone: data.phone, points: data.points, streak: data.streak, lastCheckIn: null, isBlocked: false, referralCode: data.referral_code };
        }
        setUsers((u) => [...u, existing]);
      }
      setUser(existing);
      try { localStorage.setItem(SESSION_KEY, JSON.stringify(existing)); } catch {}
      setShowAd(true);
    } catch (err) {
      alert("Login fail hua: " + err.message);
    }
  };

  const handleAdminLogin = async (password) => {
    const { data, error } = await supabase.rpc("admin_login", { p_password: password });
    if (error) { alert("Admin setup baaki hai: pehle NearShop security hardening migration run kariye."); return false; }
    if (data !== true) return false;
    const { data: snapshot, error: snapshotError } = await supabase.rpc("admin_get_dashboard", { p_password: password });
    if (snapshotError || !snapshot) { alert("Admin data load nahi hua: " + (snapshotError?.message || "Password verification failed")); return false; }
    const adminShops = (snapshot.shops || []).map((r) => shopFromRow(r, snapshot.products || [], snapshot.reviews || []));
    const byId = Object.fromEntries(adminShops.map((x) => [x.id, x]));
    setShops(adminShops);
    setUsers((snapshot.users || []).map((r) => ({ id:r.id, name:r.name, phone:r.phone, email:r.email, points:r.points, streak:r.streak, lastCheckIn:r.last_check_in ? new Date(r.last_check_in).getTime() : null, isBlocked:r.is_blocked, referralCode:r.referral_code })));
    setBids((snapshot.bids || []).map((r) => bidFromRow(r, snapshot.bid_offers || [], byId)));
    setSalesLog((snapshot.sales_log || []).map((r) => ({ id:r.id, shopId:r.shop_id, shopName:byId[r.shop_id]?.name || "Shop", area:r.area, city:r.city, state:r.state, country:r.country, category:r.category, productName:r.product_name, qty:Number(r.qty), revenue:Number(r.revenue), timestamp:new Date(r.created_at).getTime() })));
    setBlockedList({ phones:(snapshot.blocked_entities || []).filter(x=>x.type==="phone").map(x=>x.value), addresses:(snapshot.blocked_entities || []).filter(x=>x.type==="address").map(x=>x.value) });
    setEmergencyServices(snapshot.emergency_services || []);
    setAdminPassword(password); setIsAdmin(true); setShowAd(false); return true;
  };

  const handleQuickDiscount = async (shopId, productName, discountPercent, productId, silent = false) => {
            const shop = shops.find((s) => s.id === shopId);
            // exact id first; never pick an archived/deleted product that happens to share the name
            const product = shop?.products.find((p) => !p.archived_at && (productId ? p.id === productId : p.name === productName));
            if (!shop || !product) return false;
            const pct = Number(discountPercent);
            if (!(pct > 0 && pct < 100)) { alert("1-99% discount daaliye."); return false; }
            const originalPrice = Number(product.price) || 0;
            const newPrice = +(originalPrice * (1 - pct / 100)).toFixed(2);
            const { data: pricingRow } = await supabase.from("platform_settings").select("settings").eq("id", "pricing").maybeSingle();
            const configuredDiscountPrice = Number(pricingRow?.settings?.promotions?.discount ?? 10);
            const promotion = makePromotion({ type: "discount", amount: configuredDiscountPrice, hours: 24, badge: "SPECIAL DEAL", discount: pct, productId: product.id, productName: product.name, originalPrice, newPrice, message: "Report se 24-hour discount deal" });
            const { error } = await supabase.from("products").update({ promotion }).eq("id", product.id);
            if (error) { if (!silent) alert("Discount deal save nahi hua: " + error.message); return false; }
            setShops(prev => prev.map(s => s.id===shopId ? { ...s, products:s.products.map(p=>p.id===product.id ? { ...p, promotion } : p) } : s));
            await supabase.from("promotion_events").insert({ shop_id:String(shopId), product_id:String(product.id), promotion_type:"discount", type:"discount", amount:configuredDiscountPrice, duration_hours:24, status:"mock_paid", starts_at:new Date().toISOString(), ends_at:promotion.expiresAt });
            if (!silent) alert(`₹${configuredDiscountPrice} mock promotion active — ${pct}% OFF, 24 hours. Deal Deals section me dikhega.`);
            return true;
          };

  // Same discount on many shops at once (Combined dashboard). One summary alert instead of one per shop.
  const handleBulkDiscount = async (targets, pct) => {
    let ok = 0;
    for (const t of targets) { if (await handleQuickDiscount(t.shopId, null, pct, t.productId, true)) ok++; }
    alert(`${ok}/${targets.length} dukaano me ${pct}% discount lag gaya (24 ghante). Deals section me dikhega.`);
    return ok;
  };

  const handlePromote = async ({ shopId, productId, type, amount, hours, radiusKm, targetScope, audience, startsAt, endsAt, discount, message, coupon }) => {
            const option = PROMOTION_OPTIONS.find(x => x.key === type);
            const shop = shops.find(s => s.id === shopId);
            const product = shop?.products.find(p => p.id === productId);
            if (!shop || (option?.scope === "product" && !product)) return;
            if (endsAt && new Date(endsAt).getTime() <= Date.now()) { alert("Offer end time future me hona chahiye."); return; }
            if (startsAt && endsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime()) { alert("End time, start time ke baad hona chahiye."); return; }
            const newPrice = product && discount > 0 ? +(Number(product.price) * (1 - Number(discount) / 100)).toFixed(2) : null;
            const promotion = makePromotion({ type, amount, hours, startsAt: startsAt || null, endsAt: endsAt || null, targetScope: targetScope || "city", audience: audience || "everyone", radiusKm: Number(radiusKm) || null, badge: option?.badge, discount: Number(discount) || 0, message, coupon, productId, productName: product?.name, originalPrice: product?.price, newPrice });
            if (option?.scope === "product") {
              const { data: pUp, error } = await supabase.from("products").update({ promotion }).eq("id", productId).select("id");
              if (error) return alert("Promotion save nahi hua: " + error.message);
              if (!pUp?.length) return alert("Promotion save nahi hua: permission nahi mili (0 row update). Owner account se try karo.");
              setShops(prev => prev.map(s => s.id !== shopId ? s : { ...s, products: s.products.map(p => p.id === productId ? { ...p, promotion } : p) }));
              if (type === "discount" || type === "flash") notifyAlert("deal", productId);
              if (type === "flash") { const flashDeal = { hours, expiresAt: new Date(promotion.expiresAt).getTime(), productName: product.name, originalPrice: product.price, discountPercent: Number(discount), newPrice, bulkOffer: null }; await supabase.from("shops").update({ flash_deal: flashDeal }).eq("id", shopId); setShops(prev => prev.map(s => s.id === shopId ? { ...s, flashDeal } : s)); }
            } else {
              const { data: sUp, error } = await supabase.from("shops").update({ promotion }).eq("id", shopId).select("id");
              if (error) return alert("Promotion save nahi hua: " + error.message);
              if (!sUp?.length) return alert("Promotion save nahi hua: permission nahi mili (0 row update). Owner account se try karo.");
              setShops(prev => prev.map(s => s.id === shopId ? { ...s, promotion } : s));
            }
            await supabase.from("promotion_events").insert({ shop_id: String(shopId), product_id: productId ? String(productId) : null, promotion_type: String(type), amount, duration_hours: Math.max(1, Math.ceil((new Date(promotion.expiresAt || Date.now() + 86400000).getTime() - Date.now()) / 3600000)), status: "mock_paid", starts_at: new Date().toISOString(), ends_at: promotion.expiresAt || new Date(Date.now() + 86400000).toISOString() });
            alert(`₹${amount} mock promotion active — ${option?.badge || "Promoted"}. Real payment gateway baad me connect karenge.`);
            return true;
          };

  const blockCheck = (phone, address) => blockedList.phones.includes(phone) || blockedList.addresses.includes(address);

  const ownedShops = user ? shops.filter((s) => s.owner_id === user.id) : [];
  // Shops where I am staff (server RLS decides what I can really do; staffPerms only shapes the UI).
  const staffShops = user ? staffRows.map((r) => { const sh = shops.find((x) => x.id === r.shop_id); return sh && sh.owner_id !== user.id ? { ...sh, staffPerms: r.permissions || [], staffRole: r.role } : null; }).filter(Boolean) : [];
  const myShops = [...ownedShops, ...staffShops];
  const userView = user ? { ...user, myShopIds: myShops.map((s) => s.id) } : null;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-violet-500 to-purple-600">
        <div className="text-white text-center">
          <div className="text-4xl mb-2">🏪</div>
          <div className="font-semibold">Loading ShopNear...</div>
          {loadError && <div className="text-red-200 text-sm mt-3 max-w-xs">{loadError}</div>}
        </div>
      </div>
    );
  }

  if (legalDoc) {
    return <LegalScreen doc={legalDoc} onBack={() => setLegalDoc(null)} onSwitch={setLegalDoc} />;
  }

  if (!user && !isAdmin) {
    return (
      <LoginScreen
        onLogin={handleLogin} onAdminLogin={handleAdminLogin} onOpenLegal={setLegalDoc} blockedPhones={blockedList.phones}
      />
    );
  }

  if (isAdmin) {
    return (
      <div className="max-w-md mx-auto bg-gray-50 min-h-screen font-sans">
        <AdminPanel
          adminPassword={adminPassword}
          shops={shops} users={users} bids={bids} salesLog={salesLog} blockedList={blockedList}
          onSavePricing={async (settings, password) => {
            const { data, error } = await supabase.rpc("admin_update_platform_pricing", { p_password: password, p_settings: settings });
            if (error) { console.error(error); return false; }
            return data === true;
          }}
          onBlockShop={async (id) => {
            const s = shops.find((x) => x.id === id);
            const { data, error } = await supabase.rpc("admin_set_shop_block", { p_password: adminPassword, p_shop_id: id, p_blocked: true });
            if (error || data !== true) { alert("Shop block nahi hua: " + (error?.message || "Admin verification failed")); return; }
            setShops((prev) => prev.map((x) => (x.id === id ? { ...x, isBlocked: true } : x)));
            setBlockedList((b) => ({ phones: [...new Set([...b.phones, s.phone])], addresses: [...new Set([...b.addresses, s.address])] }));
          }}
          onUnblockShop={async (id) => {
            const s = shops.find((x) => x.id === id);
            const { data, error } = await supabase.rpc("admin_set_shop_block", { p_password: adminPassword, p_shop_id: id, p_blocked: false });
            if (error || data !== true) { alert("Shop unblock nahi hua: " + (error?.message || "Admin verification failed")); return; }
            setShops((prev) => prev.map((x) => (x.id === id ? { ...x, isBlocked: false } : x)));
            setBlockedList((b) => ({ phones: b.phones.filter((p) => p !== s.phone), addresses: b.addresses.filter((a) => a !== s.address) }));
          }}
          onBlockUser={async (id) => {
            const u = users.find((x) => x.id === id);
            const { data, error } = await supabase.rpc("admin_set_user_block", { p_password: adminPassword, p_user_id: id, p_blocked: true });
            if (error || data !== true) { alert("User block nahi hua: " + (error?.message || "Admin verification failed")); return; }
            setUsers((prev) => prev.map((x) => (x.id === id ? { ...x, isBlocked: true } : x)));
            setBlockedList((b) => ({ ...b, phones: [...new Set([...b.phones, u.phone])] }));
          }}
          onUnblockUser={async (id) => {
            const u = users.find((x) => x.id === id);
            const { data, error } = await supabase.rpc("admin_set_user_block", { p_password: adminPassword, p_user_id: id, p_blocked: false });
            if (error || data !== true) { alert("User unblock nahi hua: " + (error?.message || "Admin verification failed")); return; }
            setUsers((prev) => prev.map((x) => (x.id === id ? { ...x, isBlocked: false } : x)));
            setBlockedList((b) => ({ ...b, phones: b.phones.filter((p) => p !== u.phone) }));
          }}
          emergencyServices={emergencyServices}
          onAddEmergency={async (form) => {
            const { data, error } = await supabase.rpc("admin_add_emergency", { p_password: adminPassword, p_payload: { ...form, city: form.city || "Surat", lat: form.lat ? String(Number(form.lat)) : null, lng: form.lng ? String(Number(form.lng)) : null, source:form.source || "authorized" } });
            if (error || !data) { alert("Emergency place add nahi hua: " + (error?.message || "Admin verification failed")); return; }
            setEmergencyServices(prev=>[data,...prev]);
          }}
          onVerifyEmergency={async (item) => {
            const { data, error } = await supabase.rpc("admin_set_emergency_status", { p_password: adminPassword, p_service_id: item.id, p_status: "verified" });
            if (error || !data) { alert("Verify nahi hua: " + (error?.message || "Admin verification failed")); return; }
            setEmergencyServices(prev=>prev.map(x=>x.id===item.id?data:x));
          }}
          onRejectEmergency={async (item) => {
            const { data, error } = await supabase.rpc("admin_set_emergency_status", { p_password: adminPassword, p_service_id: item.id, p_status: "rejected" });
            if (error || !data) { alert("Reject nahi hua: " + (error?.message || "Admin verification failed")); return; }
            setEmergencyServices(prev=>prev.map(x=>x.id===item.id?data:x));
          }}
          onLogout={() => { setIsAdmin(false); setAdminPassword(""); }}
        />
      </div>
    );
  }

  const ownerAlerts = ownerBidAlerts(bids, shops.filter((s) => s.owner_id === user?.id), ownerSeen).count;
  const bidBadge = customerNewOffers(bids, user?.id, custSeen);
  const pendingProductCount = shops.filter((s) => s.owner_id === user?.id).reduce((n, s) => n + (s.products || []).filter((p) => p.categoryData?.pending).length, 0);
  const SCREEN_FEATURE = { deals: "tab_deals", feed: "tab_feed", services: "tab_services", studio: "tab_studio", emergency: "tab_emergency", khata: "khata", leaderboard: "tab_leaderboard", priceCheck: "price_check", advertiser: "advertiser_portal" };
  const tabs = [
    { key: "discover", label: "Discover", icon: Search },
    { key: "deals", label: "Deals", icon: Flame, badge: dealFeed.filter((i) => !dealSeen.includes(i.id)).length },
    { key: "feed", label: "Feed", icon: Megaphone },
    { key: "services", label: "Services", icon: Wrench },
    { key: "bid", label: "Bid", icon: Gavel, badge: bidBadge + ownerAlerts },
    { key: "profile", label: "Profile", icon: User, badge: khataPending + ownerAlerts + pendingProductCount },
    { key: "needIt", label: "Need It", icon: Camera },
    { key: "studio", label: "Studio", icon: Camera },
    { key: "emergency", label: "Emergency", icon: ShieldCheck },
  ].filter((t) => !SCREEN_FEATURE[t.key] || featureOn(SCREEN_FEATURE[t.key]));
  const scr = SCREEN_FEATURE[screen] && !featureOn(SCREEN_FEATURE[screen]) ? "__off" : screen;

  return (
    <div className={scr === "studio" ? "w-full min-h-screen font-sans relative" : "max-w-md mx-auto bg-gray-50 min-h-screen font-sans relative"}>
      {showAd && <InterstitialAd onClose={() => setShowAd(false)} />}

      {scr === "__off" && <div className="px-6 py-20 text-center" data-testid="feature-off"><div className="text-4xl mb-3">🚧</div><div className="font-extrabold text-gray-800">Ye feature abhi band hai</div><div className="text-xs text-gray-500 mt-1">Thodi der baad wapas try karein.</div><button onClick={() => setScreen("discover")} className="mt-4 bg-violet-600 text-white text-xs font-bold px-5 py-2.5 rounded-xl">Home par jao</button></div>}
      {scr === "discover" && (
        <DiscoverTab
          shops={shops} user={userView} location={location} userCoords={userCoords}
          broadcasts={broadcasts}
          feedSlot={<FeedTab embedded user={user} shops={shops} ownedShops={ownedShops} onPromote={handlePromote} onOpenShop={(s, p) => { if (!s) return; setDealTarget(p ? { shopId: s.id, productId: p.id } : null); setActiveShop(s); setScreen("shopDetail"); }} />}
          onLocate={() => {
            if (navigator.geolocation) {
              navigator.geolocation.getCurrentPosition(
                (pos) => { setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setLocation("Current Location (GPS)"); },
                () => setLocation("Location permission denied")
              );
            } else {
              setLocation("GPS not available on this device");
            }
          }}
          onOpenShop={(s, p, search) => { setDealTarget(p || search ? { shopId: s.id, productId: p?.id || null, search: search || "" } : null); setActiveShop(s); setScreen("shopDetail"); }}
          onAddShop={() => setScreen("addShop")}
          onOpenMyShop={() => setScreen("myShop")}
          onOpenEmergency={() => setScreen("emergency")}
          onPriceCheck={(name, price) => { setPriceCheckSeed({ name, price }); setScreen("priceCheck"); }}
          onLogSearch={async (query, category) => {
            await supabase.from("search_events").insert({ customer_id: String(user.id), query, category: category === "All" ? null : category, area: location });
          }}
        />
      )}

      {scr === "needIt" && (
        <NeedItScreen
          user={user} shops={shops} userCoords={userCoords} location={location} requests={needRequests}
          onBack={() => setScreen("discover")} onOpenAd={() => setShowAd(true)}
          onOpenShop={(s) => { if (!s) return; setActiveShop(s); setScreen("shopDetail"); }}
          onCreateRequest={async ({category,title,details,imageUrl}) => {
            const expiresAt = new Date(Date.now()+60*60*1000).toISOString(); // 1 ghanta
            // BUG FIX: city used to be hardcoded to "Surat" for every request, no matter
            // where the customer's GPS coords actually were. Reverse-geocode the real
            // coordinates instead, falling back to Surat only if that lookup fails.
            let city = "";
            if (userCoords?.lat == null) throw new Error("Location nahi mili. GPS on karke dobara try karo.");
            try {
              const geoRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&addressdetails=1&lat=${userCoords.lat}&lon=${userCoords.lng}`);
              const geo = await geoRes.json();
              city = pickCity(geo?.address, city);
            } catch {}
            if (!city) { const nearS = shops.filter((x) => x.city && x.lat != null).map((x) => ({ x, d: distanceKm(userCoords.lat, userCoords.lng, x.lat, x.lng) })).sort((a, b) => a.d - b.d)[0]; if (nearS && nearS.d <= 25) city = nearS.x.city; }
            if (!city) throw new Error("Aapki city pata nahi chali. Internet/GPS check karke dobara try karo.");
            const { data, error } = await supabase.from("need_requests").insert({ customer_id:user.id, category, title, details, image_url:imageUrl, area:location, city, lat:userCoords.lat, lng:userCoords.lng, status:"open", expires_at:expiresAt }).select().single();
            if(error){ throw new Error("Need It save nahi hua: "+error.message); }
            setNeedRequests(prev=>[data,...prev]);
            notifyAlert("need", data.id);
          }}
          onRespond={async (requestId,shopId,product) => {
            const reqRow = needRequests.find(r => r.id === requestId); const respShop = shops.find(s => s.id === shopId);
            if (!reqRow || !respShop || reqRow.category !== respShop.category || !sameCity(respShop.city, reqRow.city)) { alert("Ye request tumhari shop ki category ya city se match nahi karti."); return false; }
            const row = { request_id:requestId, shop_id:shopId, message:"Mere paas hai — shop par available hai." };
            if (product) Object.assign(row, { product_id:String(product.id), product_name:product.name, product_price:Number(product.price)||null, product_image:product.imageUrl||null, message:`Mere paas hai: ${product.name}${product.price?` — ₹${product.price}`:""}` });
            const { data, error } = await supabase.from("need_responses").insert(row).select().single();
            if(error && error.code !== "23505"){ alert("Response nahi gaya: "+error.message); return false; }
            await refreshNeedRequests();
            return true;
          }}
          onCloseRequest={async id => { const r = await supabase.from("need_requests").update({status:"closed",closed_at:new Date().toISOString()}).eq("id",id).eq("customer_id",user.id).select("id"); if (r.error || !r.data?.length) { alert("Request band nahi hui" + (r.error ? ": " + r.error.message : ". Dobara try karo.")); return; } setNeedRequests(p=>p.map(x=>x.id===id?{...x,status:"closed"}:x)); }}
          onComing={async (requestId,responseId) => { const r1 = await supabase.from("need_requests").update({status:"coming"}).eq("id",requestId).eq("customer_id",user.id).select("id"); if (r1.error || !r1.data?.length) { alert("Shop ko khabar nahi gayi" + (r1.error ? ": " + r1.error.message : ". Dobara try karo.")); return; } const r2 = await supabase.from("need_responses").update({status:"coming"}).eq("id",responseId).select("id"); setNeedRequests(p=>p.map(x=>x.id===requestId?{...x,status:"coming"}:x)); if (r2.error || !r2.data?.length) { alert("Request update ho gayi par shop ko pakka khabar nahi gayi. Shop ko call kar lena."); return; } alert("Shop ko bata diya: aap lene aa rahe ho. Agar saman mil gaya ho to Already Bought dabakar request close kar dena."); }}
        />
      )}

      {scr === "priceCheck" && (
        <PriceCheckScreen
          shops={shops} userCoords={userCoords}
          initialProductName={priceCheckSeed.name} initialPrice={priceCheckSeed.price}
          onBack={() => setScreen("discover")}
          onOpenShop={(s) => { setActiveShop(s); setScreen("shopDetail"); }}
        />
      )}

      {scr === "shopDetail" && activeShop && (
        <ShopDetail
          shop={shops.find((s) => s.id === activeShop.id)}
          user={{ ...user, myShopCategories: myShops.map(s => s.category) }}
          userCoords={userCoords}
          initialProductId={dealTarget && dealTarget.shopId === activeShop?.id ? dealTarget.productId : null}
          initialSearch={dealTarget && dealTarget.shopId === activeShop?.id ? dealTarget.search || "" : ""}
          onTargetShown={() => setDealTarget(null)}
          currentUserName={user.name}
          onBack={() => setScreen("discover")}
          onAddReview={async (shopId, review) => {
            const { data } = await supabase.from("reviews").insert({ shop_id: shopId, user_name: review.user, rating: review.rating, text: review.text }).select().single();
            const newReview = data ? { id: data.id, user: data.user_name, rating: data.rating, text: data.text, reply: null } : review;
            setShops((prev) => prev.map((s) => (s.id === shopId ? { ...s, reviews: [newReview, ...s.reviews] } : s)));
          }}
          onClaimShop={async (shopId) => {
            await supabase.from("shops").update({ owner_id: user.id, is_claimed: true }).eq("id", shopId);
            setShops((prev) => prev.map((s) => (s.id === shopId ? { ...s, isClaimed: true, owner_id: user.id } : s)));
            alert("Shop claim ho gayi! Ab aap My Shop se products, stock aur billing manage kar sakte hain.");
            setScreen("myShop");
          }}
        />
      )}

      {scr === "deals" && (
        <DealsScreen
          shops={shops}
          user={{ ...user, myShopCategories: myShops.map(s => s.category) }}
          userCoords={userCoords}
          onBack={() => setScreen("discover")}
          onOpenShop={(s, p, search) => { setDealTarget(p || search ? { shopId: s.id, productId: p?.id || null, search: search || "" } : null); setActiveShop(s); setScreen("shopDetail"); }}
          broadcasts={broadcasts}
          feed={dealFeed}
          onOpenItem={openFeedItem}
          onClaimReward={async (points) => {
            if (!points) return;
            const { data, error } = await supabase.rpc("award_nearshop_points", { p_points: Number(points), p_source: "reward" });
            if (error) { alert(error.message.includes("DAILY_REWARD_LIMIT") ? "Aaj ka reward points limit poora ho gaya." : "Reward save nahi hua: " + error.message); return; }
            const next = Number(data?.points ?? user.points ?? 0);
            setUser(u => ({ ...u, points: next })); setUsers(us => us.map(x => x.id === user.id ? { ...x, points: next } : x));
          }}
        />
      )}

      {scr === "services" && <ServicesScreen user={user} defaultCity={String(location || "").split(",")[0].replace(/\(.*\)/, "").trim()} />}

      {scr === "studio" && <NearShopStudio user={userView || user} shop={studioShop || myShops[0] || null} shops={myShops} onBack={() => setScreen(studioReturnScreen)} onPostSuccess={() => { setScreen("feed"); }} onPromote={handlePromote} />}

      {scr === "emergency" && (
        <Emergency
          services={emergencyServices}
          user={user}
          userCoords={userCoords}
          location={location}
          onLocate={() => {
            if (navigator.geolocation) navigator.geolocation.getCurrentPosition(
              (pos) => { setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setLocation("Current Location (GPS)"); },
              () => setLocation("Location permission denied"),
              { enableHighAccuracy: true, timeout: 12000 }
            );
            else setLocation("GPS not available on this device");
          }}
          onBack={() => setScreen("discover")}
          onSuggest={() => setShowEmergencySuggest(true)}
        />
      )}

      {showEmergencySuggest && <EmergencySuggest
        onClose={() => setShowEmergencySuggest(false)}
        onSubmit={async (form) => {
          if (!user?.id) { alert("Suggestion bhejne ke liye pehle login karein."); return; }
          const gpsReady = location === "Current Location (GPS)";
          const { data, error } = await supabase.from("emergency_services").insert({ ...form, city: "Surat", lat: gpsReady ? userCoords?.lat : null, lng: gpsReady ? userCoords?.lng : null, suggested_by: user.id, source: "public_suggestion", status: "pending", verified: false }).select().single();
          if (error) { alert("Suggestion save nahi hui: " + error.message); return; }
          setEmergencyServices(prev => [data, ...prev]);
          setShowEmergencySuggest(false);
          alert("Suggestion mil gayi. Verification ke baad hi Emergency me live hogi.");
        }}
      />}

      {scr === "feed" && (
        <FeedTab
          user={user}
          shops={shops}
          ownedShops={ownedShops}
          onPromote={handlePromote}
          onOpenShop={(s, p) => { if (!s) return; setDealTarget(p ? { shopId: s.id, productId: p.id } : null); setActiveShop(s); setScreen("shopDetail"); }}
        />
      )}

      {scr === "bid" && (
        <BidTab
          ownerNonce={ownerNonce}
          bids={bids}
          user={user}
          ownerShops={ownedShops}
          onOwnerOffer={async (bidId, shopId, price) => {
            const bid = bids.find((b) => b.id === bidId);
            const shop = shops.find((s) => s.id === shopId);
            if (!bid || !shop || shop.category !== bid.category) { alert("Is bid ki category tumhari shop se match nahi karti."); return; }
            if (!sameCity(shop.city, bid.city)) { alert("Ye bid dusre sheher ki hai. Sirf same city ki shop offer bhej sakti hai."); return; }
            const { error } = await supabase.from("bid_offers").insert({ bid_id: bidId, shop_id: shopId, price, message: "Available now" });
            if (error && error.code !== "23505") { alert("Bid offer save nahi hua: " + error.message); return; }
            setBids((prev) => prev.map((b) => b.id === bidId ? { ...b, offers: [...(b.offers || []), { shopId, shopName: shop.name, price, message: "Available now" }] } : b));
          }}
          onAcceptOffer={async (bidId, shopId) => {
            const { error } = await supabase.from("bids").update({ status: "accepted", accepted_shop_id: shopId, accepted_at: new Date().toISOString() }).eq("id", bidId);
            if (error) { alert("Offer accept nahi hua: " + error.message); return; }
            setBids((prev) => prev.map((b) => (b.id === bidId ? { ...b, status: "accepted", acceptedShopId: shopId } : b)));
          }}
          onCloseBid={async (bidId) => {
            const { error } = await supabase.from("bids").update({ status: "closed" }).eq("id", bidId);
            if (error) { alert("Request band nahi hui: " + error.message); return; }
            setBids((prev) => prev.map((b) => (b.id === bidId ? { ...b, status: "closed" } : b)));
          }}
          onCreateBid={async (item, budget, area, category) => {
            // BUG FIX: area used to be hardcoded to AREAS[0] ("Ring Road") for every bid,
            // no matter where the customer actually was — now it's whatever they picked.
            const bidArea = area || AREAS[0];
            const bidCategory = category || "Electronics";
            if (bids.filter((b) => b.customerId === user.id && b.status === "open").length >= 3) { alert("Ek baar me sirf 3 active request ho sakti hain (spam rokne ke liye). Purani band karo ya 1 ghanta ruko."); return; }
            let bidCity = "";
            // Pehle sabse paas ki shop ka city (25km ke andar) — shops ke saath naam same rehta hai; warna GPS se.
            try {
              if (userCoords?.lat != null) {
                const near = shops.filter((x) => x.city && x.lat != null).map((x) => ({ x, d: distanceKm(userCoords.lat, userCoords.lng, x.lat, x.lng) })).sort((a, b) => a.d - b.d)[0];
                if (near && near.d <= 25) bidCity = near.x.city;
                if (!bidCity) {
                  const geo = await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&addressdetails=1&lat=${userCoords.lat}&lon=${userCoords.lng}`)).json();
                  bidCity = pickCity(geo?.address, "");
                }
              }
            } catch {}
            if (!bidCity) bidCity = shops.find((x) => x.owner_id === user.id)?.city || "";
            if (!bidCity) { alert("Aapki city pata nahi chali. GPS/Internet check karke dobara try karo."); return; }
            const { data, error } = await supabase.from("bids").insert({ customer_id: user.id, customer_name: user.name, customer_phone: user.phone || null, item, category: bidCategory, budget, area: bidArea, city: bidCity }).select().single();
            if (error) { alert("Request post nahi hui: " + error.message); return; }
            if (data) notifyAlert("bid", data.id);
            if (data) setBids((prev) => [{ id: data.id, customer: user.name, customerId: user.id, customerPhone: user.phone, item, category: bidCategory, budget, area: bidArea, city: bidCity, status: "open", createdAt: Date.now(), offers: [] }, ...prev]);
          }}
          onUseOffer={(offer) => {
            const shop = shops.find(s => s.id === offer.shopId);
            if (shop) { setActiveShop(shop); setScreen("shopDetail"); }
          }}
        />
      )}

      {scr === "profile" && (
        <ProfileTab
          user={userView}
          onCheckIn={async () => {
            const { data, error } = await supabase.rpc("claim_nearshop_daily_checkin");
            if (error) { alert("Daily check-in save nahi hua: " + error.message); return; }
            if (!data || data.already_claimed) return;
            const lastCheckIn = data.last_check_in ? new Date(data.last_check_in).getTime() : Date.now();
            const updated = { ...user, points:Number(data.points)||0, streak:Number(data.streak)||0, lastCheckIn };
            setUser(updated);
            setUsers((us) => us.map(x => x.id === user.id ? { ...x, points:updated.points, streak:updated.streak, lastCheckIn } : x));
          }}
          onOpenLeaderboard={() => setScreen("leaderboard")}
          onOpenAddShop={() => setScreen("addShop")}
          onOpenMyShop={() => setScreen("myShop")}
          onOpenAdvertiser={() => setScreen("advertiser")}
          onOpenKhata={() => { setKhataShopId(null); setKhataBack("profile"); setScreen("khata"); }}
          khataPending={khataPending}
          onOpenLegal={setLegalDoc}
          onSavePhone={handleSavePhone}
          onLogout={async () => { await signOutAll(); setUser(null); try { localStorage.removeItem(SESSION_KEY); } catch {} setScreen("discover"); }}
        />
      )}

      {scr === "advertiser" && user && <AdvertiserPortal user={user} onBack={() => setScreen("profile")} />}

      {scr === "khata" && user && <KhataScreen initialShopId={khataShopId} user={user} myShops={[...ownedShops, ...staffShops.filter((x) => x.staffPerms.includes("khata"))]} onBack={() => setScreen(khataBack)} />}

      {scr === "leaderboard" && <LeaderboardScreen currentUser={user} onBack={() => setScreen("profile")} />}

      {scr === "addShop" && (
        <AddShopForm
          blockCheck={blockCheck}
          existingShopCount={ownedShops.length}
          plan={myPlan.plan}
          plans={myPlan.plans}
          onBack={() => setScreen(myShops.length > 0 ? "myShop" : "discover")}
          onSubmit={async (form) => {
            const { data, error } = await supabase.from("shops").insert({
              owner_id: user.id, name: form.name, category: form.category, shop_type: form.shopType || "retail", business_type: form.category === "Local Business" ? (form.businessType || "").trim() : null, area: form.area,
              address: form.address, phone: form.phone,
              // BUG FIX: this used to be hardcoded to Surat/Gujarat/India for every new shop,
              // regardless of where the owner actually was. Now uses the city/state/country
              // captured from GPS reverse-geocoding (AddShopForm's "Use My Current Location"),
              // falling back to Surat/Gujarat/India only if the owner typed the address by hand.
              city: form.city || "Surat", state: form.state || "Gujarat", country: form.country || "India",
              lat: form.coords?.lat ?? (21.17 + Math.random() * 0.05),
              lng: form.coords?.lng ?? (72.83 + Math.random() * 0.05),
              rating: 5.0, is_claimed: true,
            }).select().single();
            if (error) { return { ok: false, error: error.message }; }
            if (!data?.id) { return { ok: false, error: "Database se shop save ka confirmation nahi mila. Shop list refresh karke check karein." }; }
            const newShop = shopFromRow(data, [], []);
            setShops((prev) => [newShop, ...prev]);
            setScreen("myShop");
            return true;
          }}
        />
      )}

      {scr === "myShop" && (
        <MyShopDashboard
          shops={myShops}
          broadcasts={broadcasts}
          onBroadcast={createBroadcast}
          onBack={() => setScreen("profile")}
          onOpenKhata={() => { setKhataShopId(null); setKhataBack("myShop"); setScreen("khata"); }}
          onOpenStudio={(shop) => { setStudioShop(shop); setStudioReturnScreen("myShop"); setScreen("studio"); }}
          onOpenSell={(shopId) => { setSellShopId(shopId); setScreen("sell"); }}
          onOpenReport={(shopId) => { setReportShopId(shopId); setScreen("myShopReport"); }}
          onAddAnotherShop={() => setScreen("addShop")}
          planRank={myPlan.rank}
          onOpenOwnerDashboard={() => setScreen("ownerDash")}
          onPromote={handlePromote}
          needRequests={needRequests}
          bids={bids}
          onOpenAd={() => setShowAd(true)}
          onNeedRespond={async (requestId, shopId) => {
            const reqRow = needRequests.find(r => r.id === requestId); const respShop = shops.find(s => s.id === shopId);
            if (!reqRow || !respShop || reqRow.category !== respShop.category || !sameCity(respShop.city, reqRow.city)) { alert("Ye request tumhari shop ki category ya city se match nahi karti."); return false; }
            const { error } = await supabase.from("need_responses").insert({ request_id: requestId, shop_id: shopId, message: "Mere paas hai — shop par available hai." });
            if (error && error.code !== "23505") { alert("Need It response nahi gaya: " + error.message); return false; }
            await refreshNeedRequests();
            return true;
          }}
          onBidOffer={async (bidId, shopId, price) => {
            const bid = bids.find(b => b.id === bidId);
            const shop = shops.find(s => s.id === shopId);
            if (!bid || !shop || shop.category !== bid.category) { alert("Is bid ki category tumhari shop se match nahi karti."); return; }
            if (!sameCity(shop.city, bid.city)) { alert("Ye bid dusre sheher ki hai. Sirf same city ki shop offer bhej sakti hai."); return; }
            const { error } = await supabase.from("bid_offers").insert({ bid_id: bidId, shop_id: shopId, price, message: "Available now" });
            if (error && error.code !== "23505") { alert("Bid offer save nahi hua: " + error.message); return; }
            setBids(prev => prev.map(b => b.id === bidId ? { ...b, offers: [...(b.offers || []), { shopId, shopName: shop.name, price, message: "Available now" }] } : b));
            alert("Offer customer ko bhej diya. Dusre shops ke offers owner ko nahi dikhaye jayenge.");
          }}
          onDeleteShop={async (shopId) => {
            const { error } = await supabase.from("shops").delete().eq("id", shopId);
            if (error) { alert("Delete nahi ho paya: " + error.message); return; }
            setShops((prev) => prev.filter((s) => s.id !== shopId));
          }}
          onUpdateShopSettings={async (shopId, changes) => {
            const { data, error } = await supabase.from("shops").update(changes).eq("id", shopId).select("id").maybeSingle();
            if (error) { alert("Shop setting save nahi hui: " + error.message); return false; }
            if (!data?.id) { alert("Shop setting save nahi hui: database ne update confirm nahi kiya. Permission / RLS check karein."); return false; }
            setShops(prev=>prev.map(s=>s.id===shopId?{...s,...changes,...(changes.business_type!==undefined?{businessType:changes.business_type}:{}),homeDeliveryAvailable:changes.home_delivery_available!==undefined?changes.home_delivery_available:s.homeDeliveryAvailable,deliveryRadiusKm:changes.delivery_radius_km!==undefined?changes.delivery_radius_km:s.deliveryRadiusKm,deliveryChargePerKm:changes.delivery_charge_per_km!==undefined?changes.delivery_charge_per_km:s.deliveryChargePerKm,deliveryAreas:changes.delivery_areas!==undefined?changes.delivery_areas:s.deliveryAreas,productVisibilityMode:changes.product_visibility_mode!==undefined?changes.product_visibility_mode:s.productVisibilityMode,hideProductPrices:changes.hide_product_prices!==undefined?changes.hide_product_prices:s.hideProductPrices,wholesaleMarketIntelligence:changes.wholesale_market_intelligence!==undefined?changes.wholesale_market_intelligence:s.wholesaleMarketIntelligence,shopType:changes.shop_type!==undefined?changes.shop_type:s.shopType}:s));
            return true;
          }}
          onDeleteProduct={async (shopId, productId) => {
            const { error } = await supabase.from("products").update({ archived_at: new Date().toISOString() }).eq("id", productId).eq("shop_id", shopId);
            if (error) { alert("Product archive nahi hua: " + error.message); return; }
            setShops(prev => prev.map(sh => sh.id !== shopId ? sh : { ...sh, products: sh.products.map(p => p.id === productId ? { ...p, archived_at: new Date().toISOString() } : p) }));
          }}
          onRestoreProduct={async (shopId, productId) => {
            const { error } = await supabase.from("products").update({ archived_at: null }).eq("id", productId).eq("shop_id", shopId);
            if (error) { alert("Product restore nahi hua: " + error.message); return; }
            setShops(prev => prev.map(sh => sh.id !== shopId ? sh : { ...sh, products: sh.products.map(p => p.id === productId ? { ...p, archived_at: null } : p) }));
          }}
          onSetProductVisibility={async (shopId, productId, mode) => {
            const { error } = await supabase.from("products").update({ visibility_mode: mode }).eq("id", productId).eq("shop_id", shopId);
            if (error) { alert("Product visibility update nahi hui: " + error.message); return; }
            setShops(prev => prev.map(sh => sh.id !== shopId ? sh : { ...sh, products: sh.products.map(p => p.id === productId ? { ...p, visibilityMode: mode } : p) }));
          }}
          onUpdateProduct={async (shopId, productId, changes) => {
            const shop = shops.find((s) => s.id === shopId);
            const product = shop.products.find((p) => p.id === productId);
            const newHistory = [...(product.history || []), { date: "Today", price: Number(changes.price) }];
            const dbChanges = { name: changes.name, price: Number(changes.price), unit: changes.unit, stock: Number(changes.stock), pack_size: changes.unit === "pack" ? Math.max(1, Number(changes.packSize || 10)) : null, history: newHistory, image_url: changes.imageUrl !== undefined ? changes.imageUrl : (product.imageUrl || null), expiry_date: changes.expiryDate || null, barcode: changes.barcode || null, category_data: changes.categoryData || product.categoryData || {}, last_updated: new Date().toISOString() };
            const { error } = await supabase.from("products").update(dbChanges).eq("id", productId);
            if (error) { alert("Product update nahi hua: " + error.message); return null; }
            setShops((prev) => prev.map((s) => s.id !== shopId ? s : { ...s, products: s.products.map((p) => p.id !== productId ? p : { ...p, ...changes, price: Number(changes.price), stock: Number(changes.stock), lastUpdated: Date.now(), imageUrl: changes.imageUrl !== undefined ? changes.imageUrl : (p.imageUrl || null), expiryDate: changes.expiryDate || null, barcode: changes.barcode || null, packSize: changes.unit === "pack" ? Math.max(1, Number(changes.packSize || 10)) : null }) }));
            return { id: productId, packSize: changes.unit === "pack" ? Number(changes.packSize || 10) : null };
          }}
          onAddProduct={addProduct}
          onImportProducts={async (shopId, rows) => {
            const shop = shops.find(s => s.id === shopId);
            if (!shop) return;
            let added = 0, updated = 0;
            for (const r of rows) {
              const existing = shop.products.find(p => (r.barcode && p.barcode === r.barcode) || p.name.trim().toLowerCase() === String(r.name).trim().toLowerCase());
              const packSize = r.unit === "pack" ? Math.max(1, Number(r.packSize || 10)) : null;
              const baseStock = r.stock == null ? null : (r.unit === "pack" ? Number(r.stock) * packSize : Number(r.stock));
              if (existing) {
                const { error } = await supabase.from("products").update({ name:r.name, ...(r.price != null ? { price:Number(r.price), baseline_price:Number(r.price) } : {}), unit:r.unit || "piece", ...(baseStock != null ? { stock:baseStock } : {}), pack_size:packSize, expiry_date:r.expiryDate || null, barcode:r.barcode || existing.barcode || null, category_data:r.categoryData || {}, import_source:"pc_import", imported_at:new Date().toISOString() }).eq("id", existing.id);
                if (!error) updated++;
              } else {
                const { data, error } = await supabase.from("products").insert({ shop_id:shopId, name:r.name, price:Number(r.price || 0), unit:r.unit || "piece", stock:Number(baseStock || 0), visibility_mode:"hidden", pack_size:packSize, history:[], image_url:null, expiry_date:r.expiryDate || null, barcode:r.barcode || null, category_data:r.categoryData || {}, import_source:"pc_import", baseline_price:r.price != null ? Number(r.price) : null, imported_at:new Date().toISOString() }).select().single();
                if (!error && data) { setShops(prev=>prev.map(s=>s.id===shopId?{...s,products:[...s.products,productFromRow(data)]}:s)); added++; }
              }
            }
            const { data: refreshedProducts } = await supabase.from("products").select("*").eq("shop_id", shopId);
            if (refreshedProducts) setShops(prev=>prev.map(s=>s.id===shopId?{...s,products:refreshedProducts.map(productFromRow)}:s));
            alert(`PC import complete: ${added} new + ${updated} updated. Imported price ko old NearShop price history nahi maana gaya.`);
          }}
        />
      )}

      {scr === "ownerDash" && user && (
        <OwnerDashboard shops={myShops} plan={myPlan.plan} plans={myPlan.plans}
          onBack={() => setScreen("myShop")}
          onBulkDiscount={handleBulkDiscount}
          onOpenKhata={(id) => { setKhataShopId(id); setKhataBack("ownerDash"); setScreen("khata"); }}
          onOpenShopReport={(id) => { setReportShopId(id); setScreen("myShopReport"); }} />
      )}

      {scr === "myShopReport" && reportShopId && (
        <ShopReportScreen
          shop={shops.find((s) => s.id === reportShopId)}
          salesLog={salesLog}
          onBack={() => setScreen("myShop")}
          onQuickDiscount={handleQuickDiscount}
        />
      )}

      {scr === "sell" && sellShopId && (
        <SellFlow
          shop={shops.find((s) => s.id === sellShopId)}
          onBack={() => setScreen("myShop")}
          onCompleteSale={async (shopId, cartItems, meta) => {
            const shop = shops.find((s) => s.id === shopId);
            const r = await completeSaleRpc(shopId, cartItems, meta);
            if (r.error) { alert(r.error); if (r.stock) refreshPromotions(); return false; }
            setShops((prev) => prev.map((s) => (s.id !== shopId ? s : {
              ...s,
              products: s.products.map((p) => {
                const item = cartItems.find((c) => c.productId === p.id && !c.lbVariant);
                return item ? { ...p, stock: +(p.stock - item.baseQty).toFixed(3), lastUpdated: Date.now() } : p;
              }),
            })));
            const { data: rows } = await supabase.from("sales_log").select("*").eq("bill_id", r.billId);
            if (rows) {
              setSalesLog((prev) => [
                ...rows.map((x) => ({
                  id: x.id, billId: x.bill_id, shopId: x.shop_id, shopName: shop.name, area: x.area, city: x.city, state: x.state, country: x.country,
                  category: x.category, productName: x.product_name, qty: Number(x.qty), revenue: Number(x.revenue), timestamp: Date.now(),
                })),
                ...prev,
              ]);
            }
            return r.billId;
          }}
          onQuickAddProduct={(shopId, d) => addProduct(shopId, d.name, d.price, d.unit, d.stock, d.imageUrl, null, null, d.packSize || null, d.categoryData, "express")}
          onUndoSale={async (bill) => {
            const r = await undoSaleRpc(bill.id);
            if (r.error) { alert(r.error); return false; }
            setShops((prev) => prev.map((s) => (s.id !== bill.shop_id ? s : {
              ...s,
              products: s.products.map((p) => {
                const it = (bill.items || []).find((i) => i.product_id === p.id);
                return it ? { ...p, stock: +(p.stock + Number(it.sold_qty)).toFixed(3), lastUpdated: Date.now() } : p;
              }),
            })));
            setSalesLog((prev) => prev.filter((x) => x.billId !== bill.id));
            return true;
          }}
        />
      )}

      {["discover", "deals", "feed", "services", "bid", "profile", "needIt", "studio", "emergency"].includes(screen) && (
        <>
          {scr !== "emergency" && scr !== "studio" && (
            <button
              type="button"
              onClick={() => setScreen("emergency")}
              aria-label="Open Emergency services"
              className="fixed right-4 bottom-[76px] z-40 w-14 h-14 rounded-full bg-red-600 text-white shadow-xl border-4 border-white flex items-center justify-center active:scale-95 transition-transform"
            >
              <span className="text-xl leading-none">🚨</span>
            </button>
          )}
          <DealNotifier feed={dealFeed} onOpen={openFeedItem} />
          <RestockNotifier user={user} />
          {arrival && <button data-testid="arrival-toast" onClick={() => { setArrival(null); setOwnerNonce((n) => n + 1); changeTab("bid"); }} className="fixed top-3 left-3 right-3 z-[60] bg-indigo-600 text-white rounded-2xl px-4 py-3 text-sm font-bold shadow-xl text-left">{arrival} <span className="underline ml-1">Dekho ›</span></button>}
          {scr !== "advertiser" && scr !== "studio" && <BottomNav tabs={tabs} active={scr} onChange={changeTab} />}
        </>
      )}
    </div>
  );
}

/* ============================================================================
   FILE: components/ErrorBoundary.jsx
   Safety net — if any part of the app throws (e.g. a third-party library
   like the barcode scanner misbehaving), show a friendly recoverable screen
   instead of a blank white page.
============================================================================ */

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || "Kuch gadbad ho gayi" };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50 p-6">
          <div className="text-center max-w-sm">
            <div className="text-4xl mb-3">⚠️</div>
            <div className="font-bold text-gray-800 mb-1">Kuch gadbad ho gayi</div>
            <div className="text-xs text-gray-500 mb-4">{this.state.message}</div>
            <button
              onClick={() => { this.setState({ hasError: false, message: "" }); window.location.reload(); }}
              className="bg-violet-600 text-white font-semibold px-6 py-2.5 rounded-xl text-sm"
            >
              Dobara try kariye
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}
