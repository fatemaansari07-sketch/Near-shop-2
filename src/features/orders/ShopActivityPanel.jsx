import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";
import ShopOrdersPanel from "./ShopOrdersPanel";

export default function ShopActivityPanel({ shop }) {
  const [rows,setRows]=useState([]);
  const [err,setErr]=useState("");
  const [busy,setBusy]=useState("");
  const load=useCallback(async()=>{
    if(!shop?.id)return;
    const {data,error}=await supabase.from("product_availability_requests")
      .select("id,product_id,customer_id,status,created_at,shop_reply,products(name)")
      .eq("shop_id",shop.id).order("created_at",{ascending:false}).limit(50);
    if(error)setErr(error.message); else {setErr("");setRows(data||[]);}
  },[shop?.id]);
  useEffect(()=>{load();},[load]);
  const reply=async(r,status)=>{
    setBusy(r.id);setErr("");
    const {error}=await supabase.from("product_availability_requests").update({status,shop_reply:status==="available"?"Haan, product available hai.":"Filhaal product available nahi hai.",updated_at:new Date().toISOString()}).eq("id",r.id).eq("shop_id",shop.id).eq("status","requested");
    setBusy(""); if(error)setErr(error.message);else load();
  };
  if(!shop?.id)return null;
  return <div className="space-y-3">
    <ShopOrdersPanel shops={[shop]}/>
    <section className="rounded-2xl border border-gray-100 bg-white p-4">
      <div className="flex items-center justify-between"><h3 className="font-extrabold text-sm">❓ Product Availability Requests</h3><button onClick={load} className="text-xs font-bold text-emerald-700">Refresh</button></div>
      <p className="text-[10px] text-gray-500 mt-1">Sirf {shop.name} ke customers ke sawal yahan dikhenge.</p>
      {err&&<div className="mt-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">{err}</div>}
      {!rows.length&&<p className="py-5 text-center text-xs text-gray-400">Abhi koi availability request nahi.</p>}
      <div className="mt-2 space-y-2">{rows.map(r=><div key={r.id} className="rounded-xl border p-3">
        <div className="text-sm font-bold">{r.products?.name||"Product"}</div>
        <div className="text-[10px] text-gray-500">Customer · {new Date(r.created_at).toLocaleString("en-IN")}</div>
        {r.status==="requested"?<div className="mt-2 flex gap-2"><button disabled={busy===r.id} onClick={()=>reply(r,"available")} className="flex-1 rounded-lg bg-emerald-600 px-2 py-2 text-xs font-bold text-white">Haan, available hai</button><button disabled={busy===r.id} onClick={()=>reply(r,"unavailable")} className="flex-1 rounded-lg bg-red-600 px-2 py-2 text-xs font-bold text-white">Nahi hai</button></div>:<div className={`mt-2 text-xs font-bold ${r.status==="available"?"text-emerald-700":"text-red-600"}`}>{r.shop_reply|| (r.status==="available"?"Available":"Unavailable")}</div>}
      </div>)}</div>
    </section>
  </div>;
}
