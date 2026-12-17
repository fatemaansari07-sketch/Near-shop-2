import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabaseClient";

export const DEFAULT_AD_FREQUENCY = {
  enabled: true,
  min_interval_minutes: 30,
  daily_max: 8,
  placements: Object.fromEntries([
    "home", "banner", "feed", "deals", "popup", "search_inline",
    "product", "out_of_stock", "price_compare", "order_done"
  ].map((key) => [key, true]))
};

let settingsCache = { at: 0, value: null, promise: null };
export async function loadAdFrequency(force = false) {
  if (!force && settingsCache.value && Date.now() - settingsCache.at < 60000) return settingsCache.value;
  if (!settingsCache.promise) {
    settingsCache.promise = supabase.from("platform_settings").select("settings").eq("id", "ad_frequency").maybeSingle()
      .then(({ data }) => {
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

function storageKey() { return `nearshop_ad_frequency_${new Date().toISOString().slice(0, 10)}`; }
function readUsage() {
  try { return JSON.parse(localStorage.getItem(storageKey()) || "{}"); } catch { return {}; }
}
export function canShowAdNow(settings, placement) {
  if (settings?.placements?.[placement] === false) return false;
  if (!settings?.enabled) return true;
  const usage = readUsage();
  if (Number(settings.daily_max) > 0 && Number(usage.count || 0) >= Number(settings.daily_max)) return false;
  const gap = Number(settings.min_interval_minutes || 0) * 60000;
  return !usage.lastAt || Date.now() - Number(usage.lastAt) >= gap;
}
export function recordAdImpression() {
  try {
    const usage = readUsage();
    localStorage.setItem(storageKey(), JSON.stringify({ count: Number(usage.count || 0) + 1, lastAt: Date.now() }));
  } catch {}
}

export function useAdFrequency(placement) {
  const [state, setState] = useState({ settings: DEFAULT_AD_FREQUENCY, loaded: false, allowed: true });
  const refresh = useCallback(async () => {
    const settings = await loadAdFrequency();
    setState({ settings, loaded: true, allowed: canShowAdNow(settings, placement) });
  }, [placement]);
  useEffect(() => { refresh(); }, [refresh]);
  const record = useCallback(() => {
    recordAdImpression();
    refresh();
  }, [refresh]);
  return { ...state, record };
}
