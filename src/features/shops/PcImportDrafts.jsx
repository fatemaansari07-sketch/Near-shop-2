import React, { useMemo, useState } from "react";

// Items imported from a PC/software file stay HIDDEN (draft) until the shopkeeper fills the price and presses "Sab Live karo".
export const isPcDraft = (p) => !p.archived_at && (p.import_source === "pc_import") && (p.visibilityMode || p.visibility_mode) === "hidden";

export default function PcImportDrafts({ shop, onUpdateProduct, onSetProductVisibility, onOpen, full = false }) {
  const drafts = useMemo(() => (shop?.products || []).filter(isPcDraft), [shop]);
  const [vals, setVals] = useState({});
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const noPrice = drafts.filter((p) => !(Number(p.price) > 0));
  const ready = drafts.filter((p) => Number(p.price) > 0);
  if (!drafts.length && !msg) return null;
  const get = (p, k) => (vals[p.id]?.[k] ?? (k === "price" ? (Number(p.price) > 0 ? p.price : "") : (p.stock ?? 0)));
  const set = (p, k, v) => setVals((x) => ({ ...x, [p.id]: { ...x[p.id], [k]: v } }));
  const save = async (p) => {
    const price = Number(get(p, "price")), stock = Number(get(p, "stock"));
    if (!(price > 0)) { setMsg("Price 0 se zyada daalo."); return; }
    setBusy(p.id); setMsg("");
    await onUpdateProduct(shop.id, p.id, { ...p, price, stock: Number.isFinite(stock) ? stock : 0 });
    setBusy(""); setVals((x) => { const n = { ...x }; delete n[p.id]; return n; });
  };
  const goLive = async () => {
    if (!ready.length) return;
    if (!window.confirm(`${ready.length} product live karein? Customers ko dikhne lagenge.`)) return;
    setBusy("live"); setMsg("");
    for (const p of ready) await onSetProductVisibility(shop.id, p.id, "public");
    setBusy(""); setMsg(`${ready.length} product live ho gaye ✔${noPrice.length ? ` · ${noPrice.length} me price baaki hai` : ""}`);
  };
  if (!full) return <button type="button" onClick={onOpen} data-testid="pcd-card" className="w-full bg-amber-50 border border-amber-200 rounded-2xl p-4 text-left">
    <div className="font-extrabold text-sm text-amber-800">📥 PC se aaye {drafts.length} product abhi live nahi hain</div>
    <div className="text-xs text-amber-700 mt-1">{noPrice.length ? `${noPrice.length} ka price/detail bharna baaki · ` : ""}{ready.length} live karne ke liye taiyar. Tap karke poora karo →</div></button>;
  return <div className="bg-white rounded-2xl p-4 border border-gray-100 mt-3" data-testid="pcd-full">
    <div className="font-bold text-sm">📥 PC se aaye products (abhi hidden)</div>
    <div className="text-xs text-gray-500 mt-1"><b className="text-amber-700">{noPrice.length}</b> me price baaki · <b className="text-emerald-700">{ready.length}</b> live ke liye taiyar</div>
    <button disabled={!!busy || !ready.length} onClick={goLive} data-testid="pcd-live" className="w-full mt-3 bg-emerald-600 text-white font-extrabold text-sm py-3 rounded-xl disabled:opacity-40">{busy === "live" ? "Ruko…" : `🚀 Sab Live karo (${ready.length})`}</button>
    {msg && <div className="text-xs font-bold text-emerald-700 mt-2" data-testid="pcd-msg">{msg}</div>}
    <div className="mt-3 space-y-2 max-h-96 overflow-y-auto">{drafts.map((p) => <div key={p.id} className="flex items-center gap-2 border-b border-gray-50 pb-2">
      <div className="flex-1 min-w-0"><div className="text-xs font-bold truncate">{p.name}</div>{!(Number(p.price) > 0) && <div className="text-[10px] text-amber-600">price baaki</div>}</div>
      <input inputMode="decimal" value={get(p, "price")} onChange={(e) => set(p, "price", e.target.value)} placeholder="₹ price" className="w-20 border rounded-lg px-2 py-1.5 text-xs" aria-label="price" />
      <input inputMode="numeric" value={get(p, "stock")} onChange={(e) => set(p, "stock", e.target.value)} placeholder="stock" className="w-14 border rounded-lg px-2 py-1.5 text-xs" aria-label="stock" />
      <button disabled={!!busy} onClick={() => save(p)} className="bg-violet-600 text-white text-[10px] font-bold px-2.5 py-2 rounded-lg disabled:opacity-50">Save</button></div>)}</div>
  </div>;
}
