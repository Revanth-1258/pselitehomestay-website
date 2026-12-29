'use client';

import React, { useState, useMemo } from 'react';
import { X, Plus, BedDouble, MessageCircle, Printer, CheckCircle2 } from 'lucide-react';
import {
  BOOKING_SOURCES,
  PAYMENT_MODES,
  PROPERTY_INFO,
  ROOM_CATEGORIES,
  type AcPreference,
  type BookingSource,
  type CollectionType,
  type GstMode,
  type MealPlanCode,
  type PaymentMode,
  type PmsReservation,
  type PmsStoreData,
  type ReservationStatus,
  type RoomCategoryId,
} from '@/lib/pms/types';
import {
  addDaysISO,
  buildWhatsAppLink,
  diffNights,
  escapeHtml,
  formatDateTimeDisplay,
  formatINR,
  getCategoryMeta,
  isRoomFree,
  nowDateTimeLocal,
  openPrintWindow,
  todayISO,
} from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  initialReservation?: PmsReservation | null;
  prefillRoomId?: string | null;
  prefillDate?: string | null;
  prefillHour?: number | null;
  quickMode?: boolean;
  onClose: () => void;
  onSubmit: (action: 'create_reservation' | 'update_reservation', payload: Record<string, unknown>) => Promise<boolean>;
}

const PHYSICAL_CATS = ROOM_CATEGORIES.filter((c) => !c.isPseudo);

export const PmsBookingModal: React.FC<Props> = ({
  store,
  initialReservation,
  prefillRoomId,
  prefillDate,
  prefillHour,
  onClose,
  onSubmit,
}) => {
  const isEdit = Boolean(initialReservation);
  const prefillRoom = prefillRoomId ? store.rooms.find((r) => r.id === prefillRoomId) : undefined;

  const baseDate = prefillDate || todayISO();
  const ciHourStr = prefillHour !== undefined && prefillHour !== null
    ? `${String(prefillHour).padStart(2, '0')}:00`
    : store.settings.defaultCheckInTime;
  const coDefault = `${addDaysISO(baseDate, 1)}T${prefillHour !== undefined && prefillHour !== null ? String(prefillHour).padStart(2, '0') + ':00' : store.settings.defaultCheckOutTime}`;

  // Receipt-Generator Style Core Fields
  const [guestName, setGuestName] = useState(initialReservation?.guest.name || '');
  const [guestPhone, setGuestPhone] = useState(initialReservation?.guest.phone || '');
  const [adults, setAdults] = useState(initialReservation?.adults || 2);
  const [children, setChildren] = useState(initialReservation?.children || 0);
  const [checkIn, setCheckIn] = useState(initialReservation?.checkIn || `${baseDate}T${ciHourStr}`);
  const [checkOut, setCheckOut] = useState(initialReservation?.checkOut || coDefault);
  const [timingPolicy, setTimingPolicy] = useState(
    initialReservation?.timingPolicy || '24-Hour Flexible Check-In / Check-Out'
  );
  const [status, setStatus] = useState<ReservationStatus>(initialReservation?.status || 'Arrival');
  const [source, setSource] = useState<BookingSource>(initialReservation?.source || 'Walk-In');
  const [acPreference, setAcPreference] = useState<AcPreference>(
    initialReservation?.acPreference || (prefillRoom && !prefillRoom.isAC ? 'Non-AC' : 'AC')
  );
  const [collectionType, setCollectionType] = useState<CollectionType>(
    initialReservation?.collectionType || 'Hotel Collect'
  );

  const handleSourceChange = (nextSrc: BookingSource) => {
    setSource(nextSrc);
    const policy = store.settings.otaPolicies?.find((p) => p.source === nextSrc);
    if (policy) setCollectionType(policy.defaultCollection);
    else setCollectionType('Hotel Collect');
  };

  // Room selection: Category Quantity Mode (auto-assigns free rooms!) OR Exact Room Mode
  const [pickMode, setPickMode] = useState<'category' | 'exact'>(isEdit || prefillRoom ? 'exact' : 'category');
  const [categoryCounts, setCategoryCounts] = useState<Partial<Record<RoomCategoryId, number>>>(() =>
    prefillRoom ? { [prefillRoom.categoryId]: 1 } : { 'standard-room': 1 }
  );
  const [selectedRoomIds, setSelectedRoomIds] = useState<string[]>(
    initialReservation?.roomId ? [initialReservation.roomId] : prefillRoom ? [prefillRoom.id] : []
  );

  // Price & Advance (receipt generator style!)
  const nights = useMemo(() => diffNights(checkIn, checkOut), [checkIn, checkOut]);

  const suggestedTotal = useMemo(() => {
    if (initialReservation) return initialReservation.ratePerNight * nights;
    if (pickMode === 'exact' && selectedRoomIds.length > 0) {
      return selectedRoomIds.reduce((sum, id) => {
        const rm = store.rooms.find((r) => r.id === id);
        return sum + (rm?.baseRate || 0) * nights;
      }, 0);
    }
    return Object.entries(categoryCounts).reduce((sum, [cid, cnt]) => {
      return sum + (cnt || 0) * getCategoryMeta(cid as RoomCategoryId).baseRate * nights;
    }, 0);
  }, [initialReservation, pickMode, selectedRoomIds, categoryCounts, store.rooms, nights]);

  const [manualTotal, setManualTotal] = useState<number | null>(null);
  const agreedTotal = manualTotal !== null ? manualTotal : suggestedTotal;
  const [advanceAmount, setAdvanceAmount] = useState<number>(0);
  const [advancePaidAt, setAdvancePaidAt] = useState<string>(nowDateTimeLocal());
  const [advanceMode, setAdvanceMode] = useState<PaymentMode>('UPI');
  const [gstMode, setGstMode] = useState<GstMode>(initialReservation?.gstMode || '0');
  const [mealPlan, setMealPlan] = useState<MealPlanCode>(initialReservation?.mealPlan || 'EP');

  // Optional Extra Fields (hidden by default for super fast walk-in entry!)
  const [showMore, setShowMore] = useState(isEdit);
  const [guestEmail, setGuestEmail] = useState(initialReservation?.guest.email || '');
  const [idType, setIdType] = useState<string>(initialReservation?.guest.idType || '');
  const [idNumber, setIdNumber] = useState(initialReservation?.guest.idNumber || '');
  const [address, setAddress] = useState(initialReservation?.guest.address || '');
  const [city, setCity] = useState(initialReservation?.guest.city || '');
  const [guestGstin, setGuestGstin] = useState(initialReservation?.guest.gstin || '');
  const [needExtraBed, setNeedExtraBed] = useState(Boolean(initialReservation?.needExtraBed));
  const [needTemplePickup, setNeedTemplePickup] = useState(Boolean(initialReservation?.needTemplePickup));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const activeRooms = useMemo(() => store.rooms.filter((r) => r.active && !r.isPseudo), [store.rooms]);

  const roomFreeMap = useMemo(() => {
    const m: Record<string, boolean> = {};
    for (const r of activeRooms) {
      m[r.id] = isRoomFree(store, r.id, checkIn, checkOut, initialReservation?.id);
    }
    return m;
  }, [activeRooms, store, checkIn, checkOut, initialReservation?.id]);

  const freeCountByCat = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of PHYSICAL_CATS) {
      counts[c.id] = activeRooms.filter((r) => r.categoryId === c.id && roomFreeMap[r.id]).length;
    }
    return counts;
  }, [activeRooms, roomFreeMap]);

  const roomSummaryLabel = useMemo(() => {
    if (pickMode === 'exact' && selectedRoomIds.length > 0) {
      return selectedRoomIds
        .map((id) => {
          const rm = store.rooms.find((x) => x.id === id);
          return rm ? `${rm.number} (${getCategoryMeta(rm.categoryId).shortName})` : '';
        })
        .filter(Boolean)
        .join(', ');
    }
    return (
      Object.entries(categoryCounts)
        .filter(([, c]) => (c || 0) > 0)
        .map(([cid, c]) => `${c} x ${getCategoryMeta(cid as RoomCategoryId).name}`)
        .join(', ') || '1 x Standard Room'
    );
  }, [pickMode, selectedRoomIds, categoryCounts, store.rooms]);

  const balanceDue = Math.max(0, agreedTotal - advanceAmount);

  const adjustCatCount = (catId: RoomCategoryId, delta: number) => {
    setManualTotal(null);
    setCategoryCounts((prev) => {
      const next = Math.max(0, Math.min(10, (prev[catId] || 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[catId];
      else copy[catId] = next;
      return copy;
    });
  };

  const toggleExactRoom = (id: string) => {
    setManualTotal(null);
    if (isEdit) {
      setSelectedRoomIds([id]);
      return;
    }
    setSelectedRoomIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const buildPayload = (): Record<string, unknown> => {
    const primaryCat: RoomCategoryId =
      pickMode === 'exact' && selectedRoomIds[0]
        ? store.rooms.find((r) => r.id === selectedRoomIds[0])?.categoryId || 'standard-room'
        : ((Object.keys(categoryCounts)[0] as RoomCategoryId) || 'standard-room');

    return {
      ...(isEdit ? { id: initialReservation!.id, updateTariffLine: true } : {}),
      guestName: guestName.trim(),
      guestPhone: guestPhone.trim(),
      guestEmail: guestEmail.trim(),
      adults,
      children,
      checkIn,
      checkOut,
      timingPolicy,
      status,
      source,
      acPreference,
      collectionType,
      mealPlan,
      gstMode,
      categoryId: primaryCat,
      ...(pickMode === 'exact'
        ? { roomId: selectedRoomIds[0] ?? null, roomIds: isEdit ? undefined : selectedRoomIds, autoAssign: false }
        : { categoryCounts, autoAssign: true }),
      agreedTotal: isEdit ? undefined : agreedTotal,
      ratePerNight: Math.round(agreedTotal / Math.max(1, nights * Math.max(1, pickMode === 'exact' ? selectedRoomIds.length : Object.values(categoryCounts).reduce((a, b) => (a || 0) + (b || 0), 0) || 1))),
      advanceAmount,
      advancePaidAt,
      advanceMode,
      idType,
      idNumber: idNumber.trim(),
      address: address.trim(),
      city: city.trim(),
      guestGstin: guestGstin.trim(),
      needExtraBed,
      needTemplePickup,
      notes: notes.trim(),
    };
  };

  const printQuickReceipt = () => {
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Stay Receipt - PS Elite Homestay</title>
      <style>body{font-family:'Segoe UI',Arial,sans-serif;padding:30px;color:#18181B}.box{max-width:660px;margin:0 auto;border:2px solid #D4AF37;border-radius:12px;padding:28px}.hdr{text-align:center;border-bottom:2px solid #D4AF37;padding-bottom:14px;margin-bottom:18px}h1{margin:0;letter-spacing:1.5px;font-size:22px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;font-size:13px}.item{background:#f8fafc;border:1px solid #e2e8f0;padding:10px;border-radius:8px}.lbl{font-size:10px;color:#64748b;text-transform:uppercase}.val{font-weight:700;margin-top:2px}table{width:100%;border-collapse:collapse;margin-top:18px;font-size:13px}th,td{padding:10px;border-bottom:1px solid #e2e8f0;text-align:left}.bal{background:#FFF9E6;color:#B8860B;font-weight:800;font-size:15px}</style></head>
      <body><div class="box"><div class="hdr"><h1>${escapeHtml(PROPERTY_INFO.name.toUpperCase())}</h1><div style="font-size:12px;color:#475569">${escapeHtml(PROPERTY_INFO.fullAddress)}<br/>Phone / WhatsApp: ${escapeHtml(PROPERTY_INFO.phone)}</div></div>
      <div class="grid">
        <div class="item"><div class="lbl">Guest Name</div><div class="val">${escapeHtml(guestName || 'Guest')}</div></div>
        <div class="item"><div class="lbl">WhatsApp Phone</div><div class="val">${escapeHtml(guestPhone || '—')}</div></div>
        <div class="item"><div class="lbl">Rooms</div><div class="val">${escapeHtml(roomSummaryLabel)} (${escapeHtml(acPreference)})</div></div>
        <div class="item"><div class="lbl">Guests</div><div class="val">${adults} Adult(s), ${children} Kid(s)</div></div>
        <div class="item"><div class="lbl">Check-In</div><div class="val">${escapeHtml(formatDateTimeDisplay(checkIn))}</div></div>
        <div class="item"><div class="lbl">Check-Out</div><div class="val">${escapeHtml(formatDateTimeDisplay(checkOut))}</div></div>
        <div class="item" style="grid-column:span 2"><div class="lbl">Timing Policy</div><div class="val">${escapeHtml(timingPolicy)}</div></div>
      </div>
      <table><thead><tr><th>Description</th><th style="text-align:right">Amount (INR)</th></tr></thead><tbody>
        <tr><td>Total Agreed Stay Value</td><td style="text-align:right">₹${agreedTotal.toLocaleString('en-IN')}</td></tr>
        <tr><td>Advance Paid (${escapeHtml(formatDateTimeDisplay(advancePaidAt))} · ${escapeHtml(advanceMode)})</td><td style="text-align:right;color:#059669">- ₹${advanceAmount.toLocaleString('en-IN')}</td></tr>
        <tr class="bal"><td>Balance Due at Check-In</td><td style="text-align:right">₹${balanceDue.toLocaleString('en-IN')}</td></tr>
      </tbody></table>
      <p style="margin-top:24px;font-size:11px;color:#64748b">May Lord Venkateswara bless your stay! Present this receipt at check-in.</p>
      </div><script>window.onload=function(){window.print();}</script></body></html>`;
    openPrintWindow(html);
  };

  const handleSave = async (afterAction?: 'whatsapp' | 'print') => {
    if (!guestName.trim()) {
      window.alert('Please enter Guest Full Name.');
      return;
    }
    if (pickMode === 'category' && Object.values(categoryCounts).every((c) => !c)) {
      window.alert('Select at least one room category quantity.');
      return;
    }
    setSaving(true);
    const ok = await onSubmit(isEdit ? 'update_reservation' : 'create_reservation', buildPayload());
    setSaving(false);
    if (!ok) return;

    if (afterAction === 'whatsapp') {
      const msg =
        `*${PROPERTY_INFO.name.toUpperCase()} - OFFICIAL STAY RECEIPT*\n\n` +
        `Namaste ${guestName.trim()}!\nYour stay reservation is confirmed.\n\n` +
        `*Guest Contact:* ${guestPhone || 'N/A'}\n` +
        `*Accommodation:* ${roomSummaryLabel} (${acPreference})\n` +
        `*Collection:* ${collectionType}\n` +
        `*Check-In:* ${formatDateTimeDisplay(checkIn)}\n` +
        `*Check-Out:* ${formatDateTimeDisplay(checkOut)}\n` +
        `*Timing Policy:* ${timingPolicy}\n` +
        `*Guests:* ${adults} Adult(s), ${children} Kid(s)\n\n` +
        `*Total Agreed:* Rs. ${agreedTotal.toLocaleString('en-IN')}\n` +
        `*Advance Paid:* Rs. ${advanceAmount.toLocaleString('en-IN')} (${advanceMode} · ${formatDateTimeDisplay(advancePaidAt)})\n` +
        `*Balance Due:* Rs. ${balanceDue.toLocaleString('en-IN')}\n\n` +
        `Address: ${PROPERTY_INFO.fullAddress}\nMay Lord Venkateswara bless your stay!`;
      window.open(buildWhatsAppLink(guestPhone, msg), '_blank');
    } else if (afterAction === 'print') {
      printQuickReceipt();
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[200] bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-[#141926] text-white flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold tracking-wide uppercase flex items-center gap-2">
              <BedDouble className="w-5 h-5 text-[#D4AF37]" />
              <span>{isEdit ? `Edit Booking · ${initialReservation!.folioNo}` : 'Quick Walk-In / Receipt Booking'}</span>
            </h2>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Same simple fields as your Stay Receipt Generator — automatically blocks the room hour-wise from Check-In to Check-Out!
            </p>
          </div>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 p-5 sm:p-6 space-y-5 text-xs">
          {/* Row 1: Guest, Phone, Adults, Kids, Status, Source */}
          <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
            <div className="sm:col-span-2">
              <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">Guest Full Name *</label>
              <input value={guestName} onChange={(e) => setGuestName(e.target.value)} autoFocus placeholder="e.g. Karthik Sundaram" className="w-full px-3 py-2.5 rounded-lg border border-slate-300 font-semibold text-sm focus:border-[#B8860B] focus:outline-none" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">WhatsApp Phone *</label>
              <input value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} placeholder="+91 98765 43210" className="w-full px-3 py-2.5 rounded-lg border border-slate-300 font-semibold text-sm focus:border-[#B8860B] focus:outline-none" />
            </div>
            <div>
              <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">Adults</label>
              <select value={adults} onChange={(e) => setAdults(Number(e.target.value))} className="w-full px-2.5 py-2.5 rounded-lg border border-slate-300 bg-white font-bold">
                {[1,2,3,4,5,6,7,8,9,10].map((n) => <option key={n} value={n}>{n} Adult{n > 1 ? 's' : ''}</option>)}
              </select>
            </div>
            <div>
              <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">Kids</label>
              <select value={children} onChange={(e) => setChildren(Number(e.target.value))} className="w-full px-2.5 py-2.5 rounded-lg border border-slate-300 bg-white font-bold">
                {[0,1,2,3,4,5,6].map((n) => <option key={n} value={n}>{n} Kid{n !== 1 ? 's' : ''}</option>)}
              </select>
            </div>
          </div>

          {/* Row 2: Exact Check-In & Check-Out Date/Time + Timing Policy + Source */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">Check-In Date &amp; Time *</label>
              <input type="datetime-local" value={checkIn} onChange={(e) => { setCheckIn(e.target.value); setManualTotal(null); }} className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold" />
            </div>
            <div>
              <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">Check-Out Date &amp; Time *</label>
              <input type="datetime-local" value={checkOut} onChange={(e) => { setCheckOut(e.target.value); setManualTotal(null); }} className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold" />
            </div>
            <div>
              <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">Check-In Timing Policy</label>
              <select value={timingPolicy} onChange={(e) => setTimingPolicy(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-bold">
                <option value="24-Hour Flexible Check-In / Check-Out">24-Hour Flexible</option>
                <option value="Standard 12:00 PM Check-In / 11:00 AM Check-Out">12:00 PM / 11:00 AM</option>
                <option value="Custom Agreed Timing">Custom Agreed Timing</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">Source</label>
                <select value={source} onChange={(e) => handleSourceChange(e.target.value as BookingSource)} className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white font-bold text-[11px]">
                  {BOOKING_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">Status</label>
                <select value={status} onChange={(e) => setStatus(e.target.value as ReservationStatus)} className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white font-bold text-[11px]">
                  <option value="Arrival">Arrival</option>
                  <option value="In House">In House</option>
                  <option value="Pending">Pending</option>
                </select>
              </div>
            </div>
          </div>

          {/* AC / Non-AC & Collection Type Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center gap-2">
              <span className="font-extrabold uppercase text-[10px] text-slate-600">Cooling Mode *:</span>
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 font-bold">
                <button
                  type="button"
                  onClick={() => setAcPreference('AC')}
                  className={`px-3 py-1 rounded-md text-xs transition-all ${
                    acPreference === 'AC' ? 'bg-sky-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ❄️ AC
                </button>
                <button
                  type="button"
                  onClick={() => setAcPreference('Non-AC')}
                  className={`px-3 py-1 rounded-md text-xs transition-all ${
                    acPreference === 'Non-AC' ? 'bg-amber-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  🌀 Non-AC
                </button>
              </div>
              <span className="text-[10px] text-slate-500 hidden sm:inline">Shown on Calendar &amp; Receipt</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-extrabold uppercase text-[10px] text-slate-600">Collection:</span>
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 font-bold">
                <button
                  type="button"
                  onClick={() => setCollectionType('Hotel Collect')}
                  className={`px-3 py-1 rounded-md text-xs ${
                    collectionType === 'Hotel Collect' ? 'bg-emerald-600 text-white' : 'text-slate-600'
                  }`}
                >
                  Hotel Collect
                </button>
                <button
                  type="button"
                  onClick={() => setCollectionType('OTA Collect')}
                  className={`px-3 py-1 rounded-md text-xs ${
                    collectionType === 'OTA Collect' ? 'bg-purple-700 text-white' : 'text-slate-600'
                  }`}
                >
                  OTA Collect
                </button>
              </div>
            </div>
          </div>

          {/* Walk-In Notes (always visible so front desk never misses noting AC/darshan/timing!) */}
          {!isEdit && (
            <div>
              <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">Booking Notes (Shown on Calendar View)</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Early morning Tirumala darshan, keep AC off until 6 PM, senior citizen ground preference..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
              />
            </div>
          )}

          {/* Room Selection (Category Quantity OR Exact Physical Room) */}
          <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold uppercase text-slate-800">
                Room Selection ({nights} Night{nights > 1 ? 's' : ''})
              </span>
              {!isEdit && (
                <div className="inline-flex rounded-lg bg-white border border-amber-300 p-0.5 text-[11px] font-bold">
                  <button type="button" onClick={() => setPickMode('category')} className={`px-2.5 py-1 rounded ${pickMode === 'category' ? 'bg-[#141926] text-[#D4AF37]' : 'text-slate-600'}`}>
                    By Category (Auto-Block)
                  </button>
                  <button type="button" onClick={() => setPickMode('exact')} className={`px-2.5 py-1 rounded ${pickMode === 'exact' ? 'bg-[#141926] text-[#D4AF37]' : 'text-slate-600'}`}>
                    Pick Exact Room #
                  </button>
                </div>
              )}
            </div>

            {pickMode === 'category' && !isEdit ? (
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                {PHYSICAL_CATS.map((c) => {
                  const qty = categoryCounts[c.id] || 0;
                  const freeCnt = freeCountByCat[c.id] || 0;
                  return (
                    <div
                      key={c.id}
                      className={`p-3 rounded-xl border transition-all flex flex-col justify-between gap-2 ${
                        qty > 0 ? 'bg-[#141926] text-white border-[#141926]' : 'bg-white text-slate-800 border-slate-200'
                      }`}
                    >
                      <div>
                        <p className="font-extrabold text-xs">{c.shortName}</p>
                        <p className={`text-[10px] ${qty > 0 ? 'text-slate-300' : 'text-slate-500'}`}>₹{c.baseRate}/nt</p>
                        <p className={`text-[10px] font-bold mt-0.5 ${freeCnt > 0 ? (qty > 0 ? 'text-emerald-400' : 'text-emerald-600') : 'text-rose-500'}`}>
                          {freeCnt} free for time
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-1.5 border-t border-current/15">
                        <button type="button" onClick={() => adjustCatCount(c.id, -1)} className="w-6 h-6 rounded bg-white/15 border border-current/20 font-bold">-</button>
                        <span className="font-extrabold font-mono text-sm">{qty}</span>
                        <button type="button" onClick={() => adjustCatCount(c.id, 1)} className="w-6 h-6 rounded bg-[#D4AF37] text-black font-bold">+</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {activeRooms.map((r) => {
                  const free = roomFreeMap[r.id];
                  const selected = selectedRoomIds.includes(r.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      disabled={!free && !selected && !store.settings.allowOverbooking}
                      onClick={() => toggleExactRoom(r.id)}
                      className={`px-3 py-1.5 rounded-lg border font-bold text-[11px] ${
                        selected
                          ? 'bg-[#141926] text-[#D4AF37] border-[#141926]'
                          : !free
                            ? 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed'
                            : 'bg-white text-slate-800 border-amber-300 hover:border-[#B8860B]'
                      }`}
                    >
                      {r.number} <span className="opacity-70 text-[10px]">{getCategoryMeta(r.categoryId).shortName}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-[11px] text-slate-600">
              Selected: <strong className="text-slate-900">{roomSummaryLabel}</strong>
              {pickMode === 'category' && !isEdit && ' — first free room(s) will be auto-blocked on the Day View timeline.'}
            </p>
          </div>

          {/* Pricing & Advance (Receipt Style) */}
          {!isEdit && (
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 items-end">
              <div>
                <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">Total Agreed Price (₹)</label>
                <input type="number" step={50} min={0} value={agreedTotal} onChange={(e) => setManualTotal(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono font-extrabold text-sm text-[#B8860B]" />
              </div>
              <div>
                <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">Advance Paid (₹)</label>
                <input type="number" step={50} min={0} value={advanceAmount} onChange={(e) => setAdvanceAmount(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono font-extrabold text-sm text-emerald-700" />
              </div>
              <div>
                <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">Advance Paid Date/Time</label>
                <input type="datetime-local" value={advancePaidAt} onChange={(e) => setAdvancePaidAt(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white font-mono text-[11px]" />
              </div>
              <div>
                <label className="font-bold uppercase text-[10px] text-slate-500 block mb-1">Payment Mode</label>
                <select value={advanceMode} onChange={(e) => setAdvanceMode(e.target.value as PaymentMode)} className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-bold">
                  {PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div className="p-2 rounded-lg bg-[#141926] text-white text-center">
                <span className="text-[9px] uppercase text-slate-400 block">Balance Due</span>
                <span className="font-mono font-extrabold text-base text-[#D4AF37]">{formatINR(balanceDue)}</span>
              </div>
            </div>
          )}

          {/* Optional More Details Toggle */}
          <div>
            <button type="button" onClick={() => setShowMore((v) => !v)} className="text-[#B8860B] font-bold hover:underline">
              {showMore ? '− Hide Optional Details' : '+ More Details (ID Proof / GST / Email / Address / Add-ons)'}
            </button>
            {showMore && (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div><label className="font-bold text-[10px] uppercase text-slate-500 block mb-1">GST Slab</label><select value={gstMode} onChange={(e) => setGstMode(e.target.value as GstMode)} className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white font-bold"><option value="0">0% (Receipt)</option><option value="AUTO">Auto 5%/18%</option><option value="5">5% GST</option><option value="18">18% GST</option></select></div>
                <div><label className="font-bold text-[10px] uppercase text-slate-500 block mb-1">Meal Plan</label><select value={mealPlan} onChange={(e) => setMealPlan(e.target.value as MealPlanCode)} className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white font-bold"><option value="EP">EP (Room Only)</option><option value="CP">CP (+Breakfast)</option><option value="MAP">MAP</option><option value="AP">AP</option></select></div>
                <div><label className="font-bold text-[10px] uppercase text-slate-500 block mb-1">ID Type</label><select value={idType} onChange={(e) => setIdType(e.target.value)} className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white"><option value="">Select...</option><option value="Aadhaar">Aadhaar</option><option value="Passport">Passport</option><option value="Driving License">Driving License</option><option value="Voter ID">Voter ID</option></select></div>
                <div><label className="font-bold text-[10px] uppercase text-slate-500 block mb-1">ID Number</label><input value={idNumber} onChange={(e) => setIdNumber(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono" /></div>
                <div><label className="font-bold text-[10px] uppercase text-slate-500 block mb-1">Email</label><input value={guestEmail} onChange={(e) => setGuestEmail(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white" /></div>
                <div><label className="font-bold text-[10px] uppercase text-slate-500 block mb-1">City</label><input value={city} onChange={(e) => setCity(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white" /></div>
                <div><label className="font-bold text-[10px] uppercase text-slate-500 block mb-1">Address</label><input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white" /></div>
                <div><label className="font-bold text-[10px] uppercase text-slate-500 block mb-1">Guest GSTIN</label><input value={guestGstin} onChange={(e) => setGuestGstin(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-mono" /></div>
                <label className="flex items-center gap-2 font-bold text-slate-700"><input type="checkbox" checked={needExtraBed} onChange={(e) => setNeedExtraBed(e.target.checked)} /> Extra Bed</label>
                <label className="flex items-center gap-2 font-bold text-slate-700"><input type="checkbox" checked={needTemplePickup} onChange={(e) => setNeedTemplePickup(e.target.checked)} /> Cab / Darshan Pickup</label>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-slate-100 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 font-bold text-xs">
            Cancel
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {!isEdit && (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave('whatsapp')}
                  className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs inline-flex items-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> Book &amp; WhatsApp Receipt
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave('print')}
                  className="px-4 py-2.5 rounded-xl bg-[#141926] hover:bg-slate-800 text-white font-extrabold text-xs inline-flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" /> Book &amp; Print Receipt
                </button>
              </>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave()}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-extrabold text-xs uppercase tracking-wider shadow-md inline-flex items-center gap-1.5"
            >
              {isEdit ? <CheckCircle2 className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              <span>{saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Book & Block Room'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
