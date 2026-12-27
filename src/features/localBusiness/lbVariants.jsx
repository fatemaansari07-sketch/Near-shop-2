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
