import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";

const REASON = { fake_listing: "Nakli / fake listing", wrong_price: "Galat price", spam: "Spam", abusive: "Gandi / galat baat", closed: "Dukaan band hai", other: "Kuch aur" };
const TONE = { open: "bg-amber-100 text-amber-700", resolved: "bg-emerald-100 text-emerald-700", dismissed: "bg-gray-200 text-gray-600" };

// Admin tab: customer reports across all shop categories — review, hide a listing, block a shop, resolve / dismiss.
export default function LocalBusinessAdmin({ adminPassword }) {
  const [rows, setRows] = useState(null);
  const [filter, setFilter] = useState("open");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("admin_lb_reports", { p_password: adminPassword, p_status: filter });
    if (error || !data) { setRows([]); setMsg("Load nahi hua (SQL report migrations chalaye? password sahi?) " + (error?.message || "")); } else { setRows(data); setMsg(""); }
  }, [adminPassword, filter]);
  useEffect(() => { setRows(null); load(); }, [load]);
  const run = async (key, fn, ok) => { setBusy(key); const r = await fn(); setBusy(""); setMsg(r?.error || r?.data !== true ? "Nahi hua: " + (r?.error?.message || "") : ok); await load(); };
  const resolve = (r, status) => {
    const note = window.prompt(status === "resolved" ? "Kya action liya? (optional note)" : "Dismiss karne ka karan? (optional)", "");
    if (note === null) return;
    run(r.id, () => supabase.rpc("admin_lb_resolve_report", { p_password: adminPassword, p_id: r.id, p_status: status, p_note: note || null }), status === "resolved" ? "Resolved ✔" : "Dismissed ✔");
  };
  const hide = (r) => run(r.id + "h", () => supabase.rpc("admin_lb_hide_product", { p_password: adminPassword, p_product: r.product_id, p_hidden: !r.product_hidden }), r.product_hidden ? "Item wapas dikhega ✔" : "Item chhupa diya ✔ (owner wapas nahi laa sakta)");
  const block = (r) => {
    if (!window.confirm(r.shop_blocked ? `${r.shop_name} ko unblock karein?` : `${r.shop_name} ko BLOCK karein? Dukaan aur uska phone/address block list me jayega.`)) return;
    run(r.id + "b", () => supabase.rpc("admin_set_shop_block", { p_password: adminPassword, p_shop_id: r.shop_id, p_blocked: !r.shop_blocked }), r.shop_blocked ? "Unblock ✔" : "Dukaan block ✔");
  };
  return <div className="px-5 mt-4 space-y-3" data-testid="lb-admin">
    <div className="text-sm font-extrabold text-gray-800">Customer Complaints — All Shops</div>
    <div className="text-[10px] text-gray-500">Retail, wholesale aur Local Business sabki reports yahan review hongi.</div>
    <div className="flex gap-2 overflow-x-auto">{["open", "resolved", "dismissed", "all"].map((k) => <button key={k} onClick={() => setFilter(k)} data-testid={`lbf-${k}`} className={`px-3 py-1.5 rounded-full text-[11px] font-bold capitalize whitespace-nowrap ${filter === k ? "bg-violet-600 text-white" : "bg-white text-gray-500 border border-gray-200"}`}>{k}</button>)}</div>
    {msg && <div className="text-xs text-gray-600" data-testid="lb-admin-msg">{msg}</div>}
    {!rows && <div className="text-xs text-gray-400">Loading…</div>}
    {rows && !rows.length && !msg && <div className="text-xs text-gray-400">Koi report nahi.</div>}
    {(rows || []).map((r) => <div key={r.id} className="bg-white rounded-2xl border border-gray-100 p-3 space-y-2" data-testid="lb-report">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="font-bold text-sm truncate">{r.shop_name}{r.shop_blocked ? <span className="ml-1 text-[10px] text-red-600">BLOCKED</span> : null}</div>
        <div className="text-[11px] text-gray-500 truncate">{r.product_name ? `Item: ${r.product_name}${r.product_hidden ? " (chhupa hai)" : ""}` : "Poori dukaan"} · {r.shop_phone || "phone nahi"}</div></div>
        <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full ${TONE[r.status]}`}>{r.status}</span></div>
      <div className="text-xs"><b>{REASON[r.reason] || r.reason}</b>{r.note ? <span className="text-gray-600"> — {r.note}</span> : null}</div>
      <div className="text-[10px] text-gray-400">{r.reporter_name || "Customer"} · {new Date(r.created_at).toLocaleDateString("en-IN")}{r.shop_open_reporters > 1 ? <span className="ml-1 font-bold text-red-500">· {r.shop_open_reporters} alag log ne report kiya</span> : null}</div>
      {r.admin_note && <div className="text-[11px] text-gray-500">Admin note: {r.admin_note}</div>}
      {r.status === "open" && <div className="grid grid-cols-2 gap-1.5">
        {r.product_id && <button disabled={!!busy} onClick={() => hide(r)} className="rounded-lg bg-amber-500 text-white text-[10px] font-bold py-2 disabled:opacity-50">{r.product_hidden ? "Item wapas dikhao" : "Item chhupao"}</button>}
        <button disabled={!!busy} onClick={() => block(r)} className="rounded-lg bg-red-600 text-white text-[10px] font-bold py-2 disabled:opacity-50">{r.shop_blocked ? "Unblock dukaan" : "Dukaan block"}</button>
        <button disabled={!!busy} onClick={() => resolve(r, "resolved")} data-testid="lb-resolve" className="rounded-lg bg-emerald-600 text-white text-[10px] font-bold py-2 disabled:opacity-50">✓ Resolved</button>
        <button disabled={!!busy} onClick={() => resolve(r, "dismissed")} className="rounded-lg bg-gray-100 text-gray-600 text-[10px] font-bold py-2 disabled:opacity-50">Dismiss</button>
      </div>}
    </div>)}
  </div>;
}
