'use client';

import React, { useState } from 'react';
import { MoonStar, CheckCircle2, AlertTriangle } from 'lucide-react';
import type { PmsStoreData } from '@/lib/pms/types';
import { computeFolioSummary, datePart, formatDateTimeDisplay, formatINR, todayISO } from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<boolean>;
}

/** Streamlined 1-screen Day Close checklist tailored for a 16-room homestay. */
export const PmsNightAuditView: React.FC<Props> = ({ store, onAction }) => {
  const [businessDate, setBusinessDate] = useState(todayISO());
  const [notes, setNotes] = useState('');

  const pendingArrivals = store.reservations.filter(
    (r) => (r.status === 'Arrival' || r.status === 'Pending') && datePart(r.checkIn) <= businessDate
  );
  const dueCheckouts = store.reservations.filter(
    (r) => r.status === 'In House' && datePart(r.checkOut) <= businessDate
  );
  const dirtyRooms = store.rooms.filter((r) => !r.isPseudo && r.active && r.hkStatus === 'Dirty');
  const pendingLaundry = store.expenses.filter(
    (e) => e.category === 'Laundry' && e.laundryStatus && e.laundryStatus !== 'Delivered'
  );

  const todaysPayments = store.reservations.flatMap((r) =>
    r.payments
      .filter((p) => datePart(p.date) === businessDate)
      .map((p) => ({ folioNo: r.folioNo, guest: r.guest.name, ...p }))
  );
  const cashIn = todaysPayments.filter((p) => p.type === 'payment' && p.mode === 'Cash').reduce((a, b) => a + b.amount, 0);
  const upiIn = todaysPayments.filter((p) => p.type === 'payment' && p.mode === 'UPI').reduce((a, b) => a + b.amount, 0);
  const todayExpenses = store.expenses.filter((e) => e.date === businessDate).reduce((a, b) => a + b.amount, 0);

  return (
    <div className="space-y-5">
      {/* Header Summary */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <MoonStar className="w-5 h-5 text-[#B8860B]" /> Simple Day Close Checklist
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">Everything your front desk needs to verify before ending the shift — all on one screen.</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <label className="font-bold text-slate-600">Date:</label>
          <input type="date" value={businessDate} onChange={(e) => e.target.value && setBusinessDate(e.target.value)} className="px-3 py-1.5 border border-slate-300 rounded-lg font-mono font-bold" />
        </div>
      </div>

      {/* Totals Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
          <span className="text-[10px] font-bold uppercase text-emerald-700">Cash Collected</span>
          <p className="text-2xl font-extrabold font-mono text-emerald-800 mt-1">{formatINR(cashIn)}</p>
        </div>
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4">
          <span className="text-[10px] font-bold uppercase text-blue-700">UPI Collected</span>
          <p className="text-2xl font-extrabold font-mono text-blue-800 mt-1">{formatINR(upiIn)}</p>
        </div>
        <div className="bg-purple-50 border border-purple-200 rounded-2xl p-4">
          <span className="text-[10px] font-bold uppercase text-purple-700">Today&apos;s Expenses / Laundry</span>
          <p className="text-2xl font-extrabold font-mono text-purple-800 mt-1">{formatINR(todayExpenses)}</p>
        </div>
      </div>

      {/* Checklist Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
          <h3 className="font-extrabold uppercase text-slate-700 flex items-center gap-1.5">
            {pendingArrivals.length === 0 ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-amber-500" />}
            1. Pending Arrivals ({pendingArrivals.length})
          </h3>
          {pendingArrivals.length === 0 ? (
            <p className="text-emerald-700 bg-emerald-50 rounded-xl p-3 font-bold">All arrivals handled.</p>
          ) : (
            pendingArrivals.map((r) => (
              <div key={r.id} className="p-2.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <span><strong>{r.guest.name}</strong> ({r.folioNo})</span>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => onAction('transition_status', { id: r.id, status: 'In House' })} className="px-2 py-1 rounded bg-emerald-600 text-white font-bold">Check In</button>
                  <button type="button" onClick={() => onAction('transition_status', { id: r.id, status: 'No Show' })} className="px-2 py-1 rounded bg-orange-500 text-white font-bold">No Show</button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
          <h3 className="font-extrabold uppercase text-slate-700 flex items-center gap-1.5">
            {dueCheckouts.length === 0 ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-amber-500" />}
            2. Due Checkouts ({dueCheckouts.length})
          </h3>
          {dueCheckouts.length === 0 ? (
            <p className="text-emerald-700 bg-emerald-50 rounded-xl p-3 font-bold">All checkouts cleared.</p>
          ) : (
            dueCheckouts.map((r) => {
              const due = computeFolioSummary(r).balanceDue;
              return (
                <div key={r.id} className="p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                  <span><strong>{r.guest.name}</strong> · Due <span className={due > 0 ? 'text-rose-600 font-bold' : 'text-emerald-600 font-bold'}>{formatINR(due)}</span></span>
                  <button type="button" onClick={() => onAction('transition_status', { id: r.id, status: 'Checked Out' })} className="px-2.5 py-1 rounded bg-amber-500 text-black font-bold">Check Out</button>
                </div>
              );
            })
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
          <h3 className="font-extrabold uppercase text-slate-700 flex items-center gap-1.5">
            {dirtyRooms.length === 0 ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-rose-500" />}
            3. Dirty Rooms ({dirtyRooms.length})
          </h3>
          {dirtyRooms.length === 0 ? (
            <p className="text-emerald-700 bg-emerald-50 rounded-xl p-3 font-bold">All rooms Clean / Inspected.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {dirtyRooms.map((r) => (
                <button key={r.id} type="button" onClick={() => onAction('update_room_hk', { roomId: r.id, hkStatus: 'Clean' })} className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-bold hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200">
                  {r.number} → Mark Clean
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
          <h3 className="font-extrabold uppercase text-slate-700 flex items-center gap-1.5">
            {pendingLaundry.length === 0 ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-purple-500" />}
            4. Pending Laundry Batches ({pendingLaundry.length})
          </h3>
          {pendingLaundry.length === 0 ? (
            <p className="text-emerald-700 bg-emerald-50 rounded-xl p-3 font-bold">No laundry pending.</p>
          ) : (
            pendingLaundry.map((e) => (
              <div key={e.id} className="p-2.5 rounded-xl border border-purple-200 bg-purple-50/40 flex items-center justify-between">
                <span><strong>{e.title}</strong> ({e.laundryStatus})</span>
                <button type="button" onClick={() => onAction('update_expense', { id: e.id, laundryStatus: 'Delivered' })} className="px-2.5 py-1 rounded bg-purple-700 text-white font-bold">Delivered</button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Close Shift Box */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 text-xs">
        <label className="font-extrabold uppercase text-slate-700 block">Shift Handover Notes</label>
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Cash drawer count, pending UPI confirmations, early morning darshan check-ins..." className="w-full px-3 py-2 border border-slate-300 rounded-xl" />
        <button
          type="button"
          onClick={() => onAction('complete_night_audit', { businessDate, notes })}
          className="px-6 py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-extrabold uppercase tracking-wider shadow-md"
        >
          Complete Day Close &amp; Save Snapshot
        </button>
      </div>

      {store.nightAudits.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm overflow-x-auto text-xs">
          <h3 className="font-extrabold uppercase text-slate-600 mb-3">Past Day Close Snapshots</h3>
          <table className="w-full text-left border-collapse">
            <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-2.5">Date</th><th className="p-2.5">Completed</th><th className="p-2.5">Occupied</th><th className="p-2.5">Cash</th><th className="p-2.5">UPI</th><th className="p-2.5">Notes</th></tr></thead>
            <tbody className="divide-y divide-slate-200">
              {store.nightAudits.slice(0, 10).map((a) => (
                <tr key={a.id}><td className="p-2.5 font-mono font-bold">{a.businessDate}</td><td className="p-2.5 text-slate-500">{formatDateTimeDisplay(a.completedAt)}</td><td className="p-2.5 font-bold">{a.occupiedRooms}</td><td className="p-2.5 font-mono">{formatINR(a.cashCollected)}</td><td className="p-2.5 font-mono">{formatINR(a.upiCollected)}</td><td className="p-2.5 text-slate-600">{a.notes || '—'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
