import React, { useState, useEffect, useRef, useMemo } from "react";
import { supabase } from "../../supabaseClient";
import VoiceInput from "../../components/VoiceInput";
import { parseProductVoice, parseExpiry } from "../../lib/voiceParser";
import ProductCategoryFields, { emptyCategoryData } from "../shops/ProductCategoryFields";
import ProductExtraFields from "../shops/ProductExtraFields";
import { KhataSummaryCard } from "../khata/KhataScreen";
import { BidAlertCard } from "./OwnerMarketplacePanel";
import BroadcastPanel from "../broadcast/BroadcastPanel";
import ShopSwitcher from "./ShopSwitcher";
import ShopMenuSheet from "./ShopMenuSheet";
import PendingDetailsScreen from "./PendingDetailsScreen";
import ShopProfileEditor from "./ShopProfileEditor";
import StaffManager from "../owner/StaffManager";
import PcImportDrafts from "../shops/PcImportDrafts";
import DemandAlertPanel from "../insights/DemandAlertPanel";
import { usePlatformFeatures } from "../../lib/platform";
import ProductAddForm from "./ProductAddForm";
import PendingDetailsCard from "./PendingDetailsCard";
import { getInventoryMeta, setInventoryMeta, displayPackStock } from "../../lib/inventory";
import { PRODUCT_UNIT_OPTIONS, UNIT_SHORT_LABELS } from "../../lib/productUnits";
import { formatINR, genId } from "../../data/mockData";
import PromotionPanel from "../promotions/PromotionPanel";
import CompetitorPricePanel from "../insights/CompetitorPricePanel";
import WholesaleMarketPanel from "../insights/WholesaleMarketPanel";
import DealInterestInbox from "./DealInterestInbox";
import ShopActivityPanel from "../orders/ShopActivityPanel";
import CsvImportPanel from "../shops/CsvImportPanel";
import { BarcodeScanModal } from "../shops/ShopForms";
import OwnerMarketplacePanel from "./OwnerMarketplacePanel";
import { LocalBusinessManager } from "../localBusiness/LocalBusinessMenu";
import { ShopFeedComposer } from "../localBusiness/LocalBusinessFeed";
import { Search, MapPin, ScanLine, Flame, Megaphone, Trophy, HomeIcon, User, Plus, Store, Phone, MessageCircle, Navigation, Star, TrendingUp, Gavel, Gift, UsersIcon, ShieldCheck, X, ChevronRight, Check, Ban, Unlock, Zap, Calendar, Award, Share2, ArrowLeft, Camera, IndianRupee, BarChart3, PieIcon, Package, Clock, Send, Lock, Trash2, Printer, Receipt, ShoppingCart, History, Key, Database, Download, LogOut, Minus, Mic, Wifi, Bell, Timer, CircleDollarSign, BadgePercent } from "../../shared/icons";

const MENU = [
  { key: "producttools", feature: "tool_producttools", group: "quick", icon: "🧩", label: "Product Menu & Alerts", perm: "inventory", excludeCategory: "Local Business" },
  { key: "post", group: "quick", icon: "📣", label: "Feed me Post karo", perm: "inventory" },
  { key: "add", group: "quick", icon: "➕", label: "Product Add Karo", perm: "inventory" },
  { key: "localmenu", feature: "tool_localmenu", group: "quick", icon: "🍽️", label: "Quick Menu / Local Business", perm: "inventory", onlyCategory: "Local Business" },
  { key: "import", feature: "tool_import", group: "quick", icon: "🖥️", label: "PC / Existing Software Import", perm: "inventory" },
  { key: "manage", group: "manage", icon: "📦", label: "Manage Products", perm: "inventory" },
  { key: "delivery", feature: "tool_delivery", group: "manage", icon: "🏠", label: "Home Delivery", owner: true },
  { key: "privacy", feature: "tool_privacy", group: "manage", icon: "🔒", label: "Product Visibility / Privacy", owner: true },
  { key: "promote", group: "manage", icon: "⚡", label: "Promote — Customer Attention", owner: true, feature: "promo" },
  { key: "pro", feature: "tool_pro", group: "manage", icon: "🏅", label: "NearShop Pro Shop", owner: true, note: "Promote panel me" },
  { key: "demand", group: "manage", icon: "🎯", label: "Demand Alert", owner: true, feature: "demand_alert" },
  { key: "competitor", group: "manage", icon: "📊", label: "Competitor Price Insight", owner: true, feature: "competitor_price_insight" },
  { key: "khata", feature: "khata", group: "manage", icon: "📒", label: "Udhar Khata Settings", owner: true, note: "Khata screen" },
  { key: "settings", group: "manage", icon: "⚙️", label: "Shop Settings", owner: true },
];
const PROMO_KEYS = ["shop_boost","product_boost","discount","flash","nearby_first","top_shop","announcement","new_stock","coupon","reward_wheel"];


function BusinessTypeEditor({ shop, onSave }) {
  const [v, setV] = useState(shop.businessType || "");
  return <div className="mb-3 rounded-xl bg-emerald-50 p-3"><div className="text-[11px] font-bold text-emerald-800 mb-1">Aap kya bechte ho? (Sabji wala, Momos…)</div><div className="flex gap-2"><input data-testid="biz-type-edit" value={v} onChange={(e) => setV(e.target.value)} placeholder="e.g. Sabji wala" className="flex-1 border rounded-lg px-3 py-2 text-sm bg-white" /><button onClick={() => v.trim() && onSave(v.trim())} className="px-3 rounded-lg bg-emerald-600 text-white text-xs font-bold">Save</button></div><div className="text-[10px] text-emerald-700 mt-1">Isi se customer ki search, Bid aur Need It aap tak aayegi.</div></div>;
}
export function MyShopDashboard({ shops, onBack, onUpdateProduct, onDeleteProduct, onRestoreProduct, onSetProductVisibility, onAddProduct, onImportProducts, onOpenSell, onOpenReport, onAddAnotherShop, onDeleteShop, onPromote, onUpdateShopSettings, needRequests=[], bids=[], broadcasts=[], onBroadcast, onNeedRespond, onBidOffer, onOpenAd, onOpenKhata, onOpenOwnerDashboard, onOpenStudio, planRank = 0 }) {
  const { isOn } = usePlatformFeatures();
  const [activeId, setActiveId] = useState(() => { try { return localStorage.getItem("ns_active_shop") || shops[0]?.id; } catch { return shops[0]?.id; } });
  const shop = shops.find((x) => x.id === activeId) || shops[0];
  const s = shop;                       // product list / settings blocks below are scoped to the ACTIVE shop only
  const isOwner = !shop?.staffPerms;    // staff rows carry staffPerms; real security is RLS/RPC on the server
  const can = (perm) => isOwner || shop.staffPerms.includes(perm);
  const [panel, setPanel] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [showArchived, setShowArchived] = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [editingScan, setEditingScan] = useState(false);
  const [busy, setBusy] = useState(false);
  const editFileRef = useRef(null);
  if (!shop) return <div className="p-6 text-sm text-gray-500">Koi shop nahi mili.</div>;

  const switchShop = (id) => {
    if (id === shop.id) return;
    if (editing && !window.confirm("Product edit adhura hai. Shop badalne par changes chale jayenge. Badalna hai?")) return;
    setEditing(null); setImageFile(null); setImagePreview(null); setShowArchived(false); setPanel(null);
    setActiveId(id);
    try { localStorage.setItem("ns_active_shop", id); } catch {}
  };

  const unitLabel = (u, p) => u === "custom" ? `/${p?.categoryData?.customUnit || "unit"}` : (u === "weight" ? "/kg" : u === "volume" ? "/litre" : u === "length" ? "/metre" : u === "pack" ? "/strip" : `/${UNIT_SHORT_LABELS[u] || "pcs"}`);
  const stockLabel = (p) => p.unit === "pack" ? displayPackStock(p.stock, p.packSize || 10) : p.unit === "weight" ? `${p.stock} kg` : p.unit === "volume" ? `${p.stock} L` : p.unit === "length" ? `${p.stock} m` : `${p.stock} ${p.unit === "custom" ? (p.categoryData?.customUnit || "unit") : (UNIT_SHORT_LABELS[p.unit] || "pcs")}`;

  const uploadImage = async (shopId, file) => {
    if (!file) return null;
    const path = `${shopId}/${genId("img")}-${file.name}`;
    const { error } = await supabase.storage.from("product-images").upload(path, file);
    if (error) return null;
    return supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl;
  };
  const startEdit = (p) => { setEditing({ ...p, shopId: shop.id, category: shop.category, categoryData: p.categoryData || {}, packSize: p.packSize || getInventoryMeta(p.id).packSize || 10, stock: p.unit === 'pack' ? ((Number(p.stock) || 0) / Number(p.packSize || getInventoryMeta(p.id).packSize || 10)) : p.stock }); setImagePreview(p.imageUrl || null); setImageFile(null); if (editFileRef.current) editFileRef.current.value = ""; };
  const pickImage = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    if (!f.type.startsWith("image/")) return alert("Sirf image file choose karein.");
    setImageFile(f);
    setImagePreview(URL.createObjectURL(f));
    if (editFileRef.current) editFileRef.current.value = "";
  };
  const saveEdit = async () => {
    if (!editing?.name || editing.price === "" || editing.stock === "") return alert("Naam, price aur stock required hain.");
    setBusy(true);
    try {
      let imageUrl = editing.imageUrl || null;
      if (imageFile) {
        const uploaded = await uploadImage(editing.shopId, imageFile);
        if (!uploaded) throw new Error("Photo upload nahi ho paya. Dobara try karein.");
        imageUrl = uploaded;
      }
      const packSize = editing.unit === "pack" ? Math.max(1, Number(editing.packSize || 10)) : null;
      const enteredStock = Number(editing.stock);
      const stockToSave = editing.unit === "pack" ? enteredStock * packSize : enteredStock;
      await onUpdateProduct(editing.shopId, editing.id, { ...editing, price: Number(editing.price), stock: stockToSave, displayStock: enteredStock, imageUrl, expiryDate: editing.expiryDate || null, barcode: editing.barcode || null, unit: editing.unit || "piece", packSize, categoryData: { ...(editing.categoryData || {}), pending: false } });
      if (editing.unit === "pack") setInventoryMeta(editing.id, { packSize, stockMode: "base_units" });
      if (editFileRef.current) editFileRef.current.value = "";
      setEditing(null); setImageFile(null); setImagePreview(null);
    } catch (e) { alert(e?.message || "Save nahi hua."); } finally { setBusy(false); }
  };

  const promoOn = PROMO_KEYS.some((k) => isOn(k));
  const isLocalBusiness = String(shop?.category || "").trim().toLowerCase() === "local business";
  const menuItems = MENU.filter((i) => (!i.excludeCategory || String(i.excludeCategory).trim().toLowerCase() !== String(shop?.category || "").trim().toLowerCase()) && (!i.owner || isOwner) && (!i.perm || can(i.perm)) && (!i.onlyCategory || String(i.onlyCategory).trim().toLowerCase() === String(shop?.category || "").trim().toLowerCase()) && (i.feature === "promo" ? promoOn : !i.feature || isOn(i.feature)));
  const pickMenu = (key) => {
    setMenuOpen(false);
    if (key === "khata") return onOpenKhata?.();
    if (key === "manage") { setPanel(null); setTimeout(() => document.getElementById("product-list")?.scrollIntoView({ behavior: "smooth" }), 50); return; }
    setPanel(key);
  };
  const subTitle = { post: "Feed me Post", producttools: "Product Menu & Alerts", localmenu: "Quick Menu / Local Business", add: "Product Add Karo", import: "PC / Existing Software Import", delivery: "Home Delivery", privacy: "Product Visibility / Privacy", promote: "Promote — Customer Attention", pro: "NearShop Pro Shop", demand: "Demand Alert", competitor: "Competitor Price Insight", settings: "Shop Settings", market: "Customer Requests & Offers" };

  const modals = <>
    {editingScan && <BarcodeScanModal subtitle="Correction ke liye barcode scan kariye" onClose={()=>setEditingScan(false)} onDetected={(item)=>{setEditingScan(false);setEditing(e=>({...e,barcode:item.code||e.barcode||"",name:item.name||e.name,price:item.suggestedPrice||e.price}));}}/>}
        {editingScan && <BarcodeScanModal subtitle="Correction ke liye barcode scan kariye" onClose={()=>setEditingScan(false)} onDetected={(item)=>{setEditingScan(false);setEditing(e=>({...e,barcode:item.code||e.barcode||"",name:item.name||e.name,price:item.suggestedPrice||e.price}));}}/>}
    {editing && <div className="fixed inset-0 z-50 bg-black/50 flex items-end"><div className="w-full max-w-md mx-auto bg-white rounded-t-3xl p-5 max-h-[92vh] overflow-y-auto"><div className="flex justify-between mb-3"><div><div className="font-bold">Edit Product</div><div className="text-[10px] text-gray-400">{editing.category} · existing price history preserved</div></div><button onClick={()=>setEditing(null)}><X size={18}/></button></div><div className="flex gap-2 mb-3"><VoiceInput onText={(text)=>{const parsed=parseProductVoice(text);if(parsed)setEditing(e=>({...e,name:parsed.name||e.name,price:parsed.price??e.price,stock:parsed.stock??e.stock}));}}/>{isOn("barcode_scan") && <button onClick={()=>setEditingScan(true)} className="flex items-center gap-1 bg-indigo-50 text-indigo-600 text-xs font-bold px-3 py-2 rounded-xl"><ScanLine size={14}/> Scan</button>}</div><input value={editing.name||''} onChange={e=>setEditing({...editing,name:e.target.value})} className="w-full border rounded-xl px-3 py-2 text-sm mb-2" placeholder="Product name"/>{editing.categoryData?.pending && <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-xl p-3 mb-3">📝 Ye product jaldi me add hua tha. Stock, expiry, photos aur baaki detail bharke Save kijiye.</div>}<ProductCategoryFields category={editing.category} value={editing.categoryData||{}} onChange={categoryData=>setEditing({...editing,categoryData:{...(editing.categoryData||{}),...(categoryData||{}),localBusiness:{...(editing.categoryData?.localBusiness||{}),...(categoryData?.localBusiness||{})}}})}/><ProductExtraFields category={editing.category} value={editing.categoryData||{}} upload={(f)=>uploadImage(editing.shopId,f)} onChange={categoryData=>setEditing({...editing,categoryData:{...(editing.categoryData||{}),...(categoryData||{}),localBusiness:{...(editing.categoryData?.localBusiness||{}),...(categoryData?.localBusiness||{})}}})}/>{["wholesale","both"].includes(shops.find(s=>s.id===editing.shopId)?.shopType) && <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 mb-2"><div className="text-xs font-bold text-amber-800 mb-2">Wholesale rate (optional)</div><div className="grid grid-cols-2 gap-2"><input value={editing.categoryData?.wholesaleMinQty||""} onChange={e=>setEditing({...editing,categoryData:{...editing.categoryData,wholesaleMinQty:e.target.value.replace(/[^0-9.]/g,"")}})} className="border rounded-lg px-2 py-2 text-xs" placeholder="Minimum bulk qty"/><input value={editing.categoryData?.wholesalePrice||""} onChange={e=>setEditing({...editing,categoryData:{...editing.categoryData,wholesalePrice:e.target.value.replace(/[^0-9.]/g,"")}})} className="border rounded-lg px-2 py-2 text-xs" placeholder="Wholesale price ₹"/></div></div>}<div className="grid grid-cols-2 gap-2 my-2"><input value={editing.price??''} onChange={e=>setEditing({...editing,price:e.target.value.replace(/[^0-9.]/g,'')})} className="border rounded-xl px-3 py-2 text-sm" placeholder="Selling Price"/><input value={editing.stock??''} onChange={e=>setEditing({...editing,stock:e.target.value.replace(/[^0-9.]/g,'')})} className="border rounded-xl px-3 py-2 text-sm" placeholder="Stock"/></div><select value={editing.unit||'piece'} onChange={e=>setEditing({...editing,unit:e.target.value})} className="w-full border rounded-xl px-3 py-2 text-sm mb-2">{PRODUCT_UNIT_OPTIONS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select>{editing.unit==='custom'&&<input value={editing.categoryData?.customUnit||''} onChange={e=>setEditing({...editing,categoryData:{...(editing.categoryData||{}),customUnit:e.target.value.slice(0,24)}})} className="w-full border rounded-xl px-3 py-2 text-sm mb-2" placeholder="Custom unit — Half Plate, Family Pack..."/>}{editing.unit==='pack'&&<input value={editing.packSize||10} onChange={e=>setEditing({...editing,packSize:e.target.value.replace(/\D/g,'')})} className="w-full border rounded-xl px-3 py-2 text-sm mb-2" placeholder="Units per strip/pack"/>}<label className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 mb-2 text-xs font-semibold text-amber-800"><input type="checkbox" checked={!!editing.categoryData?.localBusiness?.special} onChange={e=>setEditing({...editing,categoryData:{...(editing.categoryData||{}),localBusiness:{...(editing.categoryData?.localBusiness||{}),special:e.target.checked,...(e.target.checked?{specialOn:new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'})}:{})}}})}/> ★ Today's Special</label><input type="date" value={editing.expiryDate||''} onChange={e=>setEditing({...editing,expiryDate:e.target.value})} className="w-full border rounded-xl px-3 py-2 text-sm mb-2"/><input value={editing.barcode||''} onChange={e=>setEditing({...editing,barcode:e.target.value})} className="w-full border rounded-xl px-3 py-2 text-sm mb-2" placeholder="Barcode"/><div className="border border-dashed rounded-xl p-3 mb-3"><div className="flex items-center gap-3"><div className="w-14 h-14 bg-gray-100 rounded-lg overflow-hidden flex items-center justify-center">{imagePreview?<img src={imagePreview} className="w-full h-full object-cover"/>:<Camera size={20}/>}</div><div className="flex-1"><div className="text-xs font-semibold">Product photo</div><div className="text-[10px] text-gray-400">New photo select karoge tabhi old photo replace hogi.</div></div><input ref={editFileRef} type="file" accept="image/*" capture="environment" onChange={pickImage} className="hidden"/><button type="button" onClick={()=>editFileRef.current?.click()} className="text-xs font-bold text-violet-600 bg-violet-50 px-3 py-2 rounded-lg">Choose</button></div></div><div className="flex gap-2"><button onClick={()=>{setEditing(null);setImageFile(null);setImagePreview(null)}} className="flex-1 bg-gray-100 py-3 rounded-xl font-semibold">Cancel</button><button disabled={busy} onClick={saveEdit} className="flex-1 bg-violet-600 disabled:opacity-50 text-white py-3 rounded-xl font-bold">{busy?'Saving…':'Save'}</button></div></div></div>}
  </>;

  if (panel === "pending") return <><PendingDetailsScreen shop={shop} onBack={() => setPanel(null)} onEdit={(p) => startEdit(p)} />{modals}</>;

  if (panel) return <div className="pb-24 min-h-screen bg-gray-50">
    <div className="bg-gradient-to-br from-violet-500 to-purple-600 px-5 pt-6 pb-5 rounded-b-3xl text-white"><button onClick={() => setPanel(null)} className="mb-2 p-1"><ArrowLeft size={20}/></button><div className="text-xl font-extrabold">{subTitle[panel]}</div><div className="text-white/80 text-xs">{shop.name}</div></div>
    <div className="px-5 mt-4 space-y-4">
      {panel === "post" && <ShopFeedComposer shop={shop} products={shop.products.filter((p) => !p.archived_at)} onPromote={onPromote} />}
      {panel === "localmenu" && <LocalBusinessManager shop={shop} onAddProduct={onAddProduct} onUpdateProduct={onUpdateProduct} />}{panel === "producttools" && <LocalBusinessManager shop={shop} onAddProduct={onAddProduct} onUpdateProduct={onUpdateProduct} showLocalExtras={false} />}
      {panel === "add" && <ProductAddForm shops={[shop]} onAddProduct={onAddProduct} />}
      {panel === "import" && <><CsvImportPanel shops={[shop]} onImportProducts={onImportProducts} /><PcImportDrafts full shop={shop} onUpdateProduct={onUpdateProduct} onSetProductVisibility={onSetProductVisibility} /></>}
      {panel === "delivery" && <div className="bg-white rounded-2xl p-4 border border-gray-100">
        <div className="font-extrabold text-base text-gray-900">🏠 Home Delivery Settings</div>
        <p className="text-xs text-gray-500 mt-1">Home delivery dena ya nahi, iska faisla sirf aapka hai. OFF rakhne par customers ko delivery available nahi dikhegi.</p>
        <div className="mt-3 rounded-xl border border-emerald-100 bg-emerald-50 p-3">
          <div className="flex items-center justify-between gap-3">
            <div><div className="font-bold text-sm text-emerald-900">Home Delivery</div><div className="text-[11px] text-emerald-700">{s.homeDeliveryAvailable ? "Customers ko delivery available dikhegi" : "Abhi delivery band hai"}</div></div>
            <button type="button" aria-label="Toggle home delivery" onClick={()=>onUpdateShopSettings?.(s.id,{home_delivery_available:!s.homeDeliveryAvailable})} className={`w-12 h-7 shrink-0 rounded-full ${s.homeDeliveryAvailable?'bg-emerald-500':'bg-gray-300'} relative`}><span className={`absolute top-1 w-5 h-5 rounded-full bg-white transition ${s.homeDeliveryAvailable?'left-6':'left-1'}`}/></button>
          </div>
          {s.homeDeliveryAvailable && <div className="mt-3 space-y-3">
            <div><label className="block text-xs font-bold text-gray-700 mb-1">Delivery charge per KM (₹)</label><input type="number" min="0" step="0.5" value={s.deliveryChargePerKm ?? ""} onChange={e=>onUpdateShopSettings?.(s.id,{delivery_charge_per_km:e.target.value===""?0:Number(e.target.value)})} placeholder="0 = Free delivery" className="w-full border rounded-xl px-3 py-2.5 text-sm bg-white"/><p className="text-[10px] text-gray-500 mt-1">Charge nahi lena ho to 0 rakhein. Rate aap khud set karenge.</p></div>
            <div className="grid grid-cols-2 gap-2"><div><label className="block text-xs font-bold text-gray-700 mb-1">Maximum distance (KM)</label><input type="number" min="0" step="0.5" value={s.deliveryRadiusKm||''} onChange={e=>onUpdateShopSettings?.(s.id,{delivery_radius_km:e.target.value===""?0:Number(e.target.value)})} placeholder="Jaise 10" className="w-full border rounded-xl px-3 py-2.5 text-sm bg-white"/></div><div><label className="block text-xs font-bold text-gray-700 mb-1">Delivery areas (optional)</label><input value={s.deliveryAreas||''} onChange={e=>onUpdateShopSettings?.(s.id,{delivery_areas:e.target.value})} placeholder="Bhatar, Vesu" className="w-full border rounded-xl px-3 py-2.5 text-sm bg-white"/></div></div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900"><b>Delivery ki zimmedari:</b> Home delivery, uski availability, charge, timing aur delivery se judi zimmedari shopkeeper aur customer ke beech hogi. NearShop delivery provide, arrange ya guarantee nahi karta.</div>
          </div>}
        </div>
      </div>}
      {panel === "privacy" && <div className="bg-white rounded-2xl p-4 border border-gray-100"><div className="mt-3 border rounded-xl p-3 bg-slate-50">
          <div className="font-bold text-xs text-gray-800 mb-1">🔒 Product visibility / Privacy</div>
          <div className="text-[10px] text-gray-500 mb-2">Faisla aapka hai. Search Only me product exact naam se search karne par dikhega; Disable All me sirf shop profile dikhegi. Note: current app data model me ye display controls hain, complete backend confidentiality nahi.</div>
          <div className="grid grid-cols-3 gap-1">
            {[["public","Public"],["search_only","Search Only"],["disabled","Disable All"]].map(([v,label])=><button key={v} onClick={()=>{if(v==="disabled" && !confirm("Disable All karne par customer ko aapki shop profile dikhegi, lekin koi product search/recommendation me nahi dikhega. Product-based discovery kam hogi. Kya aap sure hain?")) return; onUpdateShopSettings?.(s.id,{product_visibility_mode:v});}} className={`rounded-lg px-2 py-2 text-[10px] font-bold ${((s.productVisibilityMode||"public")===v)?"bg-violet-600 text-white":"bg-white border text-gray-600"}`}>{label}</button>)}
          </div>
          <button onClick={()=>onUpdateShopSettings?.(s.id,{hide_product_prices:!s.hideProductPrices})} className="mt-2 flex items-center justify-between w-full text-xs"><span>Price hide karein (Contact for price)</span><span className={`px-3 py-1 rounded-full font-bold ${s.hideProductPrices?"bg-emerald-600 text-white":"bg-gray-200 text-gray-600"}`}>{s.hideProductPrices?"ON":"OFF"}</span></button>
        </div></div>}
      {(panel === "promote" || panel === "pro" || panel === "market") && <OwnerMarketplacePanel shops={[shop]} needRequests={needRequests} bids={bids} onPromote={onPromote} onNeedRespond={onNeedRespond} onBidOffer={onBidOffer} onOpenAd={onOpenAd} />}
      {panel === "demand" && <DemandAlertPanel />}
      {panel === "competitor" && <CompetitorPricePanel shops={[shop]} />}
      {panel === "settings" && <>
        <div className="bg-white rounded-2xl p-4 border border-gray-100"><div className="mt-2 rounded-xl bg-violet-50 p-3">
          {String(s.category||"").toLowerCase()==="local business" && <BusinessTypeEditor shop={s} onSave={(v)=>onUpdateShopSettings?.(s.id,{business_type:v})} />}
          <div className="text-[11px] font-bold text-violet-800 mb-2">Shop business type</div>
          <div className="grid grid-cols-3 gap-1">{[["retail","Retail"],["wholesale","Wholesale"],["both","Both"]].map(([v,label])=><button key={v} onClick={()=>onUpdateShopSettings?.(s.id,{shop_type:v})} className={`rounded-lg px-2 py-2 text-[10px] font-bold ${(s.shopType||"retail")===v?"bg-violet-600 text-white":"bg-white text-gray-600 border"}`}>{label}</button>)}</div>
        </div></div>
        <ShopProfileEditor key={shop.id} shop={shop} uploadImage={uploadImage} onSave={async (id, ch) => await onUpdateShopSettings?.(id, ch)} />
        {isOwner && <StaffManager shop={shop} rank={planRank} />}
        {isOwner && <button onClick={()=>{if(confirm(`"${s.name}" delete karni hai?`)) { onDeleteShop(s.id); setPanel(null); }}} className="w-full bg-red-50 text-red-500 text-xs font-semibold py-3 rounded-lg"><Trash2 size={13}/> Delete Shop</button>}
      </>}
    </div>
    {modals}
  </div>;

  const activeCount = shop.products.filter((p) => !p.archived_at).length;
  return <div className="pb-24 min-h-screen bg-gray-50">
    <div className="bg-gradient-to-br from-violet-500 to-purple-600 px-5 pt-5 pb-4 rounded-b-3xl text-white">
      <div className="flex items-center justify-between mb-3">
        <button onClick={onBack} className="p-1"><ArrowLeft size={20}/></button>
        <div className="flex items-center gap-2">
          <button onClick={() => onOpenStudio?.(shop)} className="flex items-center gap-1 rounded-lg bg-white/20 px-3 py-2 text-[11px] font-bold"><Camera size={14}/> Studio</button>
          {((shops.length > 1 || planRank > 0) && isOwner || shop.staffRole === "manager") && <button onClick={onOpenOwnerDashboard} className="bg-white/20 text-[11px] font-semibold px-3 py-2 rounded-lg">📈 All Shops</button>}
          {isOwner && <button onClick={onAddAnotherShop} className="bg-white/20 text-[11px] font-semibold px-3 py-2 rounded-lg"><Plus size={12}/> Naya Shop</button>}
          <button onClick={() => setMenuOpen(true)} className="bg-white/20 w-10 h-10 rounded-lg text-xl font-bold" aria-label="Shop menu">⋮</button>
        </div>
      </div>
      <ShopSwitcher shops={shops} activeId={shop.id} onSelect={switchShop} />
      <div className="flex items-center gap-3 mt-3">
        {shop.logo_url ? <img src={shop.logo_url} alt="" className="w-14 h-14 rounded-2xl object-cover border-2 border-white/40"/> : <div className="w-14 h-14 rounded-2xl bg-white/20 flex items-center justify-center"><Store size={24}/></div>}
        <div className="min-w-0"><div className="text-2xl font-extrabold leading-tight truncate">{shop.name}</div><div className="text-white/80 text-xs truncate"><MapPin size={11} className="inline"/> {shop.address || shop.area}</div>
          <div className="flex gap-1.5 mt-1 flex-wrap"><span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full">{shop.category}</span>{shop.businessType && <span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full">{shop.businessType}</span>}<span className="text-[10px] bg-white/20 px-2 py-0.5 rounded-full capitalize">{shop.shopType}</span><span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${shop.isBlocked ? "bg-red-500" : "bg-emerald-400/90"}`}>{shop.isBlocked ? "Blocked" : "Live"}</span>{!isOwner && <span className="text-[10px] bg-amber-400 text-amber-900 px-2 py-0.5 rounded-full font-bold">Staff</span>}</div></div>
      </div>
    </div>

    <div className="px-5 mt-4 space-y-3">
      {can("sell") && <ShopActivityPanel shop={shop} />}
      <div className="bg-white rounded-2xl p-3 border border-gray-100 flex items-center justify-between gap-2">
        <div className="min-w-0"><div className="font-bold text-sm truncate">{shop.name}</div><div className="text-xs text-gray-400 truncate">{shop.area} · {activeCount} products</div></div>
        <div className="flex gap-2 flex-shrink-0">{can("reports") && <button onClick={()=>onOpenReport(shop.id)} className="bg-violet-100 text-violet-700 text-xs font-semibold px-3 py-2.5 rounded-lg min-h-[44px]"><BarChart3 size={13}/> Report</button>}{can("sell") && <button onClick={()=>onOpenSell(shop.id)} className="bg-emerald-600 text-white text-xs font-semibold px-4 py-2.5 rounded-lg min-h-[44px]"><ShoppingCart size={13}/> Sell</button>}</div>
      </div>
      {isOwner && <BidAlertCard shops={[shop]} bids={bids} onGo={() => setPanel("market")} />}
      {can("inventory") && isOn("tool_import") && <PcImportDrafts shop={shop} onOpen={() => setPanel("import")} />}
      {can("inventory") && <PendingDetailsCard shops={[shop]} onOpenAll={() => setPanel("pending")} onEdit={(p) => startEdit(p)} />}
      {isLocalBusiness && can("inventory") && <button type="button" onClick={() => setPanel("localmenu")} className="w-full bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-left flex items-center justify-between gap-3"><span><span className="block text-sm font-extrabold text-emerald-900">🍽️ Manage Menu / Quick Add</span><span className="block text-xs text-emerald-700 mt-1">Items, Half/Full Plate prices aur availability yahin manage karein</span></span><span className="shrink-0 bg-emerald-600 text-white rounded-xl px-3 py-2 text-xs font-bold">Open</span></button>}
      {can("khata") && <KhataSummaryCard shops={[shop]} onOpen={onOpenKhata} />}
      {isOwner && isOn("broadcast") && <BroadcastPanel shops={[shop]} broadcasts={broadcasts.filter((b) => b.shop_id === shop.id || b.shopId === shop.id)} uploadImage={uploadImage} onCreate={onBroadcast} />}
      {isOwner && <DealInterestInbox shops={[shop]} />}
      {isOwner && ["wholesale","both"].includes(shop.shopType) && <WholesaleMarketPanel key={`wholesale-intel-${shop.id}`} shop={shop} onUpdateShopSettings={onUpdateShopSettings} />}
      {can("inventory") && <div id="product-list" className="bg-white rounded-2xl p-4 border border-gray-100">
        <div className="flex items-center justify-between mt-3 mb-1"><span className="text-[11px] text-gray-500">{showArchived ? "Archived products" : "Active products"}</span><button onClick={()=>setShowArchived(v=>!v)} className="text-[11px] font-bold text-violet-600">{showArchived ? "Active products dekhein" : "Deleted / Archived products"}</button></div><div className="divide-y divide-gray-50">{s.products.filter(p=>showArchived ? !!p.archived_at : !p.archived_at).map((p)=><div key={p.id} className="py-3 flex items-center justify-between gap-3"><div className="flex items-center gap-2 min-w-0">{p.imageUrl?<img src={p.imageUrl} className="w-9 h-9 rounded-lg object-cover"/>:<div className="w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center"><Package size={14}/></div>}<div className="min-w-0"><div className="text-sm font-semibold truncate">{p.name}</div><div className={`text-[11px] ${p.stock<=3?'text-red-500':'text-gray-500'}`}>Stock: {stockLabel(p)}</div></div></div><div className="flex items-center gap-2"><span className="font-bold text-sm">{formatINR(Number(p.price))}{unitLabel(p.unit, p)}</span>{!showArchived && <button onClick={()=>onSetProductVisibility?.(s.id,p.id,(p.visibilityMode||"public")==="public"?"search_only":"public")} className="text-[10px] font-bold px-2 py-1 rounded-lg bg-slate-100 text-slate-600">{(p.visibilityMode||"public")==="public"?"Hide from suggestions":"Search only"}</button>}<button onClick={()=>{setEditing({...p,shopId:s.id,category:s.category,categoryData:p.categoryData||{},packSize:p.packSize||getInventoryMeta(p.id).packSize||10,stock:p.unit==='pack'?((Number(p.stock)||0)/Number(p.packSize||getInventoryMeta(p.id).packSize||10)):p.stock});setImagePreview(p.imageUrl||null);setImageFile(null);if(editFileRef.current)editFileRef.current.value="";}} className="text-violet-600 text-xs font-bold px-2 py-1 bg-violet-50 rounded-lg">Edit</button>{showArchived ? <button onClick={()=>onRestoreProduct?.(s.id,p.id)} className="text-emerald-700 text-xs font-bold px-2 py-1 bg-emerald-50 rounded-lg">Restore</button> : <button onClick={()=>{if(confirm(`"${p.name}" ko archive karein? Purani billing aur stock history safe rahegi.`)) onDeleteProduct?.(s.id,p.id,p.name);}} className="text-red-600 text-xs font-bold px-2 py-1 bg-red-50 rounded-lg" title="Archive product"><Trash2 size={13}/></button>}</div></div>)}</div>
      </div>}
    </div>
    {menuOpen && <ShopMenuSheet shop={shop} items={menuItems} onPick={pickMenu} onClose={() => setMenuOpen(false)} />}
    {modals}
  </div>;
}
