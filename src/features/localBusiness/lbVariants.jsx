import React from "react";

const meta = (p) => p?.categoryData?.localBusiness || p?.category_data?.localBusiness || {};
export const lbVariantRows = (p) => {
  const v = meta(p).variants;
  return Array.isArray(v) ? v.filter((x) => x && x.label) : [];
};
// Voice/typed search: "momos half plate" -> product "Momos" (variant Half) milna chahiye.
const FILLER = new Set(["half", "full", "plate", "plates", "ek", "do", "teen", "one", "two", "1", "2", "3", "kg", "gram", "glass", "piece", "pc", "pcs", "chahiye", "dena", "dedo", "de", "ka", "ki", "ke", "aur", "me", "mein", "wala", "wali"]);
const norm = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
// Quick Add me "1 kg" / "per litre" likhne par product ki selling unit khud set ho (alag unit nahi chunni padti).
export const inferLbUnit = (rows, current = "piece") => {
  const labels = (rows || []).map((r) => String(r?.label || "").toLowerCase().trim());
  if (labels.some((l) => /^(1\s*)?(kg|kilo|kilogram)\b/.test(l) || /\bper\s*kg\b/.test(l))) return "weight";
  if (labels.some((l) => /^(1\s*)?(l|ltr|litre|liter)\b/.test(l) || /\bper\s*(l|ltr|litre|liter)\b/.test(l))) return "volume";
  return current || "piece";
};
export const queryMatchesProduct = (p, q) => {
  const query = norm(q);
  if (!query) return true;
  const name = norm(p?.name);
  if (name.includes(query)) return true;
  const hay = norm([p?.name, meta(p).category, ...lbVariantRows(p).map((v) => v.label)].join(" "));
  const core = query.split(" ").filter((t) => t && !FILLER.has(t));
  if (!core.length) return hay.includes(query);
  return core.every((t) => hay.includes(t) || (t.length > 3 && hay.split(" ").some((w) => w.length > 3 && (w.startsWith(t.slice(0, -1)) || t.startsWith(w.slice(0, -1))))));
};

// ---------- Billing: har variant (Half/Full, 1 kg...) bill me apni alag line ----------
// Pseudo-product: id "<productId>::<variantId>", apna price, stock sirf availability hai (bechne se kam nahi hota).
export const expandForSale = (products = []) => products.flatMap((p) => {
  const rows = p.archived_at ? [] : lbVariantRows(p);
  if (!rows.length) return [p];
  return rows.map((v) => ({
    ...p, id: `${p.id}::${v.id}`, realId: p.id, lbVariant: v,
    name: rows.length > 1 ? `${p.name} (${v.label})` : p.name,
    price: Number(v.price) || 0, unit: "piece", packSize: null, barcode: null,
    stock: v.available === false ? 0 : 99999,
  }));
});

const VARIANT_ALIAS = { aadha: "half", adha: "half", aadhi: "half", ardha: "half", ful: "full", poori: "full", puri: "full", pura: "full", poora: "full" };
const NUM_WORDS = { ek: 1, one: 1, do: 2, two: 2, teen: 3, tin: 3, three: 3, char: 4, chaar: 4, four: 4, paanch: 5, panch: 5, five: 5, chhe: 6, chha: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8, nau: 9, nine: 9, das: 10, dus: 10, ten: 10 };
const SKIP = new Set(["plate", "plates", "piece", "pcs", "pc", "glass", "ka", "ki", "ke", "wala", "wali", "per", "1", "x"]);
const lbNorm = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}\s.]/gu, " ").replace(/\s+/g, " ").trim().split(" ").filter(Boolean).map((t) => VARIANT_ALIAS[t] || t);
const sameWord = (a, b) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a))) || (a.length > 4 && b.length > 4 && (a.startsWith(b.slice(0, -1)) || b.startsWith(a.slice(0, -1))));
// "char full plate momos" -> [{ product: Momos (Full), qty: 4 }]. text pehle voiceParser.translitDevanagari se latin ho chuka ho.
export function parseLbVoice(text, sellProducts = []) {
  const lb = sellProducts.filter((p) => p.lbVariant);
  if (!lb.length) return [];
  const groups = {};
  lb.forEach((p) => { (groups[p.realId] = groups[p.realId] || []).push(p); });
  const out = [];
  String(text || "").toLowerCase().split(/\s+(?:aur|and|plus|phir)\s+|,/).forEach((seg) => {
    const toks = lbNorm(seg);
    Object.values(groups).forEach((vars) => {
      const nameToks = lbNorm(vars[0].name.replace(/\s*\(.*\)$/, "")).filter((t) => t.length > 2);
      const at = toks.findIndex((t) => nameToks.some((n) => sameWord(t, n)));
      if (at < 0) return;
      let chosen = null;
      for (const v of vars) {
        const lt = lbNorm(v.lbVariant.label).filter((t) => !SKIP.has(t));
        if (lt.length && lt.every((t) => toks.includes(t))) { chosen = v; break; }
      }
      if (!chosen) chosen = vars.find((v) => v.stock > 0) || vars[0];
      // quantity: product naam ke aas-paas (pehle 4 shabd, nahi to baad ka 1) pehla number
      let qty = null;
      for (let i = at - 1; i >= Math.max(0, at - 4) && qty === null; i--) { const t = toks[i]; if (/^\d+(\.\d+)?$/.test(t)) qty = Number(t); else if (NUM_WORDS[t]) qty = NUM_WORDS[t]; }
      if (qty === null) for (let i = at + 1; i <= Math.min(toks.length - 1, at + 3) && qty === null; i++) { const t = toks[i]; if (/^\d+(\.\d+)?$/.test(t)) qty = Number(t); else if (NUM_WORDS[t]) qty = NUM_WORDS[t]; }
      out.push({ product: chosen, qty: qty || 1, subUnit: "piece" });
    });
  });
  return out;
}

export function VariantChips({ product, className = "" }) {
  const rows = lbVariantRows(product);
  if (!rows.length) return null;
  const allOut = rows.every((v) => v.available === false);
  return (
    <div data-testid="lb-variants" className={`flex flex-wrap gap-1.5 ${className}`}>
      {rows.map((v, i) => {
        const out = v.available === false;
        return <span key={v.id || i} className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${out ? "bg-gray-100 text-gray-400 border-gray-200 line-through" : "bg-emerald-50 text-emerald-700 border-emerald-200"}`}>{v.label} ₹{v.price}{out ? " · khatam" : ""}</span>;
      })}
      {allOut && <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-50 text-red-600 font-bold">Abhi stock khatam</span>}
    </div>
  );
}
