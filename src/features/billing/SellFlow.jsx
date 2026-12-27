import React, { useState, useMemo, useEffect, useRef } from "react";
import VoiceInput from "../../components/VoiceInput";
import { usePlatformFeatures } from "../../lib/platform";
import { parseSaleVoice } from "../../lib/voiceParser";
import { formatINR, genId } from "../../data/mockData";
import { BarcodeScanModal } from "../shops/ShopForms";
import { saleToBaseUnits, saleLineTotal, displayPackStock } from "../../lib/inventory";
import { UNIT_LABELS, UNIT_SHORT_LABELS } from "../../lib/productUnits";
import { findUser, listLinks, linkCustomer, cleanUsername, customerBalance, waLink } from "../khata/khataApi";
import { recentBills, billNo, deleteBill, deleteOldBills } from "./billApi";
import { expandForSale, parseLbVoice } from "../localBusiness/lbVariants";
import { translitDevanagari } from "../../lib/voiceParser";
import ExpressAddSheet from "../product/ExpressAddSheet";
import { Search, ScanLine, Check, X, Trash2, Printer, ShoppingCart, ArrowLeft, Plus, Minus } from "lucide-react";

/* ---------- shared unit helpers: all product units stay consistent from add to sale ---------- */
const UNIT_OPTS = {
  pack: [["strip", "Patta / Strip"], ["tablet", "Goli"]],
  weight: [["kg", "Kg"], ["g", "Gram"]],
  volume: [["l", "Litre"], ["ml", "ML"]],
  length: [["m", "Meter"], ["cm", "CM"]],
};
const optsFor = (p) => UNIT_OPTS[p.unit] || [[p.unit || "piece", UNIT_LABELS[p.unit] || "Pcs"]];
const safeUnit = (p, u) => { const o = optsFor(p); if (!u) return o[0][0]; if (o.some((x) => x[0] === u)) return u; return p.categoryData?.localBusiness ? o[0][0] : null; };
const UNIT_SHORT = { ...UNIT_SHORT_LABELS, piece: "pcs" };
const QUICK = {
  strip: [1, 2, 3, 5], tablet: [1, 2, 5, 10], kg: [0.25, 0.5, 1, 2], g: [100, 250, 500],
  l: [0.5, 1, 2, 5], ml: [100, 250, 500], m: [1, 2, 5, 10], cm: [10, 50, 100],
  piece: [1, 2, 5, 10], pair: [1, 2, 5, 10], box: [1, 2, 5], bucket: [1, 2, 5],
  tin: [1, 2, 5], bottle: [1, 2, 5, 10], dozen: [1, 2, 5], set: [1, 2, 5],
  pack_unit: [1, 2, 5, 10], carton: [1, 2, 5], sack: [1, 2, 5], roll: [1, 2, 5], bundle: [1, 2, 5],
};
const stepOf = (u) => (["g", "ml", "cm"].includes(u) ? 50 : 1);
const rateLabel = (p) => ({ pack: "/strip", weight: "/kg", volume: "/L", length: "/m" }[p.unit] || `/${UNIT_SHORT[p.unit] || "pc"}`);
const stockLabel = (p) => (p.unit === "pack" ? displayPackStock(p.stock, p.packSize || 10) : `${p.stock} ${({ weight: "kg", volume: "L", length: "m" }[p.unit] || UNIT_SHORT[p.unit] || "pcs")}`);
const fromBase = (p, base, u) => {
  const size = Math.max(1, Number(p.packSize) || 10);
  let v = base;
  if (p.unit === "pack" && u === "strip") v = base / size;
  else if (p.unit === "weight" && u === "g") v = base * 1000;
  else if (p.unit === "volume" && u === "ml") v = base * 1000;
  else if (p.unit === "length" && u === "cm") v = base * 100;
  return +v.toFixed(3);
};
const comboLabel = (p, base) => {
  if (p.unit === "pack") {
    const size = Math.max(1, Number(p.packSize) || 10);
    const strips = Math.floor(base / size + 1e-9), loose = Math.round(base - strips * size);
    return [strips ? `${strips} strip` : "", loose ? `${loose} goli` : ""].filter(Boolean).join(" + ") || "0";
  }
  const u = optsFor(p)[0][0];
  const small = optsFor(p)[1]?.[0];
  if (small && base < 1) return `${fromBase(p, base, small)} ${UNIT_SHORT[small]}`;
  return `${fromBase(p, base, u)} ${UNIT_SHORT[u] || u}`;
};
const r2 = (n) => +Number(n).toFixed(2);

function RecentBills({ shop, onUndoSale }) {
  const [open, setOpen] = useState(false);
  const [bills, setBills] = useState(null);
  const load = () => recentBills(shop.id).then(setBills);
  useEffect(() => { if (open) load(); }, [open]); // eslint-disable-line
  const undo = async (b) => {
    if (!window.confirm(`Bill #${billNo(b.id)} (${formatINR(b.total)}) undo karein? Stock wapas aa jayega.`)) return;
    if (await onUndoSale(b)) load();
  };
  const remove = async (b) => {
    if (!window.confirm(`Bill #${billNo(b.id)} ka record hata dein?\n(Stock, report aur udhar par koi asar nahi padega.)`)) return;
    const r = await deleteBill(b.id);
    if (r.error) alert("Bill delete nahi hua: " + r.error); else load();
  };
  const clearOld = async () => {
    if (!window.confirm("30 din se purane saare bills ke record hata dein?\n(Stock, report aur udhar par koi asar nahi padega.)")) return;
    const r = await deleteOldBills(shop.id, 30);
    if (r.error) alert("Delete nahi hua: " + r.error); else { alert(`${r.count} purane bill hata diye.`); load(); }
  };
  return <div className="px-5 mt-3"><button onClick={() => setOpen((o) => !o)} className="w-full text-left bg-white border rounded-2xl px-4 py-2.5 text-xs font-bold text-gray-600 flex justify-between"><span>🧾 Pichle bills / Undo</span><span>{open ? "−" : "+"}</span></button>
    {open && <div className="bg-white border rounded-2xl mt-1 divide-y">{bills === null ? <div className="p-3 text-xs text-gray-400">Load ho raha hai…</div> : bills.length === 0 ? <div className="p-3 text-xs text-gray-400">Abhi koi bill nahi.</div> : bills.map((b) => {
      const canUndo = !b.voided_at && Date.now() - new Date(b.created_at).getTime() < 15 * 60000;
      return <div key={b.id} className="p-3 flex justify-between items-center text-xs"><div className="min-w-0"><div className={`font-bold ${b.voided_at ? "line-through text-gray-400" : ""}`}>#{billNo(b.id)} · {formatINR(b.total)}</div><div className="text-gray-400">{new Date(b.created_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })} · {b.payment_type === "udhar" ? `📒 Udhar${b.customer_label ? " — " + b.customer_label : ""}` : `💵 Paid${b.customer_label ? " — " + b.customer_label : ""}`}{b.voided_at ? " · UNDO ho chuka" : ""}</div></div>{canUndo ? <button onClick={() => undo(b)} className="text-red-500 font-bold border border-red-200 rounded-lg px-2.5 py-1.5">↩️ Undo</button> : <button onClick={() => remove(b)} className="text-gray-500 border border-gray-200 rounded-lg px-2.5 py-1.5">🗑️ Delete</button>}</div>;
    })}{bills && bills.length > 0 && <button onClick={clearOld} className="w-full p-3 text-[11px] text-gray-400 underline">30 din se purane bills saaf karo</button>}</div>}</div>;
}

export function SellFlow({ shop, onBack, onCompleteSale, onUndoSale, onQuickAddProduct }) {
  const { isOn } = usePlatformFeatures();
  const [cart, setCart] = useState([]); // [{productId, baseQty, subUnit}]
  const [showScan, setShowScan] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [receipt, setReceipt] = useState(null);
  const [finishing, setFinishing] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [voiceText, setVoiceText] = useState("");
  const [sheet, setSheet] = useState(null); // {product, unit, qty}
  const [drafts, setDrafts] = useState({});
  const [discountOn, setDiscountOn] = useState(false);
  const [discountPct, setDiscountPct] = useState(10);
  const [express, setExpress] = useState(false);
  const pendingCount = shop.products.filter((p) => !p.archived_at && p.categoryData?.pending).length;
  const [picker, setPicker] = useState(null); // {intent:'udhar'|'tag', query, found, name, phone, links}
  const [billCust, setBillCust] = useState(null); // {id, name, phone}
  const [confirmUdhar, setConfirmUdhar] = useState(null); // customer chosen for Udhar, awaiting explicit confirm (Back allowed)
  const submitLock = useRef(false); // blocks double-tap / double submission
  const requestId = useRef(null);   // idempotency key: same bill attempt => DB returns the same bill
  useEffect(() => { if (picker && !picker.links) listLinks(shop.id).then((l) => setPicker((u) => u && { ...u, links: l })).catch(() => {}); }, [picker, shop.id]);

  const catalog = useMemo(() => expandForSale(shop.products), [shop.products]);
  const inStock = catalog.filter((p) => !p.archived_at && (p.stock ?? 0) > 0);
  const findP = (id) => catalog.find((x) => x.id === id);

  /* ---------- cart ---------- */
  const addMany = (items, replace = false) => {
    const next = replace ? [] : [...cart];
    const warns = [];
    items.forEach(({ product, qty, subUnit }) => {
      const u = safeUnit(product, subUnit);
      if (!u) { warns.push(`${product.name}: ${subUnit} is available nahi. Is product ki selling unit ${optsFor(product)[0][1]} hai.`); return; }
      const base = saleToBaseUnits(product, qty, u);
      if (!(base > 0)) return;
      const i = next.findIndex((c) => c.productId === product.id);
      const total = +((i >= 0 ? next[i].baseQty : 0) + base).toFixed(6);
      if (total > Number(product.stock) + 1e-9) { warns.push(`${product.name} ka stock kam hai.`); return; }
      if (i >= 0) next[i] = { ...next[i], baseQty: total, subUnit: u };
      else next.push({ productId: product.id, baseQty: total, subUnit: u });
    });
    setCart(next);
    if (warns.length) alert(warns.join("\n"));
  };

  const editLine = (productId, { value, unit }) => {
    const c = cart.find((x) => x.productId === productId), p = findP(productId);
    if (!c || !p) return;
    const u = unit ? safeUnit(p, unit) : c.subUnit;
    if (!u) { alert("Ye selling unit is product ke liye available nahi hai."); return; }
    const entered = value === undefined ? fromBase(p, c.baseQty, c.subUnit) : value === "" ? 0 : Number(value);
    if (isNaN(entered) || entered < 0) return;
    const base = saleToBaseUnits(p, entered, u);
    if (base > Number(p.stock) + 1e-9) { alert(`${p.name} ka stock kam hai.`); return; }
    setCart(cart.map((x) => (x.productId === productId ? { ...x, baseQty: base, subUnit: u } : x)));
  };
  const removeLine = (id) => setCart((x) => x.filter((i) => i.productId !== id));

  /* ---------- derived bill ---------- */
  const pct = discountOn ? Math.min(100, Math.max(0, Number(discountPct) || 0)) : 0;
  const lines = useMemo(() => cart.map((c) => {
    const p = catalog.find((x) => x.id === c.productId);
    if (!p) return null;
    const list = saleLineTotal(p, c.baseQty);
    return { c, p, list, final: r2(list * (100 - pct) / 100), combo: comboLabel(p, c.baseQty) };
  }).filter(Boolean), [cart, catalog, pct]);
  const subtotal = r2(lines.reduce((s, l) => s + l.list, 0));
  const total = r2(lines.reduce((s, l) => s + l.final, 0));
  const discountAmt = r2(subtotal - total);

  /* ---------- voice / scan ---------- */
  const choose = async (c) => {
    const intent = picker?.intent;
    setPicker(null);
    if (intent === "udhar") setConfirmUdhar(c); // do NOT save yet: show confirm step with Back
    else setBillCust(c);
  };
  const handleVoice = (full) => {
    setVoiceText(full || "");
    const lbMatches = parseLbVoice(translitDevanagari(full || ""), catalog);
    const matches = [...parseSaleVoice(full, catalog.filter((x) => !x.archived_at && !x.lbVariant)), ...lbMatches]; // archived/deleted products never match
    if (!matches.length) { alert("Voice me product samajh nahi aaya. Product ka naam aur quantity dobara boliye."); return; }
    addMany(matches.map((m) => ({ product: m.product, qty: m.qty, subUnit: m.subUnit })));
  };
  const handleScan = (item) => {
    setShowScan(false);
    const p = catalog.find((x) => !x.archived_at && x.barcode === item.code);
    if (!p) { alert("Ye barcode is shop ke product se match nahi hua."); return; }
    openSheet(p);
  };

  /* ---------- quantity sheet ---------- */
  const openSheet = (p) => setSheet({ product: p, unit: optsFor(p)[0][0], qty: "1" });
  const sheetBase = sheet ? saleToBaseUnits(sheet.product, Number(sheet.qty) || 0, sheet.unit) : 0;
  const sheetPrice = sheet ? saleLineTotal(sheet.product, sheetBase) : 0;
  const sheetInCart = sheet ? (cart.find((c) => c.productId === sheet.product.id)?.baseQty || 0) : 0;
  const sheetTooMuch = sheet ? sheetBase + sheetInCart > Number(sheet.product.stock) + 1e-9 : false;
  const setSheetQty = (v) => setSheet((s) => ({ ...s, qty: String(Math.max(0, +(Number(v) || 0).toFixed(3))) }));

  /* ---------- finish ---------- */
  const finish = async (cust = null, mode = "sale") => {
    if (!lines.length || submitLock.current) return;
    submitLock.current = true;
    if (!requestId.current) requestId.current = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : null;
    setFinishing(true);
    try {
      const items = lines.filter((l) => l.c.baseQty > 0).map((l) => ({
        productId: l.p.realId || l.p.id, lbVariant: !!l.p.lbVariant, name: l.p.name, unit: l.p.unit, price: Number(l.p.price), packSize: l.p.packSize,
        baseQty: l.c.baseQty, qty: l.c.baseQty, displayQty: l.combo, lineTotal: l.final, listTotal: l.list,
      }));
      if (!items.length) return;
      const label = cust ? (cust.name || "Customer") : null;
      const billId = await onCompleteSale(shop.id, items, {
        payment: mode === "udhar" ? "udhar" : "paid", customerId: cust?.id || null, customerLabel: label, customerPhone: cust?.phone || null,
        subtotal, discountPct: pct, discountAmt: discountAmt, total,
        requestId: requestId.current,
        note: "Bill: " + items.map((i) => `${i.name} ×${i.displayQty}`).join(", ").slice(0, 150),
      });
      if (billId === false) return;
      let udharLabel = null, custLabel = null, wa = "";
      if (cust) {
        const kind = mode === "udhar" ? "udhar" : "sale";
        custLabel = label;
        if (kind === "udhar") udharLabel = label;
        if (cust.phone) {
          const bal = kind === "udhar" ? await customerBalance(shop.id, { id: cust.id, name: label }).catch(() => null) : null;
          const lines = items.map((i) => `• ${i.name} ×${i.displayQty} — ${formatINR(i.listTotal)}`).join("\n");
          const disc = pct > 0 ? `\nDiscount ${pct}%: −${formatINR(discountAmt)}` : "";
          const tail = kind === "udhar" ? `\nUdhar khate me likha gaya.${bal != null ? ` Kul baaki: ${formatINR(bal)}.` : ""}` : "\nPayment mil gaya, dhanyavaad 🙏";
          wa = waLink(cust.phone, `Namaste ${label} ji, ${shop.name} se aapka bill #${billNo(billId)}:\n${lines}${disc}\nTotal: ${formatINR(total)}${tail}\n(NearShop)`);
        }
      }
      requestId.current = null; // sale saved: next bill gets a fresh key
      setReceipt({ id: billId, billId, billNo: billNo(billId), shopName: shop.name, items, subtotal, discountPct: pct, discountAmt, total, udharLabel, custLabel, wa, timestamp: Date.now() });
    } catch (e) {
      alert(e?.message || "Sale save nahi ho payi.");
    } finally { setFinishing(false); submitLock.current = false; }
  };

  if (receipt) return <div className="min-h-screen bg-gray-50 pb-10"><div className="bg-gradient-to-br from-emerald-500 to-teal-600 px-5 pt-6 pb-6 rounded-b-3xl text-white text-center"><Check size={32} className="mx-auto"/><div className="text-xl font-extrabold">Sale Complete</div><div className="text-white/80 text-xs">Stock update ho gaya</div></div><div className="px-5 mt-4"><div className="bg-white rounded-2xl p-5 border"><div className="font-bold">{receipt.shopName} <span className="text-gray-400 font-normal text-xs">· Bill #{receipt.billNo}</span></div><div className="text-xs text-gray-400 mb-3">{new Date(receipt.timestamp).toLocaleString()}</div>{receipt.items.map((it) => <div key={it.productId} className="flex justify-between py-2 text-sm"><span>{it.name} × {it.displayQty}</span><b>{formatINR(it.listTotal)}</b></div>)}{receipt.discountPct > 0 && <><div className="flex justify-between pt-3 border-t text-sm"><span className="text-gray-500">Subtotal</span><span>{formatINR(receipt.subtotal)}</span></div><div className="flex justify-between py-1 text-sm text-emerald-600"><span>Discount ({receipt.discountPct}%)</span><span>−{formatINR(receipt.discountAmt)}</span></div></>}<div className="flex justify-between pt-3 border-t font-extrabold text-violet-600"><span>Total</span><span>{formatINR(receipt.total)}</span></div>{receipt.udharLabel ? <div className="mt-2 text-xs bg-amber-50 text-amber-700 rounded-lg p-2">📒 Udhar khata me likha gaya: {receipt.udharLabel}</div> : receipt.custLabel ? <div className="mt-2 text-xs bg-violet-50 text-violet-700 rounded-lg p-2">👤 Customer record me joda gaya: {receipt.custLabel}</div> : null}</div>{receipt.wa && <a href={receipt.wa} target="_blank" rel="noreferrer" className="block mt-3 text-center bg-emerald-600 text-white font-bold py-3 rounded-xl">📲 WhatsApp pe bill bhejo</a>}{receipt.billId && <button onClick={async () => { if (!window.confirm("Ye sale undo karein? Stock wapas aa jayega.")) return; const ok = await onUndoSale({ id: receipt.billId, shop_id: shop.id, items: receipt.items.map((i) => ({ product_id: i.productId, sold_qty: i.baseQty })) }); if (ok) { alert("Sale undo ho gayi, stock wapas aa gaya."); onBack(); } }} className="w-full mt-3 text-xs text-red-500 underline">↩️ Galti hui? Undo karo (15 min ke andar)</button>}<div className="flex gap-2 mt-4"><button onClick={() => window.print()} className="flex-1 bg-gray-100 py-3 rounded-xl"><Printer size={15}/> Print</button><button onClick={onBack} className="flex-1 bg-violet-600 text-white py-3 rounded-xl">Done</button></div></div></div>;

  const filtered = inStock.filter((p) => p.name.toLowerCase().includes(pickerQuery.toLowerCase()));

  return <div className="min-h-screen bg-gray-50 pb-44">
    <div className="bg-gradient-to-br from-emerald-500 to-teal-600 px-5 pt-6 pb-6 rounded-b-3xl text-white"><button onClick={() => { if (cart.length > 0 && !window.confirm("Bill adhura hai. Wapas jaane par cart hat jayega. Jaana hai?")) return; onBack(); }} className="mb-3"><ArrowLeft size={20}/></button><div className="text-2xl font-extrabold flex items-center gap-2"><ShoppingCart size={22}/> Smart Billing</div><div className="text-white/80 text-sm">{shop.name}</div></div>

    <RecentBills shop={shop} onUndoSale={onUndoSale} />
    {pendingCount > 0 && <div className="px-5 mt-3"><div className="bg-amber-50 border border-amber-200 text-amber-800 text-[11px] rounded-2xl px-4 py-2.5">📝 {pendingCount} item ki detail baaki hai — free hone par My Shop me bhar dena.</div></div>}
    <div className="px-5 mt-4 space-y-2">
      <div className="bg-white rounded-2xl p-3 border"><div className="text-xs text-gray-500 mb-2">Mic on karke poora bill ek saath boliye, jaise "5 goli paracetamol aur ek patta dolo". Sab bolne ke baad 🛑 Done / Stop dabaiye.</div><div className="flex items-center justify-between"><VoiceInput continuous deferUntilDone onDone={handleVoice}/>{isOn("barcode_scan") && <button onClick={() => setShowScan(true)} className="flex items-center gap-1 bg-violet-50 text-violet-700 px-3 py-2 rounded-xl text-xs font-bold"><ScanLine size={15}/> Scan</button>}</div>{voiceText && <div className="text-[11px] bg-gray-50 rounded-xl p-2 mt-2">Heard: {voiceText}</div>}</div>

      <div className="bg-white rounded-2xl border p-3"><div className="flex items-center justify-between mb-2"><div className="font-bold text-sm">📦 Products — tap karke quantity chuniye</div><div className="flex items-center gap-2"><span className="text-[10px] text-gray-400">{inStock.length} in stock</span>{isOn("camera_add") && <button onClick={() => setExpress(true)} className="bg-amber-100 text-amber-700 text-[11px] font-extrabold px-2.5 py-1.5 rounded-lg">⚡ Naya item</button>}</div></div><div className="flex items-center border rounded-xl px-3 py-2 mb-2"><Search size={14} className="text-gray-400"/><input value={pickerQuery} onChange={(e) => setPickerQuery(e.target.value)} placeholder="Product search..." className="flex-1 outline-none px-2 text-sm"/></div><div className="max-h-64 overflow-y-auto space-y-1">{filtered.map((p) => <button key={p.id} onClick={() => openSheet(p)} className="w-full text-left bg-gray-50 active:bg-violet-50 rounded-xl p-3 flex justify-between items-center"><span className="min-w-0"><b className="text-sm truncate block">{p.name}</b><small className="block text-gray-400 mt-0.5">Stock {stockLabel(p)}</small></span><b className="text-violet-600 text-sm">{formatINR(p.price)}{rateLabel(p)}</b></button>)}{filtered.length === 0 && <div className="text-center text-xs text-gray-400 py-4">Product nahi mila.</div>}</div></div>
    </div>

    <div className="px-5 mt-4 space-y-2">
      {lines.length === 0 ? <div className="text-center text-gray-400 text-sm mt-8">Cart khali hai. Voice, scan ya list use kariye.</div> : <>
        {lines.map(({ c, p, list, combo }) => {
          const shown = drafts[p.id] ?? String(fromBase(p, c.baseQty, c.subUnit));
          return <div key={p.id} className="bg-white rounded-2xl p-3 border"><div className="flex justify-between items-start"><div className="min-w-0"><div className="font-semibold text-sm truncate">{p.name}</div><div className="text-[11px] text-gray-400">{formatINR(p.price)}{rateLabel(p)}{p.unit === "pack" ? ` · ${p.packSize || 10} goli/strip` : ""}</div></div><div className="flex items-center gap-3"><b className="text-violet-600">{formatINR(list)}</b><button onClick={() => removeLine(p.id)} className="text-red-400"><Trash2 size={16}/></button></div></div>
            <div className="flex items-center gap-2 mt-2"><input type="number" min="0" step="any" value={shown} onChange={(e) => { setDrafts((d) => ({ ...d, [p.id]: e.target.value })); editLine(p.id, { value: e.target.value }); }} onBlur={() => setDrafts((d) => { const n = { ...d }; delete n[p.id]; return n; })} className="w-20 border rounded-lg px-2 py-1.5 text-sm"/><div className="flex gap-1">{optsFor(p).map(([u, label]) => <button key={u} onClick={() => { setDrafts((d) => { const n = { ...d }; delete n[p.id]; return n; }); editLine(p.id, { unit: u }); }} className={`px-2.5 py-1.5 rounded-lg text-xs font-bold ${c.subUnit === u ? "bg-violet-600 text-white" : "bg-gray-100 text-gray-600"}`}>{label}</button>)}</div></div>
            {p.unit === "pack" && <div className="text-[11px] text-gray-400 mt-1">= {combo}</div>}
          </div>;
        })}

        <div className="bg-white rounded-2xl p-3 border">
          <div className="flex justify-between text-sm"><span className="text-gray-500">Subtotal</span><b>{formatINR(subtotal)}</b></div>
          <div className="flex items-center justify-between mt-3"><span className="text-sm font-semibold">🏷️ Discount dena hai?</span><button onClick={() => setDiscountOn((v) => !v)} className={`px-3 py-1.5 rounded-full text-xs font-bold ${discountOn ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-600"}`}>{discountOn ? "Haan" : "Nahi"}</button></div>
          {discountOn && <div className="mt-3">
            <input type="range" min="1" max="100" step="1" value={discountPct} onChange={(e) => setDiscountPct(Number(e.target.value))} className="w-full accent-emerald-600"/>
            <div className="flex justify-between text-[10px] text-gray-400"><span>1%</span><span>50%</span><span>100%</span></div>
            <div className="flex items-center gap-2 mt-2"><input type="number" min="1" max="100" value={discountPct} onChange={(e) => setDiscountPct(Math.min(100, Math.max(0, Number(e.target.value) || 0)))} className="w-16 border rounded-lg px-2 py-1.5 text-sm"/><span className="text-sm">%</span><div className="flex gap-1 flex-wrap">{[5, 10, 15, 20, 50].map((v) => <button key={v} onClick={() => setDiscountPct(v)} className={`px-2 py-1 rounded-lg text-xs font-bold ${Number(discountPct) === v ? "bg-emerald-600 text-white" : "bg-gray-100 text-gray-600"}`}>{v}%</button>)}</div></div>
            <div className="flex justify-between text-sm text-emerald-600 mt-2"><span>Discount ({pct}%)</span><b>−{formatINR(discountAmt)}</b></div>
          </div>}
          <div className="flex justify-between font-extrabold text-violet-600 pt-3 mt-3 border-t"><span>Final Total</span><span>{formatINR(total)}</span></div>
        </div>
      </>}
    </div>

    {lines.length > 0 && <div className="fixed bottom-0 left-0 right-0 max-w-md mx-auto bg-white border-t p-4"><div className="flex justify-between mb-2"><span>Total{pct > 0 ? ` (−${pct}%)` : ""}</span><b className="text-lg text-violet-600">{formatINR(total)}</b></div><button disabled={finishing || !lines.some((l) => l.c.baseQty > 0)} onClick={() => setReviewing(true)} className="w-full bg-emerald-600 disabled:opacity-50 text-white font-bold py-3.5 rounded-xl">{finishing ? "Saving…" : "✓ Review Sale"}</button></div>}

    {express && <ExpressAddSheet shop={shop} mode="cart" onClose={() => setExpress(false)} onSave={(d) => onQuickAddProduct(shop.id, d)} onAdded={(product, q, selectedUnit) => { setExpress(false); addMany([{ product, qty: q, subUnit: selectedUnit || optsFor(product)[0][0] }]); }} />}
    {sheet && <div className="fixed inset-0 z-50 bg-black/50 flex items-end"><div className="w-full max-w-md mx-auto bg-white rounded-t-3xl p-5">
      <div className="flex justify-between items-start mb-3"><div><div className="font-bold text-lg">{sheet.product.name}</div><div className="text-xs text-gray-400">{formatINR(sheet.product.price)}{rateLabel(sheet.product)} · Stock {stockLabel(sheet.product)}</div></div><button onClick={() => setSheet(null)}><X size={20}/></button></div>
      <div className="text-xs text-gray-500 mb-1">Kis unit me bechna hai?</div>
      <div className="flex gap-2 mb-3">{optsFor(sheet.product).map(([u, label]) => <button key={u} onClick={() => setSheet((s) => ({ ...s, unit: u, qty: "1" }))} className={`flex-1 py-2.5 rounded-xl text-sm font-bold ${sheet.unit === u ? "bg-violet-600 text-white" : "bg-gray-100 text-gray-700"}`}>{label}</button>)}</div>
      <div className="flex items-center gap-2 mb-2"><button onClick={() => setSheetQty((Number(sheet.qty) || 0) - stepOf(sheet.unit))} className="w-11 h-11 rounded-xl bg-gray-100 flex items-center justify-center"><Minus size={18}/></button><input type="number" min="0" step="any" value={sheet.qty} onChange={(e) => setSheet((s) => ({ ...s, qty: e.target.value }))} className="flex-1 text-center text-2xl font-extrabold border rounded-xl py-2"/><button onClick={() => setSheetQty((Number(sheet.qty) || 0) + stepOf(sheet.unit))} className="w-11 h-11 rounded-xl bg-gray-100 flex items-center justify-center"><Plus size={18}/></button></div>
      <div className="flex gap-1 mb-3 flex-wrap">{(QUICK[sheet.unit] || [1, 2, 5]).map((v) => <button key={v} onClick={() => setSheetQty(v)} className="px-3 py-1.5 rounded-lg bg-violet-50 text-violet-700 text-xs font-bold">{v} {UNIT_SHORT[sheet.unit]}</button>)}</div>
      {sheet.product.unit === "pack" && sheetBase > 0 && <div className="text-xs text-gray-400 mb-1">= {comboLabel(sheet.product, sheetBase)}</div>}
      {sheetTooMuch && <div className="text-xs text-red-500 mb-1">Itna stock nahi hai.</div>}
      <button disabled={!(sheetBase > 0) || sheetTooMuch} onClick={() => { addMany([{ product: sheet.product, qty: Number(sheet.qty), subUnit: sheet.unit }]); setSheet(null); }} className="w-full bg-emerald-600 disabled:opacity-40 text-white font-bold py-3.5 rounded-xl">Cart me add karo · {formatINR(sheetPrice)}</button>
    </div></div>}

    {reviewing && <div className="fixed inset-0 z-50 bg-black/50 flex items-end"><div className="w-full max-w-md mx-auto bg-white rounded-t-3xl p-5 max-h-[80vh] overflow-y-auto"><div className="flex justify-between items-center mb-3"><div><div className="font-bold">Bill Review</div><div className="text-[11px] text-gray-400">Galti ho to yahin se voice se poora bill dobara set kar sakte hain.</div></div><button onClick={() => setReviewing(false)}><X size={18}/></button></div><div className="flex gap-2 mb-3"><VoiceInput onDone={(text) => { setVoiceText(text); const matches = parseSaleVoice(text, shop.products); if (!matches.length) { alert("Correction samajh nahi aayi."); return; } addMany(matches.map((m) => ({ product: m.product, qty: m.qty, subUnit: m.subUnit })), true); }}/>{isOn("barcode_scan") && <button onClick={() => { setReviewing(false); setShowScan(true); }} className="flex items-center gap-1 bg-indigo-50 text-indigo-600 text-xs font-bold px-3 py-2 rounded-xl"><ScanLine size={14}/> Scan</button>}</div>
      {lines.map(({ c, p, list, combo }) => <div key={p.id} className="flex justify-between items-center py-2 border-b text-sm"><span className="min-w-0 pr-3"><b>{p.name}</b><div className="text-xs text-gray-400">{p.unit === "pack" ? combo : `${fromBase(p, c.baseQty, c.subUnit)} ${UNIT_SHORT[c.subUnit]}`}</div></span><div className="flex items-center gap-2"><button onClick={() => removeLine(p.id)} className="text-red-400 text-xs">Remove</button><b>{formatINR(list)}</b></div></div>)}
      {pct > 0 && <><div className="flex justify-between text-sm pt-3"><span className="text-gray-500">Subtotal</span><span>{formatINR(subtotal)}</span></div><div className="flex justify-between text-sm text-emerald-600 pt-1"><span>Discount ({pct}%)</span><span>−{formatINR(discountAmt)}</span></div></>}
      <div className="flex justify-between font-extrabold text-violet-600 py-3"><span>Total</span><span>{formatINR(total)}</span></div>{confirmUdhar ? <div className="border-2 border-amber-300 rounded-2xl p-3 bg-amber-50">
        <div className="text-sm font-bold mb-1">Udhar confirm karein</div>
        <div className="text-sm mb-3">{formatINR(total)} ka bill <b>{confirmUdhar.name}</b> ke khate me udhar likha jayega.</div>
        <div className="flex gap-2"><button disabled={finishing} onClick={() => setConfirmUdhar(null)} className="flex-1 bg-white border border-gray-300 text-gray-700 font-bold py-3 rounded-xl">← Wapas (payment badlo)</button><button disabled={finishing} onClick={async () => { const c = confirmUdhar; setReviewing(false); await finish(c, "udhar"); setConfirmUdhar(null); setBillCust(null); }} className="flex-1 bg-amber-500 disabled:opacity-50 text-white font-bold py-3 rounded-xl">{finishing ? "Saving…" : "Udhar pakka"}</button></div>
      </div> : !picker ? <div>
        <div className="mb-2 text-xs">{billCust ? <span className="bg-violet-50 text-violet-700 font-bold rounded-full px-3 py-1.5 inline-block">👤 {billCust.name} <button onClick={() => setBillCust(null)} className="ml-1">✕</button></span> : <button onClick={() => setPicker({ intent: "tag", query: "", found: null, name: "", phone: "", links: null })} className="text-violet-600 font-bold">👤 Customer jodo (loyalty + WhatsApp bill)</button>}</div>
        <div className="flex gap-2"><button disabled={finishing || lines.length === 0} onClick={async () => { setReviewing(false); await finish(billCust, "sale"); setBillCust(null); }} className="flex-1 bg-emerald-600 disabled:opacity-50 text-white font-bold py-3 rounded-xl">{finishing ? "Saving…" : "💵 Payment mila"}</button><button disabled={finishing || lines.length === 0} onClick={async () => { if (!billCust) { setPicker({ intent: "udhar", query: "", found: null, name: "", phone: "", links: null }); return; } setConfirmUdhar(billCust); }} className="flex-1 bg-amber-500 disabled:opacity-50 text-white font-bold py-3 rounded-xl">📒 Udhar</button></div>
      </div> : <div className="border rounded-2xl p-3 bg-amber-50/50">
        <div className="flex justify-between items-center mb-2"><b className="text-sm">{picker.intent === "udhar" ? `Udhar kisko? (${formatINR(total)})` : "Customer chuniye"}</b><button onClick={() => setPicker(null)} className="text-xs text-gray-400">Wapas</button></div>
        {picker.links?.length > 0 && <div className="flex gap-1 flex-wrap mb-2">{picker.links.map((c) => <button key={c.id} onClick={() => choose({ id: c.id, name: c.name || c.username, phone: c.phone })} className="px-3 py-1.5 rounded-lg bg-white border text-xs font-bold">{c.name || c.username}</button>)}</div>}
        <div className="flex gap-2 mb-2"><input value={picker.query} onChange={(e) => setPicker({ ...picker, query: cleanUsername(e.target.value), found: null })} placeholder="@username" className="flex-1 border rounded-xl px-3 py-2 text-sm bg-white"/><button onClick={async () => { const u = await findUser(picker.query); if (!u) alert("Is username ka user nahi mila."); setPicker((x) => ({ ...x, found: u })); }} className="bg-violet-600 text-white px-3 rounded-xl text-sm font-bold">Dhundo</button></div>
        {picker.found && <button onClick={() => { linkCustomer(shop.id, picker.found.id); choose({ id: picker.found.id, name: picker.found.name, phone: picker.found.phone }); }} className="w-full text-left bg-emerald-50 rounded-xl p-3 mb-2 text-sm"><b>{picker.found.name}</b> @{picker.found.username} — chuniye</button>}
        <div className="text-[11px] text-gray-500 mb-1">Ya app ke bina: naam + WhatsApp number</div>
        <input value={picker.name} onChange={(e) => setPicker({ ...picker, name: e.target.value })} placeholder="Customer ka naam" className="w-full border rounded-xl px-3 py-2 text-sm bg-white mb-2"/>
        <div className="flex gap-2"><input value={picker.phone} onChange={(e) => setPicker({ ...picker, phone: e.target.value.replace(/[^\d+]/g, "") })} placeholder="Mobile (optional)" className="flex-1 border rounded-xl px-3 py-2 text-sm bg-white"/><button disabled={!picker.name.trim()} onClick={() => choose({ id: null, name: picker.name.trim(), phone: picker.phone || null })} className="bg-gray-800 disabled:opacity-40 text-white px-3 rounded-xl text-sm font-bold">{picker.intent === "udhar" ? "Udhar likho" : "Jodo"}</button></div>
        <div className="text-[10px] text-gray-400 mt-2">App wale customer ko notification jayega; number ho to WhatsApp bill bhi bhej sakte hain.</div>
      </div>}</div></div>}

    {showScan && <BarcodeScanModal subtitle="Sale wala product scan kariye" onClose={() => setShowScan(false)} onDetected={handleScan}/>}
  </div>;
}
