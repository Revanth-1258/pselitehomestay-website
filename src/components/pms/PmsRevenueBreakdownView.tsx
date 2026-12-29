'use client';

import React, { useMemo, useState } from 'react';
import { ArrowLeft, Download, MessageCircle, FileText, IndianRupee, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { PmsReservation, PmsStoreData } from '@/lib/pms/types';
import {
  buildWhatsAppLink,
  computeFolioSummary,
  datePart,
  exportToCsv,
  formatDateTimeDisplay,
  formatINR,
  getCategoryMeta,
  overlapsDateRange,
  todayISO,
} from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  onOpenFolio: (res: PmsReservation) => void;
  onBack: () => void;
}

export const PmsRevenueBreakdownView: React.FC<Props> = ({ store, onOpenFolio, onBack }) => {
  const [scope, setScope] = useState<'today' | 'month' | 'all'>('today');
  const today = todayISO();
  const currentMonth = today.slice(0, 7);

  const data = useMemo(() => {
    const active = store.reservations.filter((r) => r.status !== 'Cancelled' && r.status !== 'No Show');
    const scoped = active.filter((r) => {
      if (scope === 'today') return overlapsDateRange(r.checkIn, r.checkOut, today) || r.payments.some((p) => datePart(p.date) === today);
      if (scope === 'month') return datePart(r.checkIn).startsWith(currentMonth) || datePart(r.checkOut).startsWith(currentMonth) || r.payments.some((p) => datePart(p.date).startsWith(currentMonth));
      return true;
    });

    const rows = scoped.map((r) => {
      const sum = computeFolioSummary(r);
      const rm = r.roomId ? store.rooms.find((x) => x.id === r.roomId) : undefined;
      return { res: r, sum, rm };
    });

    const totalBilled = rows.reduce((a, x) => a + x.sum.grandTotal, 0);
    const totalRoomRateToday = rows.reduce((a, x) => a + (overlapsDateRange(x.res.checkIn, x.res.checkOut, today) ? x.res.ratePerNight : 0), 0);
    const totalPaid = rows.reduce((a, x) => a + x.sum.netPaid, 0);
    const totalDue = rows.reduce((a, x) => a + Math.max(0, x.sum.balanceDue), 0);
    const hotelCollectDue = rows.filter((x) => (x.res.collectionType || 'Hotel Collect') === 'Hotel Collect').reduce((a, x) => a + Math.max(0, x.sum.balanceDue), 0);
    const otaCollectDue = rows.filter((x) => x.res.collectionType === 'OTA Collect').reduce((a, x) => a + Math.max(0, x.sum.balanceDue), 0);
    const dues = rows.filter((x) => x.sum.balanceDue > 0).sort((a, b) => b.sum.balanceDue - a.sum.balanceDue);

    const payments = scoped.flatMap((r) =>
      r.payments
        .filter((p) => (scope === 'today' ? datePart(p.date) === today : scope === 'month' ? datePart(p.date).startsWith(currentMonth) : true))
        .map((p) => ({ res: r, payment: p }))
    );

    return { rows, dues, payments, totalBilled, totalRoomRateToday, totalPaid, totalDue, hotelCollectDue, otaCollectDue };
  }, [store.reservations, store.rooms, scope, today, currentMonth]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} className="px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold inline-flex items-center gap-1">
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </button>
          <div>
            <h2 className="text-base font-extrabold text-slate-900 inline-flex items-center gap-1.5">
              <IndianRupee className="w-4 h-4 text-[#B8860B]" /> Revenue History &amp; Pending Dues Breakdown
            </h2>
            <p className="text-xs text-slate-500">Exact trace of where every rupee comes from and who still owes payment.</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            {([
              { id: 'today', label: 'Today' },
              { id: 'month', label: 'This Month' },
              { id: 'all', label: 'All Time' },
            ] as const).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setScope(s.id)}
                className={`px-3 py-1 rounded-lg ${scope === s.id ? 'bg-[#141926] text-[#D4AF37]' : 'text-slate-600'}`}
              >
                {s.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              exportToCsv(
                `ps-elite-revenue-${scope}-${today}.csv`,
                ['Folio', 'Guest', 'Room', 'AC/Non-AC', 'Source', 'Collection', 'Total Bill', 'Paid', 'Balance Due'],
                data.rows.map(({ res, sum, rm }) => [res.folioNo, res.guest.name, rm?.number || 'TBA', res.acPreference || 'AC', res.source, res.collectionType || 'Hotel Collect', sum.grandTotal, sum.netPaid, sum.balanceDue])
              )
            }
            className="px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase text-slate-500">Total Bill Value</span>
          <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{formatINR(data.totalBilled)}</p>
        </div>
        <div className="bg-emerald-50 rounded-2xl border border-emerald-200 p-4">
          <span className="text-[10px] font-bold uppercase text-emerald-700">Collected</span>
          <p className="text-2xl font-extrabold font-mono text-emerald-800 mt-1">{formatINR(data.totalPaid)}</p>
        </div>
        <div className="bg-rose-50 rounded-2xl border border-rose-200 p-4">
          <span className="text-[10px] font-bold uppercase text-rose-700">Total Pending Due</span>
          <p className="text-2xl font-extrabold font-mono text-rose-700 mt-1">{formatINR(data.totalDue)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4">
          <span className="text-[10px] font-bold uppercase text-amber-700">Hotel Collect Due</span>
          <p className="text-2xl font-extrabold font-mono text-amber-800 mt-1">{formatINR(data.hotelCollectDue)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-purple-200 p-4">
          <span className="text-[10px] font-bold uppercase text-purple-700">OTA Collect Pending</span>
          <p className="text-2xl font-extrabold font-mono text-purple-800 mt-1">{formatINR(data.otaCollectDue)}</p>
        </div>
      </div>

      {/* Who Is Due & How Much */}
      <div className="bg-white rounded-2xl border border-rose-200 shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-rose-800 inline-flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" /> Pending Dues — Who Owes Money &amp; How Much ({data.dues.length})
          </h3>
          <span className="font-mono font-extrabold text-rose-700 text-sm">{formatINR(data.totalDue)}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-[10px] uppercase text-slate-600">
                <th className="p-3">Folio / Guest</th>
                <th className="p-3">Room / Mode</th>
                <th className="p-3">Source / Collect</th>
                <th className="p-3 text-right">Total Bill</th>
                <th className="p-3 text-right">Paid</th>
                <th className="p-3 text-right">Balance Due</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {data.dues.length === 0 ? (
                <tr><td colSpan={7} className="p-6 text-center text-emerald-700 font-bold"><CheckCircle2 className="w-4 h-4 inline mr-1" /> All cleared — zero pending dues!</td></tr>
              ) : (
                data.dues.map(({ res, sum, rm }) => (
                  <tr key={res.id} className="hover:bg-rose-50/30">
                    <td className="p-3"><strong className="text-slate-900">{res.guest.name}</strong><span className="block text-[10px] text-[#B8860B] font-mono">{res.folioNo} · {res.guest.phone || '—'}</span></td>
                    <td className="p-3 font-semibold">{rm ? `Rm ${rm.number}` : 'TBA'} · {getCategoryMeta(res.categoryId).shortName} <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-800">{res.acPreference || 'AC'}</span></td>
                    <td className="p-3"><span className="font-bold">{res.source}</span><span className={`block text-[10px] font-bold ${res.collectionType === 'OTA Collect' ? 'text-purple-700' : 'text-emerald-700'}`}>{res.collectionType || 'Hotel Collect'}</span></td>
                    <td className="p-3 text-right font-mono">{formatINR(sum.grandTotal)}</td>
                    <td className="p-3 text-right font-mono text-emerald-700">{formatINR(sum.netPaid)}</td>
                    <td className="p-3 text-right font-mono font-extrabold text-rose-600">{formatINR(sum.balanceDue)}</td>
                    <td className="p-3 text-right">
                      <div className="inline-flex gap-1.5">
                        {res.guest.phone && res.collectionType !== 'OTA Collect' && (
                          <a href={buildWhatsAppLink(res.guest.phone, `Namaste ${res.guest.name}, a gentle reminder regarding balance due of ${formatINR(sum.balanceDue)} for your stay (${res.folioNo}) at PS Elite Homestay.`)} target="_blank" rel="noopener noreferrer" className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200" title="Send payment reminder"><MessageCircle className="w-3.5 h-3.5" /></a>
                        )}
                        <button type="button" onClick={() => onOpenFolio(res)} className="px-2.5 py-1.5 rounded-lg bg-[#141926] text-[#D4AF37] font-bold inline-flex items-center gap-1"><FileText className="w-3 h-3" /> Collect</button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Exact Transaction History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 font-extrabold text-xs uppercase text-slate-700">
            Bookings Included ({data.rows.length})
          </div>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left border-collapse text-xs">
              <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-2.5">Guest / Room</th><th className="p-2.5">Source</th><th className="p-2.5 text-right">Bill</th><th className="p-2.5 text-right">Paid</th></tr></thead>
              <tbody className="divide-y divide-slate-200">
                {data.rows.length === 0 ? <tr><td colSpan={4} className="p-6 text-center text-slate-400">No bookings in this range.</td></tr> : data.rows.map(({ res, sum, rm }) => (
                  <tr key={res.id} onClick={() => onOpenFolio(res)} className="cursor-pointer hover:bg-amber-50/50">
                    <td className="p-2.5"><strong>{res.guest.name}</strong><span className="block text-[10px] text-slate-500">{rm?.number || 'TBA'} · {res.acPreference || 'AC'} · {res.folioNo}</span></td>
                    <td className="p-2.5">{res.source}</td>
                    <td className="p-2.5 text-right font-mono font-bold">{formatINR(sum.grandTotal)}</td>
                    <td className="p-2.5 text-right font-mono text-emerald-700">{formatINR(sum.netPaid)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 font-extrabold text-xs uppercase text-slate-700">
            Payment Transactions ({data.payments.length})
          </div>
          <div className="overflow-x-auto max-h-96">
            <table className="w-full text-left border-collapse text-xs">
              <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-2.5">Date</th><th className="p-2.5">Guest / Folio</th><th className="p-2.5">Mode</th><th className="p-2.5 text-right">Amount</th></tr></thead>
              <tbody className="divide-y divide-slate-200">
                {data.payments.length === 0 ? <tr><td colSpan={4} className="p-6 text-center text-slate-400">No payments logged in this range.</td></tr> : data.payments.map(({ res, payment }) => (
                  <tr key={payment.id} onClick={() => onOpenFolio(res)} className="cursor-pointer hover:bg-emerald-50/40">
                    <td className="p-2.5 font-mono text-[10px]">{formatDateTimeDisplay(payment.date)}</td>
                    <td className="p-2.5"><strong>{res.guest.name}</strong><span className="block text-[10px] text-slate-500">{res.folioNo}{payment.note ? ` · ${payment.note}` : ''}</span></td>
                    <td className="p-2.5 font-bold">{payment.mode}</td>
                    <td className={`p-2.5 text-right font-mono font-bold ${payment.type === 'refund' ? 'text-rose-600' : 'text-emerald-700'}`}>{payment.type === 'refund' ? '-' : '+'}{formatINR(payment.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
