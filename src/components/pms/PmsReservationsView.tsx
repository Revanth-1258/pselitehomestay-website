'use client';

import React, { useMemo, useState, useEffect } from 'react';
import { Search, Download, Plus, MessageCircle, FileText, Trash2, CheckCircle2, Ban, Sparkles } from 'lucide-react';
import {
  BOOKING_SOURCES,
  type AcPreference,
  type PaymentMode,
  type PmsReservation,
  type PmsStoreData,
} from '@/lib/pms/types';
import {
  buildWhatsAppLink,
  computeFolioSummary,
  datePart,
  exportToCsv,
  formatDateTimeDisplay,
  formatINR,
  getCategoryMeta,
  isRoomFree,
  todayISO,
} from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  initialTab?: string;
  canDelete?: boolean;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<boolean>;
  onOpenNew: () => void;
  onOpenFolio: (res: PmsReservation) => void;
}

const TABS = [
  'All',
  'Upcoming Unallocated',
  'Past Unallocated',
  'Arrival',
  'In House',
  'Due Checkout',
  'Checked Out',
  'Pending',
  'No Show',
  'Cancelled',
] as const;

export const PmsReservationsView: React.FC<Props> = ({
  store,
  initialTab = 'All',
  canDelete = false,
  onAction,
  onOpenNew,
  onOpenFolio,
}) => {
  const [tab, setTab] = useState<string>(initialTab);
  const [search, setSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkPayMode, setBulkPayMode] = useState<PaymentMode>('UPI');
  const [assignPick, setAssignPick] = useState<Record<string, { roomId: string; ac: AcPreference }>>({});
  const [dateDrafts, setDateDrafts] = useState<Record<string, { checkIn: string; checkOut: string }>>({});
  const today = todayISO();

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  const counts = useMemo(() => {
    const isUnallocActive = (r: PmsReservation) =>
      !r.roomId && r.status !== 'Cancelled' && r.status !== 'No Show' && r.status !== 'Checked Out';
    return {
      upcomingUnalloc: store.reservations.filter((r) => isUnallocActive(r) && datePart(r.checkOut) >= today).length,
      pastUnalloc: store.reservations.filter((r) => isUnallocActive(r) && datePart(r.checkOut) < today).length,
    };
  }, [store.reservations, today]);

  const filtered = useMemo(() => {
    return store.reservations.filter((r) => {
      if (tab === 'Upcoming Unallocated') {
        if (r.roomId || r.status === 'Cancelled' || r.status === 'No Show' || r.status === 'Checked Out') return false;
        if (datePart(r.checkOut) < today) return false;
      } else if (tab === 'Past Unallocated') {
        if (r.roomId || r.status === 'Cancelled' || r.status === 'No Show' || r.status === 'Checked Out') return false;
        if (datePart(r.checkOut) >= today) return false;
      } else if (tab === 'Due Checkout') {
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
          !(r.guest.phone || '').toLowerCase().includes(q) &&
          !rm.toLowerCase().includes(q) &&
          !(r.sourceBookingId || '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [store.reservations, store.rooms, tab, sourceFilter, search, today]);

  const activeRooms = useMemo(() => store.rooms.filter((r) => r.active && !r.isPseudo), [store.rooms]);

  const allVisibleSelected = filtered.length > 0 && filtered.every((r) => selectedIds.includes(r.id));
  const toggleSelectAll = () => {
    if (allVisibleSelected) setSelectedIds([]);
    else setSelectedIds(filtered.map((r) => r.id));
  };
  const toggleSelectOne = (id: string) =>
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const runBulkCleanup = async (mode: 'checkout' | 'checkout_paid' | 'cancel' | 'delete') => {
    if (selectedIds.length === 0) return;
    const msg =
      mode === 'delete'
        ? `Permanently DELETE ${selectedIds.length} selected reservation(s)? (Use for Test/Duplicate bookings.)`
        : mode === 'checkout_paid'
          ? `Mark ${selectedIds.length} selected reservation(s) as Checked Out & PAID (${bulkPayMode})?`
          : mode === 'checkout'
            ? `Mark ${selectedIds.length} selected reservation(s) as Checked Out?`
            : `Mark ${selectedIds.length} selected reservation(s) as Cancelled?`;
    if (!window.confirm(msg)) return;
    const ok = await onAction('bulk_cleanup_reservations', {
      ids: selectedIds,
      mode,
      paymentMode: bulkPayMode,
    });
    if (ok) setSelectedIds([]);
  };

  const quickSelectTestDuplicates = () => {
    const seen = new Set<string>();
    const dupOrTestIds: string[] = [];
    for (const r of filtered) {
      const nameLow = r.guest.name.toLowerCase().trim();
      const key = `${nameLow}|${datePart(r.checkIn)}|${r.categoryId}`;
      const isJunk = nameLow.includes('test') || nameLow === 'valued guest' || nameLow === 'guest';
      if (isJunk || seen.has(key)) dupOrTestIds.push(r.id);
      else seen.add(key);
    }
    setSelectedIds(dupOrTestIds);
  };

  const handleExport = () => {
    exportToCsv(
      `ps-elite-reservations-${today}.csv`,
      ['Folio', 'Status', 'Guest', 'Phone', 'Source', 'Room', 'AC', 'Type', 'Check-In', 'Check-Out', 'Total', 'Paid', 'Balance'],
      filtered.map((r) => {
        const rm = r.roomId ? store.rooms.find((x) => x.id === r.roomId)?.number || 'Unallocated' : 'Unallocated';
        const s = computeFolioSummary(r);
        return [r.folioNo, r.status, r.guest.name, r.guest.phone, r.source, rm, r.acPreference || 'AC', getCategoryMeta(r.categoryId).name, r.checkIn, r.checkOut, s.grandTotal, s.netPaid, s.balanceDue];
      })
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {TABS.map((t) => {
              const badge =
                t === 'Upcoming Unallocated' && counts.upcomingUnalloc > 0
                  ? ` (${counts.upcomingUnalloc})`
                  : t === 'Past Unallocated' && counts.pastUnalloc > 0
                    ? ` (${counts.pastUnalloc})`
                    : '';
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTab(t);
                    setSelectedIds([]);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    tab === t
                      ? 'bg-[#141926] text-[#D4AF37]'
                      : t === 'Past Unallocated' && counts.pastUnalloc > 0
                        ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                        : t === 'Upcoming Unallocated' && counts.upcomingUnalloc > 0
                          ? 'bg-blue-100 text-blue-900 hover:bg-blue-200'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {t}{badge}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={handleExport} className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold inline-flex items-center gap-1">
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button type="button" onClick={onOpenNew} className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black text-xs font-extrabold inline-flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /> New Booking
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
          {(tab === 'Past Unallocated' || tab === 'Upcoming Unallocated' || filtered.length > 0) && (
            <button
              type="button"
              onClick={quickSelectTestDuplicates}
              className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold inline-flex items-center gap-1 hover:bg-rose-100"
              title="Auto-selects Test Guest, Valued Guest & duplicate same-day attempts"
            >
              <Sparkles className="w-3.5 h-3.5" /> Select Test / Duplicates
            </button>
          )}
        </div>

        {/* Bulk Cleanup Action Bar (Appears whenever rows are checked) */}
        {selectedIds.length > 0 && (
          <div className="p-3 rounded-xl bg-[#141926] text-white flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-extrabold text-[#D4AF37]">
              {selectedIds.length} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => runBulkCleanup('checkout')} className="px-3 py-1.5 rounded-lg bg-amber-500 text-black font-bold inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> Mark Checked Out
              </button>
              <div className="inline-flex items-center gap-1 bg-white/10 rounded-lg p-0.5">
                <select value={bulkPayMode} onChange={(e) => setBulkPayMode(e.target.value as PaymentMode)} className="bg-transparent text-white text-[11px] font-bold px-2 py-1 focus:outline-none">
                  <option value="UPI" className="text-black">UPI</option>
                  <option value="Cash" className="text-black">Cash</option>
                  <option value="Bank Transfer" className="text-black">Bank Transfer</option>
                </select>
                <button type="button" onClick={() => runBulkCleanup('checkout_paid')} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold">
                  Checked Out + Paid
                </button>
              </div>
              <button type="button" onClick={() => runBulkCleanup('cancel')} className="px-3 py-1.5 rounded-lg bg-orange-600 text-white font-bold inline-flex items-center gap-1">
                <Ban className="w-3.5 h-3.5" /> Mark Cancelled
              </button>
              {canDelete && (
                <button type="button" onClick={() => runBulkCleanup('delete')} className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold inline-flex items-center gap-1">
                  <Trash2 className="w-3.5 h-3.5" /> Delete Selected
                </button>
              )}
              <button type="button" onClick={() => setSelectedIds([])} className="px-2 py-1 text-slate-300 hover:text-white">
                Clear
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Helpful Guidance Tip for Past/Upcoming Unallocated */}
      {tab === 'Past Unallocated' && filtered.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
          <strong>Safe Cleanup Guide:</strong> These bookings all have check-out dates <strong>before {today}</strong>. Click <strong>Select Test / Duplicates</strong> → <strong>Delete Selected</strong> first, then select confirmed past stays → <strong>Checked Out + Paid</strong> (or <strong>Mark Cancelled</strong> for abandoned Pending web attempts). No need to assign physical room numbers to old stays!
        </div>
      )}

      {tab === 'Upcoming Unallocated' && filtered.length > 0 && (
        <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900">
          <strong>Manual Room Review:</strong> Confirm <strong>AC / Non-AC</strong> and pick an available physical room right in each row below — clicking <strong>Assign</strong> immediately blocks it on your Hourly Calendar!
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs min-w-[980px]">
          <thead>
            <tr className="bg-slate-100 text-[10px] uppercase tracking-wider text-slate-600">
              <th className="p-3 w-9">
                <input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAll} className="accent-[#141926]" />
              </th>
              <th className="p-3">Folio</th>
              <th className="p-3">Guest</th>
              <th className="p-3">Room / Assign</th>
              <th className="p-3">Source</th>
              <th className="p-3">Check-In / Out</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Total / Due</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.length === 0 ? (
              <tr><td colSpan={9} className="p-10 text-center text-slate-400">No reservations match this filter.</td></tr>
            ) : (
              filtered.map((r) => {
                const rm = r.roomId ? store.rooms.find((x) => x.id === r.roomId) : undefined;
                const s = computeFolioSummary(r);
                const pick = assignPick[r.id] || { roomId: '', ac: r.acPreference || 'AC' };
                const freeRooms = !r.roomId
                  ? activeRooms.filter((room) => isRoomFree(store, room.id, r.checkIn, r.checkOut, r.id))
                  : [];

                return (
                  <tr key={r.id} className={`hover:bg-amber-50/40 ${selectedIds.includes(r.id) ? 'bg-amber-50/70' : ''}`}>
                    <td className="p-3">
                      <input type="checkbox" checked={selectedIds.includes(r.id)} onChange={() => toggleSelectOne(r.id)} className="accent-[#141926]" />
                    </td>
                    <td className="p-3 font-mono font-bold text-[#B8860B]">{r.folioNo}</td>
                    <td className="p-3">
                      <p className="font-bold text-slate-900">{r.guest.name}</p>
                      <p className="text-[11px] text-slate-500">{r.guest.phone || '—'}</p>
                    </td>
                    <td className="p-3">
                      {rm ? (
                        <>
                          <span className="font-bold text-slate-800">{rm.number}</span>{' '}
                          <span className={`text-[9px] font-extrabold px-1 py-0.5 rounded ${(r.acPreference || 'AC') === 'AC' ? 'bg-sky-100 text-sky-800' : 'bg-amber-100 text-amber-800'}`}>{r.acPreference || 'AC'}</span>
                          <span className="block text-[10px] text-slate-500">{getCategoryMeta(r.categoryId).shortName}</span>
                        </>
                      ) : tab === 'Upcoming Unallocated' ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <select
                            value={pick.ac}
                            onChange={(e) => setAssignPick((p) => ({ ...p, [r.id]: { ...pick, ac: e.target.value as AcPreference } }))}
                            className="px-1.5 py-1 rounded border border-slate-300 bg-white text-[10px] font-bold"
                          >
                            <option value="AC">AC</option>
                            <option value="Non-AC">Non-AC</option>
                          </select>
                          <select
                            value={pick.roomId}
                            onChange={(e) => setAssignPick((p) => ({ ...p, [r.id]: { ...pick, roomId: e.target.value } }))}
                            className="px-1.5 py-1 rounded border border-blue-300 bg-white text-[10px] font-bold"
                          >
                            <option value="">Pick room...</option>
                            {freeRooms.map((fr) => (
                              <option key={fr.id} value={fr.id}>
                                {fr.number} ({getCategoryMeta(fr.categoryId).shortName})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!pick.roomId}
                            onClick={() => onAction('quick_assign_room', { id: r.id, roomId: pick.roomId, acPreference: pick.ac })}
                            className="px-2 py-1 rounded bg-blue-600 text-white text-[10px] font-bold disabled:opacity-40"
                          >
                            Assign
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="font-bold text-amber-700">Unallocated</span>{' '}
                          <span className={`text-[9px] font-extrabold px-1 py-0.5 rounded ${(r.acPreference || 'AC') === 'AC' ? 'bg-sky-100 text-sky-800' : 'bg-amber-100 text-amber-800'}`}>{r.acPreference || 'AC'}</span>
                          <span className="block text-[10px] text-slate-500">{getCategoryMeta(r.categoryId).shortName}</span>
                        </>
                      )}
                    </td>
                    <td className="p-3">
                      <span className="font-semibold text-slate-700">{r.source}</span>
                      <span className={`block text-[9px] font-bold ${r.collectionType === 'OTA Collect' ? 'text-purple-700' : 'text-emerald-700'}`}>{r.collectionType || 'Hotel Collect'}</span>
                    </td>
                    <td className="p-3 text-[11px] min-w-[205px]">
                      {(() => {
                        const draft = dateDrafts[r.id];
                        const ciVal = draft?.checkIn ?? (r.checkIn.includes('T') ? r.checkIn.slice(0, 16) : `${r.checkIn.slice(0, 10)}T12:00`);
                        const coVal = draft?.checkOut ?? (r.checkOut.includes('T') ? r.checkOut.slice(0, 16) : `${r.checkOut.slice(0, 10)}T11:00`);
                        const isDirty = Boolean(draft && (draft.checkIn !== r.checkIn.slice(0, 16) || draft.checkOut !== r.checkOut.slice(0, 16)));
                        return (
                          <div className="space-y-1">
                            <input
                              type="datetime-local"
                              value={ciVal}
                              onChange={(e) => setDateDrafts((p) => ({ ...p, [r.id]: { checkIn: e.target.value, checkOut: coVal } }))}
                              className="w-full px-1.5 py-0.5 rounded border border-slate-200 bg-white font-mono text-[10px] focus:border-[#B8860B] focus:outline-none"
                              title="Edit Check-In date & time"
                            />
                            <div className="flex items-center gap-1">
                              <input
                                type="datetime-local"
                                value={coVal}
                                onChange={(e) => setDateDrafts((p) => ({ ...p, [r.id]: { checkIn: ciVal, checkOut: e.target.value } }))}
                                className="flex-1 min-w-0 px-1.5 py-0.5 rounded border border-slate-200 bg-white font-mono text-[10px] focus:border-[#B8860B] focus:outline-none"
                                title="Edit Check-Out date & time"
                              />
                              {isDirty && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const ok = await onAction('update_reservation', { id: r.id, checkIn: ciVal, checkOut: coVal });
                                    if (ok) {
                                      setDateDrafts((prev) => {
                                        const copy = { ...prev };
                                        delete copy[r.id];
                                        return copy;
                                      });
                                    }
                                  }}
                                  className="px-2 py-0.5 rounded bg-emerald-600 text-white font-bold text-[10px] shrink-0"
                                >
                                  Save
                                </button>
                              )}
                            </div>
                            <span className="sr-only">{formatDateTimeDisplay(r.checkIn)}</span>
                          </div>
                        );
                      })()}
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
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Delete ${r.folioNo} (${r.guest.name})?`)) {
                                onAction('delete_reservation', { id: r.id });
                              }
                            }}
                            className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200"
                            title="Delete booking"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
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
