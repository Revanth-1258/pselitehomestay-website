import {
  DEFAULT_OTA_POLICIES,
  PROPERTY_INFO,
  ROOM_CATEGORIES,
  type GstMode,
  type OtaPayoutPolicy,
  type PmsReservation,
  type PmsRoom,
  type PmsStoreData,
  type RoomBlock,
  type RoomCategoryId,
} from './types';

export function todayISO(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function nowDateTimeLocal(d = new Date()): string {
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${todayISO(d)}T${h}:${min}`;
}

export function addDaysISO(dateISO: string, delta: number): string {
  const [y, m, d] = dateISO.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + delta);
  return todayISO(dt);
}

export function diffNights(checkIn: string, checkOut: string): number {
  const a = new Date(checkIn.slice(0, 10) + 'T00:00:00');
  const b = new Date(checkOut.slice(0, 10) + 'T00:00:00');
  const ms = b.getTime() - a.getTime();
  return Math.max(1, Math.round(ms / 86_400_000));
}

export function datePart(v: string): string {
  return (v || '').slice(0, 10);
}

export function formatShortDate(iso: string): string {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

export function formatDateTimeDisplay(iso: string): string {
  if (!iso) return '—';
  if (!iso.includes('T')) return formatShortDate(iso);
  const [dPart, tPart] = iso.split('T');
  const [hhStr, mmStr] = (tPart || '').split(':');
  const hh = Number(hhStr);
  if (!Number.isFinite(hh)) return formatShortDate(dPart);
  const ampm = hh >= 12 ? 'PM' : 'AM';
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${formatShortDate(dPart)} ${String(h12).padStart(2, '0')}:${mmStr || '00'} ${ampm}`;
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${Math.round(safe).toLocaleString('en-IN')}`;
}

export function getCategoryMeta(categoryId: RoomCategoryId) {
  return ROOM_CATEGORIES.find((c) => c.id === categoryId) ?? ROOM_CATEGORIES[0];
}

export function getEffectiveGstRate(roomRatePerNight: number, mode: GstMode): number {
  if (mode === '0') return 0;
  if (mode === '5') return 5;
  if (mode === '18') return 18;
  return roomRatePerNight <= 7500 ? 5 : 18;
}

export interface FolioSummary {
  subtotal: number;
  discountTotal: number;
  taxableAmount: number;
  cgst: number;
  sgst: number;
  totalTax: number;
  grandTotal: number;
  totalPaid: number;
  totalRefunded: number;
  netPaid: number;
  balanceDue: number;
}

export function computeFolioSummary(res: PmsReservation): FolioSummary {
  let subtotal = 0;
  let discountTotal = 0;
  let totalTax = 0;

  for (const item of res.folioItems) {
    const gross = Math.max(0, Number(item.rate) || 0) * Math.max(0, Number(item.qty) || 0);
    const disc = Math.min(gross, Math.max(0, Number(item.discount) || 0));
    const taxable = gross - disc;
    const rate =
      item.category === 'Room Tariff'
        ? getEffectiveGstRate(Number(item.rate) || res.ratePerNight, res.gstMode)
        : res.gstMode === '0'
          ? 0
          : Math.max(0, Number(item.taxRate) || 0);
    const tax = Math.round(((taxable * rate) / 100) * 100) / 100;
    subtotal += gross;
    discountTotal += disc;
    totalTax += tax;
  }

  const taxableAmount = Math.max(0, subtotal - discountTotal);
  const cgst = Math.round((totalTax / 2) * 100) / 100;
  const sgst = Math.round((totalTax - cgst) * 100) / 100;
  const grandTotal = Math.round((taxableAmount + totalTax) * 100) / 100;

  let totalPaid = 0;
  let totalRefunded = 0;
  for (const p of res.payments) {
    if (p.type === 'refund') totalRefunded += Math.max(0, Number(p.amount) || 0);
    else totalPaid += Math.max(0, Number(p.amount) || 0);
  }
  const netPaid = Math.round((totalPaid - totalRefunded) * 100) / 100;
  const balanceDue = Math.round((grandTotal - netPaid) * 100) / 100;

  return {
    subtotal: Math.round(subtotal * 100) / 100,
    discountTotal: Math.round(discountTotal * 100) / 100,
    taxableAmount: Math.round(taxableAmount * 100) / 100,
    cgst,
    sgst,
    totalTax: Math.round(totalTax * 100) / 100,
    grandTotal,
    totalPaid: Math.round(totalPaid * 100) / 100,
    totalRefunded: Math.round(totalRefunded * 100) / 100,
    netPaid,
    balanceDue,
  };
}

export function overlapsDateRange(startISO: string, endISO: string, targetDate: string): boolean {
  const s = datePart(startISO);
  const e = datePart(endISO);
  // Hotel stay covers check-in night up to night before check-out (same-day stays cover check-in day).
  if (s === e) return targetDate === s;
  return targetDate >= s && targetDate < e;
}

export function blockCoversDate(block: RoomBlock, targetDate: string): boolean {
  return targetDate >= block.startDate && targetDate <= block.endDate;
}

export function computeDailyCategoryAvailability(
  store: PmsStoreData,
  categoryId: RoomCategoryId,
  dateISO: string
) {
  const physicalRooms = store.rooms.filter(
    (r) => !r.isPseudo && r.active && r.categoryId === categoryId
  );
  const total = physicalRooms.length;
  const roomIds = new Set(physicalRooms.map((r) => r.id));

  const oooBlocks = store.blocks.filter(
    (b) => b.blockInventory && roomIds.has(b.roomId) && blockCoversDate(b, dateISO)
  );
  const oooRoomIds = new Set(oooBlocks.map((b) => b.roomId));

  const activeStays = store.reservations.filter(
    (r) =>
      r.categoryId === categoryId &&
      r.status !== 'Cancelled' &&
      r.status !== 'No Show' &&
      r.status !== 'Checked Out' &&
      overlapsDateRange(r.checkIn, r.checkOut, dateISO)
  );
  const allocated = activeStays.filter((r) => Boolean(r.roomId) && roomIds.has(r.roomId!)).length;
  const notAllocated = activeStays.length - allocated;
  const stopSell = Boolean(store.dailyMatrix[dateISO]?.[categoryId]?.stopSell);
  const ooo = oooRoomIds.size;
  const sold = activeStays.length;
  const available = stopSell ? 0 : Math.max(0, total - sold - ooo);
  const occPct = total > 0 ? Math.min(100, Math.round((sold / total) * 100)) : 0;
  const rateOverride = store.dailyMatrix[dateISO]?.[categoryId]?.rateOverride;
  const baseRate = getCategoryMeta(categoryId).baseRate;

  return {
    total,
    available,
    sold,
    allocated,
    notAllocated,
    ooo,
    stopSell,
    occPct,
    rate: rateOverride && rateOverride > 0 ? rateOverride : baseRate,
  };
}

/** Parse `YYYY-MM-DD` or `YYYY-MM-DDTHH:mm` into epoch milliseconds in local time. */
export function toEpochMs(iso: string, fallbackTime = '00:00'): number {
  if (!iso) return 0;
  const full = iso.includes('T') ? iso.slice(0, 16) : `${iso.slice(0, 10)}T${fallbackTime}`;
  const [dPart, tPart] = full.split('T');
  const [y, m, d] = dPart.split('-').map(Number);
  const [hh, mm] = (tPart || '00:00').split(':').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0).getTime();
}

/** True if reservation overlaps a specific `[hourStart, hourEnd)` window on `dateISO`. */
export function overlapsHourWindow(
  startISO: string,
  endISO: string,
  dateISO: string,
  hour: number
): boolean {
  const s = toEpochMs(startISO, '12:00');
  const eRaw = toEpochMs(endISO, '11:00');
  const e = eRaw > s ? eRaw : s + 3_600_000;
  const [y, m, d] = dateISO.slice(0, 10).split('-').map(Number);
  const winStart = new Date(y, (m || 1) - 1, d, hour, 0, 0, 0).getTime();
  const winEnd = winStart + 3_600_000;
  return s < winEnd && e > winStart;
}

/** True if two booking datetime intervals `[aStart, aEnd)` and `[bStart, bEnd)` overlap. */
export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  const as = toEpochMs(aStart, '12:00');
  const aeRaw = toEpochMs(aEnd, '11:00');
  const ae = aeRaw > as ? aeRaw : as + 3_600_000;
  const bs = toEpochMs(bStart, '12:00');
  const beRaw = toEpochMs(bEnd, '11:00');
  const be = beRaw > bs ? beRaw : bs + 3_600_000;
  return as < be && ae > bs;
}

export function isRoomFree(
  store: PmsStoreData,
  roomId: string,
  checkIn: string,
  checkOut: string,
  excludeReservationId?: string
): boolean {
  const s = datePart(checkIn);
  const e = datePart(checkOut);
  const nights = diffNights(checkIn, checkOut);
  for (let i = 0; i < nights; i++) {
    const d = addDaysISO(s, i);
    const hasBlock = store.blocks.some(
      (b) => b.roomId === roomId && b.blockInventory && blockCoversDate(b, d)
    );
    if (hasBlock) return false;
    if (e === s) break;
  }
  const conflict = store.reservations.some(
    (r) =>
      r.id !== excludeReservationId &&
      r.roomId === roomId &&
      r.status !== 'Cancelled' &&
      r.status !== 'No Show' &&
      r.status !== 'Checked Out' &&
      rangesOverlap(r.checkIn, r.checkOut, checkIn, checkOut)
  );
  return !conflict;
}

/** Finds first free physical room ID for a category + exact datetime window. */
export function findFirstFreeRoom(
  store: PmsStoreData,
  categoryId: RoomCategoryId,
  checkIn: string,
  checkOut: string,
  excludeIds: Set<string> = new Set()
): PmsRoom | undefined {
  return store.rooms.find(
    (r) =>
      !r.isPseudo &&
      r.active &&
      r.categoryId === categoryId &&
      !excludeIds.has(r.id) &&
      isRoomFree(store, r.id, checkIn, checkOut)
  );
}

export function escapeHtml(input: unknown): string {
  return String(input ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function amountToWordsINR(n: number): string {
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const convert = (val: number): string => {
    if (val === 0) return 'Zero';
    if (val < 20) return ones[val];
    if (val < 100) return tens[Math.floor(val / 10)] + (val % 10 ? ' ' + ones[val % 10] : '');
    if (val < 1000) return ones[Math.floor(val / 100)] + ' Hundred' + (val % 100 ? ' ' + convert(val % 100) : '');
    if (val < 100000) return convert(Math.floor(val / 1000)) + ' Thousand' + (val % 1000 ? ' ' + convert(val % 1000) : '');
    if (val < 10000000) return convert(Math.floor(val / 100000)) + ' Lakh' + (val % 100000 ? ' ' + convert(val % 100000) : '');
    return convert(Math.floor(val / 10000000)) + ' Crore' + (val % 10000000 ? ' ' + convert(val % 10000000) : '');
  };
  return `${convert(Math.max(0, Math.floor(n)))} Rupees Only`;
}

export function exportToCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escapeCell = (v: string | number) => {
    const s = String(v ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replaceAll('"', '""')}"`;
    return s;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function buildWhatsAppLink(phone: string, text: string): string {
  const digits = (phone || '').replace(/\D/g, '') || '919392739715';
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export function openPrintWindow(html: string) {
  const win = window.open('', '_blank', 'width=920,height=1050');
  if (!win) {
    window.alert('Please allow pop-ups in your browser to print or download PDF.');
    return;
  }
  win.document.write(html);
  win.document.close();
}

/** Collects EVERY note recorded on a booking (booking notes, comments, alerts, payment notes). */
export function getReservationAllNotes(res: PmsReservation): string[] {
  const out: string[] = [];
  if (res.alerts?.trim()) out.push(res.alerts.trim());
  for (const c of res.comments || []) {
    if (c.text?.trim()) out.push(c.text.trim());
  }
  for (const p of res.payments || []) {
    if (p.note?.trim() && p.note.trim() !== 'Advance at booking') {
      out.push(`Payment: ${p.note.trim()}`);
    }
  }
  return out;
}

/** Computes expected bank payout date + buffer range for an OTA / partner booking. */
export function computeOtaPayout(res: PmsReservation, policies?: OtaPayoutPolicy[]) {
  const list = policies && policies.length > 0 ? policies : DEFAULT_OTA_POLICIES;
  const policy = list.find((p) => p.source === res.source);
  const collectionType = res.collectionType || policy?.defaultCollection || 'Hotel Collect';
  const baseDate = policy?.payoutBase === 'Check-Out' ? datePart(res.checkOut) : datePart(res.checkIn);
  const payoutDays = policy?.payoutDays ?? 0;
  const bufferDays = policy?.bufferDays ?? 2;
  const expectedDate = addDaysISO(baseDate, payoutDays);
  const rangeEndDate = addDaysISO(expectedDate, bufferDays);
  const commissionPct = policy?.commissionPct ?? 0;
  const sum = computeFolioSummary(res);
  const estCommission = collectionType === 'OTA Collect' ? Math.round((sum.grandTotal * commissionPct) / 100) : 0;
  const expectedNet = Math.max(0, sum.grandTotal - estCommission);
  const today = todayISO();

  let status: 'Received' | 'Overdue' | 'Due Now' | 'Upcoming' | 'Hotel Collect' = 'Hotel Collect';
  if (collectionType === 'OTA Collect') {
    if (sum.balanceDue <= 0) status = 'Received';
    else if (today > rangeEndDate) status = 'Overdue';
    else if (today >= expectedDate) status = 'Due Now';
    else status = 'Upcoming';
  }

  return {
    collectionType,
    policyBase: policy?.payoutBase || 'Check-In',
    payoutDays,
    bufferDays,
    commissionPct,
    expectedDate,
    rangeEndDate,
    estCommission,
    expectedNet,
    status,
    balanceDue: sum.balanceDue,
    grandTotal: sum.grandTotal,
    netPaid: sum.netPaid,
  };
}

export function generateTaxInvoiceHtml(res: PmsReservation, room?: PmsRoom): string {
  const summary = computeFolioSummary(res);
  const cat = getCategoryMeta(res.categoryId);
  const gstPct = getEffectiveGstRate(res.ratePerNight, res.gstMode);
  const halfPct = gstPct / 2;
  const rowsHtml = res.folioItems
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.description)}</td>
        <td>${escapeHtml(formatShortDate(item.date))}</td>
        <td style="text-align:right">₹${Number(item.rate).toLocaleString('en-IN')}</td>
        <td style="text-align:center">${escapeHtml(item.qty)}</td>
        <td style="text-align:right">₹${(Number(item.rate) * Number(item.qty) - Number(item.discount || 0)).toLocaleString('en-IN')}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Tax Invoice - ${escapeHtml(res.invoiceNo || res.folioNo)} - PS Elite Homestay</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #18181B; background: #fff; font-size: 12px; }
    .page { max-width: 820px; margin: 0 auto; border: 1px solid #d1d5db; }
    .hdr { background: #141926; color: #fff; padding: 20px 26px; display: flex; justify-content: space-between; align-items: center; }
    .brand h1 { font-size: 20px; letter-spacing: 1px; color: #D4AF37; }
    .brand p { font-size: 10px; color: #cbd5e1; letter-spacing: 1.5px; text-transform: uppercase; margin-top: 2px; }
    .title { text-align: right; }
    .title h2 { font-size: 24px; color: #D4AF37; letter-spacing: 2px; }
    .title p { font-size: 10px; color: #cbd5e1; }
    .strip { display: flex; justify-content: space-between; gap: 20px; padding: 14px 26px; border-bottom: 2px solid #B8860B; font-size: 11px; line-height: 1.6; }
    .sec { background: #141926; color: #fff; padding: 6px 26px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.2px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; margin: 0 26px; border-left: 1px solid #e5e7eb; }
    .cell { border-right: 1px solid #e5e7eb; border-bottom: 1px solid #e5e7eb; padding: 7px 12px; }
    .cell.full { grid-column: span 2; }
    .lbl { font-size: 10px; color: #6b7280; text-transform: uppercase; }
    .val { font-size: 12px; font-weight: 700; margin-top: 2px; }
    table { width: calc(100% - 52px); margin: 16px 26px 0; border-collapse: collapse; }
    th { background: #141926; color: #fff; padding: 8px 10px; text-align: left; font-size: 11px; }
    td { padding: 8px 10px; border-bottom: 1px solid #e5e7eb; font-size: 11.5px; }
    .totals { display: flex; margin: 0 26px; border: 1px solid #e5e7eb; border-top: none; }
    .words { flex: 1; padding: 12px; border-right: 1px solid #e5e7eb; }
    .tbox { width: 290px; }
    .trow { display: flex; justify-content: space-between; padding: 6px 12px; border-bottom: 1px solid #e5e7eb; }
    .grand { display: flex; justify-content: space-between; padding: 10px 12px; background: #141926; color: #D4AF37; font-weight: 800; font-size: 14px; }
    .sigs { display: flex; justify-content: space-between; padding: 36px 26px 20px; font-size: 11px; }
    .sigline { width: 160px; border-top: 1px solid #334155; padding-top: 5px; text-align: center; }
    .ftr { background: #141926; color: #cbd5e1; text-align: center; padding: 10px; font-size: 10px; }
    @media print { .page { border: none; } }
  </style>
</head>
<body>
  <div class="page">
    <div class="hdr">
      <div class="brand">
        <h1>${escapeHtml(PROPERTY_INFO.name.toUpperCase())}</h1>
        <p>${escapeHtml(PROPERTY_INFO.tagline)} · Tirupati</p>
      </div>
      <div class="title">
        <h2>TAX INVOICE</h2>
        <p>Accommodation Services | SAC ${escapeHtml(PROPERTY_INFO.sac)}</p>
        <p style="color:#fde68a;font-style:italic">Original for Recipient</p>
      </div>
    </div>
    <div class="strip">
      <div>
        <strong>${escapeHtml(PROPERTY_INFO.name.toUpperCase())}</strong><br/>
        ${escapeHtml(PROPERTY_INFO.fullAddress)}
      </div>
      <div style="text-align:right">
        <strong>GSTIN: ${escapeHtml(PROPERTY_INFO.gstin)}</strong><br/>
        Phone: ${escapeHtml(PROPERTY_INFO.phone)}<br/>
        Email: ${escapeHtml(PROPERTY_INFO.email)}
      </div>
    </div>
    <div class="sec">Guest &amp; Stay Details</div>
    <div class="grid">
      <div class="cell"><div class="lbl">Invoice / Folio No</div><div class="val">${escapeHtml(res.invoiceNo || res.folioNo)} (${escapeHtml(res.folioNo)})</div></div>
      <div class="cell"><div class="lbl">Invoice Date</div><div class="val">${escapeHtml(formatShortDate(todayISO()))}</div></div>
      <div class="cell"><div class="lbl">Guest Name</div><div class="val">${escapeHtml(res.guest.name)}</div></div>
      <div class="cell"><div class="lbl">Mobile</div><div class="val">${escapeHtml(res.guest.phone || '—')}</div></div>
      <div class="cell"><div class="lbl">Room &amp; Category</div><div class="val">${escapeHtml(room ? `${room.number} · ${cat.name}` : cat.name)} · ${escapeHtml(res.acPreference || (room?.isAC ? 'AC' : 'Non-AC'))} (${escapeHtml(res.mealPlan)})</div></div>
      <div class="cell"><div class="lbl">Source / Guests</div><div class="val">${escapeHtml(res.source)} · ${res.adults}A / ${res.children}C</div></div>
      <div class="cell"><div class="lbl">Check-In</div><div class="val">${escapeHtml(formatDateTimeDisplay(res.checkIn))}</div></div>
      <div class="cell"><div class="lbl">Check-Out</div><div class="val">${escapeHtml(formatDateTimeDisplay(res.checkOut))}</div></div>
      <div class="cell"><div class="lbl">Guest GSTIN</div><div class="val">${escapeHtml(res.guest.gstin || res.companyGstin || '—')}</div></div>
      <div class="cell"><div class="lbl">ID Proof</div><div class="val">${escapeHtml(res.guest.idType ? `${res.guest.idType}: ${res.guest.idNumber || '—'}` : '—')}</div></div>
      <div class="cell full"><div class="lbl">Guest Address</div><div class="val">${escapeHtml([res.guest.address, res.guest.city, res.guest.state, res.guest.zipCode].filter(Boolean).join(', ') || '—')}</div></div>
    </div>
    <table>
      <thead><tr><th>Particulars</th><th>Date</th><th style="text-align:right">Rate</th><th style="text-align:center">Qty</th><th style="text-align:right">Amount</th></tr></thead>
      <tbody>${rowsHtml || '<tr><td colspan="5" style="text-align:center;color:#6b7280">No charges posted</td></tr>'}</tbody>
    </table>
    <div class="totals">
      <div class="words">
        <div class="lbl">Amount In Words</div>
        <div style="font-weight:700;margin-top:4px;font-style:italic;color:#141926">${escapeHtml(amountToWordsINR(summary.grandTotal))}</div>
        <div class="lbl" style="margin-top:14px">Payments Recorded</div>
        <div style="font-size:11px;margin-top:4px">
          ${res.payments.map((p) => `${escapeHtml(p.type === 'refund' ? 'Refund' : 'Paid')} (${escapeHtml(p.mode)}): ₹${Number(p.amount).toLocaleString('en-IN')}`).join('<br/>') || 'None'}
        </div>
      </div>
      <div class="tbox">
        <div class="trow"><span>Subtotal (Gross)</span><strong>₹${summary.subtotal.toLocaleString('en-IN')}</strong></div>
        ${summary.discountTotal > 0 ? `<div class="trow"><span>Discount</span><strong style="color:#059669">-₹${summary.discountTotal.toLocaleString('en-IN')}</strong></div>` : ''}
        <div class="trow"><span>Taxable Amount</span><strong>₹${summary.taxableAmount.toLocaleString('en-IN')}</strong></div>
        <div class="trow"><span>CGST @ ${halfPct}%</span><strong>₹${summary.cgst.toLocaleString('en-IN')}</strong></div>
        <div class="trow"><span>SGST @ ${halfPct}%</span><strong>₹${summary.sgst.toLocaleString('en-IN')}</strong></div>
        <div class="grand"><span>GRAND TOTAL</span><span>₹${summary.grandTotal.toLocaleString('en-IN')}</span></div>
        <div class="trow"><span>Net Paid</span><strong style="color:#059669">₹${summary.netPaid.toLocaleString('en-IN')}</strong></div>
        <div class="trow" style="border-bottom:none"><span>Balance Due</span><strong style="color:${summary.balanceDue > 0 ? '#dc2626' : '#059669'}">₹${summary.balanceDue.toLocaleString('en-IN')}</strong></div>
      </div>
    </div>
    <div style="padding:10px 26px;font-size:10px;color:#6b7280">SAC ${escapeHtml(PROPERTY_INFO.sac)} — Accommodation Services. This is a computer-generated tax invoice. E. &amp; O.E.</div>
    <div class="sigs">
      <div class="sigline">Guest Signature</div>
      <div class="sigline">Authorized Signatory<br/><strong>For ${escapeHtml(PROPERTY_INFO.name)}</strong></div>
    </div>
    <div class="ftr">${escapeHtml(PROPERTY_INFO.fullAddress)} | ${escapeHtml(PROPERTY_INFO.phone)} | GSTIN ${escapeHtml(PROPERTY_INFO.gstin)}</div>
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;
}

export function generateRegCardHtml(res: PmsReservation, room?: PmsRoom): string {
  const cat = getCategoryMeta(res.categoryId);
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Registration Card - ${escapeHtml(res.folioNo)}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; margin: 28px; color: #18181B; font-size: 12px; }
    .card { max-width: 720px; margin: 0 auto; border: 2px solid #B8860B; border-radius: 10px; padding: 26px; }
    .hdr { border-bottom: 2px solid #B8860B; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: center; }
    h1 { font-size: 20px; margin: 0; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .box { border: 1px solid #d1d5db; padding: 8px 12px; border-radius: 6px; }
    .lbl { font-size: 10px; color: #6b7280; text-transform: uppercase; }
    .val { font-size: 13px; font-weight: 700; margin-top: 2px; }
    .rules { margin-top: 18px; padding: 12px; background: #f8fafc; border-radius: 6px; font-size: 11px; line-height: 1.6; }
    .sigs { display: flex; justify-content: space-between; margin-top: 44px; }
    .sig { width: 180px; border-top: 1px solid #334155; padding-top: 4px; text-align: center; font-size: 11px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="hdr">
      <div>
        <h1>${escapeHtml(PROPERTY_INFO.name.toUpperCase())}</h1>
        <div style="font-size:11px;color:#475569">${escapeHtml(PROPERTY_INFO.fullAddress)}</div>
      </div>
      <div style="text-align:right">
        <strong style="color:#B8860B">GUEST REGISTRATION CARD</strong><br/>
        <span>Folio: ${escapeHtml(res.folioNo)}</span>
      </div>
    </div>
    <div class="grid">
      <div class="box"><div class="lbl">Guest Name</div><div class="val">${escapeHtml(res.guest.name)}</div></div>
      <div class="box"><div class="lbl">Mobile</div><div class="val">${escapeHtml(res.guest.phone || '—')}</div></div>
      <div class="box"><div class="lbl">Room No / Type</div><div class="val">${escapeHtml(room ? room.number : 'TBA')} · ${escapeHtml(cat.name)} (${escapeHtml(res.acPreference || (room?.isAC ? 'AC' : 'Non-AC'))})</div></div>
      <div class="box"><div class="lbl">Guests / Plan</div><div class="val">${res.adults} Adult(s), ${res.children} Child(ren) · ${escapeHtml(res.mealPlan)}</div></div>
      <div class="box"><div class="lbl">Check-In</div><div class="val">${escapeHtml(formatDateTimeDisplay(res.checkIn))}</div></div>
      <div class="box"><div class="lbl">Check-Out</div><div class="val">${escapeHtml(formatDateTimeDisplay(res.checkOut))}</div></div>
      <div class="box"><div class="lbl">ID Type / Number</div><div class="val">${escapeHtml(res.guest.idType || '________')} / ${escapeHtml(res.guest.idNumber || '____________')}</div></div>
      <div class="box"><div class="lbl">Tariff / Night</div><div class="val">₹${res.ratePerNight.toLocaleString('en-IN')} (${escapeHtml(res.source)})</div></div>
      <div class="box" style="grid-column:span 2"><div class="lbl">Address / City / State</div><div class="val">${escapeHtml([res.guest.address, res.guest.city, res.guest.state, res.guest.zipCode].filter(Boolean).join(', ') || '____________________________________')}</div></div>
    </div>
    <div class="rules">
      <strong>House Rules &amp; Declaration:</strong>
      <ul style="margin:6px 0 0 18px">
        <li>Valid Government photo ID proof is mandatory for all adult guests at check-in.</li>
        <li>Timing Policy: ${escapeHtml(res.timingPolicy)}. Early check-in / late check-out subject to availability.</li>
        <li>Smoking inside rooms and loud disturbances are strictly prohibited.</li>
        <li>Guests are responsible for valuables and any damage to property fixtures.</li>
      </ul>
    </div>
    <div class="sigs">
      <div class="sig">Guest Signature</div>
      <div class="sig">Front Desk Executive</div>
    </div>
  </div>
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;
}
