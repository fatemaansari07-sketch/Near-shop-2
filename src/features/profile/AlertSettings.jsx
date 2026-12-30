import React, { useEffect, useState } from "react";
import { pushSupported, pushPermission, enablePush } from "../../lib/push";
import { loadAlertPrefs, saveAlertPrefs, DEFAULT_PREFS } from "../../lib/alerts";

const ROWS = [
  ["deals", "🔥 Deal / price kam hone par", "Jin shops ko follow kiya ya jin products par 🔔 lagaya"],
  ["bids", "🔔 Naya Bid (shopkeeper)", "Aapki shop ki category + city ka bid aaye"],
  ["need", "🛒 Naya Need It (shopkeeper)", "Koi aapki category ka saaman maange"],
  ["searches", "🔍 Kisi ne product dhundha (shopkeeper)", "Aapke paas wala product koi search kare"],
];
export default function AlertSettings({ user }) {
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [perm, setPerm] = useState(pushPermission());
  const [msg, setMsg] = useState("");
  useEffect(() => { let on = true; loadAlertPrefs(user?.id).then((p) => on && setPrefs(p)).catch(() => {}); return () => { on = false; }; }, [user?.id]);
  const flip = async (k) => { const next = { ...prefs, [k]: !prefs[k] }; setPrefs(next); const ok = await saveAlertPrefs(user.id, next); if (!ok) { setPrefs(prefs); setMsg("Save nahi hua, dobara try karein."); } else setMsg(""); };
  const turnOn = async () => { try { await enablePush(); setPerm("granted"); setMsg("Push on ho gaya ✅"); } catch (e) { setMsg(e?.message || "Push on nahi hua."); } };
  return <div data-testid="alert-settings" className="mx-4 mt-4 bg-white rounded-2xl border border-gray-100 p-4">
    <div className="font-extrabold text-sm">🔔 Notification settings</div>
    {pushSupported() && perm !== "granted" && <button onClick={turnOn} className="mt-2 w-full rounded-lg bg-violet-600 text-white text-xs font-bold py-2.5">Phone par notification on karo</button>}
    {perm === "granted" && <div className="text-[11px] text-emerald-600 font-bold mt-1">Phone push on hai ✅</div>}
    {perm === "denied" && <div className="text-[11px] text-red-500 mt-1">Browser me notification block hai — site settings se allow karein.</div>}
    <div className="mt-2 divide-y divide-gray-50">
      {ROWS.map(([k, t, d]) => <div key={k} className="flex items-center justify-between gap-3 py-2.5"><div className="min-w-0"><div className="text-xs font-bold">{t}</div><div className="text-[10px] text-gray-400">{d}</div></div>
        <button role="switch" aria-checked={prefs[k]} data-testid={`alert-${k}`} onClick={() => flip(k)} className={`w-11 h-6 rounded-full shrink-0 relative transition ${prefs[k] ? "bg-emerald-500" : "bg-gray-300"}`}><span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${prefs[k] ? "left-[22px]" : "left-0.5"}`} /></button></div>)}
    </div>
    {msg && <div className="text-[11px] font-bold text-violet-700 mt-1">{msg}</div>}
  </div>;
}
