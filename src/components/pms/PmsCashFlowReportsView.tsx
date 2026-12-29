'use client';

import React, { useMemo, useState } from 'react';
import { Wallet, BarChart3, Download, Plus, Trash2, Search, Printer, CheckCircle2, CalendarClock } from 'lucide-react';
import {
  BOOKING_SOURCES,
  DEFAULT_OTA_POLICIES,
  PAYMENT_MODES,
  PROPERTY_INFO,
  ROOM_CATEGORIES,
  type OtaPayoutPolicy,
  type PaymentMode,
  type PmsStoreData,
} from '@/lib/pms/types';
import {
  computeFolioSummary,
  computeOtaPayout,
  datePart,
  escapeHtml,
  exportToCsv,
  formatINR,
  formatShortDate,
  getCategoryMeta,
  openPrintWindow,
  todayISO,
} from '@/lib/pms/helpers';

interface Props {
  mode: 'cashflow' | 'reports';
  store: PmsStoreData;
  canDelete?: boolean;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<boolean>;
}

const REPORT_CATALOG = [
  { id: 'adr', cat: 'Owner Core', name: 'ADR Report (MTD / YTD / Range)' },
  { id: 'ota_payouts', cat: 'OTA & Bank', name: 'OTA Payouts & Collection Tracker' },
  { id: 'tax_audit', cat: 'GST / Audit', name: 'Tax Receipts & GST Audit Report' },
  { id: 'monthly_room', cat: 'Monthly', name: 'Monthly Room-Wise Revenue (Min/Max/Sold)' },
  { id: 'monthly_daily', cat: 'Monthly', name: 'Daily & Full-Month Revenue (OTA Split)' },
  { id: 'payment_mode', cat: 'Financial', name: 'Payment By Mode Report' },
  { id: 'arrivals', cat: 'Reservation', name: 'Arrivals Report' },
  { id: 'in_house', cat: 'Reservation', name: 'In-House Guests Report' },
  { id: 'cancelled', cat: 'Reservation', name: 'Cancellations & No-Show Report' },
  { id: 'hk', cat: 'Operations', name: 'Housekeeping Status Report' },
  { id: 'night_audit', cat: 'Operations', name: 'Day Close / Night Audit Report' },
];

export const PmsCashFlowReportsView: React.FC<Props> = ({ mode, store, canDelete = false, onAction }) => {
  // Cash flow state
  const [cfType, setCfType] = useState<'IN' | 'OUT'>('IN');
  const [cfAmount, setCfAmount] = useState(0);
  const [cfMode, setCfMode] = useState<PaymentMode>('Cash');
  const [cfPerson, setCfPerson] = useState('');
  const [cfCategory, setCfCategory] = useState('Advance / Balance');
  const [cfDesc, setCfDesc] = useState('');

  // Reports state
  const today = todayISO();
  const [reportSearch, setReportSearch] = useState('');
  const [activeReport, setActiveReport] = useState('adr');
  const [adrMode, setAdrMode] = useState<'MTD' | 'YTD' | 'CUSTOM'>('MTD');
  const [adrFrom, setAdrFrom] = useState(`${today.slice(0, 7)}-01`);
  const [adrTo, setAdrTo] = useState(today);
  const [adrDrillCat, setAdrDrillCat] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState(today.slice(0, 7));
  const [roomWiseMode, setRoomWiseMode] = useState<'category' | 'room'>('category');
  const [editingPolicies, setEditingPolicies] = useState(false);
  const [draftPolicies, setDraftPolicies] = useState<OtaPayoutPolicy[]>(
    () => (store.settings.otaPolicies && store.settings.otaPolicies.length > 0 ? store.settings.otaPolicies : DEFAULT_OTA_POLICIES).map((p) => ({ ...p }))
  );

  const policies = useMemo(
    () => (store.settings.otaPolicies && store.settings.otaPolicies.length > 0 ? store.settings.otaPolicies : DEFAULT_OTA_POLICIES),
    [store.settings.otaPolicies]
  );

  // Cash flow totals
  const cfTotals = useMemo(() => {
    let cashIn = 0;
    let cashOut = 0;
    for (const c of store.cashFlow) {
      if (c.type === 'IN') cashIn += c.amount;
      else cashOut += c.amount;
    }
    return { cashIn, cashOut, net: cashIn - cashOut };
  }, [store.cashFlow]);

  // 1. ADR Report (Exact screenshot format: Room Type | Current No Of Res. | Current Room Rev. | Current ADR | Current AHR)
  const adrData = useMemo(() => {
    const start = adrMode === 'MTD' ? `${today.slice(0, 7)}-01` : adrMode === 'YTD' ? `${today.slice(0, 4)}-01-01` : adrFrom;
    const end = adrMode === 'CUSTOM' ? adrTo : today;
    const valid = store.reservations.filter(
      (r) => r.status !== 'Cancelled' && r.status !== 'No Show' && datePart(r.checkIn) >= start && datePart(r.checkIn) <= end
    );
    const rows = ROOM_CATEGORIES.map((cat) => {
      const list = valid.filter((r) => r.categoryId === cat.id);
      const resCount = list.length;
      const roomRev = list.reduce((sum, r) => {
        const roomOnly = r.folioItems.filter((fi) => fi.category === 'Room Tariff').reduce((a, fi) => a + Math.max(0, fi.rate * fi.qty - (fi.discount || 0)), 0);
        return sum + roomOnly;
      }, 0);
      const totalNights = list.reduce((a, r) => a + Math.max(1, r.nights), 0);
      const adr = totalNights > 0 ? roomRev / totalNights : 0;
      const ahr = adr / 24;
      return { cat, resCount, totalNights, roomRev, adr, ahr, list };
    });
    const totalRes = rows.reduce((a, x) => a + x.resCount, 0);
    const totalRev = rows.reduce((a, x) => a + x.roomRev, 0);
    const totalNights = rows.reduce((a, x) => a + x.totalNights, 0);
    const totalAdr = totalNights > 0 ? totalRev / totalNights : 0;
    return { start, end, rows, totalRes, totalRev, totalAdr, totalAhr: totalAdr / 24 };
  }, [store.reservations, adrMode, adrFrom, adrTo, today]);

  // 2. OTA Payouts & Collection Tracker
  const otaRows = useMemo(() => {
    return store.reservations
      .filter((r) => r.status !== 'Cancelled' && r.status !== 'No Show')
      .map((r) => ({ res: r, payout: computeOtaPayout(r, policies) }))
      .filter((x) => ['Booking.com', 'MakeMyTrip', 'Goibibo', 'Agoda', 'Airbnb', 'TPA / Agent', 'Direct Website'].includes(x.res.source) || x.payout.collectionType === 'OTA Collect')
      .sort((a, b) => a.payout.expectedDate.localeCompare(b.payout.expectedDate));
  }, [store.reservations, policies]);

  // 3. Tax Receipts / GST Audit Report (ONLY bookings including GST/Tax)
  const taxRows = useMemo(() => {
    return store.reservations
      .filter((r) => r.status !== 'Cancelled' && r.status !== 'No Show')
      .map((r) => ({ res: r, sum: computeFolioSummary(r), rm: store.rooms.find((x) => x.id === r.roomId) }))
      .filter((x) => x.sum.totalTax > 0 || x.res.gstMode !== '0' || Boolean(x.res.invoiceNo));
  }, [store.reservations, store.rooms]);

  // 4. Monthly Room-Wise Revenue (Min/Max/Sold/ADR/RevPAR/AC split)
  const monthlyRoomData = useMemo(() => {
    const [yy, mm] = selectedMonth.split('-').map(Number);
    const daysInMonth = new Date(yy || 2026, mm || 1, 0).getDate();
    const list = store.reservations.filter(
      (r) => r.status !== 'Cancelled' && r.status !== 'No Show' && datePart(r.checkIn).startsWith(selectedMonth)
    );

    if (roomWiseMode === 'category') {
      return ROOM_CATEGORIES.map((cat) => {
        const units = store.rooms.filter((r) => r.active && !r.isPseudo && r.categoryId === cat.id).length;
        const matched = list.filter((r) => r.categoryId === cat.id);
        const rates = matched.map((r) => r.ratePerNight).filter((v) => v > 0);
        const soldNights = matched.reduce((a, r) => a + Math.max(1, r.nights), 0);
        const revenue = matched.reduce((a, r) => a + computeFolioSummary(r).grandTotal, 0);
        const availNights = Math.max(1, units * daysInMonth);
        return {
          label: cat.name,
          units,
          bookings: matched.length,
          soldNights,
          minPrice: rates.length ? Math.min(...rates) : 0,
          maxPrice: rates.length ? Math.max(...rates) : 0,
          avgPrice: soldNights > 0 ? Math.round(revenue / soldNights) : 0,
          occPct: Math.min(100, Math.round((soldNights / availNights) * 100)),
          revpar: Math.round(revenue / availNights),
          acCount: matched.filter((r) => (r.acPreference || 'AC') === 'AC').length,
          nonAcCount: matched.filter((r) => r.acPreference === 'Non-AC').length,
          revenue,
        };
      });
    }

    return store.rooms
      .filter((r) => r.active && !r.isPseudo)
      .map((rm) => {
        const matched = list.filter((r) => r.roomId === rm.id);
        const rates = matched.map((r) => r.ratePerNight).filter((v) => v > 0);
        const soldNights = matched.reduce((a, r) => a + Math.max(1, r.nights), 0);
        const revenue = matched.reduce((a, r) => a + computeFolioSummary(r).grandTotal, 0);
        return {
          label: `${rm.number} · ${getCategoryMeta(rm.categoryId).shortName}`,
          units: 1,
          bookings: matched.length,
          soldNights,
          minPrice: rates.length ? Math.min(...rates) : 0,
          maxPrice: rates.length ? Math.max(...rates) : 0,
          avgPrice: soldNights > 0 ? Math.round(revenue / soldNights) : 0,
          occPct: Math.min(100, Math.round((soldNights / daysInMonth) * 100)),
          revpar: Math.round(revenue / daysInMonth),
          acCount: matched.filter((r) => (r.acPreference || 'AC') === 'AC').length,
          nonAcCount: matched.filter((r) => r.acPreference === 'Non-AC').length,
          revenue,
        };
      });
  }, [store.reservations, store.rooms, selectedMonth, roomWiseMode]);

  // 5. Daily & Full-Month Revenue with OTA & Hotel Collect vs OTA Collect Breakdown
  const monthlyDailyData = useMemo(() => {
    const [yy, mm] = selectedMonth.split('-').map(Number);
    const daysInMonth = new Date(yy || 2026, mm || 1, 0).getDate();
    const days = Array.from({ length: daysInMonth }, (_, i) => `${selectedMonth}-${String(i + 1).padStart(2, '0')}`);
    const monthRes = store.reservations.filter((r) => r.status !== 'Cancelled' && r.status !== 'No Show' && datePart(r.checkIn).startsWith(selectedMonth));

    const dailyRows = days.map((d) => {
      const bookingsOnDay = monthRes.filter((r) => datePart(r.checkIn) === d);
      let rev = 0, gst = 0, paid = 0, due = 0, hotelCollect = 0, otaCollect = 0;
      for (const r of bookingsOnDay) {
        const s = computeFolioSummary(r);
        rev += s.grandTotal;
        gst += s.totalTax;
        paid += s.netPaid;
        due += Math.max(0, s.balanceDue);
        if ((r.collectionType || 'Hotel Collect') === 'OTA Collect') otaCollect += s.grandTotal;
        else hotelCollect += s.grandTotal;
      }
      const exp = store.expenses.filter((e) => e.date === d).reduce((a, b) => a + b.amount, 0);
      return { date: d, count: bookingsOnDay.length, rev, gst, paid, due, hotelCollect, otaCollect, exp, net: rev - exp };
    });

    const otaBreakdown = BOOKING_SOURCES.map((src) => {
      const list = monthRes.filter((r) => r.source === src);
      const hotel = list.filter((r) => (r.collectionType || 'Hotel Collect') !== 'OTA Collect').reduce((a, r) => a + computeFolioSummary(r).grandTotal, 0);
      const ota = list.filter((r) => r.collectionType === 'OTA Collect').reduce((a, r) => a + computeFolioSummary(r).grandTotal, 0);
      const policy = policies.find((p) => p.source === src);
      const estComm = Math.round(((hotel + ota) * (policy?.commissionPct || 0)) / 100);
      return { source: src, count: list.length, hotel, ota, total: hotel + ota, estComm, netOwner: hotel + ota - estComm };
    }).filter((x) => x.count > 0);

    return {
      dailyRows,
      otaBreakdown,
      totals: dailyRows.reduce(
        (acc, x) => ({
          count: acc.count + x.count,
          rev: acc.rev + x.rev,
          gst: acc.gst + x.gst,
          paid: acc.paid + x.paid,
          due: acc.due + x.due,
          hotelCollect: acc.hotelCollect + x.hotelCollect,
          otaCollect: acc.otaCollect + x.otaCollect,
          exp: acc.exp + x.exp,
          net: acc.net + x.net,
        }),
        { count: 0, rev: 0, gst: 0, paid: 0, due: 0, hotelCollect: 0, otaCollect: 0, exp: 0, net: 0 }
      ),
    };
  }, [store.reservations, store.expenses, selectedMonth, policies]);

  // Payment by mode
  const paymentByMode = useMemo(() => {
    return PAYMENT_MODES.map((m) => {
      let paid = 0, refunded = 0, count = 0;
      for (const r of store.reservations) {
        for (const p of r.payments) {
          if (p.mode !== m) continue;
          count++;
          if (p.type === 'refund') refunded += p.amount;
          else paid += p.amount;
        }
      }
      return { mode: m, count, paid, refunded, net: paid - refunded };
    });
  }, [store.reservations]);

  // =================== CASH DRAWER MODE ===================
  if (mode === 'cashflow') {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-emerald-200 p-5 shadow-sm">
            <span className="text-[11px] font-bold uppercase text-emerald-700">Cash In</span>
            <p className="text-3xl font-extrabold font-mono text-emerald-700 mt-1">{formatINR(cfTotals.cashIn)}</p>
          </div>
          <div className="bg-white rounded-2xl border border-rose-200 p-5 shadow-sm">
            <span className="text-[11px] font-bold uppercase text-rose-700">Cash Out / Expenses</span>
            <p className="text-3xl font-extrabold font-mono text-rose-700 mt-1">{formatINR(cfTotals.cashOut)}</p>
          </div>
          <div className="bg-[#141926] text-white rounded-2xl p-5 shadow-sm">
            <span className="text-[11px] font-bold uppercase text-[#D4AF37]">Net Cash Drawer</span>
            <p className="text-3xl font-extrabold font-mono text-white mt-1">{formatINR(cfTotals.net)}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end text-xs">
          <div><label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Type</label><select value={cfType} onChange={(e) => setCfType(e.target.value as 'IN' | 'OUT')} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold bg-white"><option value="IN">Cash IN (+)</option><option value="OUT">Cash OUT (-)</option></select></div>
          <div><label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Amount (₹)</label><input type="number" min={1} value={cfAmount || ''} onChange={(e) => setCfAmount(Number(e.target.value))} className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold" /></div>
          <div><label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Mode</label><select value={cfMode} onChange={(e) => setCfMode(e.target.value as PaymentMode)} className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-bold">{PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}</select></div>
          <div><label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Person / Vendor</label><input value={cfPerson} onChange={(e) => setCfPerson(e.target.value)} placeholder="Guest / Laundry / Staff" className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <div><label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Description</label><input value={cfDesc} onChange={(e) => setCfDesc(e.target.value)} placeholder="Purpose..." className="w-full px-3 py-2 border border-slate-300 rounded-lg" /></div>
          <button type="button" onClick={async () => {
            if (cfAmount <= 0) return;
            const ok = await onAction('add_cashflow', { type: cfType, amount: cfAmount, mode: cfMode, personName: cfPerson, category: cfCategory, description: cfDesc });
            if (ok) { setCfAmount(0); setCfDesc(''); setCfPerson(''); setCfCategory('General'); }
          }} className="py-2 px-4 rounded-lg bg-[#141926] text-[#D4AF37] font-extrabold inline-flex items-center justify-center gap-1"><Plus className="w-3.5 h-3.5" /> Record</button>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          <div className="p-3 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase text-slate-600 inline-flex items-center gap-1.5"><Wallet className="w-4 h-4 text-[#B8860B]" /> Cash Drawer Ledger</span>
            <button type="button" onClick={() => exportToCsv(`ps-elite-cashflow-${today}.csv`, ['Date', 'Type', 'Amount', 'Mode', 'Person', 'Description'], store.cashFlow.map((c) => [c.date, c.type, c.amount, c.mode, c.personName, c.description]))} className="px-3 py-1 rounded-lg border border-slate-300 text-xs font-bold inline-flex items-center gap-1"><Download className="w-3 h-3" /> CSV</button>
          </div>
          <table className="w-full text-left border-collapse text-xs">
            <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-3">Date</th><th className="p-3">Type</th><th className="p-3">Mode</th><th className="p-3">Person</th><th className="p-3">Description</th><th className="p-3 text-right">Amount</th><th className="p-3 text-right">Del</th></tr></thead>
            <tbody className="divide-y divide-slate-200">
              {store.cashFlow.length === 0 ? <tr><td colSpan={7} className="p-8 text-center text-slate-400">Cash payments &amp; laundry/expenses auto-appear here.</td></tr> : store.cashFlow.map((c) => (
                <tr key={c.id}><td className="p-3 font-mono">{formatShortDate(c.date)}</td><td className="p-3"><span className={`px-2 py-0.5 rounded text-[10px] font-bold ${c.type === 'IN' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{c.type}</span></td><td className="p-3 font-bold">{c.mode}</td><td className="p-3 font-semibold">{c.personName}</td><td className="p-3 text-slate-600">{c.description}</td><td className={`p-3 text-right font-mono font-bold ${c.type === 'IN' ? 'text-emerald-700' : 'text-rose-700'}`}>{c.type === 'IN' ? '+' : '-'}{formatINR(c.amount)}</td><td className="p-3 text-right">{canDelete && <button type="button" onClick={() => onAction('delete_cashflow', { id: c.id })} className="text-rose-500"><Trash2 className="w-3.5 h-3.5 inline" /></button>}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // =================== REPORTS HUB ===================
  const matchingReports = REPORT_CATALOG.filter((r) => r.name.toLowerCase().includes(reportSearch.toLowerCase()) || r.cat.toLowerCase().includes(reportSearch.toLowerCase()));

  const printTaxAudit = () => {
    const totTaxable = taxRows.reduce((a, x) => a + x.sum.taxableAmount, 0);
    const totCgst = taxRows.reduce((a, x) => a + x.sum.cgst, 0);
    const totSgst = taxRows.reduce((a, x) => a + x.sum.sgst, 0);
    const totGrand = taxRows.reduce((a, x) => a + x.sum.grandTotal, 0);
    const rowsHtml = taxRows.map(({ res, sum, rm }) => `<tr><td>${escapeHtml(res.invoiceNo || res.folioNo)}</td><td>${escapeHtml(formatShortDate(res.checkIn))}</td><td>${escapeHtml(res.guest.name)}</td><td>${escapeHtml(res.guest.gstin || res.companyGstin || '—')}</td><td>${escapeHtml(rm?.number || 'TBA')}</td><td style="text-align:right">₹${sum.taxableAmount.toLocaleString('en-IN')}</td><td style="text-align:right">₹${sum.cgst.toLocaleString('en-IN')}</td><td style="text-align:right">₹${sum.sgst.toLocaleString('en-IN')}</td><td style="text-align:right"><strong>₹${sum.grandTotal.toLocaleString('en-IN')}</strong></td></tr>`).join('');
    openPrintWindow(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>GST Audit Report</title><style>body{font-family:Arial,sans-serif;padding:24px;font-size:11px}h1{margin:0;font-size:18px}table{width:100%;border-collapse:collapse;margin-top:14px}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}th{background:#141926;color:#fff}.tot{font-weight:bold;background:#f8fafc}</style></head><body><h1>${escapeHtml(PROPERTY_INFO.name)} — GST Tax Receipts Audit Sheet</h1><p>GSTIN: <strong>${escapeHtml(PROPERTY_INFO.gstin)}</strong> | SAC: ${escapeHtml(PROPERTY_INFO.sac)} | Address: ${escapeHtml(PROPERTY_INFO.fullAddress)}</p><table><thead><tr><th>Invoice / Folio</th><th>Date</th><th>Guest</th><th>Guest GSTIN</th><th>Room</th><th>Taxable</th><th>CGST</th><th>SGST</th><th>Grand Total</th></tr></thead><tbody>${rowsHtml}<tr class="tot"><td colspan="5">TOTAL (${taxRows.length} tax receipts)</td><td style="text-align:right">₹${totTaxable.toLocaleString('en-IN')}</td><td style="text-align:right">₹${totCgst.toLocaleString('en-IN')}</td><td style="text-align:right">₹${totSgst.toLocaleString('en-IN')}</td><td style="text-align:right">₹${totGrand.toLocaleString('en-IN')}</td></tr></tbody></table><script>window.onload=function(){window.print();}</script></body></html>`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
      {/* Report Menu */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 h-fit">
        <h3 className="text-xs font-extrabold uppercase text-slate-700 flex items-center gap-1.5"><BarChart3 className="w-4 h-4 text-[#B8860B]" /> Reports Hub</h3>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input value={reportSearch} onChange={(e) => setReportSearch(e.target.value)} placeholder="Search reports..." className="w-full pl-8 pr-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs" />
        </div>
        <div className="space-y-1">
          {matchingReports.map((rep) => (
            <button key={rep.id} type="button" onClick={() => { setActiveReport(rep.id); setAdrDrillCat(null); }} className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold transition-all ${activeReport === rep.id ? 'bg-[#141926] text-[#D4AF37]' : 'text-slate-700 hover:bg-slate-100'}`}>
              <span className="block">{rep.name}</span>
              <span className="text-[9px] opacity-70 uppercase">{rep.cat}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Report Body */}
      <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm overflow-x-auto text-xs space-y-4">
        {/* --- 1. ADR REPORT (EXACT SCREENSHOT LAYOUT) --- */}
        {activeReport === 'adr' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div className="flex flex-wrap items-center gap-4">
                {(['MTD', 'YTD', 'CUSTOM'] as const).map((opt) => (
                  <label key={opt} className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
                    <input type="radio" name="adrMode" checked={adrMode === opt} onChange={() => setAdrMode(opt)} className="accent-[#141926]" />
                    <span>{opt === 'CUSTOM' ? 'Custom Range' : opt}</span>
                  </label>
                ))}
                {adrMode === 'CUSTOM' && (
                  <div className="flex items-center gap-1.5">
                    <input type="date" value={adrFrom} onChange={(e) => setAdrFrom(e.target.value)} className="px-2 py-1 border border-slate-300 rounded-lg font-mono" />
                    <span>→</span>
                    <input type="date" value={adrTo} onChange={(e) => setAdrTo(e.target.value)} className="px-2 py-1 border border-slate-300 rounded-lg font-mono" />
                  </div>
                )}
              </div>
              <button type="button" onClick={() => exportToCsv(`ps-elite-adr-${adrData.start}-to-${adrData.end}.csv`, ['Room Type', 'Current No Of Res.', 'Current Room Rev.', 'Current ADR', 'Current AHR'], adrData.rows.map((r) => [r.cat.name, r.resCount, r.roomRev.toFixed(2), r.adr.toFixed(2), r.ahr.toFixed(2)]))} className="px-3.5 py-1.5 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 font-bold inline-flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" /> Export
              </button>
            </div>
            <p className="text-[11px] text-slate-500">Period: <strong>{formatShortDate(adrData.start)}</strong> to <strong>{formatShortDate(adrData.end)}</strong> · AHR = Average Hourly Rate (ADR ÷ 24).</p>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-extrabold">
                  <th className="p-3">Room Type</th>
                  <th className="p-3">Current No Of Res.</th>
                  <th className="p-3">Current Room Rev.</th>
                  <th className="p-3">Current ADR</th>
                  <th className="p-3">Current AHR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {adrData.rows.map((r) => (
                  <tr key={r.cat.id} className="hover:bg-slate-50">
                    <td className="p-3 font-semibold text-slate-900">{r.cat.name}</td>
                    <td className="p-3">
                      <button type="button" onClick={() => setAdrDrillCat(adrDrillCat === r.cat.id ? null : r.cat.id)} className="underline font-mono font-bold text-blue-700 hover:text-blue-900">
                        {r.resCount}
                      </button>
                    </td>
                    <td className="p-3 font-mono">₹{r.roomRev.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="p-3 font-mono">₹{r.adr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="p-3 font-mono">₹{r.ahr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-extrabold border-t-2 border-slate-300">
                  <td className="p-3">TOTAL</td>
                  <td className="p-3 font-mono">{adrData.totalRes}</td>
                  <td className="p-3 font-mono">₹{adrData.totalRev.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td className="p-3 font-mono">₹{adrData.totalAdr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                  <td className="p-3 font-mono">₹{adrData.totalAhr.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                </tr>
              </tbody>
            </table>

            {adrDrillCat && (() => {
              const target = adrData.rows.find((x) => x.cat.id === adrDrillCat);
              if (!target || target.list.length === 0) return null;
              return (
                <div className="p-3 rounded-xl bg-blue-50/50 border border-blue-200 space-y-2">
                  <div className="font-bold text-blue-900">{target.cat.name} Reservations ({target.list.length})</div>
                  {target.list.map((res) => (
                    <div key={res.id} className="flex justify-between text-[11px] border-b border-blue-100 pb-1">
                      <span><strong>{res.folioNo}</strong> · {res.guest.name} ({formatShortDate(res.checkIn)} → {formatShortDate(res.checkOut)})</span>
                      <span className="font-mono font-bold">{formatINR(res.ratePerNight)}/nt</span>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>
        )}

        {/* --- 2. OTA PAYOUTS & COLLECTION TRACKER --- */}
        {activeReport === 'ota_payouts' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 inline-flex items-center gap-1.5"><CalendarClock className="w-4 h-4 text-[#B8860B]" /> OTA Payouts &amp; Collection Policy Tracker</h3>
                <p className="text-[11px] text-slate-500">Auto-calculates expected bank reflection date + buffer window based on each OTA&apos;s settlement policy.</p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => { setDraftPolicies(policies.map((p) => ({ ...p }))); setEditingPolicies((v) => !v); }} className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-[#B8860B] font-bold">
                  {editingPolicies ? 'Close Policy Setup' : 'Configure OTA Days'}
                </button>
                <button type="button" onClick={() => exportToCsv(`ps-elite-ota-payouts-${today}.csv`, ['Folio', 'Guest', 'OTA', 'Collect Mode', 'Grand Total', 'Est Commission', 'Expected Net', 'Check Bank Date', 'Buffer End', 'Status'], otaRows.map(({ res, payout }) => [res.folioNo, res.guest.name, res.source, payout.collectionType, payout.grandTotal, payout.estCommission, payout.expectedNet, payout.expectedDate, payout.rangeEndDate, payout.status]))} className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold inline-flex items-center gap-1"><Download className="w-3.5 h-3.5" /> CSV</button>
              </div>
            </div>

            {editingPolicies && (
              <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
                <div className="font-extrabold text-slate-800">Configure Settlement Days &amp; Buffer Per OTA</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead><tr className="text-slate-600"><th className="p-1.5">Channel</th><th className="p-1.5">Default Collect</th><th className="p-1.5">Base</th><th className="p-1.5">Days</th><th className="p-1.5">Buffer (+days)</th><th className="p-1.5">Comm %</th></tr></thead>
                    <tbody>
                      {draftPolicies.map((pol, idx) => (
                        <tr key={pol.source}>
                          <td className="p-1.5 font-bold">{pol.source}</td>
                          <td className="p-1.5">
                            <select value={pol.defaultCollection} onChange={(e) => setDraftPolicies((p) => p.map((x, i) => i === idx ? { ...x, defaultCollection: e.target.value as 'Hotel Collect' | 'OTA Collect' } : x))} className="px-2 py-1 border rounded bg-white">
                              <option value="OTA Collect">OTA Collect</option>
                              <option value="Hotel Collect">Hotel Collect</option>
                            </select>
                          </td>
                          <td className="p-1.5">
                            <select value={pol.payoutBase} onChange={(e) => setDraftPolicies((p) => p.map((x, i) => i === idx ? { ...x, payoutBase: e.target.value as 'Check-In' | 'Check-Out' } : x))} className="px-2 py-1 border rounded bg-white">
                              <option value="Check-In">Check-In</option>
                              <option value="Check-Out">Check-Out</option>
                            </select>
                          </td>
                          <td className="p-1.5"><input type="number" min={0} value={pol.payoutDays} onChange={(e) => setDraftPolicies((p) => p.map((x, i) => i === idx ? { ...x, payoutDays: Number(e.target.value) } : x))} className="w-16 px-2 py-1 border rounded bg-white font-mono" /></td>
                          <td className="p-1.5"><input type="number" min={0} value={pol.bufferDays} onChange={(e) => setDraftPolicies((p) => p.map((x, i) => i === idx ? { ...x, bufferDays: Number(e.target.value) } : x))} className="w-16 px-2 py-1 border rounded bg-white font-mono" /></td>
                          <td className="p-1.5"><input type="number" min={0} value={pol.commissionPct} onChange={(e) => setDraftPolicies((p) => p.map((x, i) => i === idx ? { ...x, commissionPct: Number(e.target.value) } : x))} className="w-16 px-2 py-1 border rounded bg-white font-mono" /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button type="button" onClick={async () => { const ok = await onAction('save_ota_policies', { policies: draftPolicies }); if (ok) setEditingPolicies(false); }} className="px-4 py-2 rounded-lg bg-[#141926] text-[#D4AF37] font-extrabold">Save OTA Policies</button>
              </div>
            )}

            <table className="w-full text-left border-collapse">
              <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-2.5">Folio / Guest</th><th className="p-2.5">OTA &amp; Collect</th><th className="p-2.5 text-right">Gross / Net Est.</th><th className="p-2.5">Check Bank On</th><th className="p-2.5">Buffer Range</th><th className="p-2.5">Status</th><th className="p-2.5 text-right">Action</th></tr></thead>
              <tbody className="divide-y divide-slate-200">
                {otaRows.length === 0 ? <tr><td colSpan={7} className="p-8 text-center text-slate-400">No OTA or Direct Website bookings yet.</td></tr> : otaRows.map(({ res, payout }) => (
                  <tr key={res.id}>
                    <td className="p-2.5"><strong>{res.guest.name}</strong><span className="block text-[10px] text-slate-500">{res.folioNo} · {formatShortDate(res.checkIn)} → {formatShortDate(res.checkOut)}</span></td>
                    <td className="p-2.5 font-bold">{res.source}<span className={`block text-[10px] ${payout.collectionType === 'OTA Collect' ? 'text-purple-700' : 'text-emerald-700'}`}>{payout.collectionType}</span></td>
                    <td className="p-2.5 text-right font-mono">{formatINR(payout.grandTotal)}<span className="block text-[10px] text-slate-500">Net: {formatINR(payout.expectedNet)}</span></td>
                    <td className="p-2.5 font-mono font-bold">{payout.collectionType === 'OTA Collect' ? formatShortDate(payout.expectedDate) : 'At Desk'}</td>
                    <td className="p-2.5 font-mono text-[11px] text-slate-600">{payout.collectionType === 'OTA Collect' ? `${formatShortDate(payout.expectedDate)} – ${formatShortDate(payout.rangeEndDate)}` : '—'}</td>
                    <td className="p-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        payout.status === 'Received' ? 'bg-emerald-100 text-emerald-700'
                          : payout.status === 'Overdue' ? 'bg-rose-100 text-rose-700'
                            : payout.status === 'Due Now' ? 'bg-amber-100 text-amber-800'
                              : payout.status === 'Hotel Collect' ? 'bg-blue-50 text-blue-700'
                                : 'bg-slate-100 text-slate-700'
                      }`}>{payout.status}</span>
                    </td>
                    <td className="p-2.5 text-right">
                      {payout.collectionType === 'OTA Collect' && payout.balanceDue > 0 && (
                        <button type="button" onClick={() => onAction('add_payment', { reservationId: res.id, amount: payout.balanceDue, mode: 'OTA Collect', note: `${res.source} payout received` })} className="px-2.5 py-1 rounded bg-emerald-600 text-white font-bold text-[10px] inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Mark Received
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* --- 3. TAX RECEIPTS / GST AUDIT REPORT --- */}
        {activeReport === 'tax_audit' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Tax Receipts &amp; GST Audit Report (SAC {PROPERTY_INFO.sac})</h3>
                <p className="text-[11px] text-slate-500">Only bookings/invoices with GST applicable. Ready for CA / audit filing. GSTIN: <strong>{PROPERTY_INFO.gstin}</strong></p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={printTaxAudit} className="px-3 py-1.5 rounded-lg bg-[#141926] text-[#D4AF37] font-bold inline-flex items-center gap-1"><Printer className="w-3.5 h-3.5" /> Print Audit Sheet</button>
                <button type="button" onClick={() => exportToCsv(`ps-elite-gst-audit-${today}.csv`, ['Invoice No', 'Folio', 'Date', 'Guest', 'Guest GSTIN', 'Room', 'Taxable', 'CGST', 'SGST', 'Total GST', 'Grand Total', 'Paid', 'Due'], taxRows.map(({ res, sum, rm }) => [res.invoiceNo || res.folioNo, res.folioNo, datePart(res.checkIn), res.guest.name, res.guest.gstin || res.companyGstin || '', rm?.number || 'TBA', sum.taxableAmount, sum.cgst, sum.sgst, sum.totalTax, sum.grandTotal, sum.netPaid, sum.balanceDue]))} className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold inline-flex items-center gap-1"><Download className="w-3.5 h-3.5" /> Audit CSV</button>
              </div>
            </div>
            <table className="w-full text-left border-collapse">
              <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-2.5">Invoice / Folio</th><th className="p-2.5">Date</th><th className="p-2.5">Guest / GSTIN</th><th className="p-2.5">Room</th><th className="p-2.5 text-right">Taxable</th><th className="p-2.5 text-right">CGST</th><th className="p-2.5 text-right">SGST</th><th className="p-2.5 text-right">Grand Total</th></tr></thead>
              <tbody className="divide-y divide-slate-200">
                {taxRows.length === 0 ? <tr><td colSpan={8} className="p-8 text-center text-slate-400">No tax-included receipts found yet. Set GST slab to Auto / 5% / 18% when booking to track here.</td></tr> : (
                  <>
                    {taxRows.map(({ res, sum, rm }) => (
                      <tr key={res.id}>
                        <td className="p-2.5 font-mono font-bold text-[#B8860B]">{res.invoiceNo || res.folioNo}</td>
                        <td className="p-2.5 font-mono">{formatShortDate(res.checkIn)}</td>
                        <td className="p-2.5"><strong>{res.guest.name}</strong><span className="block text-[10px] font-mono text-slate-500">{res.guest.gstin || res.companyGstin || 'B2C (No GSTIN)'}</span></td>
                        <td className="p-2.5">{rm?.number || 'TBA'}</td>
                        <td className="p-2.5 text-right font-mono">{formatINR(sum.taxableAmount)}</td>
                        <td className="p-2.5 text-right font-mono">{formatINR(sum.cgst)}</td>
                        <td className="p-2.5 text-right font-mono">{formatINR(sum.sgst)}</td>
                        <td className="p-2.5 text-right font-mono font-bold">{formatINR(sum.grandTotal)}</td>
                      </tr>
                    ))}
                    <tr className="bg-slate-50 font-extrabold border-t-2 border-slate-300">
                      <td colSpan={4} className="p-2.5">TOTAL ({taxRows.length} GST Receipts)</td>
                      <td className="p-2.5 text-right font-mono">{formatINR(taxRows.reduce((a, x) => a + x.sum.taxableAmount, 0))}</td>
                      <td className="p-2.5 text-right font-mono">{formatINR(taxRows.reduce((a, x) => a + x.sum.cgst, 0))}</td>
                      <td className="p-2.5 text-right font-mono">{formatINR(taxRows.reduce((a, x) => a + x.sum.sgst, 0))}</td>
                      <td className="p-2.5 text-right font-mono">{formatINR(taxRows.reduce((a, x) => a + x.sum.grandTotal, 0))}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* --- 4. MONTHLY ROOM-WISE REVENUE (MIN/MAX/SOLD/ADR/REVPAR) --- */}
        {activeReport === 'monthly_room' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-extrabold text-slate-900">Monthly Room-Wise Revenue</h3>
                <input type="month" value={selectedMonth} onChange={(e) => e.target.value && setSelectedMonth(e.target.value)} className="px-2.5 py-1 border border-slate-300 rounded-lg font-mono font-bold" />
                <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold">
                  <button type="button" onClick={() => setRoomWiseMode('category')} className={`px-2.5 py-1 rounded ${roomWiseMode === 'category' ? 'bg-[#141926] text-[#D4AF37]' : 'text-slate-600'}`}>By Category</button>
                  <button type="button" onClick={() => setRoomWiseMode('room')} className={`px-2.5 py-1 rounded ${roomWiseMode === 'room' ? 'bg-[#141926] text-[#D4AF37]' : 'text-slate-600'}`}>By Room #</button>
                </div>
              </div>
              <button type="button" onClick={() => exportToCsv(`ps-elite-monthly-rooms-${selectedMonth}.csv`, ['Room', 'Bookings', 'Nights Sold', 'Min Price', 'Max Price', 'Avg Price', 'Occ%', 'RevPAR', 'AC', 'Non-AC', 'Total Rev'], monthlyRoomData.map((r) => [r.label, r.bookings, r.soldNights, r.minPrice, r.maxPrice, r.avgPrice, r.occPct, r.revpar, r.acCount, r.nonAcCount, r.revenue]))} className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold inline-flex items-center gap-1"><Download className="w-3.5 h-3.5" /> CSV</button>
            </div>
            <table className="w-full text-left border-collapse">
              <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-2.5">Room / Type</th><th className="p-2.5 text-center">Res.</th><th className="p-2.5 text-center">Nights Sold</th><th className="p-2.5 text-right">Min Price</th><th className="p-2.5 text-right">Max Price</th><th className="p-2.5 text-right">Avg (ADR)</th><th className="p-2.5 text-center">Occ %</th><th className="p-2.5 text-center">AC / N-AC</th><th className="p-2.5 text-right">RevPAR</th><th className="p-2.5 text-right">Total Rev</th></tr></thead>
              <tbody className="divide-y divide-slate-200">
                {monthlyRoomData.map((r) => (
                  <tr key={r.label}>
                    <td className="p-2.5 font-bold">{r.label}</td>
                    <td className="p-2.5 text-center font-mono">{r.bookings}</td>
                    <td className="p-2.5 text-center font-mono font-bold">{r.soldNights}</td>
                    <td className="p-2.5 text-right font-mono">{r.minPrice ? formatINR(r.minPrice) : '—'}</td>
                    <td className="p-2.5 text-right font-mono">{r.maxPrice ? formatINR(r.maxPrice) : '—'}</td>
                    <td className="p-2.5 text-right font-mono">{r.avgPrice ? formatINR(r.avgPrice) : '—'}</td>
                    <td className="p-2.5 text-center font-mono">{r.occPct}%</td>
                    <td className="p-2.5 text-center font-mono text-[10px]">{r.acCount} / {r.nonAcCount}</td>
                    <td className="p-2.5 text-right font-mono">{formatINR(r.revpar)}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-emerald-700">{formatINR(r.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* --- 5. DAILY & FULL-MONTH REVENUE (WITH OTA + COLLECT SPLIT) --- */}
        {activeReport === 'monthly_daily' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-extrabold text-slate-900">Daily &amp; Full-Month Owner Revenue</h3>
                <input type="month" value={selectedMonth} onChange={(e) => e.target.value && setSelectedMonth(e.target.value)} className="px-2.5 py-1 border border-slate-300 rounded-lg font-mono font-bold" />
              </div>
              <button type="button" onClick={() => exportToCsv(`ps-elite-daily-revenue-${selectedMonth}.csv`, ['Date', 'Bookings', 'Revenue', 'GST', 'Hotel Collect', 'OTA Collect', 'Collected', 'Due', 'Expenses', 'Net'], monthlyDailyData.dailyRows.map((d) => [d.date, d.count, d.rev, d.gst, d.hotelCollect, d.otaCollect, d.paid, d.due, d.exp, d.net]))} className="px-3 py-1.5 rounded-lg border border-slate-300 font-bold inline-flex items-center gap-1"><Download className="w-3.5 h-3.5" /> CSV</button>
            </div>

            {/* Full-Month Summary KPIs */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="p-3 rounded-xl bg-[#141926] text-white"><span className="text-[9px] uppercase text-[#D4AF37]">Month Revenue</span><p className="font-mono font-extrabold text-lg">{formatINR(monthlyDailyData.totals.rev)}</p></div>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200"><span className="text-[9px] uppercase text-emerald-700">Hotel Collect</span><p className="font-mono font-extrabold text-lg text-emerald-800">{formatINR(monthlyDailyData.totals.hotelCollect)}</p></div>
              <div className="p-3 rounded-xl bg-purple-50 border border-purple-200"><span className="text-[9px] uppercase text-purple-700">OTA Collect</span><p className="font-mono font-extrabold text-lg text-purple-800">{formatINR(monthlyDailyData.totals.otaCollect)}</p></div>
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200"><span className="text-[9px] uppercase text-rose-700">Expenses</span><p className="font-mono font-extrabold text-lg text-rose-700">{formatINR(monthlyDailyData.totals.exp)}</p></div>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200"><span className="text-[9px] uppercase text-amber-800">Net Owner Take</span><p className="font-mono font-extrabold text-lg text-amber-900">{formatINR(monthlyDailyData.totals.net)}</p></div>
            </div>

            {/* Neat OTA-Wise Split */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-3 py-2 bg-slate-100 font-extrabold text-[11px] uppercase text-slate-700">OTA / Channel Breakdown ({selectedMonth})</div>
              <table className="w-full text-left border-collapse">
                <thead><tr className="bg-slate-50 text-[10px] uppercase text-slate-600"><th className="p-2.5">Source / OTA</th><th className="p-2.5 text-center">Bookings</th><th className="p-2.5 text-right">Hotel Collect</th><th className="p-2.5 text-right">OTA Collect</th><th className="p-2.5 text-right">Gross</th><th className="p-2.5 text-right">Est. Comm</th><th className="p-2.5 text-right">Net Owner</th></tr></thead>
                <tbody className="divide-y divide-slate-200">
                  {monthlyDailyData.otaBreakdown.length === 0 ? <tr><td colSpan={7} className="p-4 text-center text-slate-400">No bookings in {selectedMonth}.</td></tr> : monthlyDailyData.otaBreakdown.map((o) => (
                    <tr key={o.source}>
                      <td className="p-2.5 font-bold">{o.source}</td>
                      <td className="p-2.5 text-center font-mono">{o.count}</td>
                      <td className="p-2.5 text-right font-mono text-emerald-700">{formatINR(o.hotel)}</td>
                      <td className="p-2.5 text-right font-mono text-purple-700">{formatINR(o.ota)}</td>
                      <td className="p-2.5 text-right font-mono font-bold">{formatINR(o.total)}</td>
                      <td className="p-2.5 text-right font-mono text-rose-600">-{formatINR(o.estComm)}</td>
                      <td className="p-2.5 text-right font-mono font-extrabold text-slate-900">{formatINR(o.netOwner)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Day-by-Day Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden max-h-96 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-100"><tr className="text-[10px] uppercase text-slate-600"><th className="p-2.5">Date</th><th className="p-2.5 text-center">Res.</th><th className="p-2.5 text-right">Hotel Collect</th><th className="p-2.5 text-right">OTA Collect</th><th className="p-2.5 text-right">Total Rev</th><th className="p-2.5 text-right">Expenses</th><th className="p-2.5 text-right">Net</th></tr></thead>
                <tbody className="divide-y divide-slate-200">
                  {monthlyDailyData.dailyRows.map((d) => (
                    <tr key={d.date} className={d.count === 0 && d.exp === 0 ? 'opacity-45' : 'font-semibold'}>
                      <td className="p-2 font-mono">{formatShortDate(d.date)}</td>
                      <td className="p-2 text-center font-mono">{d.count}</td>
                      <td className="p-2 text-right font-mono text-emerald-700">{formatINR(d.hotelCollect)}</td>
                      <td className="p-2 text-right font-mono text-purple-700">{formatINR(d.otaCollect)}</td>
                      <td className="p-2 text-right font-mono font-bold">{formatINR(d.rev)}</td>
                      <td className="p-2 text-right font-mono text-rose-600">{d.exp ? formatINR(d.exp) : '—'}</td>
                      <td className="p-2 text-right font-mono font-bold">{formatINR(d.net)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* --- 6. PAYMENT BY MODE --- */}
        {activeReport === 'payment_mode' && (
          <table className="w-full text-left border-collapse">
            <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-3">Payment Mode</th><th className="p-3 text-center">Transactions</th><th className="p-3 text-right">Collected</th><th className="p-3 text-right">Refunded</th><th className="p-3 text-right">Net</th></tr></thead>
            <tbody className="divide-y divide-slate-200">
              {paymentByMode.map((p) => (
                <tr key={p.mode}><td className="p-3 font-bold">{p.mode}</td><td className="p-3 text-center font-mono">{p.count}</td><td className="p-3 text-right font-mono text-emerald-700">{formatINR(p.paid)}</td><td className="p-3 text-right font-mono text-rose-600">{formatINR(p.refunded)}</td><td className="p-3 text-right font-mono font-bold">{formatINR(p.net)}</td></tr>
              ))}
            </tbody>
          </table>
        )}

        {/* --- 7. ARRIVALS / IN-HOUSE / CANCELLED --- */}
        {['arrivals', 'in_house', 'cancelled'].includes(activeReport) && (() => {
          const filtered = store.reservations.filter((r) =>
            activeReport === 'arrivals' ? r.status === 'Arrival' || r.status === 'Pending'
              : activeReport === 'in_house' ? r.status === 'In House'
                : r.status === 'Cancelled' || r.status === 'No Show'
          );
          return (
            <table className="w-full text-left border-collapse">
              <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-2.5">Folio</th><th className="p-2.5">Guest / Phone</th><th className="p-2.5">Room / AC</th><th className="p-2.5">Source / Status</th><th className="p-2.5">Dates</th><th className="p-2.5 text-right">Due</th></tr></thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.length === 0 ? <tr><td colSpan={6} className="p-8 text-center text-slate-400">No records in this category.</td></tr> : filtered.map((r) => {
                  const rm = store.rooms.find((x) => x.id === r.roomId);
                  return (
                    <tr key={r.id}>
                      <td className="p-2.5 font-mono font-bold text-[#B8860B]">{r.folioNo}</td>
                      <td className="p-2.5"><strong>{r.guest.name}</strong><span className="block text-[10px] text-slate-500">{r.guest.phone || '—'}</span></td>
                      <td className="p-2.5">{rm?.number || 'TBA'} · {r.acPreference || 'AC'}</td>
                      <td className="p-2.5">{r.source} · <strong>{r.status}</strong></td>
                      <td className="p-2.5 font-mono text-[11px]">{formatShortDate(r.checkIn)} → {formatShortDate(r.checkOut)}</td>
                      <td className="p-2.5 text-right font-mono font-bold">{formatINR(computeFolioSummary(r).balanceDue)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          );
        })()}

        {/* --- 8. HOUSEKEEPING --- */}
        {activeReport === 'hk' && (
          <table className="w-full text-left border-collapse">
            <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-3">Room</th><th className="p-3">Type</th><th className="p-3">Floor</th><th className="p-3">HK Status</th><th className="p-3">Occupancy</th></tr></thead>
            <tbody className="divide-y divide-slate-200">
              {store.rooms.filter((r) => !r.isPseudo).map((r) => (
                <tr key={r.id}><td className="p-3 font-extrabold">{r.number}</td><td className="p-3">{getCategoryMeta(r.categoryId).name}</td><td className="p-3">{r.floor}</td><td className="p-3 font-bold">{r.hkStatus}</td><td className="p-3">{r.occStatus}</td></tr>
              ))}
            </tbody>
          </table>
        )}

        {/* --- 9. NIGHT AUDIT / DAY CLOSE --- */}
        {activeReport === 'night_audit' && (
          <table className="w-full text-left border-collapse">
            <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-3">Date</th><th className="p-3">Occupied</th><th className="p-3">Cash</th><th className="p-3">UPI</th><th className="p-3">Revenue</th><th className="p-3">Notes</th></tr></thead>
            <tbody className="divide-y divide-slate-200">
              {store.nightAudits.length === 0 ? <tr><td colSpan={6} className="p-8 text-center text-slate-400">No Day Close snapshots yet.</td></tr> : store.nightAudits.map((a) => (
                <tr key={a.id}><td className="p-3 font-mono font-bold">{a.businessDate}</td><td className="p-3">{a.occupiedRooms}</td><td className="p-3 font-mono">{formatINR(a.cashCollected)}</td><td className="p-3 font-mono">{formatINR(a.upiCollected)}</td><td className="p-3 font-mono font-bold">{formatINR(a.revenuePosted)}</td><td className="p-3 text-slate-600">{a.notes || '—'}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
