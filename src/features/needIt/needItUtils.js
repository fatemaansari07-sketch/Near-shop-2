const norm = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9\u0900-\u097f ]/g, " ").replace(/(.)\1+/g, "$1").replace(/[aeiou]/g, "").trim();
const distanceOne = (a, b) => {
  if (a === b) return 0;
  if (!a || !b) return Math.max(a.length, b.length);
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
};
const stripArea = (v) => String(v || "").replace(/\s+(taluka|tehsil|tahsil|district|city)$/i, "").trim();
// Nominatim "address" se asli city nikaalo (sub-area jaise "Majura Taluka" nahi, "Surat").
export const pickCity = (a = {}, fallback = "") => stripArea(a.city || a.town || a.state_district || a.municipality || a.county) || fallback;
export const normalizeCity = (value) => stripArea(String(value || "").toLowerCase().replace(/\(.*?\)/g, "").split(",")[0].trim()).toLowerCase();
export const sameCity = (a, b) => Boolean(normalizeCity(a) && normalizeCity(b) && normalizeCity(a) === normalizeCity(b));
export const lbTextMatches = (text, shop) => {
  const words = String(text || "").toLowerCase().split(/\s+/).map(norm).filter((word) => word.length >= 2);
  if (!words.length) return false;
  const haystack = [shop?.name, shop?.businessType, shop?.category, ...(shop?.products || []).filter((product) => !product.archived_at).flatMap((product) => [product.name, product.categoryData?.localBusiness?.category])]
    .filter(Boolean).join(" ").split(/\s+/).map(norm).filter(Boolean);
  return words.some((word) => haystack.some((candidate) => candidate === word || (word.length >= 3 && candidate.length >= 3 && distanceOne(word, candidate) <= 1) || (word.length >= 4 && candidate.includes(word))));
};
export const needRequestMatchesShop = (request, shop, cityFallback = "") => request?.category === shop?.category && sameCity(shop?.city, request?.city || cityFallback) && (request.category !== "Local Business" || lbTextMatches(`${request.title || ""} ${request.details || ""}`, shop));
