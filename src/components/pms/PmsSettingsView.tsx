'use client';

import React, { useState } from 'react';
import { BedDouble, Tag, Package, Shield, Plus, Trash2 } from 'lucide-react';
import {
  PROPERTY_INFO,
  ROOM_CATEGORIES,
  type FolioLineItem,
  type PmsStoreData,
  type RoomCategoryId,
} from '@/lib/pms/types';
import { formatDateTimeDisplay, formatINR, getCategoryMeta } from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<boolean>;
}

export const PmsSettingsView: React.FC<Props> = ({ store, onAction }) => {
  const [tab, setTab] = useState<'rooms' | 'products' | 'discounts' | 'policy' | 'audit'>('rooms');

  // Add Room
  const [rmNum, setRmNum] = useState('');
  const [rmFloor, setRmFloor] = useState('1st Floor');
  const [rmCat, setRmCat] = useState<RoomCategoryId>('standard-room');
  const [rmAC, setRmAC] = useState(true);

  // Add Product
  const [prName, setPrName] = useState('');
  const [prCat, setPrCat] = useState<FolioLineItem['category']>('Add-on');
  const [prPrice, setPrPrice] = useState(300);
  const [prTax, setPrTax] = useState(5);

  // Add Discount
  const [dCode, setDCode] = useState('');
  const [dName, setDName] = useState('');
  const [dType, setDType] = useState<'percent' | 'flat'>('percent');
  const [dVal, setDVal] = useState(10);

  // Settings
  const [ciTime, setCiTime] = useState(store.settings.defaultCheckInTime);
  const [coTime, setCoTime] = useState(store.settings.defaultCheckOutTime);
  const [timingPol, setTimingPol] = useState(store.settings.defaultTimingPolicy);
  const [cancelPol, setCancelPol] = useState(store.settings.cancellationPolicy);
  const [allowOverbook, setAllowOverbook] = useState(store.settings.allowOverbooking);
  const [webSyncCutoff, setWebSyncCutoff] = useState(store.settings.webSyncCutoffDate || '2026-12-30');

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm flex flex-wrap gap-1.5">
        {[
          { id: 'rooms', label: `Physical Rooms (${store.rooms.filter((r) => !r.isPseudo).length})`, icon: BedDouble },
          { id: 'products', label: `Extra Charges (${store.products.length})`, icon: Package },
          { id: 'discounts', label: `Discounts (${store.discounts.length})`, icon: Tag },
          { id: 'policy', label: 'Property & Policies', icon: Shield },
          { id: 'audit', label: `Activity Log (${store.auditLogs.length})`, icon: Shield },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${
              tab === t.id ? 'bg-[#141926] text-[#D4AF37]' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {tab === 'rooms' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end text-xs">
            <div><label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Room #</label><input value={rmNum} onChange={(e) => setRmNum(e.target.value)} placeholder="e.g. 502" className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
            <div><label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Floor</label><input value={rmFloor} onChange={(e) => setRmFloor(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Category</label>
              <select value={rmCat} onChange={(e) => setRmCat(e.target.value as RoomCategoryId)} className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-bold">
                {ROOM_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <label className="flex items-center gap-2 font-bold text-slate-700 pb-2"><input type="checkbox" checked={rmAC} onChange={(e) => setRmAC(e.target.checked)} /> AC Room</label>
            <button type="button" onClick={async () => {
              if (!rmNum.trim()) return;
              const ok = await onAction('save_room', { number: rmNum, floor: rmFloor, categoryId: rmCat, isAC: rmAC });
              if (ok) setRmNum('');
            }} className="py-2 px-4 rounded-lg bg-[#141926] text-[#D4AF37] font-extrabold inline-flex items-center justify-center gap-1"><Plus className="w-3.5 h-3.5" /> Add Room</button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-3">Room #</th><th className="p-3">Category</th><th className="p-3">Floor</th><th className="p-3">AC</th><th className="p-3">Base Rate</th><th className="p-3">Max Guests</th><th className="p-3 text-right">Status</th></tr></thead>
              <tbody className="divide-y divide-slate-200">
                {store.rooms.map((r) => (
                  <tr key={r.id}>
                    <td className="p-3 font-extrabold text-slate-900">{r.number} {r.isPseudo && <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">Pseudo</span>}</td>
                    <td className="p-3 font-semibold">{getCategoryMeta(r.categoryId).name}</td>
                    <td className="p-3">{r.floor}</td>
                    <td className="p-3">{r.isPseudo ? '—' : r.isAC ? 'AC' : 'Non-AC'}</td>
                    <td className="p-3 font-mono">{r.isPseudo ? '—' : formatINR(r.baseRate)}</td>
                    <td className="p-3">{r.isPseudo ? '—' : r.maxGuests}</td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => onAction('save_room', { ...r, active: !r.active })}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${r.active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}
                      >
                        {r.active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'products' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end text-xs">
            <input value={prName} onChange={(e) => setPrName(e.target.value)} placeholder="Item name (e.g. Tea / Coffee)" className="px-3 py-2 border border-slate-300 rounded-lg" />
            <select value={prCat} onChange={(e) => setPrCat(e.target.value as FolioLineItem['category'])} className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white">
              {(['Add-on', 'Extra Bed', 'Early/Late', 'Transport', 'Laundry', 'Misc'] as FolioLineItem['category'][]).map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input type="number" value={prPrice} onChange={(e) => setPrPrice(Number(e.target.value))} placeholder="Price" className="px-3 py-2 border border-slate-300 rounded-lg font-mono" />
            <input type="number" value={prTax} onChange={(e) => setPrTax(Number(e.target.value))} placeholder="Tax %" className="px-3 py-2 border border-slate-300 rounded-lg font-mono" />
            <button type="button" onClick={async () => {
              if (!prName.trim()) return;
              const ok = await onAction('save_product', { name: prName, category: prCat, price: prPrice, taxRate: prTax });
              if (ok) setPrName('');
            }} className="py-2 px-4 rounded-lg bg-[#141926] text-[#D4AF37] font-extrabold">+ Add Item</button>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-3">Item</th><th className="p-3">Category</th><th className="p-3 text-right">Price</th><th className="p-3 text-right">Tax %</th><th className="p-3 text-right">Delete</th></tr></thead>
              <tbody className="divide-y divide-slate-200">
                {store.products.map((p) => (
                  <tr key={p.id}><td className="p-3 font-bold">{p.name}</td><td className="p-3">{p.category}</td><td className="p-3 text-right font-mono">{formatINR(p.price)}</td><td className="p-3 text-right font-mono">{p.taxRate}%</td><td className="p-3 text-right"><button type="button" onClick={() => onAction('delete_product', { id: p.id })} className="text-rose-500"><Trash2 className="w-3.5 h-3.5 inline" /></button></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'discounts' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end text-xs">
            <input value={dCode} onChange={(e) => setDCode(e.target.value)} placeholder="Code (e.g. FESTIVAL10)" className="px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase" />
            <input value={dName} onChange={(e) => setDName(e.target.value)} placeholder="Description" className="px-3 py-2 border border-slate-300 rounded-lg" />
            <select value={dType} onChange={(e) => setDType(e.target.value as 'percent' | 'flat')} className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"><option value="percent">Percent (%)</option><option value="flat">Flat (₹)</option></select>
            <input type="number" value={dVal} onChange={(e) => setDVal(Number(e.target.value))} className="px-3 py-2 border border-slate-300 rounded-lg font-mono" />
            <button type="button" onClick={async () => {
              if (!dCode.trim()) return;
              const ok = await onAction('save_discount', { code: dCode, name: dName || dCode, type: dType, value: dVal });
              if (ok) { setDCode(''); setDName(''); }
            }} className="py-2 px-4 rounded-lg bg-[#141926] text-[#D4AF37] font-extrabold">+ Add Discount</button>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-3">Code</th><th className="p-3">Name</th><th className="p-3">Value</th><th className="p-3 text-right">Delete</th></tr></thead>
              <tbody className="divide-y divide-slate-200">
                {store.discounts.map((d) => (
                  <tr key={d.id}><td className="p-3 font-mono font-bold text-[#B8860B]">{d.code}</td><td className="p-3">{d.name}</td><td className="p-3 font-mono font-bold">{d.type === 'percent' ? `${d.value}%` : formatINR(d.value)}</td><td className="p-3 text-right"><button type="button" onClick={() => onAction('delete_discount', { id: d.id })} className="text-rose-500"><Trash2 className="w-3.5 h-3.5 inline" /></button></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'policy' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4 text-xs max-w-2xl">
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
            <p className="font-extrabold text-slate-900">{PROPERTY_INFO.name}</p>
            <p className="text-slate-700 mt-0.5">{PROPERTY_INFO.fullAddress}</p>
            <p className="text-slate-600 mt-0.5 font-mono">GSTIN: {PROPERTY_INFO.gstin} · SAC: {PROPERTY_INFO.sac} · Phone: {PROPERTY_INFO.phone}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Default Check-In Time</label><input type="time" value={ciTime} onChange={(e) => setCiTime(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" /></div>
            <div><label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Default Check-Out Time</label><input type="time" value={coTime} onChange={(e) => setCoTime(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono" /></div>
          </div>
          <div><label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Default Timing Policy</label><input value={timingPol} onChange={(e) => setTimingPol(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div><label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Cancellation Policy</label><textarea rows={2} value={cancelPol} onChange={(e) => setCancelPol(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Web Sync Cutoff Date (Ignore Older Website Bookings)</label>
            <input type="date" value={webSyncCutoff} onChange={(e) => setWebSyncCutoff(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold" />
            <p className="text-[10px] text-slate-500 mt-1">Only website bookings created/dated on or after this date will be imported by <strong>Sync Web</strong>. Older junk will never come back.</p>
          </div>
          <label className="flex items-center gap-2 font-bold text-slate-700"><input type="checkbox" checked={allowOverbook} onChange={(e) => setAllowOverbook(e.target.checked)} /> Allow overbooking when assigning rooms</label>
          <button type="button" onClick={() => onAction('save_settings', { defaultCheckInTime: ciTime, defaultCheckOutTime: coTime, defaultTimingPolicy: timingPol, cancellationPolicy: cancelPol, allowOverbooking: allowOverbook, webSyncCutoffDate: webSyncCutoff })} className="px-5 py-2.5 rounded-xl bg-[#141926] text-[#D4AF37] font-extrabold uppercase">Save Policies</button>
        </div>
      )}

      {tab === 'audit' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto text-xs">
          <table className="w-full text-left border-collapse">
            <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-3">Time</th><th className="p-3">Actor</th><th className="p-3">Action</th><th className="p-3">Entity</th><th className="p-3">Details</th></tr></thead>
            <tbody className="divide-y divide-slate-200">
              {store.auditLogs.length === 0 ? <tr><td colSpan={5} className="p-8 text-center text-slate-400">Activity log entries appear here as staff use the PMS.</td></tr> : store.auditLogs.slice(0, 100).map((log) => (
                <tr key={log.id}><td className="p-3 font-mono text-[11px]">{formatDateTimeDisplay(log.timestamp)}</td><td className="p-3 font-bold">{log.actor}</td><td className="p-3"><span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-[10px] font-bold">{log.action}</span></td><td className="p-3 font-mono">{log.entity}</td><td className="p-3 text-slate-600">{log.details}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
