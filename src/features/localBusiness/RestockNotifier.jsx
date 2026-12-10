import React, { useEffect, useRef, useState } from "react";
import { supabase } from "../../supabaseClient";
import { usePlatformFeatures } from "../../lib/platform";

// Global in-app alerts for Local Business: customer -> "Momos ab available hai 🎉", shopkeeper -> "Nayi Notify Me request".
// Realtime when available, plus a 60s refresh as a safety net. Tap opens the product (?shop=&product=).
function RestockNotifierInner({ user }) {
  const [items, setItems] = useState([]); const [toast, setToast] = useState(null); const seen = useRef(null);
  const uid = user?.id;
  const load = async () => {
    if (!uid) return;
    const { data, error } = await supabase.from("local_business_notifications").select("*").eq("is_read", false).order("created_at", { ascending: false }).limit(10);
    if (error) return; const rows = data || []; setItems(rows);
    if (seen.current === null) { seen.current = new Set(rows.map(r => r.id)); if (rows[0]) setToast(rows[0]); return; }
    const fresh = rows.filter(r => !seen.current.has(r.id)); rows.forEach(r => seen.current.add(r.id)); if (fresh[0]) setToast(fresh[0]);
  };
  useEffect(() => {
    if (!uid) { setItems([]); setToast(null); seen.current = null; return; }
    load(); const t = setInterval(load, 60000);
    let ch; try { ch = supabase.channel(`lbn-${uid}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "local_business_notifications", filter: `user_id=eq.${uid}` }, load).subscribe(); } catch {}
    return () => { clearInterval(t); try { ch && supabase.removeChannel(ch); } catch {} };
  }, [uid]); // eslint-disable-line
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 8000); return () => clearTimeout(t); }, [toast]);
  if (!toast) return null;
  const done = async (open) => {
    const n = toast; setToast(null); setItems(o => o.filter(x => x.id !== n.id));
    await supabase.from("local_business_notifications").update({ is_read: true }).eq("id", n.id);
    if (open && n.shop_id) window.location.href = `${window.location.origin}/?shop=${encodeURIComponent(n.shop_id)}${n.product_id ? `&product=${encodeURIComponent(n.product_id)}` : ""}`;
  };
  return <div className="fixed top-3 left-0 right-0 z-[75] px-4 max-w-md mx-auto" data-testid="restock-toast">
    <div className="w-full bg-white shadow-xl border border-emerald-200 rounded-2xl p-3 flex gap-3 items-center">
      <div className="w-11 h-11 rounded-xl bg-emerald-50 flex items-center justify-center text-xl">{toast.kind === "restocked" ? "🎉" : toast.kind === "special" ? "⭐" : toast.kind === "new_request" ? "🔔" : "ℹ️"}</div>
      <button onClick={() => done(toast.kind !== "new_request")} className="min-w-0 flex-1 text-left"><div className="text-sm font-extrabold truncate text-gray-900">{toast.title}</div><div className="text-[11px] text-gray-500 truncate">{toast.body}{items.length > 1 ? ` · +${items.length - 1} aur` : ""}</div></button>
      <button onClick={() => done(false)} aria-label="Close" className="text-gray-400 text-lg px-1">×</button>
    </div>
  </div>;
}

export default function RestockNotifier(props) { const { isOn } = usePlatformFeatures(); return isOn("lb_notify") ? <RestockNotifierInner {...props} /> : null; }
