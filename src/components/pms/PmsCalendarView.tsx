'use client';

import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Search,
  Ban,
  Plus,
  Calendar as CalendarIcon,
  List,
  X,
  Clock,
  StickyNote,
} from 'lucide-react';
import {
  ROOM_CATEGORIES,
  type HousekeepingStatus,
  type PmsReservation,
  type PmsRoom,
  type PmsStoreData,
  type ReservationStatus,
  type RoomCategoryId,
  type RoomOccupancyStatus,
} from '@/lib/pms/types';
import {
  addDaysISO,
  blockCoversDate,
  computeDailyCategoryAvailability,
  computeFolioSummary,
  datePart,
  formatDateTimeDisplay,
  formatINR,
  getCategoryMeta,
  getReservationAllNotes,
  overlapsDateRange,
  overlapsHourWindow,
  toEpochMs,
  todayISO,
} from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<boolean>;
  onOpenNewBooking: (opts?: { roomId?: string | null; date?: string | null; hour?: number | null; quick?: boolean }) => void;
  onOpenEditBooking: (res: PmsReservation) => void;
  onOpenFolio: (res: PmsReservation) => void;
  onSwitchToList: () => void;
  onSwitchToAvailability: () => void;
}

const STATUS_STYLE: Record<ReservationStatus, { bar: string; dot: string; label: string }> = {
  Arrival: { bar: 'bg-blue-600 text-white border-blue-700', dot: 'bg-blue-600', label: 'Arrivals' },
  'In House': { bar: 'bg-emerald-600 text-white border-emerald-700', dot: 'bg-emerald-600', label: 'In House' },
  'Checked Out': { bar: 'bg-amber-400 text-slate-900 border-amber-500', dot: 'bg-amber-400', label: 'Checked Out' },
  Pending: { bar: 'bg-sky-500 text-white border-sky-600', dot: 'bg-sky-500', label: 'Pending' },
  'No Show': { bar: 'bg-orange-500 text-white border-orange-600', dot: 'bg-orange-500', label: 'No Show' },
  Cancelled: { bar: 'bg-rose-500/85 text-white border-rose-600 line-through', dot: 'bg-rose-500', label: 'Cancelled' },
};

const HK_DOT: Record<HousekeepingStatus, string> = {
  Inspected: 'bg-blue-500',
  Clean: 'bg-emerald-500',
  Dirty: 'bg-rose-500',
  'Pick Up': 'bg-amber-500',
};

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const HOUR_CELL_PX = 58; // Crisp scrollable 24-hour tape chart width matching eHOTL screenshot

export const PmsCalendarView: React.FC<Props> = ({
  store,
  onAction,
  onOpenNewBooking,
  onOpenEditBooking,
  onOpenFolio,
  onSwitchToList,
  onSwitchToAvailability,
}) => {
  const [scale, setScale] = useState<'day' | 'week' | 'month'>('day');
  const [startDate, setStartDate] = useState<string>(todayISO());
  const [roomSearch, setRoomSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [floorFilter, setFloorFilter] = useState<string>('ALL');

  const [visibleStatuses, setVisibleStatuses] = useState<Record<string, boolean>>({
    Arrival: true,
    'In House': true,
    'Checked Out': true,
    Pending: true,
    'No Show': false,
    Cancelled: false,
    OOO: true,
    OOS: true,
    StopSell: true,
  });

  const [activeRes, setActiveRes] = useState<PmsReservation | null>(null);
  const [blockRoom, setBlockRoom] = useState<PmsRoom | null>(null);
  const [blockType, setBlockType] = useState<'OOO' | 'OOS'>('OOO');
  const [blockStart, setBlockStart] = useState(todayISO());
  const [blockEnd, setBlockEnd] = useState(todayISO());
  const [blockRemarks, setBlockRemarks] = useState('');

  const dayCount = scale === 'day' ? 1 : scale === 'week' ? 7 : 21;
  const dates = useMemo(
    () => Array.from({ length: dayCount }, (_, i) => addDaysISO(startDate, i)),
    [startDate, dayCount]
  );

  const floors = useMemo(() => Array.from(new Set(store.rooms.map((r) => r.floor))), [store.rooms]);

  const filteredRooms = useMemo(() => {
    return store.rooms.filter((r) => {
      if (!r.active || r.isPseudo) return false;
      if (categoryFilter !== 'ALL' && r.categoryId !== categoryFilter) return false;
      if (floorFilter !== 'ALL' && r.floor !== floorFilter) return false;
      if (roomSearch.trim()) {
        const q = roomSearch.toLowerCase();
        const cat = getCategoryMeta(r.categoryId).name.toLowerCase();
        if (!r.number.toLowerCase().includes(q) && !r.name.toLowerCase().includes(q) && !cat.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [store.rooms, categoryFilter, floorFilter, roomSearch]);

  const physicalTotal = useMemo(
    () => store.rooms.filter((r) => !r.isPseudo && r.active).length,
    [store.rooms]
  );

  const upcomingUnallocated = useMemo(
    () =>
      store.reservations.filter(
        (r) =>
          !r.roomId &&
          r.status !== 'Cancelled' &&
          r.status !== 'No Show' &&
          r.status !== 'Checked Out' &&
          datePart(r.checkOut) >= todayISO()
      ),
    [store.reservations]
  );

  const pastUnallocatedCount = useMemo(
    () =>
      store.reservations.filter(
        (r) =>
          !r.roomId &&
          r.status !== 'Cancelled' &&
          r.status !== 'No Show' &&
          r.status !== 'Checked Out' &&
          datePart(r.checkOut) < todayISO()
      ).length,
    [store.reservations]
  );

  // Hourly occupancy counts for DAY view
  const hourlySummary = useMemo(() => {
    if (scale !== 'day') return [];
    const activeNonPseudo = store.reservations.filter(
      (r) => r.status !== 'Cancelled' && r.status !== 'No Show' && r.status !== 'Checked Out'
    );
    const oooRoomsOnDay = new Set(
      store.blocks.filter((b) => b.blockInventory && blockCoversDate(b, startDate)).map((b) => b.roomId)
    );
    return HOURS.map((h) => {
      const overlapping = activeNonPseudo.filter((r) => overlapsHourWindow(r.checkIn, r.checkOut, startDate, h));
      const soldRooms = overlapping.filter((r) => r.status === 'In House').length;
      const arrivals = overlapping.filter((r) => r.status === 'Arrival' || r.status === 'Pending').length;
      const usedCount = overlapping.length + oooRoomsOnDay.size;
      const avail = Math.max(0, physicalTotal - usedCount);
      return { hour: h, sold: soldRooms, arrivals, avail };
    });
  }, [scale, startDate, store.reservations, store.blocks, physicalTotal]);

  // Daily occupancy counts for WEEK / MONTH view
  const dailySummary = useMemo(() => {
    if (scale === 'day') return [];
    const physicalCats: RoomCategoryId[] = [
      'budget-room',
      'standard-room',
      'deluxe-king-room',
      'superior-terrace-1bhk',
      'family-double-2bhk',
    ];
    return dates.map((d) => {
      let sold = 0;
      let avail = 0;
      for (const c of physicalCats) {
        const s = computeDailyCategoryAvailability(store, c, d);
        sold += s.sold;
        avail += s.available;
      }
      const arrivals = store.reservations.filter(
        (r) => (r.status === 'Arrival' || r.status === 'Pending') && datePart(r.checkIn) === d
      ).length;
      return { date: d, sold, arrivals, avail };
    });
  }, [scale, dates, store]);

  const today = todayISO();
  const toggleLegend = (key: string) =>
    setVisibleStatuses((prev) => ({ ...prev, [key]: !prev[key] }));

  // Compute exact pixel positioning for booking bars inside Day view (00:00 -> 24:00)
  const dayStartMs = useMemo(() => toEpochMs(`${startDate}T00:00`), [startDate]);
  const dayEndMs = dayStartMs + 24 * 3_600_000;
  const totalDayWidth = 24 * HOUR_CELL_PX;
  const activeMonthLabel = useMemo(
    () => new Date(startDate + 'T00:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
    [startDate]
  );

  const nowDate = new Date();
  const isTodaySelected = startDate === today;
  const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
  const nowLeftPx = (nowMinutes / (24 * 60)) * totalDayWidth;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Scale + Date Nav */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 p-0.5 bg-slate-50">
              {([
                { id: 'day', label: 'Day (Hourly)' },
                { id: 'week', label: 'Week' },
                { id: 'month', label: 'Month' },
              ] as const).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setScale(s.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    scale === s.id ? 'bg-[#141926] text-[#D4AF37] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 border border-slate-200 rounded-xl px-1.5 py-1 bg-white">
              <button type="button" onClick={() => setStartDate(addDaysISO(startDate, scale === 'day' ? -7 : -dayCount))} className="p-1 hover:bg-slate-100 rounded" title="Back">
                <ChevronsLeft className="w-4 h-4 text-slate-600" />
              </button>
              <button type="button" onClick={() => setStartDate(addDaysISO(startDate, -1))} className="p-1 hover:bg-slate-100 rounded" title="Prev day">
                <ChevronLeft className="w-4 h-4 text-slate-600" />
              </button>
              <input
                type="date"
                value={startDate}
                onChange={(e) => e.target.value && setStartDate(e.target.value)}
                className="text-xs font-bold font-mono text-slate-800 px-1 focus:outline-none"
              />
              <button type="button" onClick={() => setStartDate(todayISO())} className="px-2 py-0.5 text-[10px] font-bold bg-amber-50 text-[#B8860B] rounded border border-amber-200 hover:bg-amber-100">
                Today
              </button>
              <button type="button" onClick={() => setStartDate(addDaysISO(startDate, 1))} className="p-1 hover:bg-slate-100 rounded" title="Next day">
                <ChevronRight className="w-4 h-4 text-slate-600" />
              </button>
              <button type="button" onClick={() => setStartDate(addDaysISO(startDate, scale === 'day' ? 7 : dayCount))} className="p-1 hover:bg-slate-100 rounded" title="Forward">
                <ChevronsRight className="w-4 h-4 text-slate-600" />
              </button>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onSwitchToList}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5"
            >
              <List className="w-3.5 h-3.5" /> List
            </button>
            <button
              type="button"
              onClick={onSwitchToAvailability}
              className="px-3.5 py-1.5 rounded-xl bg-[#141926] hover:bg-slate-800 text-white text-xs font-bold"
            >
              Rates &amp; Stop Sell
            </button>
            <button
              type="button"
              onClick={() => onOpenNewBooking({ date: startDate, quick: true })}
              className="px-4 py-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black text-xs font-extrabold inline-flex items-center gap-1 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" /> Book Walk-In
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={roomSearch}
              onChange={(e) => setRoomSearch(e.target.value)}
              placeholder="Search room # (G1, 101, 401, 501)..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-[#B8860B]"
            />
          </div>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold bg-white">
            <option value="ALL">All Room Types</option>
            {ROOM_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select value={floorFilter} onChange={(e) => setFloorFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold bg-white">
            <option value="ALL">All Floors</option>
            {floors.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </div>

        {/* Status Legend */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-700 pt-1">
          {Object.entries(STATUS_STYLE).map(([key, st]) => (
            <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input type="checkbox" checked={Boolean(visibleStatuses[key])} onChange={() => toggleLegend(key)} className="accent-[#141926]" />
              <span className={`w-2.5 h-2.5 rounded-sm ${st.dot}`} />
              <span>{st.label}</span>
            </label>
          ))}
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input type="checkbox" checked={visibleStatuses.OOO} onChange={() => toggleLegend('OOO')} className="accent-[#141926]" />
            <span className="w-2.5 h-2.5 rounded-sm bg-purple-600" />
            <span>OOO</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input type="checkbox" checked={visibleStatuses.OOS} onChange={() => toggleLegend('OOS')} className="accent-[#141926]" />
            <span className="w-2.5 h-2.5 rounded-sm bg-slate-500" />
            <span>OOS</span>
          </label>
        </div>
      </div>

      {/* Compact Unallocated Strip (NEVER dumps 180 pills over the calendar!) */}
      {(upcomingUnallocated.length > 0 || pastUnallocatedCount > 0) && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold text-[#B8860B] uppercase tracking-wider">
              Unallocated:
            </span>
            {upcomingUnallocated.length > 0 ? (
              <>
                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold text-[11px]">
                  {upcomingUnallocated.length} Upcoming / Today
                </span>
                {upcomingUnallocated.slice(0, 4).map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => onOpenFolio(res)}
                    className="px-2.5 py-0.5 rounded-lg bg-white border border-amber-300 font-bold text-slate-800 hover:bg-amber-100 text-[11px]"
                  >
                    {res.guest.name} · {getCategoryMeta(res.categoryId).shortName} ({res.folioNo})
                  </button>
                ))}
                {upcomingUnallocated.length > 4 && (
                  <span className="text-[11px] text-slate-600 font-semibold">
                    +{upcomingUnallocated.length - 4} more
                  </span>
                )}
              </>
            ) : (
              <span className="text-emerald-700 font-bold text-[11px]">0 upcoming unallocated</span>
            )}
            {pastUnallocatedCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-bold text-[10px]">
                {pastUnallocatedCount} old past-dated hidden
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onSwitchToList}
            className="px-3 py-1 rounded-lg bg-[#141926] text-[#D4AF37] font-extrabold text-[11px] hover:bg-slate-800 shrink-0"
          >
            Review, Assign &amp; Clean Up →
          </button>
        </div>
      )}

      {/* ============== HOUR-WISE DAY VIEW (Matching eHOTL Screenshot) ============== */}
      {scale === 'day' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#B8860B]" />
              Hour-wise View — <span className="text-slate-900">{activeMonthLabel}</span> ({startDate})
            </span>
            <span className="text-[10px] text-slate-500">
              Click any hour slot to book &amp; block that room from exact Start → End time
            </span>
          </div>

          <div className="overflow-x-auto">
            <div style={{ minWidth: `${354 + totalDayWidth}px` }}>
              {/* Header Row */}
              <div className="flex bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase text-slate-600">
                <div className="sticky left-0 z-20 bg-slate-50 w-[170px] shrink-0 border-r border-slate-200 p-2.5 flex items-center">
                  Room
                </div>
                <div className="w-[92px] shrink-0 border-r border-slate-200 p-2 flex items-center justify-center">HK</div>
                <div className="w-[92px] shrink-0 border-r border-slate-200 p-2 flex items-center justify-center">Status</div>
                <div className="flex" style={{ width: `${totalDayWidth}px` }}>
                  {HOURS.map((h) => (
                    <div
                      key={h}
                      style={{ width: `${HOUR_CELL_PX}px` }}
                      className={`shrink-0 border-r border-slate-200 py-2 text-center font-mono ${
                        isTodaySelected && h === nowDate.getHours() ? 'bg-amber-50 text-[#B8860B]' : ''
                      }`}
                    >
                      {String(h).padStart(2, '0')}:00
                    </div>
                  ))}
                </div>
              </div>

              {/* Hourly Occupancy Row (Sold / Arr / Avail pills just like screenshot) */}
              <div className="flex bg-slate-100/80 border-b border-slate-200 text-[9px] font-extrabold">
                <div className="sticky left-0 z-20 bg-slate-100 w-[354px] shrink-0 border-r border-slate-200 px-3 py-1.5 flex items-center uppercase text-slate-600">
                  Occupancy (In-House · Arrivals · Free)
                </div>
                <div className="flex" style={{ width: `${totalDayWidth}px` }}>
                  {hourlySummary.map((hs) => (
                    <div
                      key={hs.hour}
                      style={{ width: `${HOUR_CELL_PX}px` }}
                      className="shrink-0 border-r border-slate-200 py-1 flex items-center justify-center gap-0.5"
                    >
                      <span className="px-1 rounded-full bg-rose-100 text-rose-700" title="In House">{hs.sold}</span>
                      <span className="px-1 rounded-full bg-amber-100 text-amber-800" title="Arrivals">{hs.arrivals}</span>
                      <span className="px-1 rounded-full bg-emerald-100 text-emerald-700" title="Available">{hs.avail}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Room Rows */}
              <div className="divide-y divide-slate-200">
                {filteredRooms.map((room) => {
                  const cat = getCategoryMeta(room.categoryId);
                  const roomReservations = store.reservations.filter(
                    (r) =>
                      r.roomId === room.id &&
                      visibleStatuses[r.status] &&
                      toEpochMs(r.checkIn, '12:00') < dayEndMs &&
                      Math.max(toEpochMs(r.checkOut, '11:00'), toEpochMs(r.checkIn, '12:00') + 3_600_000) > dayStartMs
                  );
                  const dayBlock = store.blocks.find(
                    (b) => b.roomId === room.id && visibleStatuses[b.type] && blockCoversDate(b, startDate)
                  );

                  return (
                    <div key={room.id} className="flex hover:bg-slate-50/70">
                      {/* Room Column */}
                      <div className="sticky left-0 z-10 bg-white w-[170px] shrink-0 border-r border-slate-200 px-2.5 py-2 flex items-center justify-between gap-1">
                        <div>
                          <div className="font-extrabold text-slate-900 text-xs">{room.number}</div>
                          <div className="text-[10px] text-slate-500 font-medium">{cat.shortName} · {room.floor.replace(' Floor', 'F')}</div>
                        </div>
                        <button
                          type="button"
                          title="Block room (OOO / OOS)"
                          onClick={() => {
                            setBlockRoom(room);
                            setBlockStart(startDate);
                            setBlockEnd(startDate);
                            setBlockRemarks('');
                          }}
                          className="p-1 rounded-md text-slate-400 hover:text-purple-700 hover:bg-purple-50"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* HK Column */}
                      <div className="w-[92px] shrink-0 border-r border-slate-200 px-1.5 flex items-center justify-center">
                        <span className={`w-2 h-2 rounded-full shrink-0 mr-1 ${HK_DOT[room.hkStatus]}`} />
                        <select
                          value={room.hkStatus}
                          onChange={(e) => onAction('update_room_hk', { roomId: room.id, hkStatus: e.target.value })}
                          className="text-[10px] font-bold bg-transparent text-slate-700 focus:outline-none cursor-pointer"
                        >
                          {(['Inspected', 'Clean', 'Dirty', 'Pick Up'] as HousekeepingStatus[]).map((h) => (
                            <option key={h} value={h}>{h}</option>
                          ))}
                        </select>
                      </div>

                      {/* Status Column */}
                      <div className="w-[92px] shrink-0 border-r border-slate-200 px-1.5 flex items-center justify-center">
                        <select
                          value={room.occStatus}
                          onChange={(e) => onAction('update_room_status', { roomId: room.id, occStatus: e.target.value })}
                          className={`text-[10px] font-bold rounded px-1 py-0.5 border cursor-pointer ${
                            room.occStatus === 'Occupied'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}
                        >
                          {(['Vacant', 'Occupied'] as RoomOccupancyStatus[]).map((o) => (
                            <option key={o} value={o}>{o}</option>
                          ))}
                        </select>
                      </div>

                      {/* Hourly Timeline Track with Exact Positioned Booking Bars */}
                      <div className="relative h-12 flex" style={{ width: `${totalDayWidth}px` }}>
                        {/* Clickable hour cells */}
                        {HOURS.map((h) => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => onOpenNewBooking({ roomId: room.id, date: startDate, hour: h, quick: true })}
                            style={{ width: `${HOUR_CELL_PX}px` }}
                            title={`Quick book Room ${room.number} from ${String(h).padStart(2, '0')}:00`}
                            className="shrink-0 h-full border-r border-slate-100 hover:bg-amber-50/70 transition-colors"
                          />
                        ))}

                        {/* Current Time Line */}
                        {isTodaySelected && (
                          <div
                            style={{ left: `${nowLeftPx}px` }}
                            className="absolute top-0 bottom-0 w-0.5 bg-rose-500/80 z-10 pointer-events-none"
                          />
                        )}

                        {/* OOO/OOS full-day overlay */}
                        {dayBlock && (
                          <div
                            onClick={() => {
                              if (window.confirm(`Remove ${dayBlock.type} block for Room ${room.number}? (${dayBlock.remarks})`)) {
                                onAction('delete_block', { id: dayBlock.id });
                              }
                            }}
                            title={`${dayBlock.type}: ${dayBlock.remarks} (click to remove)`}
                            className={`absolute inset-y-1.5 inset-x-1 rounded-lg flex items-center justify-center text-[10px] font-extrabold text-white cursor-pointer z-20 ${
                              dayBlock.type === 'OOO' ? 'bg-purple-600/90' : 'bg-slate-600/90'
                            }`}
                          >
                            {dayBlock.type} — {dayBlock.remarks}
                          </div>
                        )}

                        {/* Positioned Booking Bars (exact start → end timestamp) */}
                        {roomReservations.map((res) => {
                          const s = toEpochMs(res.checkIn, '12:00');
                          const eRaw = toEpochMs(res.checkOut, '11:00');
                          const e = eRaw > s ? eRaw : s + 3_600_000;
                          const clippedStart = Math.max(s, dayStartMs);
                          const clippedEnd = Math.min(e, dayEndMs);
                          const leftPx = ((clippedStart - dayStartMs) / (24 * 3_600_000)) * totalDayWidth;
                          const widthPx = Math.max(36, ((clippedEnd - clippedStart) / (24 * 3_600_000)) * totalDayWidth);
                          const sum = computeFolioSummary(res);
                          const ciLabel = res.checkIn.includes('T') ? res.checkIn.split('T')[1].slice(0, 5) : '12:00';
                          const coLabel = res.checkOut.includes('T') ? res.checkOut.split('T')[1].slice(0, 5) : '11:00';
                          const acTag = res.acPreference || (room.isAC ? 'AC' : 'Non-AC');
                          const allNotes = getReservationAllNotes(res);
                          const notesText = allNotes.join(' | ');

                          return (
                            <button
                              key={res.id}
                              type="button"
                              onClick={() => setActiveRes(res)}
                              style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                              title={`${res.guest.name} [${acTag}] | ${formatDateTimeDisplay(res.checkIn)} → ${formatDateTimeDisplay(res.checkOut)} | ${res.source} (${res.collectionType || 'Hotel Collect'}) | Total: ${formatINR(sum.grandTotal)} | Due: ${formatINR(sum.balanceDue)}${notesText ? `\nNotes: ${notesText}` : ''}`}
                              className={`absolute top-1.5 bottom-1.5 z-20 rounded-lg border px-2 flex items-center gap-1.5 text-[10px] font-bold shadow-sm overflow-hidden text-left hover:brightness-95 transition-all ${STATUS_STYLE[res.status].bar}`}
                            >
                              <span className="truncate">{res.guest.name}</span>
                              <span className={`px-1 py-0.5 rounded text-[8px] font-extrabold shrink-0 ${acTag === 'AC' ? 'bg-sky-200 text-sky-900' : 'bg-amber-200 text-amber-900'}`}>
                                {acTag}
                              </span>
                              {widthPx > 140 && (
                                <span className="text-[9px] opacity-85 font-mono shrink-0">
                                  ({s < dayStartMs ? '←' : ciLabel}–{e > dayEndMs ? '→' : coLabel})
                                </span>
                              )}
                              {allNotes.length > 0 && (
                                <span className="inline-flex items-center gap-0.5 bg-white/25 px-1 py-0.5 rounded text-[9px] shrink-0 max-w-[160px] truncate">
                                  <StickyNote className="w-2.5 h-2.5 shrink-0" />
                                  {widthPx > 260 && <span className="truncate">{allNotes[0]}</span>}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 text-[10px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
            <span>Red vertical line = current time. Bars show exact check-in → check-out blocking.</span>
            <span>Showing {filteredRooms.length} room(s)</span>
          </div>
        </div>
      )}

      {/* ============== WEEK / MONTH VIEW ============== */}
      {scale !== 'day' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs min-w-[980px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="sticky left-0 z-20 bg-slate-50 border-r border-slate-200 p-2.5 text-left w-[170px] font-extrabold text-[11px] uppercase text-slate-600">
                    Room
                  </th>
                  <th className="border-r border-slate-200 p-2 text-center w-[92px] font-extrabold text-[11px] uppercase text-slate-600">HK</th>
                  <th className="border-r border-slate-200 p-2 text-center w-[92px] font-extrabold text-[11px] uppercase text-slate-600">Status</th>
                  {dates.map((d) => {
                    const dt = new Date(d + 'T00:00:00');
                    const weekday = dt.toLocaleDateString('en-IN', { weekday: 'short' });
                    const dayNum = dt.getDate();
                    const monthShort = dt.toLocaleDateString('en-IN', { month: 'short' });
                    const isWeekend = dt.getDay() === 0 || dt.getDay() === 6;
                    const isToday = d === today;
                    return (
                      <th
                        key={d}
                        onClick={() => {
                          setStartDate(d);
                          setScale('day');
                        }}
                        title="Click date to open Hour-wise Day View"
                        className={`border-r border-slate-200 p-1.5 text-center min-w-[68px] cursor-pointer hover:bg-amber-50 ${
                          isToday ? 'bg-amber-50 border-b-2 border-b-[#B8860B]' : isWeekend ? 'bg-rose-50/40' : ''
                        }`}
                      >
                        <div className="text-[9px] uppercase text-slate-400 font-bold">{monthShort}</div>
                        <div className={`text-[10px] font-bold ${isWeekend ? 'text-rose-600' : 'text-slate-600'}`}>{weekday}</div>
                        <div className={`text-xs font-extrabold ${isToday ? 'text-[#B8860B]' : 'text-slate-900'}`}>{dayNum}</div>
                      </th>
                    );
                  })}
                </tr>

                <tr className="bg-slate-100/80 border-b border-slate-200">
                  <td colSpan={3} className="sticky left-0 z-20 bg-slate-100 border-r border-slate-200 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-600">
                    Occupancy (Sold · Arr · Avail)
                  </td>
                  {dailySummary.map((ds) => (
                    <td key={ds.date} className="border-r border-slate-200 py-1 px-0.5 text-center">
                      <div className="inline-flex items-center gap-0.5 text-[9px] font-extrabold">
                        <span className="px-1 rounded-full bg-rose-100 text-rose-700">{ds.sold}</span>
                        <span className="px-1 rounded-full bg-amber-100 text-amber-800">{ds.arrivals}</span>
                        <span className="px-1 rounded-full bg-emerald-100 text-emerald-700">{ds.avail}</span>
                      </div>
                    </td>
                  ))}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200">
                {filteredRooms.map((room) => {
                  const cat = getCategoryMeta(room.categoryId);
                  return (
                    <tr key={room.id} className="hover:bg-slate-50/70">
                      <td className="sticky left-0 z-10 bg-white border-r border-slate-200 px-2.5 py-2">
                        <div className="flex items-center justify-between gap-1">
                          <div>
                            <div className="font-extrabold text-slate-900 text-xs">{room.number}</div>
                            <div className="text-[10px] text-slate-500 font-medium">{cat.shortName} · {room.floor.replace(' Floor', 'F')}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setBlockRoom(room);
                              setBlockStart(todayISO());
                              setBlockEnd(todayISO());
                              setBlockRemarks('');
                            }}
                            className="p-1 rounded-md text-slate-400 hover:text-purple-700 hover:bg-purple-50"
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="border-r border-slate-200 px-1.5 py-1.5 text-center">
                        <div className="inline-flex items-center gap-1">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${HK_DOT[room.hkStatus]}`} />
                          <select value={room.hkStatus} onChange={(e) => onAction('update_room_hk', { roomId: room.id, hkStatus: e.target.value })} className="text-[10px] font-bold bg-transparent text-slate-700 focus:outline-none cursor-pointer">
                            {(['Inspected', 'Clean', 'Dirty', 'Pick Up'] as HousekeepingStatus[]).map((h) => <option key={h} value={h}>{h}</option>)}
                          </select>
                        </div>
                      </td>
                      <td className="border-r border-slate-200 px-1.5 py-1.5 text-center">
                        <select
                          value={room.occStatus}
                          onChange={(e) => onAction('update_room_status', { roomId: room.id, occStatus: e.target.value })}
                          className={`text-[10px] font-bold rounded px-1 py-0.5 border cursor-pointer ${
                            room.occStatus === 'Occupied' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-blue-50 text-blue-700 border-blue-200'
                          }`}
                        >
                          {(['Vacant', 'Occupied'] as RoomOccupancyStatus[]).map((o) => <option key={o} value={o}>{o}</option>)}
                        </select>
                      </td>
                      {dates.map((d) => {
                        const res = store.reservations.find(
                          (r) => r.roomId === room.id && visibleStatuses[r.status] && overlapsDateRange(r.checkIn, r.checkOut, d)
                        );
                        const block = store.blocks.find(
                          (b) => b.roomId === room.id && visibleStatuses[b.type] && blockCoversDate(b, d)
                        );
                        const stopSell =
                          visibleStatuses.StopSell && !room.isPseudo && Boolean(store.dailyMatrix[d]?.[room.categoryId]?.stopSell);
                        const isStart = res && (datePart(res.checkIn) === d || d === startDate);
                        const summary = res ? computeFolioSummary(res) : null;
                        return (
                          <td
                            key={d}
                            onClick={() => {
                              if (res) setActiveRes(res);
                              else if (!block) onOpenNewBooking({ roomId: room.id, date: d, quick: true });
                            }}
                            className={`border-r border-slate-100 p-0.5 h-11 cursor-pointer ${
                              d === today ? 'bg-amber-50/30' : ''
                            } ${stopSell && !res && !block ? 'bg-pink-50' : ''} hover:bg-amber-50/60`}
                          >
                            {block ? (
                              <div
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (window.confirm(`Remove ${block.type} block for Room ${room.number}?`)) onAction('delete_block', { id: block.id });
                                }}
                                className={`h-full rounded px-1 flex items-center justify-center text-[9px] font-extrabold text-white ${block.type === 'OOO' ? 'bg-purple-600' : 'bg-slate-500'}`}
                              >
                                {block.type}
                              </div>
                            ) : res ? (() => {
                              const acTag = res.acPreference || (room.isAC ? 'AC' : 'Non-AC');
                              const allNotes = getReservationAllNotes(res);
                              return (
                                <div
                                  title={`${res.guest.name} [${acTag}] | ${formatDateTimeDisplay(res.checkIn)} → ${formatDateTimeDisplay(res.checkOut)} | Total: ${formatINR(summary?.grandTotal || 0)}${allNotes.length ? `\nNotes: ${allNotes.join(' | ')}` : ''}`}
                                  className={`h-full rounded px-1 flex items-center gap-1 text-[9px] font-bold border shadow-sm truncate ${STATUS_STYLE[res.status].bar}`}
                                >
                                  {isStart ? (
                                    <>
                                      <span className="truncate">{res.guest.name}</span>
                                      <span className="text-[7px] px-0.5 rounded bg-white/30 shrink-0">{acTag === 'AC' ? 'AC' : 'N-AC'}</span>
                                      {allNotes.length > 0 && <StickyNote className="w-2.5 h-2.5 shrink-0" />}
                                    </>
                                  ) : (
                                    <span className="opacity-60 text-[9px]">···</span>
                                  )}
                                </div>
                              );
                            })() : stopSell ? (
                              <div className="h-full flex items-center justify-center text-[8px] font-extrabold uppercase text-pink-700">Stop</div>
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 text-[10px] text-slate-500 flex items-center justify-between">
            <span className="inline-flex items-center gap-1"><CalendarIcon className="w-3 h-3 text-[#B8860B]" /> Tip: Click any date header to jump into Hour-wise Day View.</span>
            <span>Showing {filteredRooms.length} room(s)</span>
          </div>
        </div>
      )}

      {/* Booking Actions Modal */}
      {activeRes && (() => {
        const res = store.reservations.find((r) => r.id === activeRes.id) || activeRes;
        const rm = res.roomId ? store.rooms.find((r) => r.id === res.roomId) : undefined;
        const sum = computeFolioSummary(res);
        const acTag = res.acPreference || (rm?.isAC ? 'AC' : 'Non-AC');
        const allNotes = getReservationAllNotes(res);
        return (
          <div className="fixed inset-0 z-[205] bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setActiveRes(null)}>
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-start justify-between border-b border-slate-200 pb-3 mb-4">
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold uppercase text-[#B8860B]">{res.folioNo} · {res.source}</span>
                    <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${acTag === 'AC' ? 'bg-sky-100 text-sky-800' : 'bg-amber-100 text-amber-800'}`}>
                      {acTag}
                    </span>
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                      {res.collectionType || 'Hotel Collect'}
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900 mt-0.5">{res.guest.name}</h3>
                  <p className="text-xs text-slate-500">{rm ? `Room ${rm.number}` : 'Unallocated'} · {formatDateTimeDisplay(res.checkIn)} → {formatDateTimeDisplay(res.checkOut)}</p>
                  <p className="text-xs font-mono font-bold mt-1">
                    Total {formatINR(sum.grandTotal)} · <span className={sum.balanceDue > 0 ? 'text-rose-600' : 'text-emerald-600'}>Due {formatINR(sum.balanceDue)}</span>
                  </p>
                </div>
                <button type="button" onClick={() => setActiveRes(null)} className="p-1 text-slate-400 hover:text-slate-700"><X className="w-4 h-4" /></button>
              </div>
              {allNotes.length > 0 && (
                <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1">
                  <p className="text-[10px] font-extrabold uppercase text-[#B8860B] inline-flex items-center gap-1">
                    <StickyNote className="w-3 h-3" /> Guest / Front-Desk Notes
                  </p>
                  {allNotes.map((n, idx) => (
                    <p key={idx} className="text-slate-800 font-medium">• {n}</p>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 text-xs font-bold">
                <button type="button" onClick={() => { setActiveRes(null); onOpenFolio(res); }} className="p-2.5 rounded-xl bg-[#141926] text-[#D4AF37] hover:bg-slate-800">Open Folio / Receipt</button>
                <button type="button" onClick={() => { setActiveRes(null); onOpenEditBooking(res); }} className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800">Edit / Change Timing</button>
                <button type="button" onClick={async () => { await onAction('transition_status', { id: res.id, status: 'In House' }); setActiveRes(null); }} className="p-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200">Check In</button>
                <button type="button" onClick={async () => { await onAction('transition_status', { id: res.id, status: 'Checked Out' }); setActiveRes(null); }} className="p-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200">Check Out</button>
                <button type="button" onClick={() => { setActiveRes(null); onOpenFolio(res); }} className="p-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200">Record Payment</button>
                <button type="button" onClick={async () => { await onAction('deallocate_room', { id: res.id }); setActiveRes(null); }} className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200">Deallocate Room</button>
                <button type="button" onClick={async () => { await onAction('transition_status', { id: res.id, status: 'No Show' }); setActiveRes(null); }} className="p-2.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-700 border border-orange-200">No Show</button>
                <button type="button" onClick={async () => { await onAction('transition_status', { id: res.id, status: 'Cancelled' }); setActiveRes(null); }} className="p-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200">Cancel Booking</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* OOO / OOS Modal */}
      {blockRoom && (
        <div className="fixed inset-0 z-[205] bg-slate-900/50 flex items-center justify-center p-4" onClick={() => setBlockRoom(null)}>
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-extrabold text-slate-900">Block Room {blockRoom.number} (OOO / OOS)</h3>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setBlockType('OOO')} className={`py-2 rounded-lg font-bold border ${blockType === 'OOO' ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-slate-700 border-slate-300'}`}>OOO (Out of Order)</button>
              <button type="button" onClick={() => setBlockType('OOS')} className={`py-2 rounded-lg font-bold border ${blockType === 'OOS' ? 'bg-slate-600 text-white border-slate-600' : 'bg-white text-slate-700 border-slate-300'}`}>OOS (Out of Service)</button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><label className="font-bold text-[10px] uppercase text-slate-500 block mb-1">Start</label><input type="date" value={blockStart} onChange={(e) => setBlockStart(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
              <div><label className="font-bold text-[10px] uppercase text-slate-500 block mb-1">End</label><input type="date" value={blockEnd} onChange={(e) => setBlockEnd(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
            </div>
            <div><label className="font-bold text-[10px] uppercase text-slate-500 block mb-1">Reason / Remarks</label><input value={blockRemarks} onChange={(e) => setBlockRemarks(e.target.value)} placeholder="AC service, plumbing, deep clean..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setBlockRoom(null)} className="px-4 py-2 rounded-lg border border-slate-300 font-bold">Cancel</button>
              <button type="button" onClick={async () => {
                const ok = await onAction('create_block', { roomId: blockRoom.id, type: blockType, startDate: blockStart, endDate: blockEnd, blockInventory: blockType === 'OOO', remarks: blockRemarks });
                if (ok) setBlockRoom(null);
              }} className="px-4 py-2 rounded-lg bg-[#141926] text-[#D4AF37] font-extrabold">Save Block</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
