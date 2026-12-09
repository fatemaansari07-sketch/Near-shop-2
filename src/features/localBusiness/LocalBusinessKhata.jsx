import React, { useEffect, useMemo, useState } from "react";
import { formatINR } from "../../data/mockData";
import { usePlatformFeatures } from "../../lib/platform";
import { balanceOf, countsInBalance, createEntry, loadCustomerKhata, loadShopKhata, needsMyAction, reminderMessage, setStatus, signedAmount, waLink } from "../khata/khataApi";

// Simple Khata for Local Business — uses the app's existing Khata tables (khata_entries / khata_links) so everything stays in one hisaab.
const money = (n) => formatINR(Math.abs(Number(n) || 0));
const dstr = (d) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const kindText = (e) => (e.kind === "sale" ? "Kharid (paid)" : e.kind === "udhar" ? (e.party === "customer" ? "Udhar" : "Dukaan ko dena") : e.party === "customer" ? "Jama (payment)" : "Dukaan ne diye");
const pend = { pending: "⏳ confirm baaki", disputed: "⚠️ dispute" };

// ---- Shopkeeper: quick udhar / jama + who owes how much -------------------------------------------------
function LbKhataCardInner({ shop, products = [] }) {
  const [people, setPeople] = useState(null);
  const [open, setOpen] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [f, setF] = useState({ who: "", cid: null, kind: "udhar", amount: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const load = async () => {
    try {
      const r = await loadShopKhata(shop.id); const m = new Map();
      r.links.forEach((l) => { if (!m.has(l.customer_id)) m.set(l.customer_id, { id: l.customer_id, name: l.users?.name || "Customer", username: l.users?.username, phone: l.users?.phone, entries: [] }); });
      r.entries.forEach((e) => {
        const k = e.customer_id || "L:" + String(e.customer_label || "").toLowerCase();
        if (!m.has(k)) m.set(k, { id: e.customer_id, name: e.users?.name || e.customer_label || "Customer", username: e.users?.username, phone: e.users?.phone, entries: [] });
        const p = m.get(k); p.entries.push(e); if (!p.phone) p.phone = e.customer_phone || e.users?.phone;
      });
      setPeople([...m.values()].map((p) => ({ ...p, bal: balanceOf(p.entries) })).sort((a, b) => b.bal - a.bal));
    } catch { setPeople([]); }
  };
  useEffect(() => { load(); }, [shop.id]); // eslint-disable-line
  const due = useMemo(() => (people || []).reduce((s, p) => s + (p.bal > 0.005 ? p.bal : 0), 0), [people]);
  const matches = useMemo(() => { const q = f.who.trim().toLowerCase(); if (!q || f.cid) return []; return (people || []).filter((p) => `${p.name} ${p.username || ""}`.toLowerCase().includes(q)).slice(0, 5); }, [f.who, f.cid, people]);
  const submit = async () => {
    const name = f.who.trim(); const amt = Number(f.amount);
    if (!name && !f.cid) return setMsg("Customer ka naam likhiye.");
    if (!(amt > 0)) return setMsg("Amount sahi daaliye.");
    setBusy(true); setMsg("");
    const r = await createEntry({ shopId: shop.id, customerId: f.cid, customerLabel: name, kind: f.kind === "udhar" ? "udhar" : "payment", party: "customer", amount: amt, note: f.note.trim(), createdBy: "shop" });
    setBusy(false);
    if (r.error) return setMsg(r.error);
    setMsg(f.kind === "udhar" ? "Udhar likh liya ✓" : "Jama likh liya ✓"); setF({ who: "", cid: null, kind: f.kind, amount: "", note: "" }); await load();
  };
  return <div className="bg-white border border-amber-100 rounded-2xl p-4" data-testid="lb-khata">
    <div className="flex items-center justify-between gap-2"><div><div className="font-extrabold">📒 Simple Khata</div><div className="text-[11px] text-gray-500">{people ? (due > 0 ? <>Kul baaki <b className="text-red-500">{money(due)}</b></> : "Abhi koi udhar baaki nahi") : "Loading…"}</div></div>
      <button onClick={() => { setShowForm((v) => !v); setMsg(""); }} data-testid="khata-toggle" className="rounded-lg bg-amber-500 text-white text-[11px] font-bold px-3 py-2">{showForm ? "Band karo" : "+ Entry"}</button></div>
    {showForm && <div className="mt-3 rounded-xl bg-amber-50 p-3 space-y-2">
      <div className="grid grid-cols-2 gap-1.5">{[["udhar", "Udhar diya"], ["payment", "Jama mila"]].map(([k, l]) => <button key={k} onClick={() => setF({ ...f, kind: k })} data-testid={`khata-kind-${k}`} className={`rounded-lg py-2 text-[11px] font-bold ${f.kind === k ? (k === "udhar" ? "bg-red-500 text-white" : "bg-emerald-600 text-white") : "bg-white text-gray-600 border"}`}>{l}</button>)}</div>
      <input value={f.who} onChange={(e) => setF({ ...f, who: e.target.value, cid: null })} placeholder="Customer ka naam" data-testid="khata-who" className="w-full rounded-lg border px-3 py-2 text-xs" />
      {matches.length > 0 && <div className="flex flex-wrap gap-1.5">{matches.map((p) => <button key={p.id || p.name} onClick={() => setF({ ...f, who: p.name, cid: p.id || null })} className="rounded-full bg-white border px-2.5 py-1 text-[10px] font-bold text-violet-700">{p.name}{p.username ? ` @${p.username}` : ""}</button>)}</div>}
      <input value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/[^0-9.]/g, "") })} inputMode="decimal" placeholder="Amount ₹" data-testid="khata-amount" className="w-full rounded-lg border px-3 py-2 text-xs" />
      <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={120} placeholder="Note (optional) — jaise Biryani Full" className="w-full rounded-lg border px-3 py-2 text-xs" />
      {products.length > 0 && <div className="flex gap-1.5 overflow-x-auto">{products.slice(0, 8).map((p) => <button key={p.id} onClick={() => setF({ ...f, note: p.name })} className="shrink-0 rounded-full bg-white border px-2.5 py-1 text-[10px] text-gray-600">{p.name}</button>)}</div>}
      {f.cid && f.kind === "udhar" && <div className="text-[10px] text-amber-800">Ye app wala customer hai — udhar uske confirm karne par pakka hoga.</div>}
      <button disabled={busy} onClick={submit} data-testid="khata-save" className="w-full rounded-lg bg-gray-900 text-white text-xs font-bold py-2.5 disabled:opacity-50">{busy ? "Ruko…" : "Likh lo"}</button>
      {msg && <div className="text-[11px] font-bold text-amber-900" data-testid="khata-msg">{msg}</div>}
    </div>}
    {people && people.filter((p) => Math.abs(p.bal) > 0.005).slice(0, 8).map((p, i) => <div key={i} className="border-t mt-3 pt-2">
      <button onClick={() => setOpen(open === i ? null : i)} className="w-full flex items-center justify-between gap-2 text-left"><div className="min-w-0"><div className="text-sm font-bold truncate">{p.name}{p.username ? <span className="text-[11px] text-violet-500 font-normal"> @{p.username}</span> : null}</div><div className="text-[10px] text-gray-400">{p.entries.length} entry</div></div>
        <div className={`text-sm font-extrabold shrink-0 ${p.bal > 0 ? "text-red-500" : "text-orange-500"}`}>{p.bal > 0 ? `${money(p.bal)} lena` : `${money(p.bal)} dena`}</div></button>
      {open === i && <div className="mt-2 space-y-1">
        {p.entries.slice(0, 8).map((e) => <div key={e.id} className="flex items-center justify-between text-[11px] text-gray-600"><span>{dstr(e.created_at)} · {kindText(e)}{e.note ? ` · ${e.note}` : ""}{pend[e.status] ? <span className="text-amber-600"> {pend[e.status]}</span> : null}</span><span className={`font-bold ${signedAmount(e) > 0 ? "text-red-500" : signedAmount(e) < 0 ? "text-emerald-600" : ""}`}>{signedAmount(e) < 0 ? "−" : ""}{money(e.amount)}</span></div>)}
        {p.bal > 0 && waLink(p.phone, reminderMessage(shop.name || "Dukaan", p.name, p.bal)) && <a href={waLink(p.phone, reminderMessage(shop.name || "Dukaan", p.name, p.bal))} target="_blank" rel="noopener noreferrer" className="block text-center rounded-lg bg-emerald-600 text-white text-[11px] font-bold py-2 mt-1">💬 WhatsApp par yaad dilao</a>}
      </div>}
    </div>)}
    <div className="mt-3 text-[10px] text-gray-400">Poori history, username se customer jodna aur reminders — Khata tab me.</div>
  </div>;
}

// ---- Customer: my balance with this shop (confirm / dispute shop entries) ----------------------------
function LbMyKhataInner({ shop, user }) {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState("");
  const load = async () => { try { setRows((await loadCustomerKhata(user.id)).filter((r) => r.shop_id === shop.id)); } catch { setRows([]); } };
  useEffect(() => { if (user?.id) load(); else setRows(null); }, [user?.id, shop.id]); // eslint-disable-line
  if (!user?.id || !rows || !rows.length) return null;
  const bal = balanceOf(rows);
  const act = async (e, status) => { setBusy(e.id); await setStatus(e.id, status); setBusy(""); await load(); };
  return <div className="rounded-2xl bg-white border border-amber-200 p-3" data-testid="my-khata">
    <div className="flex items-center justify-between"><div className="font-extrabold text-sm">📒 Mera Khata</div>
      <div className={`text-sm font-extrabold ${bal > 0.005 ? "text-red-500" : bal < -0.005 ? "text-orange-500" : "text-emerald-600"}`}>{Math.abs(bal) < 0.005 ? "Hisaab barabar ✅" : bal > 0 ? `Aapko dena hai ${money(bal)}` : `Dukaan ko dena hai ${money(bal)}`}</div></div>
    <div className="mt-2 space-y-1.5">{rows.slice(0, 5).map((e) => <div key={e.id} className="text-[11px] text-gray-600">
      <div className="flex justify-between"><span>{dstr(e.created_at)} · {kindText(e)}{e.note ? ` · ${e.note}` : ""}{pend[e.status] ? <span className="text-amber-600"> {pend[e.status]}</span> : null}</span><span className="font-bold">{money(e.amount)}</span></div>
      {needsMyAction(e, "customer") && <div className="flex gap-2 mt-1"><button disabled={busy === e.id} onClick={() => act(e, "confirmed")} data-testid="khata-confirm" className="flex-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold py-1.5">✓ Sahi hai</button><button disabled={busy === e.id} onClick={() => act(e, "disputed")} className="flex-1 rounded-lg bg-gray-100 text-gray-600 text-[10px] font-bold py-1.5">Galat hai</button></div>}
    </div>)}</div>
  </div>;
}

export function LbKhataCard(props) { const { isOn } = usePlatformFeatures(); return isOn("lb_khata") ? <LbKhataCardInner {...props} /> : null; }

export function LbMyKhata(props) { const { isOn } = usePlatformFeatures(); return isOn("lb_khata") ? <LbMyKhataInner {...props} /> : null; }
