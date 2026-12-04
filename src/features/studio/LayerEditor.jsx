import React from "react";
import { Copy, Trash2 } from "lucide-react";
import { BG_SWATCHES, FONTS, SHAPES, SWATCHES } from "./overlay";

const Range = ({ label, value, min, max, step = 0.01, onChange, fmt = (v) => v }) => <label className="block text-[10px] font-semibold text-slate-300"><div className="flex justify-between"><span>{label}</span><span className="text-slate-500">{fmt(value)}</span></div><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-violet-500" /></label>;
const dot = (c, on, onClick, key) => <button key={key} onClick={onClick} aria-label={String(c)} className={`h-7 w-7 shrink-0 rounded-full border-2 ${on ? "border-violet-400" : "border-white/20"}`} style={{ background: c === "$accent" ? "linear-gradient(135deg,#d4a94f,#e11d48)" : c || "repeating-conic-gradient(#555 0 25%,#999 0 50%) 0 0/8px 8px" }} />;

// Editor for one text / badge layer (shared by the photo and the video studio). `total` => show timing sliders (video).
export default function LayerEditor({ layer, onChange, onDelete, onDuplicate, total }) {
  if (!layer) return <div className="text-[11px] text-slate-400">Preview me kisi text par tap karein, ya upar se naya jodein. Text ko ungli se kahin bhi khiskaya ja sakta hai.</div>;
  const set = (p) => onChange({ ...layer, ...p });
  return <div className="space-y-2.5" data-testid="layer-editor">
    {layer.kind !== "brand" && <textarea value={layer.text} onChange={(e) => set({ text: e.target.value.slice(0, 120) })} rows={2} data-testid="layer-text" className="w-full rounded-xl bg-white/10 px-3 py-2 text-sm text-white outline-none" />}
    {layer.kind === "brand" && <div className="rounded-xl bg-white/5 px-3 py-2 text-[11px] font-bold text-slate-300">📍 NearShop logo — ungli se khiskao, size/ghumao neeche se</div>}
    <div className="grid grid-cols-2 gap-x-4 gap-y-2">
      <Range label="Size" value={layer.size} min={0.02} max={0.28} fmt={(v) => `${Math.round(v * 100)}`} onChange={(v) => set({ size: v })} />
      <Range label="Ghumao" value={layer.rotate || 0} min={-45} max={45} step={1} fmt={(v) => `${v}°`} onChange={(v) => set({ rotate: v })} />
      {total != null && <><Range label="Start" value={+Math.min(layer.start ?? 0, total).toFixed(1)} min={0} max={Math.max(1, total)} step={0.1} fmt={(v) => `${v}s`} onChange={(v) => set({ start: Math.min(v, (layer.end ?? total) - 0.3) })} /><Range label="End" value={+Math.min(layer.end ?? total, total).toFixed(1)} min={0} max={Math.max(1, total)} step={0.1} fmt={(v) => `${v}s`} onChange={(v) => set({ end: Math.max(v, (layer.start ?? 0) + 0.3) })} /></>}
    </div>
    {layer.kind !== "brand" && <div className="flex gap-1.5 overflow-x-auto pb-1">{FONTS.map((f) => <button key={f.id} onClick={() => set({ font: f.id })} className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-bold ${layer.font === f.id ? "bg-white text-slate-950" : "bg-white/5 text-slate-300"}`} style={{ fontFamily: f.css }}>{f.name}</button>)}<button onClick={() => set({ bold: !layer.bold })} className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-black ${layer.bold ? "bg-white text-slate-950" : "bg-white/5 text-slate-300"}`}>Bold</button></div>}
    {layer.kind === "badge" && <div className="flex gap-1.5">{SHAPES.map(([id, l]) => <button key={id} onClick={() => set({ shape: id })} className={`rounded-full px-3 py-1.5 text-[10px] font-bold ${layer.shape === id ? "bg-white text-slate-950" : "bg-white/5 text-slate-300"}`}>{l}</button>)}</div>}
    {layer.kind !== "brand" && <><div><div className="mb-1 text-[10px] font-semibold text-slate-400">Text colour</div><div className="flex gap-1.5 overflow-x-auto">{SWATCHES.map((c) => dot(c, layer.color === c, () => set({ color: c }), c))}</div></div>
    <div><div className="mb-1 text-[10px] font-semibold text-slate-400">Background {layer.kind === "badge" ? "(shape colour)" : "(optional)"}</div><div className="flex gap-1.5 overflow-x-auto">{BG_SWATCHES.map((c) => dot(c, (layer.bg || null) === c, () => set({ bg: c, glow: undefined }), String(c)))}</div></div></>}
    <div className="flex gap-2"><button onClick={onDuplicate} className="flex items-center gap-1 rounded-xl bg-white/5 px-3 py-2 text-[10px] font-black"><Copy size={13} />Copy</button><button onClick={onDelete} data-testid="layer-delete" className="flex items-center gap-1 rounded-xl bg-red-500/15 px-3 py-2 text-[10px] font-black text-red-300"><Trash2 size={13} />Delete</button></div>
  </div>;
}
