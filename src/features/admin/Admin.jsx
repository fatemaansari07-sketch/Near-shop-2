import React, { useState, useMemo, useEffect } from "react";
import { supabase } from "../../supabaseClient";
import EmergencyAdmin from "../emergency/EmergencyAdmin";
import FeatureAndPlanAdmin from "./FeatureAndPlanAdmin";
import AdsAdmin from "./AdsAdmin";
import ServicesAdmin from "../services/ServicesAdmin";
import LocalBusinessAdmin from "../localBusiness/LocalBusinessAdmin";
import CampaignAdmin from "./CampaignAdmin";
import AdvertiserAdmin from "./AdvertiserAdmin";
import { DEFAULT_PLATFORM_PRICING, mergePricingSettings } from "../promotions/pricingConfig";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell } from "recharts";
import { formatINR, scopeLabel, aggregateByProduct, CATEGORIES, timeAgo } from "../../data/mockData";
import { Search, MapPin, ScanLine, Flame, Megaphone, Trophy, HomeIcon, User, Plus, Store, Phone, MessageCircle, Navigation, Star, TrendingUp, Gavel, Gift, UsersIcon, ShieldCheck, X, ChevronRight, Check, Ban, Unlock, Zap, Calendar, Award, Share2, ArrowLeft, Camera, IndianRupee, BarChart3, PieIcon, Package, Clock, Send, Lock, Trash2, Printer, Receipt, ShoppingCart, History, Key, Database, Download, LogOut, Minus, Mic, Wifi, Bell, Timer, CircleDollarSign, BadgePercent } from "../../shared/icons";

const PIE_COLORS = ["#7C3AED", "#F97316", "#10B981", "#3B82F6", "#EC4899", "#F59E0B"];

export function AdminPanel({ shops, users, bids, salesLog, blockedList, adminPassword, onSavePricing, emergencyServices = [], onVerifyEmergency, onRejectEmergency, onAddEmergency, onBlockShop, onUnblockShop, onBlockUser, onUnblockUser, onLogout }) {
  const [tab, setTab] = useState("overview");
  const [pricing, setPricing] = useState(DEFAULT_PLATFORM_PRICING);
  const [pricingBusy, setPricingBusy] = useState(false);
  const [pricingMessage, setPricingMessage] = useState("");
  useEffect(() => {
    let live = true;
    supabase.from("platform_settings").select("settings").eq("id", "pricing").maybeSingle().then(({ data }) => {
      if (live && data?.settings) setPricing(mergePricingSettings(data.settings));
    });
    return () => { live = false; };
  }, []);
  const updatePrice = (group, key, value) => setPricing(prev => ({ ...prev, [group]: { ...prev[group], [key]: Math.max(0, Number(value) || 0) } }));
  const savePricing = async () => {
    setPricingBusy(true); setPricingMessage("");
    const result = await onSavePricing?.(pricing, adminPassword);
    setPricingBusy(false);
    setPricingMessage(result ? "Pricing save ho gayi. Naye campaigns par updated rates lagenge." : "Save nahi hua. Migration aur admin password/RPC check karein.");
  };

  const areaDemand = useMemo(() => {
    const counts = {};
    bids.forEach((b) => { counts[b.area] = (counts[b.area] || 0) + 1; });
    shops.forEach((s) => { counts[s.area] = (counts[s.area] || 0) + 0.3; });
    return Object.entries(counts).map(([area, count]) => ({ area, requests: Math.round(count * 10) / 10 }));
  }, [bids, shops]);

  const categoryDist = useMemo(() => {
    const counts = {};
    shops.forEach((s) => { counts[s.category] = (counts[s.category] || 0) + 1; });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [shops]);

  const topShops = useMemo(() => [...shops].sort((a, b) => b.rating - a.rating).slice(0, 5), [shops]);

  return (
    <div className="pb-24 min-h-screen bg-gray-50">
      <div className="bg-gradient-to-br from-violet-600 to-indigo-700 px-5 pt-6 pb-6 rounded-b-3xl text-white flex justify-between items-start">
        <div>
          <div className="text-2xl font-extrabold">Admin Panel</div>
          <div className="text-white/80 text-sm">Platform management</div>
        </div>
        <button onClick={onLogout} className="text-xs bg-white/20 px-3 py-1.5 rounded-full">Logout</button>
      </div>

      <div className="px-5 mt-4 flex gap-2 overflow-x-auto pb-1">
        {["overview", "shops", "users", "emergency", "intelligence", "pricing", "features", "ads", "campaigns", "advertisers", "services", "business"].map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-2 rounded-full text-xs font-semibold capitalize whitespace-nowrap ${tab === t ? "bg-violet-600 text-white" : "bg-white text-gray-500 border border-gray-200"}`}>{t}</button>
        ))}
      </div>

      {tab === "overview" && (
        <div className="px-5 mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl p-4 bg-gradient-to-br from-violet-500 to-purple-600 text-white"><div className="text-2xl font-extrabold">{shops.length}</div><div className="text-xs opacity-90">Shops</div></div>
          <div className="rounded-2xl p-4 bg-gradient-to-br from-teal-500 to-cyan-600 text-white"><div className="text-2xl font-extrabold">{shops.reduce((a, s) => a + s.products.length, 0)}</div><div className="text-xs opacity-90">Products</div></div>
          <div className="rounded-2xl p-4 bg-gradient-to-br from-orange-400 to-red-500 text-white"><div className="text-2xl font-extrabold">{users.length}</div><div className="text-xs opacity-90">Users</div></div>
          <div className="rounded-2xl p-4 bg-gradient-to-br from-rose-500 to-pink-600 text-white"><div className="text-2xl font-extrabold">{blockedList.phones.length}</div><div className="text-xs opacity-90">Blocked</div></div>
        </div>
      )}

      {tab === "shops" && (
        <div className="px-5 mt-4 space-y-3">
          {shops.map((s) => (
            <div key={s.id} className="bg-white rounded-2xl p-4 border border-gray-100">
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-bold text-sm text-gray-900">{s.name}</div>
                  <div className="text-xs text-gray-400">{s.area} · {s.phone}</div>
                </div>
                {s.isBlocked ? (
                  <span className="text-[10px] font-bold text-red-500 bg-red-50 px-2 py-1 rounded-full">BLOCKED</span>
                ) : (
                  <span className="text-[10px] font-bold text-emerald-500 bg-emerald-50 px-2 py-1 rounded-full">LIVE</span>
                )}
              </div>
              <div className="flex gap-2 mt-3">
                {s.isBlocked ? (
                  <button onClick={() => onUnblockShop(s.id)} className="flex-1 flex items-center justify-center gap-1 bg-emerald-50 text-emerald-600 text-xs font-semibold py-2 rounded-lg"><Unlock size={13} /> Unblock</button>
                ) : (
                  <button onClick={() => onBlockShop(s.id)} className="flex-1 flex items-center justify-center gap-1 bg-red-50 text-red-500 text-xs font-semibold py-2 rounded-lg"><Ban size={13} /> Block (rule violation)</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "users" && (
        <div className="px-5 mt-4 space-y-3">
          {users.map((u) => (
            <div key={u.id} className="bg-white rounded-2xl p-4 border border-gray-100">
              <div className="flex justify-between items-start">
                <div>
                  <div className="font-bold text-sm text-gray-900">{u.name}</div>
                  <div className="text-xs text-gray-400">{u.phone ? `+91 ${u.phone}` : (u.email || "Google user")}</div>
                </div>
                {u.isBlocked ? (
                  <span className="text-[10px] font-bold text-red-500 bg-red-50 px-2 py-1 rounded-full">BLOCKED</span>
                ) : (
                  <span className="text-[10px] font-bold text-emerald-500 bg-emerald-50 px-2 py-1 rounded-full">ACTIVE</span>
                )}
              </div>
              <div className="text-[11px] text-gray-400 mt-1">Blocking bhi unke phone/address ko block karega — naya account nahi ban payega.</div>
              <div className="flex gap-2 mt-3">
                {u.isBlocked ? (
                  <button onClick={() => onUnblockUser(u.id)} className="flex-1 flex items-center justify-center gap-1 bg-emerald-50 text-emerald-600 text-xs font-semibold py-2 rounded-lg"><Unlock size={13} /> Unblock</button>
                ) : (
                  <button onClick={() => onBlockUser(u.id)} className="flex-1 flex items-center justify-center gap-1 bg-red-50 text-red-500 text-xs font-semibold py-2 rounded-lg"><Ban size={13} /> Block user</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "features" && <FeatureAndPlanAdmin adminPassword={adminPassword} users={users} />}
      {tab === "ads" && <AdsAdmin adminPassword={adminPassword} shops={shops} />}
      {tab === "services" && <ServicesAdmin adminPassword={adminPassword} />}
      {tab === "business" && <LocalBusinessAdmin adminPassword={adminPassword} />}
      {tab === "campaigns" && <CampaignAdmin adminPassword={adminPassword} shops={shops} />}
      {tab === "advertisers" && <AdvertiserAdmin adminPassword={adminPassword} users={users} />}

      {tab === "emergency" && <EmergencyAdmin adminPassword={adminPassword} services={emergencyServices} onVerify={onVerifyEmergency} onReject={onRejectEmergency} onAdd={onAddEmergency} />}

      {tab === "intelligence" && (
        <div className="px-5 mt-4 space-y-4">
          <div className="bg-white rounded-2xl p-4 border border-gray-100">
            <div className="font-bold text-sm mb-2 flex items-center gap-2"><BarChart3 size={16} className="text-violet-600" /> Area-wise demand</div>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={areaDemand}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="area" tick={{ fontSize: 9 }} />
                  <YAxis tick={{ fontSize: 9 }} />
                  <Tooltip />
                  <Bar dataKey="requests" fill="#7C3AED" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="text-[11px] text-gray-400 mt-1">Kaha kis area me sabse jyada demand/requests aa rahe hain.</div>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-gray-100">
            <div className="font-bold text-sm mb-2 flex items-center gap-2"><PieIcon size={16} className="text-violet-600" /> Category-wise shop distribution</div>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={categoryDist} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70}>
                    {categoryDist.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-gray-100">
            <div className="font-bold text-sm mb-2 flex items-center gap-2"><Award size={16} className="text-amber-500" /> Top performing shops</div>
            {topShops.map((s, i) => (
              <div key={s.id} className="flex justify-between items-center py-1.5 text-sm">
                <span className="text-gray-600">{i + 1}. {s.name} <span className="text-gray-400 text-xs">({s.area})</span></span>
                <span className="font-semibold text-amber-500 flex items-center gap-1"><Star size={12} fill="currentColor" /> {s.rating}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {tab === "pricing" && <div className="px-5 mt-4 space-y-4">
        <div className="bg-white border rounded-2xl p-4">
          <div className="font-extrabold text-sm">Platform Ads & Pricing Control</div>
          <div className="text-[11px] text-gray-500 mt-1">Yahan badle rates naye promotions/broadcasts par apply honge. Purane active campaigns ka paid amount nahi badlega.</div>
        </div>
        <div className="bg-white border rounded-2xl p-4 space-y-3">
          <div className="font-bold text-sm">Promotion options (₹ / 24 hours)</div>
          {Object.entries(pricing.promotions).map(([key,val]) => <label key={key} className="flex items-center justify-between gap-3 text-xs"><span className="capitalize">{key.replaceAll("_"," ")}</span><input type="number" min="0" value={val} onChange={e=>updatePrice("promotions",key,e.target.value)} className="w-24 border rounded-lg px-2 py-2 text-right"/></label>)}
        </div>
        <div className="bg-white border rounded-2xl p-4 space-y-3">
          <div className="font-bold text-sm">Geography targeting (₹ / campaign)</div>
          {Object.entries(pricing.geography).map(([key,val]) => <label key={key} className="flex items-center justify-between gap-3 text-xs"><span className="capitalize">{key}</span><input type="number" min="0" value={val} onChange={e=>updatePrice("geography",key,e.target.value)} className="w-24 border rounded-lg px-2 py-2 text-right"/></label>)}
        </div>
        <div className="bg-white border rounded-2xl p-4 space-y-3">
          <div className="font-bold text-sm">Search Ads pricing (₹ / 24 hours)</div>
          {Object.entries(pricing.searchAds).map(([key,val]) => <label key={key} className="flex items-center justify-between gap-3 text-xs"><span className="capitalize">{key}</span><input type="number" min="0" value={val} onChange={e=>updatePrice("searchAds",key,e.target.value)} className="w-24 border rounded-lg px-2 py-2 text-right"/></label>)}
        </div>
        <div className="bg-white border rounded-2xl p-4 space-y-3">
          <div className="font-bold text-sm">Wholesale pricing</div>
          {Object.entries(pricing.wholesale).map(([key,val]) => <label key={key} className="flex items-center justify-between gap-3 text-xs"><span>{key.replaceAll("_"," ")}</span><input type="number" min="0" value={val} onChange={e=>updatePrice("wholesale",key,e.target.value)} className="w-24 border rounded-lg px-2 py-2 text-right"/></label>)}
        </div>
        <div className="bg-white border rounded-2xl p-4 space-y-3">
          <div className="font-bold text-sm">Broadcast & Membership pricing</div>
          {Object.entries(pricing.broadcast).map(([key,val]) => <label key={key} className="flex items-center justify-between gap-3 text-xs"><span>{key.replaceAll("_"," ")}</span><input type="number" min="0" value={val} onChange={e=>updatePrice("broadcast",key,e.target.value)} className="w-24 border rounded-lg px-2 py-2 text-right"/></label>)}
          {Object.entries(pricing.membership).map(([key,val]) => <label key={key} className="flex items-center justify-between gap-3 text-xs"><span>{key.replaceAll("_"," ")}</span><input type="number" min="0" value={val} onChange={e=>updatePrice("membership",key,e.target.value)} className="w-24 border rounded-lg px-2 py-2 text-right"/></label>)}
        </div>
        <div className="bg-white border rounded-2xl p-4 space-y-3">
          <div className="font-bold text-sm">External Brand Advertising (₹)</div>
          {Object.entries(pricing.externalAds || {}).map(([key,val]) => <label key={key} className="flex items-center justify-between gap-3 text-xs"><span>{key.toUpperCase()} {key==="cpm"?"per 1,000 views":"per click"}</span><input type="number" min="0.1" step="0.1" value={val} onChange={e=>updatePrice("externalAds",key,e.target.value)} className="w-24 border rounded-lg px-2 py-2 text-right"/></label>)}
        </div>
        <div className="bg-white border rounded-2xl p-4 space-y-3">
          <div className="font-bold text-sm">Other platform fees</div>
          {Object.entries(pricing.misc).map(([key,val]) => <label key={key} className="flex items-center justify-between gap-3 text-xs"><span>{key.replaceAll("_"," ")}</span><input type="number" min="0" value={val} onChange={e=>updatePrice("misc",key,e.target.value)} className="w-24 border rounded-lg px-2 py-2 text-right"/></label>)}
        </div>
        {pricingMessage && <div className="text-xs bg-slate-100 rounded-xl p-3">{pricingMessage}</div>}
        <button disabled={pricingBusy} onClick={savePricing} className="w-full bg-violet-600 disabled:opacity-50 text-white rounded-xl py-3 font-bold">{pricingBusy?"Saving...":"Save all pricing settings"}</button>
      </div>}
    </div>
  );
}

/* ============================================================================
   FILE: App.jsx  (root component — wires everything above together)
   Now backed by Supabase: shops/products/reviews/bids/offers/feed/sales/
   licenses/blocked-list/users all live in Postgres. Local React state is
   just a cache of what's in the DB, refreshed on load and updated after
   every write.
============================================================================ */

