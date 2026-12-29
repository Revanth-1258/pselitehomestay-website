'use client';

import React from 'react';
import { Globe, CheckCircle2, Clock, RefreshCw, Info } from 'lucide-react';
import type { PmsStoreData } from '@/lib/pms/types';
import { computeFolioSummary, formatINR } from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  onSyncWebsite: () => void;
  onOpenAvailability: () => void;
}

const CHANNELS = [
  { name: 'Direct Website (pselitehomestays.com)', code: 'Direct Website', status: 'Live', desc: 'Two-way sync with public BOOK NOW form & live date inventory.', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  { name: 'Booking.com', code: 'Booking.com', status: 'Manual Tracking', desc: 'Log bookings manually now. Ready to connect when you pick a channel manager.', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  { name: 'MakeMyTrip / Goibibo', code: 'MakeMyTrip', status: 'Manual Tracking', desc: 'Log MMT/Goibibo vouchers under Source to avoid double-booking across your 16 rooms.', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  { name: 'Agoda', code: 'Agoda', status: 'Manual Tracking', desc: 'Track Agoda reservations & commission % in TPA Ledger.', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  { name: 'Airbnb', code: 'Airbnb', status: 'Manual Tracking', desc: 'Great for 1BHK Penthouse (501) & 2BHK Family apartments (101–302).', color: 'bg-rose-50 text-rose-700 border-rose-200' },
];

export const PmsOtaView: React.FC<Props> = ({ store, onSyncWebsite, onOpenAvailability }) => {
  return (
    <div className="space-y-5">
      <div className="bg-[#141926] text-white rounded-2xl p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-[#D4AF37] text-[10px] font-bold uppercase tracking-wider mb-2">
            <Globe className="w-3.5 h-3.5" /> OTA &amp; Channel Manager Hub
          </span>
          <h2 className="text-lg font-extrabold">Pluggable OTA Sync (Deferred by Choice)</h2>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl">
            Third-party channel manager automation (like Aiosell in eHOTL) is intentionally paused until you choose a single-property provider that fits your budget. Right now, your <strong>Direct Website</strong> syncs live, and front-desk staff can manually log OTA bookings by source with full double-booking protection across all 16 rooms.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onSyncWebsite}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Sync Website Bookings
          </button>
          <button
            type="button"
            onClick={onOpenAvailability}
            className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold"
          >
            Manage Stop Sell &amp; Rates
          </button>
        </div>
      </div>

      {/* Channel Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {CHANNELS.map((ch) => {
          const list = store.reservations.filter((r) => r.source === ch.code && r.status !== 'Cancelled');
          const rev = list.reduce((a, r) => a + computeFolioSummary(r).grandTotal, 0);
          return (
            <div key={ch.name} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <h3 className="text-sm font-extrabold text-slate-900">{ch.name}</h3>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 inline-flex items-center gap-1 ${ch.color}`}>
                    {ch.status === 'Live' ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                    {ch.status}
                  </span>
                </div>
                <p className="text-xs text-slate-500">{ch.desc}</p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500">Tracked Bookings: <strong className="text-slate-900">{list.length}</strong></span>
                <span className="font-mono font-bold text-emerald-700">{formatINR(rev)}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Info Callout for Later Channel Manager Setup */}
      <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-blue-900">
        <Info className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-extrabold">When you are ready to add a single-property Channel Manager later:</p>
          <p className="text-blue-800">
            Because PS Elite PMS already has structured room category IDs (<code>budget-room</code>, <code>standard-room</code>, <code>deluxe-king-room</code>, <code>superior-terrace-1bhk</code>, <code>family-double-2bhk</code>), meal plans (<code>EP/CP/MAP/AP</code>), a date-by-category <code>Stop Sell</code> matrix, and rate overrides, plugging in an API adapter (Aiosell, STAAH, eZee Centrix, or iCal sync for Airbnb/Booking.com) later will require zero changes to your front-desk workflow.
          </p>
        </div>
      </div>
    </div>
  );
};
