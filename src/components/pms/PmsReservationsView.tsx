'use client';

import React, { useMemo, useState } from 'react';
import { Search, Download, Plus, MessageCircle, FileText } from 'lucide-react';
import { BOOKING_SOURCES, type PmsReservation, type PmsStoreData } from '@/lib/pms/types';
import {
  buildWhatsAppLink,
  computeFolioSummary,
  datePart,
  exportToCsv,
  formatDateTimeDisplay,
  formatINR,
  getCategoryMeta,
  todayISO,
} from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<boolean>;
  onOpenNew: () => void;
  onOpenFolio: (res: PmsReservation) => void;
}

const TABS = [
  'All',
  'Arrival',
  'In House',
  'Due Checkout',
  'Checked Out',
  'Pending',
  'No Show',
  'Cancelled',
] as const;

export const PmsReservationsView: React.FC<Props> = ({ store, onAction, onOpenNew, onOpenFolio }) => {
  const [tab, setTab] = useState<(typeof TABS)[number]>('All');
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const today = todayISO();

  const filtered = useMemo(() => {
    return store.reservations.filter((r) => {
      if (tab === 'Due Checkout') {
        if (!(r.status === 'In House' && datePart(r.checkOut) <= today)) return false;
      } else if (tab !== 'All' && r.status !== tab) {
        return false;
      }
      if (sourceFilter !== 'ALL' && r.source !== sourceFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const rm = r.roomId ? store.rooms.find((x) => x.id === r.roomId)?.number || '' : '';
        if (
          !r.guest.name.toLowerCase().includes(q) &&
          !r.folioNo.toLowerCase().includes(q) &&
          !r.guest.phone.toLowerCase().includes(q) &&
          !rm.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [store.reservations, store.rooms, tab, sourceFilter, search, today]);

  const handleExport = () => {
    exportToCsv(
      `ps-elite-reservations-${today}.csv`,
      ['Folio', 'Status', 'Guest', 'Phone', 'Source', 'Room', 'Type', 'Check-In', 'Check-Out', 'Total', 'Paid', 'Balance'],
      filtered.map((r) => {
        const rm = r.roomId ? store.rooms.find((x) => x.id === r.roomId)?.number || 'Unallocated' : 'Unallocated';
        const s = computeFolioSummary(r);
        return [
          r.folioNo,
          r.status,
          r.guest.name,
          r.guest.phone,
          r.source,
          rm,
          getCategoryMeta(r.categoryId).name,
          r.checkIn,
          r.checkOut,
          s.grandTotal,
          s.netPaid,
          s.balanceDue,
        ];
      })
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  tab === t
                    ? 'bg-[#141926] text-[#D4AF37]'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={handleExport} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold inline-flex items-center gap-1">
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
            <button type="button" onClick={onOpenNew} className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black text-xs font-extrabold inline-flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /> New Booking
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search guest, phone, folio #, room..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs"
            />
          </div>
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold">
            <option value="ALL">All Sources / OTAs</option>
            {BOOKING_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs min-w-[900px]">
          <thead>
            <tr className="bg-slate-100 text-[10px] uppercase tracking-wider text-slate-600">
              <th className="p-3">Folio</th>
              <th className="p-3">Guest</th>
              <th className="p-3">Room</th>
              <th className="p-3">Source</th>
              <th className="p-3">Check-In / Out</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Total / Due</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.length === 0 ? (
              <tr><td colSpan={8} className="p-10 text-center text-slate-400">No reservations match the selected filter.</td></tr>
            ) : (
              filtered.map((r) => {
                const rm = r.roomId ? store.rooms.find((x) => x.id === r.roomId) : undefined;
                const s = computeFolioSummary(r);
                return (
                  <tr key={r.id} className="hover:bg-amber-50/40">
                    <td className="p-3 font-mono font-bold text-[#B8860B]">{r.folioNo}</td>
                    <td className="p-3">
                      <p className="font-bold text-slate-900">{r.guest.name}</p>
                      <p className="text-[11px] text-slate-500">{r.guest.phone || '—'}</p>
                    </td>
                    <td className="p-3">
                      <span className="font-bold text-slate-800">{rm ? rm.number : 'TBA'}</span>{' '}
                      <span className={`text-[9px] font-extrabold px-1 py-0.5 rounded ${(r.acPreference || 'AC') === 'AC' ? 'bg-sky-100 text-sky-800' : 'bg-amber-100 text-amber-800'}`}>{r.acPreference || 'AC'}</span>
                      <span className="block text-[10px] text-slate-500">{getCategoryMeta(r.categoryId).shortName}</span>
                    </td>
                    <td className="p-3">
                      <span className="font-semibold text-slate-700">{r.source}</span>
                      <span className={`block text-[9px] font-bold ${r.collectionType === 'OTA Collect' ? 'text-purple-700' : 'text-emerald-700'}`}>{r.collectionType || 'Hotel Collect'}</span>
                    </td>
                    <td className="p-3 text-[11px]">
                      <div>{formatDateTimeDisplay(r.checkIn)}</div>
                      <div className="text-slate-500">{formatDateTimeDisplay(r.checkOut)}</div>
                    </td>
                    <td className="p-3">
                      <select
                        value={r.status}
                        onChange={(e) => onAction('transition_status', { id: r.id, status: e.target.value })}
                        className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-bold text-[11px]"
                      >
                        <option value="Arrival">Arrival</option>
                        <option value="In House">In House</option>
                        <option value="Checked Out">Checked Out</option>
                        <option value="Pending">Pending</option>
                        <option value="No Show">No Show</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </td>
                    <td className="p-3 text-right font-mono">
                      <div className="font-bold text-slate-900">{formatINR(s.grandTotal)}</div>
                      <div className={`text-[10px] font-bold ${s.balanceDue > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                        Due {formatINR(s.balanceDue)}
                      </div>
                    </td>
                    <td className="p-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <a
                          href={buildWhatsAppLink(r.guest.phone, `Namaste ${r.guest.name}, greetings from PS Elite Homestay Tirupati regarding booking ${r.folioNo}.`)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200"
                          title="WhatsApp guest"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => onOpenFolio(r)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#141926] text-[#D4AF37] font-bold text-[11px] inline-flex items-center gap-1"
                        >
                          <FileText className="w-3 h-3" /> Folio
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
