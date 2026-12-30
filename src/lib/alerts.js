// Push alerts (Bid / Need It / Search demand / Deal). Sab best-effort: fail ho to app ko koi farak nahi.
import { supabase } from "../supabaseClient";

export const notifyAlert = (kind, ref, term) => {
  try { supabase.functions.invoke("send-alert-push", { body: { kind, ref: ref == null ? null : String(ref), term: term || null } }).catch(() => {}); } catch {}
};
export const DEFAULT_PREFS = { bids: true, need: true, searches: true, deals: true };
export async function loadAlertPrefs(userId) {
  if (!userId) return DEFAULT_PREFS;
  const { data } = await supabase.from("alert_prefs").select("bids,need,searches,deals").eq("user_id", userId).maybeSingle();
  return { ...DEFAULT_PREFS, ...(data || {}) };
}
export async function saveAlertPrefs(userId, prefs) {
  const { error } = await supabase.from("alert_prefs").upsert({ user_id: userId, ...prefs, updated_at: new Date().toISOString() });
  return !error;
}
export const toggleWatch = async (productId, price) => {
  const { data, error } = await supabase.rpc("toggle_price_watch", { p_product: String(productId), p_price: Number(price) || null });
  return error ? null : !!data;
};
