import React, { useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";
import { formatINR } from "../../data/mockData";

export default function ShopActivitySummary({ shops=[] }) {
  const [rows,setRows]=useState([]);
  const [error,setError]=useState("");
  const ids=shops.map(s=>s.id).filter(Boolean).sort().join(",");
  useEffect(()=>{
    let live=true;
    const load=async()=>{
      if(!ids){setRows([]);return;}
      const {data,error}=await supabase.rpc("shop_activity_summary",{p_shop_ids:ids.split(",")});
      if(!live)return;
      if(error)setError(error.message);else{setError("");setRows(data||[]);}
    };
    load(); return()=>{live=false;};
  },[ids]);
  if(!shops.length)return null;
  const totals=rows.reduce((a,r)=>({orders:a.orders+Number(r.total_orders||0),deliveries:a.deliveries+Number(r.delivery_orders||0),fees:a.fees+Number(r.delivery_revenue||0),pending:a.pending+Number(r.pending_availability||0),answered:a.answered+Number(r.answered_availability||0)}),{orders:0,deliveries:0,fees:0,pending:0,answered:0});
  return <section className="rounded-2xl border border-gray-100 bg-white p-4">
    <div className="font-extrabold text-sm">📊 All Shops — Combined Activity</div>
    <div className="mt-3 grid grid-cols-2 gap-2">
      {[["Total orders",totals.orders],["Home deliveries",totals.deliveries],["Delivery charges",formatINR(totals.fees)],["Pending availability",totals.pending],["Answered requests",totals.answered]].map(([label,value])=><div key={label} className="rounded-xl bg-gray-50 p-3"><div className="text-[10px] text-gray-500">{label}</div><div className="text-lg font-extrabold">{value}</div></div>)}
    </div>
    {error&&<div className="mt-2 text-xs text-red-600">Summary load nahi hua: {error}</div>}
    <div className="mt-3 space-y-2">{rows.map(r=><div key={r.shop_id} className="rounded-xl border p-3"><div className="font-bold text-sm">{r.shop_name}</div><div className="mt-1 text-xs text-gray-600">{r.total_orders} orders · {r.delivery_orders} deliveries · {formatINR(r.delivery_revenue||0)} delivery charges</div><div className="text-xs text-gray-600">{r.pending_availability} pending · {r.answered_availability} answered availability requests</div></div>)}</div>
    <p className="mt-2 text-[10px] text-gray-400">Har shop ka data alag count hota hai; upar combined total hai.</p>
  </section>;
}
