'use client';

import React, { useState } from 'react';
import {
  X,
  Printer,
  MessageCircle,
  Plus,
  Trash2,
  CreditCard,
  RotateCcw,
  ArrowRightLeft,
  FileText,
  ClipboardCheck,
  MessageSquare,
} from 'lucide-react';
import {
  PAYMENT_MODES,
  PROPERTY_INFO,
  type FolioLineItem,
  type PaymentMode,
  type PmsReservation,
  type PmsStoreData,
} from '@/lib/pms/types';
import {
  buildWhatsAppLink,
  computeFolioSummary,
  formatDateTimeDisplay,
  formatINR,
  formatShortDate,
  generateRegCardHtml,
  generateTaxInvoiceHtml,
  getCategoryMeta,
  openPrintWindow,
  todayISO,
} from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  reservation: PmsReservation;
  canDelete?: boolean;
  onClose: () => void;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<boolean>;
  onEdit: (res: PmsReservation) => void;
}

export const PmsFolioModal: React.FC<Props> = ({ store, reservation, canDelete = false, onClose, onAction, onEdit }) => {
  const [tab, setTab] = useState<'ledger' | 'payments' | 'room' | 'comments'>('ledger');
  const room = reservation.roomId ? store.rooms.find((r) => r.id === reservation.roomId) : undefined;
  const cat = getCategoryMeta(reservation.categoryId);
  const summary = computeFolioSummary(reservation);

  // Add charge state
  const [cDesc, setCDesc] = useState('');
  const [cCategory, setCCategory] = useState<FolioLineItem['category']>('Add-on');
  const [cRate, setCRate] = useState(500);
  const [cQty, setCQty] = useState(1);
  const [cTax, setCTax] = useState(5);

  // Add payment/refund state
  const [pAmount, setPAmount] = useState(Math.max(0, Math.round(summary.balanceDue)));
  const [pMode, setPMode] = useState<PaymentMode>('UPI');
  const [pRef, setPRef] = useState('');
  const [pNote, setPNote] = useState('');
  const [pType, setPType] = useState<'payment' | 'refund'>('payment');

  // Discount & Room move
  const [discVal, setDiscVal] = useState(summary.discountTotal);
  const [targetRoomId, setTargetRoomId] = useState(reservation.roomId || '');
  const [commentText, setCommentText] = useState('');

  const handleQuickProduct = (prodId: string) => {
    const prod = store.products.find((p) => p.id === prodId);
    if (!prod) return;
    setCDesc(prod.name);
    setCCategory(prod.category);
    setCRate(prod.price);
    setCTax(prod.taxRate);
  };

  const whatsappReceiptMsg =
    `*${PROPERTY_INFO.name.toUpperCase()} - OFFICIAL STAY RECEIPT*\n\n` +
    `Namaste ${reservation.guest.name}!\n` +
    `Folio: ${reservation.folioNo}\n` +
    `Room: ${room ? `${room.number} (${cat.name})` : cat.name}\n` +
    `Check-In: ${formatDateTimeDisplay(reservation.checkIn)}\n` +
    `Check-Out: ${formatDateTimeDisplay(reservation.checkOut)}\n\n` +
    `Total Bill: ${formatINR(summary.grandTotal)}\n` +
    `Paid: ${formatINR(summary.netPaid)}\n` +
    `Balance Due: ${formatINR(summary.balanceDue)}\n\n` +
    `Address: ${PROPERTY_INFO.fullAddress}\n` +
    `Phone: ${PROPERTY_INFO.phone}`;

  const whatsappReviewMsg =
    `Namaste ${reservation.guest.name}!\n` +
    `We hope you had a blessed darshan and comfortable stay at ${PROPERTY_INFO.name}.\n\n` +
    `Could you please share a quick review on Google? It helps fellow pilgrim families!\n${PROPERTY_INFO.googleReviewUrl}`;

  return (
    <div className="fixed inset-0 z-[210] bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white text-slate-900 rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-[#141926] text-white flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-[#D4AF37] text-[10px] font-bold uppercase">
                {reservation.folioNo}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-white text-[10px] font-bold uppercase">
                {reservation.status}
              </span>
              <span className="text-[11px] text-slate-300">{reservation.source}</span>
            </div>
            <h2 className="text-lg font-extrabold mt-1">
              {reservation.guest.name}{' '}
              <span className="text-sm font-normal text-slate-300">
                · {room ? `Room ${room.number}` : 'Unallocated'} ({cat.shortName})
              </span>{' '}
              <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full align-middle ${
                (reservation.acPreference || 'AC') === 'AC' ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40' : 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
              }`}>
                {reservation.acPreference || 'AC'}
              </span>{' '}
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-slate-200 align-middle">
                {reservation.collectionType || 'Hotel Collect'}
              </span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {reservation.status === 'Arrival' || reservation.status === 'Pending' ? (
              <button
                type="button"
                onClick={() => onAction('transition_status', { id: reservation.id, status: 'In House' })}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
              >
                Check In
              </button>
            ) : reservation.status === 'In House' ? (
              <button
                type="button"
                onClick={() => onAction('transition_status', { id: reservation.id, status: 'Checked Out' })}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-xs font-extrabold"
              >
                Check Out
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(reservation);
              }}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => openPrintWindow(generateRegCardHtml(reservation, room))}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1"
            >
              <ClipboardCheck className="w-3.5 h-3.5" /> Reg Card
            </button>
            <button
              type="button"
              onClick={() => openPrintWindow(generateTaxInvoiceHtml(reservation, room))}
              className="px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#c69d2c] text-black text-xs font-extrabold inline-flex items-center gap-1"
            >
              <Printer className="w-3.5 h-3.5" /> GST Invoice
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 px-6 py-3 bg-slate-50 border-b border-slate-200 text-xs">
          <div>
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Stay</span>
            <span className="font-bold text-slate-800">{formatShortDate(reservation.checkIn)} → {formatShortDate(reservation.checkOut)}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Subtotal</span>
            <span className="font-mono font-bold text-slate-900">{formatINR(summary.subtotal)}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Discount</span>
            <span className="font-mono font-bold text-emerald-700">-{formatINR(summary.discountTotal)}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-500 uppercase block">GST (CGST+SGST)</span>
            <span className="font-mono font-bold text-blue-700">{formatINR(summary.totalTax)}</span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Grand Total / Paid</span>
            <span className="font-mono font-extrabold text-slate-900">{formatINR(summary.grandTotal)}</span>{' '}
            <span className="text-[10px] text-emerald-700 font-bold">({formatINR(summary.netPaid)})</span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Balance Due</span>
            <span className={`font-mono text-sm font-extrabold ${summary.balanceDue > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
              {formatINR(summary.balanceDue)}
            </span>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="px-6 pt-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1">
            {[
              { id: 'ledger', label: `Folio Ledger (${reservation.folioItems.length})`, icon: FileText },
              { id: 'payments', label: `Payments & Refunds (${reservation.payments.length})`, icon: CreditCard },
              { id: 'room', label: 'Room & Actions', icon: ArrowRightLeft },
              { id: 'comments', label: `Notes (${reservation.comments.length})`, icon: MessageSquare },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-all inline-flex items-center gap-1.5 ${
                  tab === t.id
                    ? 'border-[#B8860B] text-[#B8860B]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <t.icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex gap-2 pb-2">
            <a
              href={buildWhatsAppLink(reservation.guest.phone, whatsappReceiptMsg)}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1"
            >
              <MessageCircle className="w-3.5 h-3.5" /> Send Receipt
            </a>
            <a
              href={buildWhatsAppLink(reservation.guest.phone, whatsappReviewMsg)}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1 rounded-lg bg-amber-50 border border-amber-300 text-[#B8860B] text-[11px] font-bold inline-flex items-center gap-1"
            >
              Ask Review
            </a>
          </div>
        </div>

        {/* Body */}
        <div className="overflow-y-auto flex-1 p-6 space-y-5 text-xs">
          {tab === 'ledger' && (
            <>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-[10px] uppercase tracking-wider text-slate-600">
                      <th className="p-3">Date</th>
                      <th className="p-3">Category</th>
                      <th className="p-3">Description</th>
                      <th className="p-3 text-right">Rate</th>
                      <th className="p-3 text-center">Qty</th>
                      <th className="p-3 text-right">Discount</th>
                      <th className="p-3 text-right">Tax %</th>
                      <th className="p-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {reservation.folioItems.map((fi) => (
                      <tr key={fi.id} className="hover:bg-slate-50">
                        <td className="p-3 font-mono">{formatShortDate(fi.date)}</td>
                        <td className="p-3"><span className="px-2 py-0.5 rounded bg-slate-100 font-bold text-[10px]">{fi.category}</span></td>
                        <td className="p-3 font-semibold text-slate-800">{fi.description}</td>
                        <td className="p-3 text-right font-mono">{formatINR(fi.rate)}</td>
                        <td className="p-3 text-center font-mono">{fi.qty}</td>
                        <td className="p-3 text-right font-mono text-emerald-700">{fi.discount > 0 ? `-${formatINR(fi.discount)}` : '—'}</td>
                        <td className="p-3 text-right font-mono">{fi.taxRate}%</td>
                        <td className="p-3 text-right">
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => onAction('remove_folio_item', { reservationId: reservation.id, itemId: fi.id })}
                              className="text-rose-500 hover:text-rose-700"
                              title="Remove line item"
                            >
                              <Trash2 className="w-3.5 h-3.5 inline" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Post Charge Form */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold uppercase text-slate-700">Post Extra Charge / Add-on</span>
                  <select
                    onChange={(e) => handleQuickProduct(e.target.value)}
                    defaultValue=""
                    className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold"
                  >
                    <option value="">Quick-pick preset item...</option>
                    {store.products.filter((p) => p.active).map((p) => (
                      <option key={p.id} value={p.id}>{p.name} (₹{p.price})</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end">
                  <div className="sm:col-span-2">
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Description</label>
                    <input value={cDesc} onChange={(e) => setCDesc(e.target.value)} placeholder="e.g. Early Check-In / Laundry" className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Category</label>
                    <select value={cCategory} onChange={(e) => setCCategory(e.target.value as FolioLineItem['category'])} className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white">
                      {(['Add-on', 'Extra Bed', 'Early/Late', 'Transport', 'Laundry', 'Misc', 'Room Tariff'] as FolioLineItem['category'][]).map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Rate (₹)</label>
                    <input type="number" value={cRate} onChange={(e) => setCRate(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono" />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Qty</label>
                      <input type="number" min={1} value={cQty} onChange={(e) => setCQty(Number(e.target.value))} className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white font-mono" />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Tax%</label>
                      <input type="number" min={0} value={cTax} onChange={(e) => setCTax(Number(e.target.value))} className="w-full px-2 py-2 rounded-lg border border-slate-300 bg-white font-mono" />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!cDesc.trim()) return;
                      const ok = await onAction('add_folio_item', {
                        reservationId: reservation.id,
                        date: todayISO(),
                        category: cCategory,
                        description: cDesc,
                        rate: cRate,
                        qty: cQty,
                        taxRate: cTax,
                      });
                      if (ok) setCDesc('');
                    }}
                    className="py-2 px-3 rounded-lg bg-[#141926] hover:bg-slate-800 text-[#D4AF37] font-bold inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Post
                  </button>
                </div>
              </div>

              {/* Overall Discount */}
              <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl bg-amber-50/60 border border-amber-200">
                <span className="font-bold text-slate-700">Apply Room Tariff Discount (₹):</span>
                <input type="number" min={0} value={discVal} onChange={(e) => setDiscVal(Number(e.target.value))} className="w-28 px-3 py-1.5 rounded-lg border border-amber-300 bg-white font-mono font-bold" />
                <button
                  type="button"
                  onClick={() => onAction('apply_folio_discount', { reservationId: reservation.id, amount: discVal })}
                  className="px-4 py-1.5 rounded-lg bg-[#B8860B] text-white font-bold hover:opacity-90"
                >
                  Apply Discount
                </button>
              </div>
            </>
          )}

          {tab === 'payments' && (
            <>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setPType('payment')} className={`px-3 py-1.5 rounded-lg font-bold ${pType === 'payment' ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-300 text-slate-600'}`}>
                    <CreditCard className="w-3.5 h-3.5 inline mr-1" /> Record Payment
                  </button>
                  <button type="button" onClick={() => setPType('refund')} className={`px-3 py-1.5 rounded-lg font-bold ${pType === 'refund' ? 'bg-rose-600 text-white' : 'bg-white border border-slate-300 text-slate-600'}`}>
                    <RotateCcw className="w-3.5 h-3.5 inline mr-1" /> Issue Refund
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Amount (₹)</label>
                    <input type="number" min={1} value={pAmount} onChange={(e) => setPAmount(Number(e.target.value))} className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono font-bold" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Mode</label>
                    <select value={pMode} onChange={(e) => setPMode(e.target.value as PaymentMode)} className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-bold">
                      {PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">UTR / Ref</label>
                    <input value={pRef} onChange={(e) => setPRef(e.target.value)} placeholder="Optional" className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Note</label>
                    <input value={pNote} onChange={(e) => setPNote(e.target.value)} placeholder="Advance / Settlement" className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white" />
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await onAction(pType === 'refund' ? 'add_refund' : 'add_payment', {
                        reservationId: reservation.id,
                        amount: pAmount,
                        mode: pMode,
                        reference: pRef,
                        note: pNote,
                      });
                      if (ok) {
                        setPRef('');
                        setPNote('');
                      }
                    }}
                    className={`py-2 px-4 rounded-lg font-extrabold text-white ${pType === 'refund' ? 'bg-rose-600 hover:bg-rose-500' : 'bg-emerald-600 hover:bg-emerald-500'}`}
                  >
                    Save {pType === 'refund' ? 'Refund' : 'Payment'}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-[10px] uppercase text-slate-600">
                      <th className="p-3">Date / Time</th>
                      <th className="p-3">Type</th>
                      <th className="p-3">Mode</th>
                      <th className="p-3">Ref / Note</th>
                      <th className="p-3">By</th>
                      <th className="p-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {reservation.payments.length === 0 ? (
                      <tr><td colSpan={6} className="p-6 text-center text-slate-400">No payments recorded yet.</td></tr>
                    ) : (
                      reservation.payments.map((p) => (
                        <tr key={p.id}>
                          <td className="p-3 font-mono">{formatDateTimeDisplay(p.date)}</td>
                          <td className="p-3"><span className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase ${p.type === 'refund' ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>{p.type}</span></td>
                          <td className="p-3 font-bold">{p.mode}</td>
                          <td className="p-3 text-slate-600">{[p.reference, p.note].filter(Boolean).join(' · ') || '—'}</td>
                          <td className="p-3 text-slate-500">{p.recordedBy}</td>
                          <td className={`p-3 text-right font-mono font-bold ${p.type === 'refund' ? 'text-rose-600' : 'text-emerald-700'}`}>
                            {p.type === 'refund' ? '-' : '+'}{formatINR(p.amount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === 'room' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-slate-200 space-y-3">
                <h3 className="font-extrabold uppercase text-slate-700">Change / Assign Room</h3>
                <select value={targetRoomId} onChange={(e) => setTargetRoomId(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold">
                  <option value="">Select room...</option>
                  {store.rooms.filter((r) => r.active).map((r) => (
                    <option key={r.id} value={r.id}>{r.number} · {getCategoryMeta(r.categoryId).shortName} ({r.hkStatus})</option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={!targetRoomId}
                    onClick={() => onAction('change_room', { id: reservation.id, newRoomId: targetRoomId })}
                    className="px-4 py-2 rounded-lg bg-[#141926] text-[#D4AF37] font-bold disabled:opacity-50"
                  >
                    Move to Room
                  </button>
                  {reservation.roomId && (
                    <button
                      type="button"
                      onClick={() => onAction('deallocate_room', { id: reservation.id })}
                      className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 font-bold hover:bg-slate-50"
                    >
                      Deallocate Room
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 space-y-3">
                <h3 className="font-extrabold uppercase text-slate-700">Reservation Status Actions</h3>
                <div className="flex flex-wrap gap-2">
                  {(['Arrival', 'In House', 'Checked Out', 'No Show', 'Cancelled', 'Pending'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onAction('transition_status', { id: reservation.id, status: st })}
                      className={`px-3 py-1.5 rounded-lg border font-bold text-xs ${
                        reservation.status === st
                          ? 'bg-[#141926] text-[#D4AF37] border-[#141926]'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-slate-500">
                  Checking out automatically marks the room as Dirty and assigns a sequential GST Tax Invoice number.
                </p>
              </div>
            </div>
          )}

          {tab === 'comments' && (
            <div className="space-y-4">
              <div className="flex gap-2">
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Add front desk handover note, guest trace, or alert..."
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!commentText.trim()) return;
                    const ok = await onAction('add_comment', { reservationId: reservation.id, text: commentText });
                    if (ok) setCommentText('');
                  }}
                  className="px-4 py-2 rounded-lg bg-[#141926] text-[#D4AF37] font-bold"
                >
                  Add Note
                </button>
              </div>
              <div className="space-y-2">
                {reservation.comments.length === 0 ? (
                  <p className="text-slate-400 text-center py-6">No notes yet.</p>
                ) : (
                  reservation.comments.map((c) => (
                    <div key={c.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <p className="font-semibold text-slate-800">{c.text}</p>
                      <p className="text-[10px] text-slate-500 mt-1">{c.createdBy} · {formatDateTimeDisplay(c.createdAt)}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
