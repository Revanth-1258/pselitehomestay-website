'use client';

import React, { useMemo } from 'react';
import {
  BedDouble,
  IndianRupee,
  LogIn,
  LogOut,
  Users,
  CheckCircle2,
  Plus,
  AlertCircle,
  Shirt,
} from 'lucide-react';
import { ROOM_CATEGORIES, type PmsReservation, type PmsStoreData } from '@/lib/pms/types';
import {
  blockCoversDate,
  computeFolioSummary,
  datePart,
  formatINR,
  getCategoryMeta,
  overlapsDateRange,
  todayISO,
} from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  onOpenFolio: (res: PmsReservation) => void;
  onQuickBook: (opts?: { roomId?: string | null; date?: string | null; quick?: boolean }) => void;
  onNavigate: (view: string) => void;
}

const PHYSICAL_CATS = ROOM_CATEGORIES.filter((c) => !c.isPseudo);

export const PmsDashboardView: React.FC<Props> = ({ store, onOpenFolio, onQuickBook, onNavigate }) => {
  const today = todayISO();

  const stats = useMemo(() => {
    const physicalRooms = store.rooms.filter((r) => !r.isPseudo && r.active);
    const totalRooms = physicalRooms.length;

    // Live per-room state for TODAY
    const roomStates = physicalRooms.map((room) => {
      const block = store.blocks.find((b) => b.roomId === room.id && b.blockInventory && blockCoversDate(b, today));
      const activeRes = store.reservations.find(
        (r) =>
          r.roomId === room.id &&
          r.status !== 'Cancelled' &&
          r.status !== 'No Show' &&
          r.status !== 'Checked Out' &&
          overlapsDateRange(r.checkIn, r.checkOut, today)
      );
      let state: 'available' | 'inhouse' | 'arrival' | 'ooo' = 'available';
      if (block) state = 'ooo';
      else if (activeRes?.status === 'In House' || room.occStatus === 'Occupied') state = 'inhouse';
      else if (activeRes) state = 'arrival';
      return { room, state, activeRes, block };
    });

    const soldToday = roomStates.filter((x) => x.state === 'inhouse' || x.state === 'arrival').length;
    const availToday = roomStates.filter((x) => x.state === 'available').length;
    const oooToday = roomStates.filter((x) => x.state === 'ooo').length;
    const dirtyCount = physicalRooms.filter((r) => r.hkStatus === 'Dirty').length;
    const occPct = totalRooms > 0 ? Math.round((soldToday / totalRooms) * 100) : 0;

    // Category breakdown
    const byCategory = PHYSICAL_CATS.map((cat) => {
      const items = roomStates.filter((x) => x.room.categoryId === cat.id);
      const sold = items.filter((x) => x.state === 'inhouse' || x.state === 'arrival').length;
      const avail = items.filter((x) => x.state === 'available').length;
      const ooo = items.filter((x) => x.state === 'ooo').length;
      return { cat, total: items.length, sold, avail, ooo, items };
    });

    const arrivalsToday = store.reservations.filter(
      (r) => (r.status === 'Arrival' || r.status === 'Pending') && datePart(r.checkIn) === today
    );
    const departuresToday = store.reservations.filter(
      (r) => r.status === 'In House' && datePart(r.checkOut) <= today
    );
    const inHouse = store.reservations.filter((r) => r.status === 'In House');

    let todayRoomRev = 0;
    let totalCollected = 0;
    let totalDue = 0;
    for (const r of store.reservations) {
      if (r.status === 'Cancelled' || r.status === 'No Show') continue;
      const sum = computeFolioSummary(r);
      totalCollected += sum.netPaid;
      if (sum.balanceDue > 0) totalDue += sum.balanceDue;
      if (overlapsDateRange(r.checkIn, r.checkOut, today)) todayRoomRev += r.ratePerNight;
    }

    const todayExpenses = store.expenses
      .filter((e) => e.date === today)
      .reduce((sum, e) => sum + e.amount, 0);
    const pendingLaundry = store.expenses.filter(
      (e) => e.category === 'Laundry' && e.laundryStatus && e.laundryStatus !== 'Delivered'
    ).length;

    return {
      totalRooms,
      soldToday,
      availToday,
      oooToday,
      dirtyCount,
      occPct,
      byCategory,
      arrivalsToday,
      departuresToday,
      inHouse,
      todayRoomRev,
      totalCollected,
      totalDue,
      todayExpenses,
      pendingLaundry,
    };
  }, [store, today]);

  return (
    <div className="space-y-5">
      {/* HERO: Crystal-Clear Today's Sold vs Available Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="bg-emerald-600 text-white rounded-2xl p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-100">Available Today</span>
          <p className="text-3xl font-extrabold font-mono mt-1">{stats.availToday}</p>
          <span className="text-[10px] text-emerald-100">of {stats.totalRooms} rooms free</span>
        </div>
        <div className="bg-[#141926] text-white rounded-2xl p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">Sold Today</span>
          <p className="text-3xl font-extrabold font-mono mt-1">{stats.soldToday}</p>
          <span className="text-[10px] text-slate-300">{stats.occPct}% occupancy</span>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600">Arrivals Today</span>
          <p className="text-3xl font-extrabold font-mono text-slate-900 mt-1">{stats.arrivalsToday.length}</p>
          <span className="text-[10px] text-slate-500">due to check in</span>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600">Due Checkout</span>
          <p className="text-3xl font-extrabold font-mono text-slate-900 mt-1">{stats.departuresToday.length}</p>
          <span className="text-[10px] text-slate-500">{stats.dirtyCount} dirty room(s)</span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('revenue')}
          className="text-left bg-white rounded-2xl border border-slate-200 hover:border-[#B8860B] hover:shadow-md p-4 shadow-sm transition-all cursor-pointer"
          title="Click to inspect every transaction & pending dues"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Today Revenue ↗</span>
          <p className="text-2xl font-extrabold font-mono text-emerald-700 mt-1.5">{formatINR(stats.todayRoomRev)}</p>
          <span className="text-[10px] text-rose-600 font-semibold underline decoration-dotted">Due: {formatINR(stats.totalDue)} · View details</span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('expenses')}
          className="text-left bg-white rounded-2xl border border-slate-200 hover:border-[#B8860B] p-4 shadow-sm transition-colors"
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-purple-700 inline-flex items-center gap-1">
            <Shirt className="w-3 h-3" /> Expenses / Laundry
          </span>
          <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1.5">{formatINR(stats.todayExpenses)}</p>
          <span className="text-[10px] text-purple-700 font-semibold">{stats.pendingLaundry} laundry pending</span>
        </button>
      </div>

      {/* CATEGORY-BY-CATEGORY LIVE ROOM AVAILABILITY BOARD */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2">
              <BedDouble className="w-4 h-4 text-[#B8860B]" />
              Today&apos;s Live Room Board ({today})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              See exactly which categories &amp; room numbers are <strong className="text-emerald-700">Available</strong> vs <strong className="text-slate-900">Sold</strong>. Click any room pill to book or view its folio.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold">
            <span className="px-2 py-1 rounded bg-emerald-50 border border-emerald-200 text-emerald-700">Green = Free</span>
            <span className="px-2 py-1 rounded bg-slate-900 text-white">Dark = In House</span>
            <span className="px-2 py-1 rounded bg-blue-100 text-blue-800 border border-blue-200">Blue = Arrival</span>
            <span className="px-2 py-1 rounded bg-purple-100 text-purple-800 border border-purple-200">Purple = OOO</span>
            <button
              type="button"
              onClick={() => onQuickBook({ date: today, quick: true })}
              className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-extrabold inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Quick Walk-In
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3.5 mt-4">
          {stats.byCategory.map(({ cat, total, sold, avail, items }) => (
            <div key={cat.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-slate-900">{cat.shortName}</span>
                  <span className="text-[10px] font-mono text-slate-500">₹{cat.baseRate}</span>
                </div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className={`text-2xl font-extrabold font-mono ${avail > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {avail}
                  </span>
                  <span className="text-[11px] font-bold text-slate-600">
                    free · {sold} sold / {total}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {items.map(({ room, state, activeRes }) => {
                  const pillStyle =
                    state === 'available'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                      : state === 'inhouse'
                        ? 'bg-slate-900 border-slate-900 text-[#D4AF37] hover:bg-slate-800'
                        : state === 'arrival'
                          ? 'bg-blue-100 border-blue-300 text-blue-900 hover:bg-blue-200'
                          : 'bg-purple-100 border-purple-300 text-purple-800';
                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() => {
                        if (activeRes) onOpenFolio(activeRes);
                        else if (state === 'available') onQuickBook({ roomId: room.id, date: today, quick: true });
                      }}
                      title={
                        activeRes
                          ? `${room.number}: ${activeRes.guest.name} (${activeRes.status})`
                          : state === 'ooo'
                            ? `${room.number}: Out of Order`
                            : `${room.number}: Available (${room.hkStatus}) — click to book`
                      }
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold transition-colors ${pillStyle}`}
                    >
                      {room.number}
                      {room.hkStatus === 'Dirty' && state === 'available' ? ' •' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom: Operational Lists + Financial Shortcut */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {[
          { title: `Today's Arrivals (${stats.arrivalsToday.length})`, icon: LogIn, items: stats.arrivalsToday, empty: 'No arrivals scheduled today.', color: 'text-blue-600' },
          { title: `Due Checkouts (${stats.departuresToday.length})`, icon: LogOut, items: stats.departuresToday, empty: 'All checkouts cleared.', color: 'text-amber-600' },
          { title: `In-House Guests (${stats.inHouse.length})`, icon: Users, items: stats.inHouse, empty: 'No guests currently checked in.', color: 'text-emerald-600' },
        ].map((box) => (
          <div key={box.title} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-3 flex items-center gap-1.5">
              <box.icon className={`w-4 h-4 ${box.color}`} /> {box.title}
            </h3>
            {box.items.length === 0 ? (
              <p className="text-xs text-slate-400 py-5 text-center flex flex-col items-center gap-1">
                {box.title.includes('Checkouts') ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <AlertCircle className="w-4 h-4 opacity-50" />}
                {box.empty}
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {box.items.map((res) => {
                  const rm = res.roomId ? store.rooms.find((x) => x.id === res.roomId) : undefined;
                  return (
                    <button
                      key={res.id}
                      type="button"
                      onClick={() => onOpenFolio(res)}
                      className="w-full text-left p-2.5 rounded-xl bg-slate-50 hover:bg-amber-50 border border-slate-200 transition-colors flex items-center justify-between"
                    >
                      <div>
                        <p className="text-xs font-bold text-slate-900">{res.guest.name}</p>
                        <p className="text-[10px] text-slate-500">
                          {rm ? `Room ${rm.number}` : 'Unallocated'} · {getCategoryMeta(res.categoryId).shortName} · {res.source}
                        </p>
                      </div>
                      <span className="text-[11px] font-mono font-bold text-[#B8860B]">{res.folioNo}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Quick Jump Strip */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button type="button" onClick={() => onNavigate('calendar')} className="px-3.5 py-2 rounded-xl bg-[#141926] text-[#D4AF37] font-bold">
          Open Hour-wise Day Calendar →
        </button>
        <button type="button" onClick={() => onNavigate('frontdesk')} className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 font-bold text-slate-700 hover:bg-slate-50">
          Housekeeping Board
        </button>
        <button type="button" onClick={() => onNavigate('guests')} className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 font-bold text-slate-700 hover:bg-slate-50">
          Guest Analytics
        </button>
        <button type="button" onClick={() => onNavigate('cashflow')} className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1">
          <IndianRupee className="w-3.5 h-3.5 text-emerald-600" /> Cash &amp; Reports
        </button>
      </div>
    </div>
  );
};
