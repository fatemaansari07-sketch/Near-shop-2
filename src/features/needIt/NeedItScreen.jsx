import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "../../supabaseClient";
import VoiceInput from "../../components/VoiceInput";
import { ArrowLeft, Camera } from "../../shared/icons";
import { lbTextMatches, sameCity } from "./needItUtils";

const NEED_CATEGORIES = [
  { key: "Pharmacy", label: "Medical / Medicine", icon: "💊", hint: "Prescription / medicine" },
  { key: "Footwear", label: "Footwear", icon: "👟", hint: "Shoes / sandal" },
  { key: "Clothing", label: "Clothing", icon: "👕", hint: "Dress / kapde" },
  { key: "Electronics", label: "Mobile / Electronics", icon: "📱", hint: "Mobile / gadget" },
  { key: "Paint", label: "Paint / Color", icon: "🎨", hint: "Shade / color" },
  { key: "Local Business", label: "Local Business (sabji, momos…)", icon: "🛒", hint: "Sabji / momos / khana / local seva" },
];
const needCategoryLabel = (key) => NEED_CATEGORIES.find((x) => x.key === key)?.label || key;
const needTimeLeft = (expires) => Math.max(0, Math.ceil((new Date(expires).getTime() - Date.now()) / 60000));

export function NeedItScreen({ user, shops = [], requests = [], city = "", onCreateRequest, onRespond, onCloseRequest, onComing, onOpenShop, onBack, onOpenAd }) {
  const [mode, setMode] = useState("customer");
  const [category, setCategory] = useState("Pharmacy");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [customerResponses, setCustomerResponses] = useState([]);
  const [myResp, setMyResp] = useState([]);
  const [seen, setSeen] = useState(() => { try { return JSON.parse(localStorage.getItem("need_seen_customer_v1") || "{}"); } catch { return {}; } });

  const myShops = useMemo(() => shops.filter((s) => s.owner_id === user?.id && !s.isBlocked), [shops, user?.id]);
  const mine = useMemo(() => requests.filter((r) => r.customer_id === user?.id), [requests, user?.id]);
  const myShopIds = myShops.map((s) => s.id).join(",");
  const responsesFor = (request) => customerResponses.filter((x) => x.request_id === request.id).map((x) => ({ ...x, shop: shops.find((s) => s.id === x.shop_id) }));
  const responseFor = (request) => myResp.filter((x) => x.request_id === request.id);
  const ownerReq = useMemo(() => requests.filter((r) => {
    if (!(["open", "coming"].includes(r.status))) return false;
    return myShops.some((shop) => shop.category === r.category && sameCity(shop.city, r.city) && (r.category !== "Local Business" || lbTextMatches(`${r.title} ${r.details || ""}`, shop)));
  }).sort((a, b) => (a.status === "coming" ? -1 : 0) - (b.status === "coming" ? -1 : 0)), [requests, myShops, user?.id, city]);
  const comingCount = ownerReq.filter((r) => r.status === "coming").length;
  const newOwnerCount = ownerReq.filter((r) => !myResp.some((x) => x.request_id === r.id && myShopIds.split(",").includes(x.shop_id))).length;

  useEffect(() => {
    let alive = true;
    if (!myShopIds) { setMyResp([]); return undefined; }
    const load = async () => {
      const { data } = await supabase.from("need_responses").select("id,request_id,shop_id,status").in("shop_id", myShopIds.split(","));
      if (alive) setMyResp(data || []);
    };
    load();
    const timer = setInterval(load, 12000);
    return () => { alive = false; clearInterval(timer); };
  }, [myShopIds, requests.length, requests.map((r) => r.status).join(",")]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const ids = mine.map((r) => r.id);
      if (!ids.length) { setCustomerResponses([]); return; }
      const { data } = await supabase.from("need_responses").select("*").in("request_id", ids).order("created_at", { ascending: false });
      if (!alive) return;
      setCustomerResponses(data || []);
      const fresh = (data || []).filter((x) => !seen[x.id]);
      if (fresh.length) {
        setNotice(`🔔 ${fresh.length} shop ne YES bola — availability aa gayi!`);
        if (navigator.vibrate) navigator.vibrate([250, 100, 250]);
        const next = { ...seen };
        fresh.forEach((x) => { next[x.id] = true; });
        setSeen(next);
        localStorage.setItem("need_seen_customer_v1", JSON.stringify(next));
      }
    };
    load();
    const timer = setInterval(load, 12000);
    return () => { alive = false; clearInterval(timer); };
  }, [mine.map((r) => r.id).join(","), requests.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const upload = async (pickedFile) => {
    if (!pickedFile) return null;
    const ext = (pickedFile.name.split(".").pop() || "jpg").toLowerCase();
    const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const { error } = await supabase.storage.from("need-images").upload(path, pickedFile, { contentType: pickedFile.type || "image/jpeg" });
    if (error) throw error;
    return supabase.storage.from("need-images").getPublicUrl(path).data.publicUrl;
  };
  const create = async () => {
    if (!title.trim() && !file) return alert("Photo ya item ka naam zaroor dijiye.");
    if (category === "Local Business" && !title.trim()) return alert("Local Business me likhiye kya chahiye, jaise sabji ya kirana.");
    if (mine.filter((r) => ["open", "coming"].includes(r.status) && new Date(r.expires_at).getTime() > Date.now()).length >= 3) return alert("Ek baar me sirf 3 active request ho sakti hain. Purani band karo ya expire hone do.");
    setBusy(true);
    try {
      const imageUrl = await upload(file);
      await onCreateRequest({ category, title: title.trim() || "Photo request", details: details.trim(), imageUrl });
      setTitle(""); setDetails(""); setFile(null); setPreview(null);
      setNotice("✅ Request same city ke relevant shops ko bhej di.");
    } catch (error) { alert(`Request nahi bani: ${error.message}`); }
    finally { setBusy(false); }
  };
  const pick = (event) => { const picked = event.target.files?.[0]; if (!picked) return; setFile(picked); setPreview(URL.createObjectURL(picked)); };

  return <div className="min-h-screen bg-gray-50 pb-24">
    <div className="bg-gradient-to-br from-violet-600 to-indigo-600 text-white px-5 pt-6 pb-6 rounded-b-3xl">
      <button onClick={onBack} className="mb-3"><ArrowLeft size={20} /></button>
      <div className="text-2xl font-extrabold">📸 Need It</div>
      <div className="text-white/80 text-xs mt-1">Request same city ke matching shops ko jayegi.</div>
    </div>
    {notice && <div className="mx-5 mt-3 bg-emerald-50 text-emerald-700 rounded-2xl p-3 text-xs font-semibold">{notice}</div>}
    {myShops.length > 0 && <div className="px-5 mt-4 flex gap-2">
      <button onClick={() => { onOpenAd?.(); setMode("owner"); }} className={`flex-1 py-3 rounded-xl text-xs font-bold ${mode === "owner" ? "bg-violet-600 text-white" : "bg-white border"}`}>🏪 Shop Requests{newOwnerCount ? ` 🔴${newOwnerCount}` : ""}</button>
      <button onClick={() => { onOpenAd?.(); setMode("customer"); }} className={`flex-1 py-3 rounded-xl text-xs font-bold ${mode === "customer" ? "bg-violet-600 text-white" : "bg-white border"}`}>🙋 My Requests</button>
    </div>}

    {/* Same request composer remains available in both customer and shopkeeper mode. */}
    <div className="px-5 mt-4 space-y-3">
      <div className="bg-white rounded-2xl p-4 border">
        <div className="font-bold text-sm mb-2">{mode === "owner" ? "Shopkeeper ke liye bhi — aapko kya chahiye?" : "Kis category ki cheez?"}</div>
        <div className="grid grid-cols-2 gap-2">{NEED_CATEGORIES.map((item) => <button key={item.key} onClick={() => setCategory(item.key)} className={`p-3 text-left rounded-xl border ${category === item.key ? "border-violet-500 bg-violet-50" : "bg-gray-50 border-gray-100"}`}><div className="text-xl">{item.icon}</div><b className="text-xs">{item.label}</b><div className="text-[9px] text-gray-400">{item.hint}</div></button>)}</div>
      </div>
      <div className="bg-white rounded-2xl p-4 border">
        <label className="block border-2 border-dashed border-gray-200 rounded-2xl p-3 text-center cursor-pointer">{preview ? <img src={preview} alt="Request preview" className="w-full h-40 object-cover rounded-xl" /> : <><Camera className="mx-auto text-violet-500" /><div className="text-xs font-bold">Photo choose kare</div></>}<input type="file" accept="image/*" capture="environment" onChange={pick} className="hidden" /></label>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={category === "Local Business" ? "Kya chahiye? e.g. sabji wala / kirana" : "Item / model / medicine naam"} className="w-full border rounded-xl px-3 py-3 text-sm mt-3" />
        <VoiceInput onText={(text) => setDetails((old) => old ? `${old} ${text}` : text)} />
        <textarea value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Extra details: size, color, quantity, model..." className="w-full border rounded-xl px-3 py-3 text-sm mt-2 min-h-20" />
        <button disabled={busy} onClick={create} className="w-full bg-violet-600 disabled:opacity-50 text-white font-bold py-3.5 rounded-xl mt-2">{busy ? "Sending…" : "🚀 Send Need It Request"}</button>
        <div className="text-[10px] text-gray-400 text-center mt-2">Sirf <b>{needCategoryLabel(category)}</b> ke same-city matching shops ko.</div>
      </div>
    </div>

    {mode === "customer" && <div className="px-5 mt-4"><b className="text-sm">Meri requests</b>{mine.map((request) => <div key={request.id} className="bg-white rounded-2xl p-4 border mt-2">
      <div className="flex justify-between"><b className="text-sm">{needCategoryLabel(request.category)}</b><span className="text-[10px]">{request.status === "open" ? `${needTimeLeft(request.expires_at)} min left` : request.status}</span></div>
      {request.image_url && <img src={request.image_url} alt="Requested item" className="w-full h-32 object-cover rounded-xl mt-2" />}
      <div className="font-semibold text-sm mt-2">{request.title}</div><div className="text-xs text-gray-500">{request.details}</div>
      {responsesFor(request).length > 0 && <div className="mt-3 space-y-2"><div className="text-xs font-extrabold text-emerald-700">🔔 Available shops</div>{responsesFor(request).map((response) => <div key={response.id} className="border rounded-xl p-3 bg-emerald-50"><div className="flex justify-between"><b className="text-sm">{response.shop?.name || "Shop"}</b><span className="text-[10px] text-emerald-700 font-bold">YES</span></div>{response.product_name && <div className="flex gap-3 mt-2 bg-white rounded-xl p-2 border">{response.product_image && <img src={response.product_image} alt={response.product_name} className="w-16 h-16 rounded-lg object-cover"/>}<div className="min-w-0"><div className="text-[10px] text-emerald-700 font-bold">Aapko yehi chahiye?</div><div className="font-bold text-sm truncate">{response.product_name}</div>{response.product_price!=null&&<div className="font-extrabold text-emerald-600 text-sm">₹{response.product_price}</div>}</div></div>}<div className="text-xs text-gray-500 mt-1">{response.message}</div><div className="flex gap-2 mt-2">{response.shop && <button onClick={() => onOpenShop(response.shop)} className="flex-1 bg-violet-600 text-white rounded-lg py-2 text-[11px] font-bold">Shop dekho</button>}<button onClick={() => onComing(request.id, response.id)} className="flex-1 bg-emerald-600 text-white rounded-lg py-2 text-[11px] font-bold">Lene aa raha hoon</button></div></div>)}</div>}
      {request.status === "open" && <button onClick={() => onCloseRequest(request.id)} className="text-red-500 text-xs font-bold mt-3">✅ Already Bought / Close</button>}
    </div>)}</div>}

    {mode === "owner" && <div className="px-5 mt-4"><div className="font-extrabold text-sm mb-2">🔔 Same city se aayi customer requests</div>{ownerReq.length === 0 ? <div className="bg-white rounded-2xl p-6 text-center text-sm text-gray-500">📭 Abhi aapki shop category ke liye koi request nahi.</div> : ownerReq.map((request) => <OwnerNeedCard key={request.id} request={request} myShops={myShops} responses={responseFor(request)} onRespond={async (requestId, shopId, product) => { const ok = await onRespond(requestId, shopId, product); if (ok !== false) setMyResp((old) => [...old, { request_id: requestId, shop_id: shopId, status: "available" }]); return ok; }} />)}</div>}
  </div>;
}

function OwnerNeedCard({ request, myShops, responses = [], onRespond }) {
  const eligible = myShops.filter((shop) => shop.category === request.category && sameCity(shop.city, request.city) && (request.category !== "Local Business" || lbTextMatches(`${request.title} ${request.details || ""}`, shop)));
  const [shopId, setShopId] = useState(eligible[0]?.id || "");
  const [responding, setResponding] = useState(false);
  const [pid, setPid] = useState("");
  const shopProducts = (myShops.find((x) => x.id === shopId)?.products || []).filter((p) => !p.archived_at && p.visibilityMode !== "hidden");
  const already = responses.some((response) => response.shop_id === shopId);
  const coming = request.status === "coming" && responses.some((response) => response.shop_id === shopId && response.status === "coming");
  return <div className={`bg-white rounded-2xl p-4 border mb-3 ${request.status === "coming" ? "border-emerald-400 ring-2 ring-emerald-200" : ""}`}>
    {request.status === "coming" && <div className="mb-2 rounded-xl bg-emerald-600 text-white text-xs font-bold px-3 py-2">🚶 Customer aa raha hai! Saman ready rakho.</div>}
    <div className="flex justify-between"><span className="text-[10px] bg-violet-50 text-violet-700 px-2 py-1 rounded-full font-bold">{needCategoryLabel(request.category)}</span><span className="text-[10px] text-orange-500 font-bold">{needTimeLeft(request.expires_at)} min</span></div>
    {request.image_url && <img src={request.image_url} alt="Customer requested item" className="w-full h-44 object-cover rounded-xl mt-3" />}
    <div className="font-bold mt-2">{request.title}</div><div className="text-xs text-gray-500 mt-1">{request.details}</div>
    {eligible.length > 1 && <select value={shopId} onChange={(e) => setShopId(e.target.value)} className="w-full border rounded-xl px-3 py-2 text-sm mt-3">{eligible.map((shop) => <option key={shop.id} value={shop.id}>{shop.name} · {shop.area}</option>)}</select>}
    {eligible.length === 1 && <div className="text-[11px] text-gray-400 mt-2">Dukaan: {eligible[0].name}</div>}
    {!already && shopProducts.length > 0 && <select data-testid="need-product" value={pid} onChange={(e) => setPid(e.target.value)} className="w-full border rounded-xl px-3 py-2 text-sm mt-3"><option value="">Product bhejo (optional)</option>{shopProducts.map((p) => <option key={p.id} value={p.id}>{p.name} · ₹{p.price}</option>)}</select>}
    <button disabled={already || responding || !shopId} onClick={async () => { setResponding(true); try { await onRespond(request.id, shopId, shopProducts.find((p) => String(p.id) === pid) || null); } finally { setResponding(false); } }} className={`w-full mt-3 font-bold py-3 rounded-xl transition ${already ? "bg-emerald-100 text-emerald-700 border border-emerald-300" : "bg-emerald-600 text-white"} disabled:opacity-80`}>{coming ? "✓ Customer aa raha hai" : already ? "✓ YES bhej diya — Customer ko bataya" : responding ? "Sending…" : "YES — Mere paas hai"}</button>
  </div>;
}
