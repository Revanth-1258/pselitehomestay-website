'use client';

import React, { useMemo, useState } from 'react';
import { RefreshCw, ChevronLeft, ChevronRight, Download, Ban, CheckCircle2, SlidersHorizontal } from 'lucide-react';
import { ROOM_CATEGORIES, type PmsStoreData, type RoomCategoryId } from '@/lib/pms/types';
import {
  addDaysISO,
  computeDailyCategoryAvailability,
  exportToCsv,
  formatINR,
  todayISO,
} from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<boolean>;
}

/** User-friendly Rates & Stop Sell console with inline rate editing & one-tap Open/Closed toggles. */
export const PmsAvailabilityView: React.FC<Props> = ({ store, onAction }) => {
  const [startDate, setStartDate] = useState(todayISO());
  const [days, setDays] = useState(7);
  const [showBulk, setShowBulk] = useState(false);

  const [bulkStart, setBulkStart] = useState(todayISO());
  const [bulkEnd, setBulkEnd] = useState(addDaysISO(todayISO(), 6));
  const [bulkCat, setBulkCat] = useState<string>('ALL');
  const [bulkRate, setBulkRate] = useState('');
  const [bulkStopSell, setBulkStopSell] = useState<'UNCHANGED' | 'OPEN' | 'STOP'>('UNCHANGED');
  const [syncing, setSyncing] = useState(false);

  // Inline rate editor popup
  const [editingCell, setEditingCell] = useState<{ catId: RoomCategoryId; date: string; rate: number } | null>(null);

  const dates = useMemo(
    () => Array.from({ length: days }, (_, i) => addDaysISO(startDate, i)),
    [startDate, days]
  );

  const handleBulkApply = async () => {
    const payload: Record<string, unknown> = { startDate: bulkStart, endDate: bulkEnd, categoryId: bulkCat };
    if (bulkRate.trim() !== '') payload.rateOverride = Number(bulkRate);
    if (bulkStopSell !== 'UNCHANGED') payload.stopSell = bulkStopSell === 'STOP';
    const ok = await onAction('bulk_rate_update', payload);
    if (ok) setShowBulk(false);
  };

  const handleExport = () => {
    const rows: (string | number)[][] = [];
    for (const c of ROOM_CATEGORIES) {
      for (const d of dates) {
        const s = computeDailyCategoryAvailability(store, c.id, d);
        rows.push([c.name, d, s.total, s.available, s.sold, s.ooo, s.occPct, s.rate, s.stopSell ? 'STOP SELL' : 'OPEN']);
      }
    }
    exportToCsv(`ps-elite-rates-${startDate}.csv`, ['Room Type', 'Date', 'Total', 'Free', 'Sold', 'OOO', 'Occ%', 'Rate', 'Status'], rows);
  };

  return (
    <div className="space-y-4">
      {/* Friendly Header Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900">Easy Rates &amp; Stop Sell</h2>
            <p className="text-[11px] text-slate-500">
              Click any <strong>₹ price</strong> to change it for that day, or tap <strong>Open / Stopped</strong> to open or close sales.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowBulk((v) => !v)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 ${showBulk ? 'bg-[#141926] text-[#D4AF37] border-[#141926]' : 'bg-amber-50 text-[#B8860B] border-amber-300'}`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" /> Multi-Day Update
            </button>
            <button type="button" onClick={handleExport} className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold inline-flex items-center gap-1">
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={async () => {
                setSyncing(true);
                await onAction('sync_inventory_to_site', { days: 30 });
                setSyncing(false);
              }}
              className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Push to Website
            </button>
          </div>
        </div>

        {/* Date Picker Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="inline-flex items-center gap-1.5">
            <button type="button" onClick={() => setStartDate(addDaysISO(startDate, -days))} className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50"><ChevronLeft className="w-4 h-4" /></button>
            <input type="date" value={startDate} onChange={(e) => e.target.value && setStartDate(e.target.value)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-xs font-mono font-bold" />
            <button type="button" onClick={() => setStartDate(todayISO())} className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-xs font-bold text-slate-700 hover:bg-slate-200">Today</button>
            <button type="button" onClick={() => setStartDate(addDaysISO(startDate, days))} className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50"><ChevronRight className="w-4 h-4" /></button>
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs font-bold bg-white ml-1">
              <option value={7}>7 Days</option>
              <option value={10}>10 Days</option>
              <option value={14}>14 Days</option>
            </select>
          </div>
          <div className="flex items-center gap-3 text-[10px] font-bold text-slate-600">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Plenty free</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> 1 left</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Full / Stopped</span>
          </div>
        </div>

        {/* Collapsible Simple Bulk Editor */}
        {showBulk && (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end text-xs">
            <div><label className="text-[10px] font-bold uppercase text-slate-600 block mb-1">From</label><input type="date" value={bulkStart} onChange={(e) => setBulkStart(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white font-mono" /></div>
            <div><label className="text-[10px] font-bold uppercase text-slate-600 block mb-1">To</label><input type="date" value={bulkEnd} onChange={(e) => setBulkEnd(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white font-mono" /></div>
            <div><label className="text-[10px] font-bold uppercase text-slate-600 block mb-1">Room Type</label><select value={bulkCat} onChange={(e) => setBulkCat(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white font-bold"><option value="ALL">All Categories</option>{ROOM_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
            <div><label className="text-[10px] font-bold uppercase text-slate-600 block mb-1">New Rate (₹)</label><input type="number" placeholder="Leave blank" value={bulkRate} onChange={(e) => setBulkRate(e.target.value)} className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white font-mono" /></div>
            <div><label className="text-[10px] font-bold uppercase text-slate-600 block mb-1">Sales Status</label><select value={bulkStopSell} onChange={(e) => setBulkStopSell(e.target.value as typeof bulkStopSell)} className="w-full px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white font-bold"><option value="UNCHANGED">Keep Same</option><option value="OPEN">Open Sales</option><option value="STOP">Stop Sell</option></select></div>
            <button type="button" onClick={handleBulkApply} className="py-2 px-4 rounded-lg bg-[#141926] text-[#D4AF37] font-extrabold uppercase text-[11px]">Apply Now</button>
          </div>
        )}
      </div>

      {/* Super Clear Room-Type Rows */}
      <div className="space-y-3">
        {ROOM_CATEGORIES.map((cat) => (
          <div key={cat.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold border ${cat.badgeBg}`}>{cat.shortName}</span>
                <span className="text-xs font-extrabold text-slate-900">{cat.name}</span>
              </div>
              <span className="text-[11px] text-slate-500">Default rate: <strong className="font-mono text-slate-800">{formatINR(cat.baseRate)}/nt</strong></span>
            </div>

            <div className="overflow-x-auto">
              <div className="grid gap-2 p-3" style={{ gridTemplateColumns: `repeat(${dates.length}, minmax(120px, 1fr))` }}>
                {dates.map((d) => {
                  const s = computeDailyCategoryAvailability(store, cat.id, d);
                  const dt = new Date(d + 'T00:00:00');
                  const isToday = d === todayISO();
                  const isWeekend = dt.getDay() === 0 || dt.getDay() === 6;
                  const cardTone = s.stopSell
                    ? 'border-rose-300 bg-rose-50/70'
                    : s.available === 0
                      ? 'border-rose-200 bg-rose-50/40'
                      : s.available === 1
                        ? 'border-amber-300 bg-amber-50/50'
                        : 'border-emerald-200 bg-emerald-50/30';

                  return (
                    <div key={d} className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 transition-all ${cardTone} ${isToday ? 'ring-2 ring-[#D4AF37]/70' : ''}`}>
                      {/* Date Heading */}
                      <div className="flex items-center justify-between text-[10px]">
                        <span className={`font-extrabold ${isWeekend ? 'text-rose-600' : 'text-slate-600'}`}>
                          {dt.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })}
                        </span>
                        {isToday && <span className="px-1 rounded bg-[#141926] text-[#D4AF37] text-[8px] font-bold">TODAY</span>}
                      </div>

                      {/* Big Clear Free Count */}
                      <div>
                        <div className="flex items-baseline justify-between">
                          <span className={`text-xl font-extrabold font-mono ${s.stopSell || s.available === 0 ? 'text-rose-600' : s.available === 1 ? 'text-amber-700' : 'text-emerald-700'}`}>
                            {s.available}
                          </span>
                          <span className="text-[10px] font-bold text-slate-500">free of {s.total}</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-white/80 mt-1 overflow-hidden">
                          <div
                            className={`h-full ${s.stopSell || s.available === 0 ? 'bg-rose-500' : s.available === 1 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                            style={{ width: `${s.total > 0 ? Math.max(8, Math.round((s.available / s.total) * 100)) : 0}%` }}
                          />
                        </div>
                        <div className="text-[9px] text-slate-500 mt-1">Sold: {s.sold}{s.ooo > 0 ? ` · OOO: ${s.ooo}` : ''}</div>
                      </div>

                      {/* Editable Price Button */}
                      <button
                        type="button"
                        onClick={() => setEditingCell({ catId: cat.id, date: d, rate: s.rate })}
                        className="w-full py-1 rounded-lg bg-white border border-slate-200 hover:border-[#B8860B] font-mono font-extrabold text-xs text-slate-900"
                        title="Click to edit rate for this date"
                      >
                        {formatINR(s.rate)}
                      </button>

                      {/* One-Tap Open / Stop Sell Toggle */}
                      <button
                        type="button"
                        onClick={() => onAction('toggle_stop_sell', { date: d, categoryId: cat.id, stopSell: !s.stopSell })}
                        className={`w-full py-1 rounded-lg text-[10px] font-extrabold uppercase inline-flex items-center justify-center gap-1 transition-colors ${
                          s.stopSell
                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        {s.stopSell ? <><Ban className="w-3 h-3" /> Stopped</> : <><CheckCircle2 className="w-3 h-3" /> Open</>}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Inline Rate Edit Modal */}
      {editingCell && (
        <div className="fixed inset-0 z-[210] bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setEditingCell(null)}>
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xs p-5 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-extrabold text-sm text-slate-900">Update Rate</h3>
            <p className="text-slate-500">{ROOM_CATEGORIES.find((c) => c.id === editingCell.catId)?.name} · <strong className="font-mono">{editingCell.date}</strong></p>
            <input
              type="number"
              step={50}
              min={0}
              autoFocus
              value={editingCell.rate}
              onChange={(e) => setEditingCell({ ...editingCell, rate: Number(e.target.value) })}
              className="w-full px-3 py-2.5 border border-slate-300 rounded-xl font-mono font-extrabold text-base"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setEditingCell(null)} className="px-3 py-2 rounded-lg border border-slate-300 font-bold">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  const ok = await onAction('bulk_rate_update', {
                    startDate: editingCell.date,
                    endDate: editingCell.date,
                    categoryId: editingCell.catId,
                    rateOverride: editingCell.rate,
                  });
                  if (ok) setEditingCell(null);
                }}
                className="px-4 py-2 rounded-lg bg-[#141926] text-[#D4AF37] font-extrabold"
              >
                Save Price
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
