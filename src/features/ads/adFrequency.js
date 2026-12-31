import { supabase } from "../../supabaseClient";

export const DEFAULT_AD_FREQUENCY = {
  enabled: true,
  min_interval_minutes: 10,
  daily_max: 30,
  placements: Object.fromEntries([
    "home", "banner", "feed", "deals", "popup", "search_inline",
    "product", "out_of_stock", "price_compare", "order_done", "search"
  ].map((key) => [key, true]))
};

let settingsCache = { at: 0, value: null, promise: null };
export async function loadAdFrequency(force = false) {
  if (!force && settingsCache.value && Date.now() - settingsCache.at < 60000) return settingsCache.value;
  if (!settingsCache.promise) {
    settingsCache.promise = supabase.from("platform_settings").select("settings").eq("id", "ad_frequency").maybeSingle()
      .then(({ data, error }) => {
        if (error) throw error;
        const raw = data?.settings || {};
        const value = {
          ...DEFAULT_AD_FREQUENCY,
          ...raw,
          min_interval_minutes: Math.max(0, Math.min(1440, Number(raw.min_interval_minutes ?? DEFAULT_AD_FREQUENCY.min_interval_minutes) || 0)),
          daily_max: Math.max(0, Math.min(500, Number(raw.daily_max ?? DEFAULT_AD_FREQUENCY.daily_max) || 0)),
          placements: { ...DEFAULT_AD_FREQUENCY.placements, ...(raw.placements || {}) }
        };
        settingsCache = { at: Date.now(), value, promise: null };
        return value;
      }).catch(() => {
        settingsCache = { at: Date.now(), value: DEFAULT_AD_FREQUENCY, promise: null };
        return DEFAULT_AD_FREQUENCY;
      });
  }
  return settingsCache.promise;
}

// Server is the source of truth for signed-in users. No client-supplied count is trusted.
// A view the server already approved is remembered for this session, so going Home -> Deals -> Home
// does not hide the ad again (the server would call it a duplicate view).
const approvedViews = new Map();
export async function authorizeAdEvent(ad, event, placement) {
  if (!ad?.id || !["view", "click"].includes(event)) return false;
  const source = ["advertiser", "admin_campaign", "network"].includes(ad._source) ? ad._source : "app";
  const slot = placement || ad.delivery_placement || "feed";
  const vkey = `${source}|${ad.id}|${slot}`;
  if (event === "view" && Date.now() - (approvedViews.get(vkey) || 0) < 25 * 60 * 1000) return true;
  const ok = await authorizeFresh(ad, event, slot, source);
  if (ok && event === "view") approvedViews.set(vkey, Date.now());
  return ok;
}
async function authorizeFresh(ad, event, slot, source) {
  try {
    const { data: authData } = await supabase.auth.getSession();
    if (!authData?.session?.user) return false;
    const { data, error } = await supabase.rpc("nearshop_ad_frequency_gate", {
      p_ad_id: ad.id,
      p_event: event,
      p_placement: slot,
      p_source: source
    });
    if (error || !data?.allowed) return false;

    // Advertiser billing is recorded only after the server has approved this event.
    if (source === "advertiser") {
      const { error: trackError } = await supabase.rpc("track_advertiser_campaign", { p_id: ad.id, p_event: event, p_placement: slot });
      return !trackError;
    }
    if (source === "admin_campaign") {
      const { error: trackError } = await supabase.rpc("track_admin_campaign", { p_id: ad.id, p_event: event });
      return !trackError;
    }
    return true; // App-ad counters are incremented atomically inside the gate RPC.
  } catch {
    // Fail closed: never bill or count an impression when server verification is unavailable.
    return false;
  }
}

export async function trackAdEvent(ad, event, placement) {
  return authorizeAdEvent(ad, event, placement);
}
