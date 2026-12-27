import React, { useEffect, useMemo, useState } from "react";
import { inferLbUnit } from "./lbVariants";
import { supabase } from "../../supabaseClient";
import { formatINR, genId } from "../../data/mockData";
import { LbKhataCard, LbMyKhata } from "./LocalBusinessKhata";
import { usePlatformFeatures } from "../../lib/platform";
import { LbFeedComposer, LbFollowBar, LbReportButton, LbShareButton } from "./LocalBusinessFeed";

const makeVariant = (label = "Regular", price = "") => ({ id: genId("v"), label, price: String(price), available: true });
const getMenu = (p) => p?.categoryData?.localBusiness || p?.category_data?.localBusiness || {};
// "Today's Special" lasts for the day it was switched on (India date); older flags without a date keep working.
const todayStr = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const isSpecial = (p) => { const m = getMenu(p); return !!m.special && (!m.specialOn || m.specialOn === todayStr()); };
const digits = (v) => String(v || "").replace(/\D/g, "");
const callNo = (shop) => { const d = digits(shop?.phone || shop?.whatsapp); return d.length >= 10 ? d : ""; };
const waNo = (shop) => { const d = digits(shop?.whatsapp || shop?.phone); return d.length === 10 ? `91${d}` : d.length >= 11 ? d : ""; };
const productLink = (shop, p) => `${window.location.origin}/?shop=${encodeURIComponent(shop.id)}&product=${encodeURIComponent(p.id)}`;
const waLink = (shop, p, v) => {
  const price = v && !shop.hideProductPrices ? ` — ${v.label}, ${formatINR(Number(v.price) || 0)}` : v ? ` — ${v.label}` : "";
  const msg = `Namaste ${shop.name || ""}! NearShop par aapka "${p.name}"${price} dekha. Kya ye abhi available hai?\n${productLink(shop, p)}`;
  return `https://wa.me/${waNo(shop)}?text=${encodeURIComponent(msg)}`;
};
const variantsOf = (p) => {
  const rows = getMenu(p).variants;
  return Array.isArray(rows) && rows.length ? rows : [{ id: "default", label: p.unit === "weight" ? "Per kg" : "Regular", price: String(p.price ?? ""), available: Number(p.stock) > 0 }];
};

export function LocalBusinessManager({ shop, onAddProduct, onUpdateProduct, showLocalExtras = true }) {
  const { isOn } = usePlatformFeatures();
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [variants, setVariants] = useState([makeVariant()]);
  const [photo, setPhoto] = useState(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [requests, setRequests] = useState([]);
  const [requestBusy, setRequestBusy] = useState("");
  const [menuSearch, setMenuSearch] = useState("");

  const [override, setOverride] = useState({});
  const [selectMode, setSelectMode] = useState(false);
  const [sel, setSel] = useState(() => new Set());
  const products = useMemo(() => (shop.products || []).filter(p => !p.archived_at).map(p => override[p.id] ? { ...p, ...override[p.id] } : p), [shop.products, override]);
  const clearOverride = (id) => setOverride(o => { if (!o[id]) return o; const n = { ...o }; delete n[id]; return n; });
  const visibleProducts = useMemo(() => products.filter(p => `${p.name || ""} ${getMenu(p).category || ""}`.toLowerCase().includes(menuSearch.trim().toLowerCase())), [products, menuSearch]);

  const refreshRequests = async () => {
    const { data, error } = await supabase.from("local_business_interest_requests")
      .select("id,product_id,variant_key,status,created_at")
      .eq("shop_id", shop.id).neq("status", "cancelled").order("created_at", { ascending: false }).limit(200);
    if (!error) setRequests(data || []);
  };
  useEffect(() => { refreshRequests(); }, [shop.id]);

  const reset = () => {
    setName(""); setCategory(""); setVariants([makeVariant()]);
    setPhoto(null); setPhotoPreview(""); setEditingId(null);
  };
  const startEdit = (p) => {
    const meta = getMenu(p);
    setName(p.name || ""); setCategory(meta.category || "");
    setVariants(variantsOf(p).map(v => ({ ...v, price: String(v.price ?? "") })));
    setPhoto(null); setPhotoPreview(p.imageUrl || ""); setEditingId(p.id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const updateVariant = (id, changes) => setVariants(old => old.map(v => v.id === id ? { ...v, ...changes } : v));
  const addVariant = () => setVariants(old => [...old, makeVariant(`Option ${old.length + 1}`)]);

  const save = async () => {
    if (!name.trim()) return alert("Item ka naam likhiye.");
    if (!variants.length || variants.some(v => !v.label.trim() || v.price === "" || !Number.isFinite(Number(v.price)) || Number(v.price) < 0))
      return alert("Har option ka naam aur sahi price bhariye.");
    setBusy(true);
    try {
      let imageUrl = photoPreview || null;
      if (photo) {
        const path = `${shop.id}/${genId("local")}-${photo.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
        const { error: uploadError } = await supabase.storage.from("product-images").upload(path, photo, { upsert: false });
        if (uploadError) throw uploadError;
        imageUrl = supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl;
      }
      const cleaned = variants.map(v => ({ id: v.id || genId("v"), label: v.label.trim(), price: Number(v.price), available: !!v.available }));
      const firstPrice = cleaned[0]?.price ?? 0;
      const categoryData = {
        ...(editingId ? (products.find(p => p.id === editingId)?.categoryData || {}) : {}),
        localBusiness: { category: category.trim(), variants: cleaned, featured: !!(products.find(p => p.id === editingId) && getMenu(products.find(p => p.id === editingId)).featured), special: !!(products.find(p => p.id === editingId) && getMenu(products.find(p => p.id === editingId)).special), specialOn: (products.find(p => p.id === editingId) && getMenu(products.find(p => p.id === editingId)).specialOn) || undefined }
      };
      if (editingId) {
        clearOverride(editingId);
        const existing = products.find(p => p.id === editingId);
        const result = await onUpdateProduct(shop.id, editingId, {
          name: name.trim(), price: firstPrice, unit: inferLbUnit(cleaned, existing?.unit || "piece"),
          stock: cleaned.some(v => v.available) ? Math.max(1, Number(existing?.stock) || 0) : (Number(existing?.stock) || 0),
          imageUrl, categoryData,
          expiryDate: existing?.expiryDate || null, barcode: existing?.barcode || null
        });
        if (!result) throw new Error("Item update nahi hua.");
      } else {
        const result = await onAddProduct(shop.id, name.trim(), firstPrice, inferLbUnit(cleaned, "piece"), cleaned.some(v => v.available) ? 1 : 0, imageUrl, null, null, null, categoryData, "manual");
        if (!result) throw new Error("Item add nahi hua.");
      }
      reset();
    } catch (e) {
      alert("Save nahi hua: " + (e?.message || "Dobara try karein."));
    } finally { setBusy(false); }
  };

  const saveProductMeta = async (p, meta) => {
    clearOverride(p.id);
    const categoryData = { ...(p.categoryData || {}), localBusiness: meta };
    const rows = Array.isArray(meta.variants) ? meta.variants : variantsOf(p);
    const ok = await onUpdateProduct(shop.id, p.id, {
      name: p.name, price: Number(rows[0]?.price ?? p.price), unit: inferLbUnit(rows, p.unit || "piece"),
      stock: rows.some(v => v.available) ? Math.max(1, Number(p.stock) || 0) : (Number(p.stock) || 0),
      imageUrl: p.imageUrl || null, categoryData,
      expiryDate: p.expiryDate || null, barcode: p.barcode || null
    });
    if (!ok) return false;
    const newlyAvailable = rows.filter(v => v.available && !variantsOf(p).some(old => old.id === v.id && old.available));
    for (const v of newlyAvailable) {
      await supabase.from("local_business_interest_requests")
        .update({ status: "available", updated_at: new Date().toISOString() })
        .eq("shop_id", shop.id).eq("product_id", p.id).eq("variant_key", String(v.id)).eq("status", "requested");
    }
    await refreshRequests();
    return true;
  };
  const toggleSel = (id) => setSel(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const bulk = async (patch, label) => {
    const ids = [...sel]; if (!ids.length) return alert("Pehle items chuno.");
    if (!window.confirm(`${ids.length} items: ${label}?`)) return;
    setBusy(true);
    const { data, error } = await supabase.rpc("lb_bulk_update", { p_shop: shop.id, p_products: ids, p_available: patch.available ?? null, p_special: patch.special ?? null, p_special_on: patch.special ? todayStr() : null });
    setBusy(false);
    if (error) return alert("Bulk update nahi hua: " + error.message);
    setOverride(o => { const n = { ...o }; products.filter(p => sel.has(p.id)).forEach(p => {
      const meta = { ...getMenu(p) };
      if (patch.available != null && Array.isArray(meta.variants) && meta.variants.length) meta.variants = meta.variants.map(v => ({ ...v, available: patch.available }));
      if (patch.special != null) { meta.special = patch.special; if (patch.special) meta.specialOn = todayStr(); else delete meta.specialOn; }
      n[p.id] = { categoryData: { ...(p.categoryData || {}), localBusiness: meta }, ...(patch.available != null ? { stock: patch.available ? Math.max(1, Number(p.stock) || 0) : (Number(p.stock) || 0) } : {}) };
    }); return n; });
    setSel(new Set()); setSelectMode(false); await refreshRequests();
    alert(`${data ?? ids.length} items update ho gaye ✓`);
  };
  const openGroups = useMemo(() => { const m = new Map(); requests.filter(r => r.status === "requested").forEach(r => { const k = `${r.product_id}:${r.variant_key}`; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }); return [...m.values()]; }, [requests]);
  const respondGroup = async (rows, status) => {
    const first = rows[0]; setRequestBusy(first.id);
    if (status === "available") { await respond(first, "available"); }
    else { const { error } = await supabase.from("local_business_interest_requests").update({ status }).in("id", rows.map(r => r.id)).eq("status", "requested"); if (error) alert("Response save nahi hua: " + error.message); else await refreshRequests(); }
    setRequestBusy("");
  };
  const respond = async (r, status) => {
    setRequestBusy(r.id);
    if (status === "available") {
      const product = products.find(p => p.id === r.product_id);
      if (product) {
        const meta = getMenu(product);
        const nextRows = variantsOf(product).map(v => String(v.id) === String(r.variant_key) ? { ...v, available: true } : v);
        const saved = await saveProductMeta(product, { ...meta, variants: nextRows });
        if (!saved) { setRequestBusy(""); return; }
      }
    }
    const { error } = await supabase.from("local_business_interest_requests")
      .update({ status, updated_at: new Date().toISOString() }).eq("id", r.id);
    if (error) alert("Response save nahi hua: " + error.message);
    else await refreshRequests();
    setRequestBusy("");
  };

  return <div className="space-y-4">
    <div className="bg-white border border-emerald-100 rounded-2xl p-4 shadow-sm">
      <div className="font-extrabold text-gray-900">{editingId ? "Item Edit Karo" : (showLocalExtras ? "⚡ Quick Add Menu Item" : "⚡ Quick Add Product / Variant")}</div>
      <div className="text-xs text-gray-500 mt-1">Bas naam, optional photo aur price options. Full inventory bharna zaroori nahi.</div>
      <input value={name} onChange={e => setName(e.target.value)} placeholder="Jaise: Momos, Chai, Aloo, Rose" className="w-full border rounded-xl px-3 py-3 mt-3 text-sm"/>
      <input value={category} onChange={e => setCategory(e.target.value)} placeholder="Category optional — Chinese, Drinks..." className="w-full border rounded-xl px-3 py-3 mt-2 text-sm"/>
      <label className="block mt-3 text-xs font-semibold text-gray-600">Photo optional
        <input type="file" accept="image/*" onChange={e => { const f=e.target.files?.[0]; if(f){setPhoto(f);setPhotoPreview(URL.createObjectURL(f));} }} className="block w-full mt-1 text-xs"/>
      </label>
      {photoPreview && <img src={photoPreview} alt="" className="mt-2 w-20 h-20 object-cover rounded-xl"/>}
      <div className="flex justify-between items-center mt-4"><div className="text-sm font-bold">Price options</div><button onClick={addVariant} className="text-xs font-bold text-violet-700">+ Add option</button></div>
      <div className="space-y-2 mt-2">
        {variants.map(v => <div key={v.id} className="grid grid-cols-[1fr_90px_32px] gap-2 items-center">
          <input value={v.label} onChange={e=>updateVariant(v.id,{label:e.target.value})} placeholder="Half plate / Full plate / Piece" className="min-w-0 border rounded-lg px-2 py-2 text-xs"/>
          <input type="number" min="0" value={v.price} onChange={e=>updateVariant(v.id,{price:e.target.value})} placeholder="₹ Price" className="w-full border rounded-lg px-2 py-2 text-xs"/>
          <button onClick={()=>setVariants(old=>old.length>1?old.filter(x=>x.id!==v.id):old)} className="text-rose-500 text-lg" aria-label="Remove option">×</button>
        </div>)}
      </div>
      <div className="flex gap-2 mt-4">
        <button disabled={busy} onClick={save} className="flex-1 bg-emerald-600 disabled:opacity-50 text-white rounded-xl py-3 text-sm font-bold">{busy ? "Saving..." : editingId ? "Update Item" : "Add to Menu"}</button>
        {editingId && <button onClick={reset} className="px-4 bg-gray-100 rounded-xl text-sm font-semibold">Cancel</button>}
      </div>
    </div>

    <div className="bg-white border rounded-2xl p-4">
      <div className="flex items-center justify-between gap-2"><div className="font-extrabold">Manage Menu <span className="text-xs text-gray-400">({products.length})</span></div>{isOn("lb_bulk") && <button disabled={busy || !products.length} onClick={()=>{ setSelectMode(m=>!m); setSel(new Set()); }} data-testid="bulk-toggle" className={`text-[10px] font-bold rounded-lg px-3 py-2 ${selectMode?"bg-violet-600 text-white":"bg-violet-50 text-violet-700"}`}>{selectMode?"Done":"☑ Bulk select"}</button>}</div>
      <div className="text-xs text-gray-500 mt-1">Availability har price option ke liye alag control karein, ya "Bulk select" se kai items ek saath update karein.</div>
      {selectMode && isOn("lb_bulk") && <div className="sticky top-0 z-10 mt-2 rounded-xl bg-violet-50 border border-violet-100 p-2 space-y-2" data-testid="bulk-bar">
        <div className="flex items-center gap-2 text-[11px] font-bold text-violet-800"><span className="flex-1">{sel.size} chune gaye</span><button onClick={()=>setSel(new Set(products.map(p=>p.id)))} className="underline">Sab ({products.length})</button><button onClick={()=>setSel(new Set())} className="underline">Hatao</button></div>
        <div className="grid grid-cols-2 gap-1.5"><button disabled={busy||!sel.size} onClick={()=>bulk({available:true},"saare options Available")} data-testid="bulk-on" className="rounded-lg bg-emerald-600 text-white text-[10px] font-bold py-2 disabled:opacity-50">✅ Available</button><button disabled={busy||!sel.size} onClick={()=>bulk({available:false},"saare options Unavailable")} data-testid="bulk-off" className="rounded-lg bg-gray-700 text-white text-[10px] font-bold py-2 disabled:opacity-50">⛔ Unavailable</button><button disabled={busy||!sel.size} onClick={()=>bulk({special:true},"Today's Special lagao")} data-testid="bulk-special" className="rounded-lg bg-amber-500 text-white text-[10px] font-bold py-2 disabled:opacity-50">★ Today's Special</button><button disabled={busy||!sel.size} onClick={()=>bulk({special:false},"Special hatao")} className="rounded-lg bg-gray-200 text-gray-700 text-[10px] font-bold py-2 disabled:opacity-50">☆ Special hatao</button></div></div>}
      {products.map(p => {
        const meta = getMenu(p);
        const rows = variantsOf(p);
        return <div key={p.id} className="border-t mt-3 pt-3">
          <div className="flex gap-2 items-center">
            {selectMode && <input type="checkbox" checked={sel.has(p.id)} onChange={()=>toggleSel(p.id)} data-testid={`sel-${p.id}`} className="w-5 h-5 accent-violet-600"/>}
            {p.imageUrl ? <img src={p.imageUrl} alt="" className="w-12 h-12 rounded-xl object-cover"/> : <div className="w-12 h-12 rounded-xl bg-gray-100 flex items-center justify-center">🍽️</div>}
            <div className="flex-1 min-w-0"><div className="font-bold text-sm truncate">{p.name}</div><div className="text-[10px] text-gray-400">{meta.category || "No category"}</div></div>
            <button onClick={()=>startEdit(p)} className="text-xs font-bold text-violet-700 px-2 py-2">Edit</button>
          </div>
          {rows.map(v => <div key={v.id} className="flex items-center gap-2 py-2 border-t border-dashed mt-2">
            <div className="flex-1 text-xs"><div className="font-semibold">{v.label}</div><div className="text-gray-500">{formatINR(Number(v.price)||0)}</div></div>
            <button onClick={()=>saveProductMeta(p,{...meta,variants:rows.map(x=>x.id===v.id?{...x,available:!x.available}:x)})} className={`px-3 py-1.5 rounded-full text-[10px] font-bold ${v.available?"bg-emerald-100 text-emerald-700":"bg-gray-100 text-gray-500"}`}>{v.available?"Available":"Unavailable"}</button>
          </div>)}
          <div className="flex justify-end gap-2 mt-1"><button onClick={()=>saveProductMeta(p,{...meta,featured:!meta.featured})} className={`text-[10px] font-bold px-3 py-1.5 rounded-lg ${meta.featured?"bg-violet-100 text-violet-700":"bg-gray-100 text-gray-500"}`}>{meta.featured?"✓ Featured":"☆ Feature karo"}</button>{isOn("lb_special") && <button onClick={()=>{ const on = !isSpecial(p); const m = { ...meta, special: on }; if (on) m.specialOn = todayStr(); else delete m.specialOn; saveProductMeta(p, m); }} className={`text-[10px] font-bold px-3 py-1.5 rounded-lg ${isSpecial(p)?"bg-amber-100 text-amber-700":"bg-gray-100 text-gray-500"}`}>{isSpecial(p)?"★ Aaj ka Special ON":"☆ Aaj ka Special lagao"}</button>}</div>
        </div>;
      })}
      {products.length===0 && <div className="text-xs text-gray-400 py-5 text-center">Abhi menu khaali hai. Pehla item add karein.</div>}{products.length>0 && visibleProducts.length===0 && <div className="text-xs text-gray-400 py-5 text-center">Is naam se koi item nahi mila.</div>}
    </div>

    <div className={`bg-white border rounded-2xl p-4 ${isOn("lb_notify") ? "" : "hidden"}`}>
      <div className="font-extrabold">Customer Notify Me Requests</div>
      <div className="text-xs text-gray-500 mt-1">Customer unavailable option par request bhej sakta hai. Yahan se response dein.</div>
      {openGroups.map(rows => {
        const r0 = rows[0]; const product = products.find(p => p.id === r0.product_id); const variant = product ? variantsOf(product).find(v => String(v.id) === String(r0.variant_key)) : null;
        return <div key={`${r0.product_id}:${r0.variant_key}`} className="border-t mt-3 pt-3 flex gap-2 items-center" data-testid="open-request-group">
          <div className="flex-1 min-w-0"><div className="text-xs font-bold">{product?.name || "Menu item"} · {variant?.label || "Option"}</div><div className="text-[10px] text-amber-700 font-semibold">🔔 {rows.length} customer {rows.length > 1 ? "intezaar kar rahe hain" : "intezaar kar raha hai"}</div></div>
          <button disabled={requestBusy === r0.id} onClick={() => respondGroup(rows, "available")} className="text-[10px] bg-emerald-600 text-white rounded-lg px-2 py-2">Available — sabko batao</button>
          <button disabled={requestBusy === r0.id} onClick={() => respondGroup(rows, "unavailable")} className="text-[10px] bg-gray-100 text-gray-600 rounded-lg px-2 py-2">Nahi</button>
        </div>;
      })}
      {requests.filter(r => r.status !== "requested").slice(0, 8).map(r => {
        const product = products.find(p => p.id === r.product_id); const variant = product ? variantsOf(product).find(v => String(v.id) === String(r.variant_key)) : null;
        return <div key={r.id} className="border-t mt-2 pt-2 text-[10px] text-gray-500">{product?.name || "Menu item"} · {variant?.label || "Option"} — {r.status === "available" ? "✅ Customer ko bata diya gaya" : "❌ Mana kiya"}</div>;
      })}
      {requests.length===0 && <div className="text-xs text-gray-400 py-4">Abhi koi request nahi aayi.</div>}
    </div>
    {showLocalExtras && <><LbFeedComposer shop={shop} products={products} /><LbKhataCard shop={shop} products={products} /></>}
  </div>;
}

export function LocalBusinessCatalog({ shop, products, user, view = "list" }) {
  const { isOn } = usePlatformFeatures();
  const [statuses, setStatuses] = useState({});
  const [reqIds, setReqIds] = useState({});
  const [busy, setBusy] = useState("");
  const [category, setCategory] = useState("All");
  const categories = useMemo(() => ["All", ...new Set(products.map(p => getMenu(p).category).filter(Boolean))], [products]);
  useEffect(() => {
    if (!user?.id) { setStatuses({}); return; }
    supabase.from("local_business_interest_requests").select("id,product_id,variant_key,status")
      .eq("shop_id", shop.id).eq("customer_id", user.id)
      .neq("status","cancelled").order("created_at",{ascending:true})
      .then(({data,error}) => { if(!error) { const map={}, ids={}; (data||[]).forEach(r=>{map[`${r.product_id}:${r.variant_key}`]=r.status; ids[`${r.product_id}:${r.variant_key}`]=r.id;}); setStatuses(map); setReqIds(ids); } });
  }, [shop.id,user?.id]);
  const visible = products.filter(p => category === "All" || getMenu(p).category === category);
  const notify = async (p,v) => {
    if (!user?.id) return alert("Notify Me ke liye login zaroori hai.");
    const key=`${p.id}:${v.id}`;
    setBusy(key);
    const { data,error } = await supabase.from("local_business_interest_requests").insert({
      shop_id: shop.id, product_id: p.id, customer_id: user.id,
      variant_key: String(v.id), status: "requested"
    }).select("id,status").single();
    if (error && error.code === "23505") setStatuses(old=>({...old,[key]:"requested"})); // already requested — no duplicate made
    else if (error) alert(error.message || "Request send nahi hui.");
    else { setStatuses(old=>({...old,[key]:"requested"})); setReqIds(old=>({...old,[key]:data.id})); }
    setBusy("");
  };
  const cancelReq = async (p,v) => {
    const key=`${p.id}:${v.id}`, id=reqIds[key]; if (!id) return; setBusy(key);
    const { error } = await supabase.from("local_business_interest_requests").update({ status: "cancelled" }).eq("id", id).eq("customer_id", user.id).eq("status","requested");
    if (error) alert(error.message || "Cancel nahi hua."); else setStatuses(old=>{ const n={...old}; delete n[key]; return n; });
    setBusy("");
  };
  return <div className="space-y-3">
    <LbFollowBar shop={shop} user={user} />
    <LbMyKhata shop={shop} user={user} />
    {categories.length>1 && <div className="flex gap-2 overflow-x-auto pb-1">{categories.map(c=><button key={c} onClick={()=>setCategory(c)} className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold ${category===c?"bg-violet-600 text-white":"bg-white border text-gray-600"}`}>{c}</button>)}</div>}
    {isOn("lb_special") && visible.filter(isSpecial).length>0 && <div className="rounded-2xl bg-gradient-to-br from-amber-50 to-orange-50 border border-amber-200 p-3" data-testid="specials"><div className="font-extrabold text-sm text-amber-800">⭐ Aaj ka Special</div>
      <div className="flex gap-3 overflow-x-auto mt-2 pb-1">{visible.filter(isSpecial).map(p=>{ const vs=variantsOf(p); const from=Math.min(...vs.map(v=>Number(v.price)||0)); const firstAvail=vs.find(v=>v.available)||vs[0];
        return <div key={p.id} className="shrink-0 w-40 rounded-2xl bg-white border border-amber-100 overflow-hidden shadow-sm">
          <div className="h-24 bg-amber-100">{p.imageUrl ? <img src={p.imageUrl} alt="" className="w-full h-full object-cover"/> : <div className="w-full h-full flex items-center justify-center text-3xl">🍽️</div>}</div>
          <div className="p-2"><div className="font-extrabold text-xs line-clamp-1">{p.name}</div><div className="text-[11px] font-bold text-violet-700">{shop.hideProductPrices ? "Contact for price" : `${formatINR(from)}${vs.length>1?" se":""}`}</div>
            {!vs.some(v=>v.available) && <div className="text-[9px] font-bold text-rose-600">Abhi unavailable</div>}
            {isOn("lb_contact") && waNo(shop) && <a href={waLink(shop,p,firstAvail)} target="_blank" rel="noopener noreferrer" className="mt-1 block text-center rounded-lg bg-emerald-600 text-white text-[10px] font-bold py-1.5">💬 WhatsApp</a>}</div></div>; })}</div></div>}
    {visible.filter(p=>getMenu(p).featured).length>0 && <div className="rounded-2xl bg-violet-50 border border-violet-100 p-3" data-testid="featured-products"><div className="font-extrabold text-sm text-violet-800">✦ Featured Products</div><div className="flex gap-3 overflow-x-auto mt-2 pb-1">{visible.filter(p=>getMenu(p).featured).slice(0,8).map(p=><div key={`featured-${p.id}`} className="shrink-0 w-36 rounded-xl bg-white border border-violet-100 p-2"><div className="h-20 rounded-lg bg-violet-50 overflow-hidden">{p.imageUrl?<img src={p.imageUrl} alt="" className="w-full h-full object-cover"/>:<div className="w-full h-full flex items-center justify-center">✦</div>}</div><div className="font-bold text-xs mt-1 line-clamp-1">{p.name}</div><div className="text-[10px] font-bold text-violet-700">{shop.hideProductPrices?"Contact for price":formatINR(Number(p.price)||0)}</div></div>)}</div></div>}
    <div className={view==="grid" ? "grid grid-cols-2 sm:grid-cols-3 gap-2" : "space-y-3"}>
    {visible.map(p => <div key={p.id} className={`bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm ${view==="grid"?"min-w-0":""}`}>
      {view==="grid" ? <div className="aspect-square bg-emerald-50">{p.imageUrl ? <img src={p.imageUrl} alt="" className="w-full h-full object-cover"/> : <div className="w-full h-full flex items-center justify-center text-4xl">🍽️</div>}</div> : <div className="flex gap-3 p-3 items-center">
        {p.imageUrl ? <img src={p.imageUrl} alt="" className="w-16 h-16 rounded-xl object-cover"/> : <div className="w-16 h-16 rounded-xl bg-emerald-50 flex items-center justify-center text-2xl">🍽️</div>}
        <div className="flex-1 min-w-0"><div className="font-extrabold text-sm">{p.name}</div>{getMenu(p).category && <div className="text-[10px] text-gray-400">{getMenu(p).category}</div>}{isSpecial(p) && <div className="text-[10px] font-bold text-amber-600">★ Aaj ka Special</div>}</div>
      </div>}
      {view==="grid" && <div className="px-2 pt-2"><div className="font-extrabold text-xs line-clamp-2">{p.name}</div>{getMenu(p).category && <div className="text-[9px] text-gray-400">{getMenu(p).category}</div>}{isSpecial(p) && <div className="text-[9px] font-bold text-amber-600">★ Aaj ka Special</div>}</div>}
      <div className={`px-3 pb-3 space-y-2 ${view==="grid"?"pt-2":""}`}>
        {variantsOf(p).map(v => {
          const key=`${p.id}:${v.id}`, status=statuses[key];
          return <div key={v.id} className={`flex items-center gap-2 border rounded-xl p-2 ${view==="grid"?"flex-wrap":""}`}>
            <div className="flex-1 min-w-0"><div className="text-xs font-bold">{v.label}</div><div className="text-sm font-extrabold text-violet-700">{shop.hideProductPrices ? "Contact for price" : formatINR(Number(v.price)||0)}</div></div>
            {v.available ? <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 rounded-full px-2 py-1">Available</span> : <div className="text-right"><span className="text-[10px] font-bold text-rose-600">Unavailable</span>{!isOn("lb_notify") ? null : status==="requested" ? <div className="mt-1"><div className="text-[10px] font-bold text-emerald-700">✓ Request bhej di — available hote hi batayenge</div><button disabled={busy===key} onClick={()=>cancelReq(p,v)} data-testid="cancel-request" className="text-[10px] font-bold text-rose-600 underline">Cancel karo</button></div> : <button disabled={busy===key || status==="unavailable"} onClick={()=>notify(p,v)} data-testid="notify-me" className="block mt-1 text-[10px] font-bold text-violet-700 disabled:text-gray-400">{status==="unavailable"?"Dukaan ne abhi mana kiya":status==="available"?"🔔 Notify Me (dobara)":"🔔 Notify Me"}</button>}</div>}
            {status==="available" && <span className="text-[9px] text-emerald-700">Restocked</span>}
          </div>;
        })}
        <div className="flex gap-2 pt-1" data-testid="contact-row">
          {isOn("lb_contact") && callNo(shop) && <a href={`tel:+${callNo(shop).length===10?"91"+callNo(shop):callNo(shop)}`} data-testid="call-btn" className="flex-1 text-center rounded-xl border border-violet-200 text-violet-700 text-[11px] font-bold py-2">📞 Call</a>}
          {isOn("lb_contact") && waNo(shop) && <a href={waLink(shop,p,variantsOf(p).find(v=>v.available)||variantsOf(p)[0])} target="_blank" rel="noopener noreferrer" data-testid="wa-btn" className="flex-1 text-center rounded-xl bg-emerald-600 text-white text-[11px] font-bold py-2">💬 WhatsApp</a>}
          <LbShareButton shop={shop} product={p} className="flex-1 text-center rounded-xl border border-gray-200 text-gray-600 text-[11px] font-bold py-2" />
        </div>
        <div className="text-right"><LbReportButton shop={shop} product={p} user={user} /></div>
      </div>
    </div>)}
    </div>
    {visible.length===0 && <div className="text-center text-sm text-gray-400 py-8">Koi item nahi mila.</div>}
  </div>;
}
