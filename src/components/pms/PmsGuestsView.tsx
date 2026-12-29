'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  Download,
  Users,
  Building2,
  Plus,
  Trash2,
  Repeat,
  Star,
  IndianRupee,
  ShieldCheck,
  MessageCircle,
  Phone,
  X,
  FileText,
  StickyNote,
} from 'lucide-react';
import { BOOKING_SOURCES, type PmsReservation, type PmsStoreData } from '@/lib/pms/types';
import {
  addDaysISO,
  buildWhatsAppLink,
  computeFolioSummary,
  datePart,
  exportToCsv,
  formatDateTimeDisplay,
  formatINR,
  formatShortDate,
  getCategoryMeta,
  getReservationAllNotes,
  todayISO,
} from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  canDelete?: boolean;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<boolean>;
  onOpenFolio?: (res: PmsReservation) => void;
}

type PeriodPreset = 'all' | 'this_month' | 'last_30' | 'last_90' | 'this_year' | 'custom';

function guestGroupKey(r: PmsReservation): string {
  const digits = (r.guest.phone || '').replace(/\D/g, '');
  if (digits.length >= 10) return `ph:${digits.slice(-10)}`;
  if (digits.length >= 7) return `ph:${digits}`;
  if (r.guest.email?.trim()) return `em:${r.guest.email.trim().toLowerCase()}`;
  return `nm:${(r.guest.name || '').trim().toLowerCase()}`;
}

export const PmsGuestsView: React.FC<Props> = ({ store, canDelete = false, onAction, onOpenFolio }) => {
  const today = todayISO();
  const [tab, setTab] = useState<'analytics' | 'tpa'>('analytics');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<PeriodPreset>('all');
  const [fromDate, setFromDate] = useState(`${today.slice(0, 7)}-01`);
  const [toDate, setToDate] = useState(today);
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [repeatOnly, setRepeatOnly] = useState(false);
  const [vipOnly, setVipOnly] = useState(false);
  const [selectedGuestKey, setSelectedGuestKey] = useState<string | null>(null);
  const [includeCancelled, setIncludeCancelled] = useState(true);

  // TPA Form
  const [tName, setTName] = useState('');
  const [tCode, setTCode] = useState('TPA / Agent');
  const [tPhone, setTPhone] = useState('');
  const [tComm, setTComm] = useState(15);

  const dateWindow = useMemo(() => {
    if (period === 'this_month') return { start: `${today.slice(0, 7)}-01`, end: today };
    if (period === 'last_30') return { start: addDaysISO(today, -29), end: today };
    if (period === 'last_90') return { start: addDaysISO(today, -89), end: today };
    if (period === 'this_year') return { start: `${today.slice(0, 4)}-01-01`, end: today };
    if (period === 'custom') return { start: fromDate || '2000-01-01', end: toDate || '2099-12-31' };
    return { start: '2000-01-01', end: '2099-12-31' };
  }, [period, fromDate, toDate, today]);

  const analytics = useMemo(() => {
    const map = new Map<
      string,
      { key: string; name: string; phone: string; email: string; city: string; stays: number; totalSpent: number; lastStay: string; isVip: boolean; idInfo: string }
    >();
    const bySource: Record<string, number> = {};
    const bySegment: Record<string, number> = {};
    const byCity: Record<string, number> = {};
    let withIdCount = 0;
    let activeResCount = 0;

    for (const r of store.reservations) {
      if (r.status === 'Cancelled') continue;
      const ci = datePart(r.checkIn);
      if (ci < dateWindow.start || ci > dateWindow.end) continue;
      if (sourceFilter !== 'ALL' && r.source !== sourceFilter) continue;
      const key = guestGroupKey(r);
      if (key === 'nm:') continue;
      activeResCount++;
      const sum = computeFolioSummary(r).grandTotal;
      bySource[r.source] = (bySource[r.source] || 0) + 1;
      bySegment[r.marketSegment] = (bySegment[r.marketSegment] || 0) + 1;
      const city = (r.guest.city || 'Not specified').trim();
      byCity[city] = (byCity[city] || 0) + 1;
      if (r.guest.idType) withIdCount++;

      const existing = map.get(key);
      if (existing) {
        existing.stays += 1;
        existing.totalSpent += sum;
        if (r.checkIn > existing.lastStay) existing.lastStay = r.checkIn;
        if (r.guest.isVip) existing.isVip = true;
        if (!existing.idInfo && r.guest.idType) existing.idInfo = r.guest.idType;
        if (!existing.city && r.guest.city) existing.city = r.guest.city;
      } else {
        map.set(key, {
          key,
          name: r.guest.name,
          phone: r.guest.phone,
          email: r.guest.email || '',
          city: r.guest.city || '',
          stays: 1,
          totalSpent: sum,
          lastStay: r.checkIn,
          isVip: Boolean(r.guest.isVip),
          idInfo: r.guest.idType || '',
        });
      }
    }

    const guests = Array.from(map.values()).sort((a, b) => b.totalSpent - a.totalSpent);
    const repeatGuests = guests.filter((g) => g.stays > 1).length;
    const vipCount = guests.filter((g) => g.isVip).length;
    const totalSpentAll = guests.reduce((a, g) => a + g.totalSpent, 0);
    const avgSpend = guests.length > 0 ? Math.round(totalSpentAll / guests.length) : 0;
    const repeatRate = guests.length > 0 ? Math.round((repeatGuests / guests.length) * 100) : 0;
    const kycPct = activeResCount > 0 ? Math.round((withIdCount / activeResCount) * 100) : 0;

    return {
      guests,
      repeatGuests,
      repeatRate,
      vipCount,
      avgSpend,
      kycPct,
      sources: Object.entries(bySource).sort((a, b) => b[1] - a[1]),
      segments: Object.entries(bySegment).sort((a, b) => b[1] - a[1]),
      cities: Object.entries(byCity).sort((a, b) => b[1] - a[1]).slice(0, 6),
    };
  }, [store.reservations, dateWindow, sourceFilter]);

  const filteredGuests = analytics.guests.filter((g) => {
    if (repeatOnly && g.stays < 2) return false;
    if (vipOnly && !g.isVip) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return g.name.toLowerCase().includes(q) || g.phone.toLowerCase().includes(q) || g.city.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-1.5">
            <button type="button" onClick={() => setTab('analytics')} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${tab === 'analytics' ? 'bg-[#141926] text-[#D4AF37]' : 'bg-slate-100 text-slate-600'}`}>
              <Users className="w-3.5 h-3.5" /> Guest Analytics &amp; CRM ({filteredGuests.length})
            </button>
            <button type="button" onClick={() => setTab('tpa')} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${tab === 'tpa' ? 'bg-[#141926] text-[#D4AF37]' : 'bg-slate-100 text-slate-600'}`}>
              <Building2 className="w-3.5 h-3.5" /> OTA / Travel Partners ({store.tpas.length})
            </button>
          </div>

          {tab === 'analytics' && (
            <button
              type="button"
              onClick={() =>
                exportToCsv(
                  `ps-elite-guests-${today}.csv`,
                  ['Guest', 'Phone', 'Email', 'City', 'Stays', 'Total Spent', 'Last Stay', 'VIP', 'ID'],
                  filteredGuests.map((g) => [g.name, g.phone, g.email, g.city, g.stays, g.totalSpent, formatShortDate(g.lastStay), g.isVip ? 'Yes' : 'No', g.idInfo])
                )
              }
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          )}
        </div>

        {tab === 'analytics' && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
            <div className="inline-flex flex-wrap rounded-lg bg-slate-100 p-0.5 font-bold">
              {([
                { id: 'all', label: 'All Time' },
                { id: 'this_month', label: 'This Month' },
                { id: 'last_30', label: 'Last 30d' },
                { id: 'last_90', label: 'Last 3 Mo' },
                { id: 'this_year', label: 'This Year' },
                { id: 'custom', label: 'Custom Range' },
              ] as const).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriod(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] ${period === opt.id ? 'bg-[#141926] text-[#D4AF37]' : 'text-slate-600'}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {period === 'custom' && (
              <div className="flex items-center gap-1.5">
                <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="px-2 py-1 rounded-lg border border-slate-300 font-mono text-[11px]" />
                <span>→</span>
                <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="px-2 py-1 rounded-lg border border-slate-300 font-mono text-[11px]" />
              </div>
            )}

            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, mobile, city..." className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs" />
            </div>

            <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white font-bold text-[11px]">
              <option value="ALL">All Sources</option>
              {BOOKING_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>

            <label className="inline-flex items-center gap-1 font-bold text-slate-700 cursor-pointer px-2">
              <input type="checkbox" checked={repeatOnly} onChange={(e) => setRepeatOnly(e.target.checked)} className="accent-[#141926]" /> Repeat Only
            </label>
            <label className="inline-flex items-center gap-1 font-bold text-amber-700 cursor-pointer px-1">
              <input type="checkbox" checked={vipOnly} onChange={(e) => setVipOnly(e.target.checked)} className="accent-[#B8860B]" /> VIP Only
            </label>
          </div>
        )}
      </div>

      {tab === 'analytics' ? (
        <div className="space-y-4">
          {/* Analytics KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <span className="text-[10px] font-bold uppercase text-slate-500 inline-flex items-center gap-1"><Users className="w-3.5 h-3.5 text-blue-600" /> Unique Guests</span>
              <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{analytics.guests.length}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <span className="text-[10px] font-bold uppercase text-slate-500 inline-flex items-center gap-1"><Repeat className="w-3.5 h-3.5 text-emerald-600" /> Repeat Guests</span>
              <p className="text-2xl font-extrabold font-mono text-emerald-700 mt-1">{analytics.repeatGuests} <span className="text-xs text-slate-400">({analytics.repeatRate}%)</span></p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <span className="text-[10px] font-bold uppercase text-slate-500 inline-flex items-center gap-1"><Star className="w-3.5 h-3.5 text-amber-500" /> VIP Guests</span>
              <p className="text-2xl font-extrabold font-mono text-amber-700 mt-1">{analytics.vipCount}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <span className="text-[10px] font-bold uppercase text-slate-500 inline-flex items-center gap-1"><IndianRupee className="w-3.5 h-3.5 text-[#B8860B]" /> Avg Spend / Guest</span>
              <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{formatINR(analytics.avgSpend)}</p>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <span className="text-[10px] font-bold uppercase text-slate-500 inline-flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5 text-blue-600" /> ID / KYC On File</span>
              <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{analytics.kycPct}%</p>
            </div>
          </div>

          {/* Visual Breakdowns */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {[
              { title: 'Top Booking Sources', data: analytics.sources, color: 'bg-[#B8860B]' },
              { title: 'Guest Segments', data: analytics.segments, color: 'bg-blue-600' },
              { title: 'Top Guest Cities', data: analytics.cities, color: 'bg-emerald-600' },
            ].map((panel) => {
              const maxVal = Math.max(1, ...panel.data.map((x) => x[1]));
              return (
                <div key={panel.title} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
                  <h3 className="font-extrabold uppercase tracking-wider text-slate-700 text-[11px]">{panel.title}</h3>
                  {panel.data.length === 0 ? (
                    <p className="text-slate-400 py-4 text-center">No bookings yet.</p>
                  ) : (
                    panel.data.map(([label, count]) => (
                      <div key={label} className="space-y-1">
                        <div className="flex justify-between font-bold">
                          <span className="text-slate-700 truncate">{label}</span>
                          <span className="font-mono text-slate-900">{count}</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div className={`h-full ${panel.color}`} style={{ width: `${Math.round((count / maxVal) * 100)}%` }} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>

          {/* Guest CRM Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-[10px] uppercase text-slate-600">
                  <th className="p-3">Guest Name</th>
                  <th className="p-3">Phone</th>
                  <th className="p-3">City</th>
                  <th className="p-3">ID Proof</th>
                  <th className="p-3 text-center">Stays</th>
                  <th className="p-3">Last Stay</th>
                  <th className="p-3 text-right">Lifetime Spend</th>
                  <th className="p-3 text-right">WhatsApp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredGuests.length === 0 ? (
                  <tr><td colSpan={8} className="p-8 text-center text-slate-400">Guest profiles auto-populate as bookings are created or synced.</td></tr>
                ) : (
                  filteredGuests.map((g) => (
                    <tr
                      key={g.key}
                      onClick={() => setSelectedGuestKey(g.key)}
                      className="hover:bg-amber-50/60 cursor-pointer transition-colors"
                      title="Click to view full stay history & folios"
                    >
                      <td className="p-3 font-bold text-slate-900">
                        <span className="underline decoration-dotted decoration-slate-400 hover:text-[#B8860B]">{g.name}</span>{' '}
                        {g.isVip && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-[#B8860B] text-[9px] font-extrabold uppercase">VIP</span>}
                        {g.stays > 1 && <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-extrabold uppercase ml-1">Repeat</span>}
                      </td>
                      <td className="p-3 font-mono">{g.phone || '—'}</td>
                      <td className="p-3 text-slate-600">{g.city || '—'}</td>
                      <td className="p-3">{g.idInfo || '—'}</td>
                      <td className="p-3 text-center">
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-bold text-[11px]">
                          {g.stays}
                        </span>
                      </td>
                      <td className="p-3 font-mono">{formatShortDate(g.lastStay)}</td>
                      <td className="p-3 text-right font-mono font-bold text-emerald-700">{formatINR(g.totalSpent)}</td>
                      <td className="p-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <a
                          href={buildWhatsAppLink(g.phone, `Namaste ${g.name}! Warm greetings from PS Elite Homestay Tirupati.`)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 inline-flex"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end text-xs">
            <input value={tName} onChange={(e) => setTName(e.target.value)} placeholder="Partner / OTA Name" className="px-3 py-2 border border-slate-300 rounded-lg" />
            <input value={tCode} onChange={(e) => setTCode(e.target.value)} placeholder="Source Code" className="px-3 py-2 border border-slate-300 rounded-lg" />
            <input value={tPhone} onChange={(e) => setTPhone(e.target.value)} placeholder="Phone" className="px-3 py-2 border border-slate-300 rounded-lg" />
            <input type="number" min={0} max={100} value={tComm} onChange={(e) => setTComm(Number(e.target.value))} placeholder="Commission %" className="px-3 py-2 border border-slate-300 rounded-lg font-mono" />
            <button type="button" onClick={async () => {
              if (!tName.trim()) return;
              const ok = await onAction('save_tpa', { name: tName, sourceCode: tCode, contactName: 'Desk', phone: tPhone, commissionPct: tComm });
              if (ok) { setTName(''); setTPhone(''); }
            }} className="py-2 px-4 rounded-lg bg-[#141926] text-[#D4AF37] font-extrabold inline-flex items-center justify-center gap-1"><Plus className="w-3.5 h-3.5" /> Add</button>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead><tr className="bg-slate-100 text-[10px] uppercase text-slate-600"><th className="p-3">Partner / OTA</th><th className="p-3">Source Code</th><th className="p-3">Phone</th><th className="p-3 text-right">Commission %</th><th className="p-3 text-right">Bookings</th><th className="p-3 text-right">Del</th></tr></thead>
              <tbody className="divide-y divide-slate-200">
                {store.tpas.map((t) => (
                  <tr key={t.id}>
                    <td className="p-3 font-bold text-slate-900">{t.name}</td>
                    <td className="p-3 font-mono">{t.sourceCode}</td>
                    <td className="p-3 text-slate-600">{t.phone}</td>
                    <td className="p-3 text-right font-mono font-bold">{t.commissionPct}%</td>
                    <td className="p-3 text-right font-bold">{store.reservations.filter((r) => r.source === t.sourceCode || r.tpaId === t.id).length}</td>
                    <td className="p-3 text-right">{canDelete && <button type="button" onClick={() => onAction('delete_tpa', { id: t.id })} className="text-rose-500"><Trash2 className="w-3.5 h-3.5 inline" /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Guest Stay History Drill-Down Modal */}
      {selectedGuestKey && (() => {
        const allMatches = store.reservations
          .filter((r) => guestGroupKey(r) === selectedGuestKey)
          .sort((a, b) => b.checkIn.localeCompare(a.checkIn));
        const shown = includeCancelled ? allMatches : allMatches.filter((r) => r.status !== 'Cancelled' && r.status !== 'No Show');
        const profile = analytics.guests.find((g) => g.key === selectedGuestKey);
        const lead = allMatches[0];
        if (!lead) return null;

        const validStays = allMatches.filter((r) => r.status !== 'Cancelled' && r.status !== 'No Show');
        const totalNights = validStays.reduce((a, r) => a + Math.max(1, r.nights), 0);
        const lifetimeSpend = validStays.reduce((a, r) => a + computeFolioSummary(r).grandTotal, 0);
        const totalPaid = validStays.reduce((a, r) => a + computeFolioSummary(r).netPaid, 0);
        const totalDue = validStays.reduce((a, r) => a + Math.max(0, computeFolioSummary(r).balanceDue), 0);

        return (
          <div className="fixed inset-0 z-[220] bg-slate-900/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto" onClick={() => setSelectedGuestKey(null)}>
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
              {/* Modal Header */}
              <div className="px-6 py-4 bg-[#141926] text-white flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-extrabold">{profile?.name || lead.guest.name}</h2>
                    {profile?.isVip && <span className="px-2 py-0.5 rounded-full bg-[#D4AF37] text-black text-[9px] font-extrabold uppercase">VIP</span>}
                    {validStays.length > 1 && <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[9px] font-extrabold uppercase">Repeat Guest</span>}
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {lead.guest.phone || 'No phone'}
                    {lead.guest.email ? ` · ${lead.guest.email}` : ''}
                    {profile?.city ? ` · ${profile.city}` : ''}
                    {profile?.idInfo ? ` · ID: ${profile.idInfo}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {lead.guest.phone && (
                    <>
                      <a href={`tel:${lead.guest.phone}`} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" /> Call
                      </a>
                      <a href={buildWhatsAppLink(lead.guest.phone, `Namaste ${lead.guest.name}! Warm greetings from PS Elite Homestay Tirupati.`)} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold inline-flex items-center gap-1">
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                      </a>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      exportToCsv(
                        `ps-elite-guest-${(lead.guest.name || 'guest').replace(/\s+/g, '-').toLowerCase()}.csv`,
                        ['Folio', 'Check-In', 'Check-Out', 'Nights', 'Room', 'AC/Non-AC', 'Source', 'Status', 'Rate/Nt', 'Total', 'Paid', 'Payment Dates', 'Due', 'Notes'],
                        shown.map((r) => {
                          const rm = r.roomId ? store.rooms.find((x) => x.id === r.roomId) : undefined;
                          const s = computeFolioSummary(r);
                          const payDates = r.payments.map((p) => `${p.mode} ₹${p.amount} (${formatShortDate(p.date)})`).join('; ');
                          return [r.folioNo, r.checkIn, r.checkOut, r.nights, rm?.number || 'TBA', r.acPreference || 'AC', r.source, r.status, r.ratePerNight, s.grandTotal, s.netPaid, payDates, s.balanceDue, getReservationAllNotes(r).join(' | ')];
                        })
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-black text-xs font-extrabold inline-flex items-center gap-1"
                  >
                    <Download className="w-3.5 h-3.5" /> CSV
                  </button>
                  <button type="button" onClick={() => setSelectedGuestKey(null)} className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-6 py-3 bg-slate-50 border-b border-slate-200 text-xs">
                <div><span className="text-[10px] font-bold uppercase text-slate-500 block">Total Stays</span><span className="text-lg font-extrabold font-mono text-slate-900">{validStays.length}</span></div>
                <div><span className="text-[10px] font-bold uppercase text-slate-500 block">Total Nights</span><span className="text-lg font-extrabold font-mono text-slate-900">{totalNights}</span></div>
                <div><span className="text-[10px] font-bold uppercase text-slate-500 block">Lifetime Spend</span><span className="text-lg font-extrabold font-mono text-emerald-700">{formatINR(lifetimeSpend)}</span></div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Paid / Due</span>
                  <span className="text-sm font-extrabold font-mono text-emerald-700">{formatINR(totalPaid)}</span>{' '}
                  <span className={`text-xs font-mono font-bold ${totalDue > 0 ? 'text-rose-600' : 'text-slate-400'}`}>/ {formatINR(totalDue)} due</span>
                </div>
              </div>

              {/* Filter Row */}
              <div className="px-6 py-2.5 border-b border-slate-100 flex items-center justify-between text-xs">
                <span className="font-bold text-slate-600">Showing {shown.length} reservation record(s) (newest first)</span>
                <label className="inline-flex items-center gap-1.5 font-bold text-slate-600 cursor-pointer">
                  <input type="checkbox" checked={includeCancelled} onChange={(e) => setIncludeCancelled(e.target.checked)} className="accent-[#141926]" />
                  Include Cancelled / No Show
                </label>
              </div>

              {/* Stay-by-Stay Table */}
              <div className="overflow-auto flex-1">
                <table className="w-full text-left border-collapse text-xs min-w-[820px]">
                  <thead className="sticky top-0 bg-slate-100 text-[10px] uppercase text-slate-600">
                    <tr>
                      <th className="p-3">Folio #</th>
                      <th className="p-3">Stay Dates &amp; Nights</th>
                      <th className="p-3">Room &amp; Mode</th>
                      <th className="p-3">Source / Status</th>
                      <th className="p-3 text-right">Total / Paid</th>
                      <th className="p-3">Payment Dates</th>
                      <th className="p-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {shown.map((r) => {
                      const rm = r.roomId ? store.rooms.find((x) => x.id === r.roomId) : undefined;
                      const sum = computeFolioSummary(r);
                      const notes = getReservationAllNotes(r);
                      return (
                        <tr key={r.id} className="hover:bg-amber-50/40 align-top">
                          <td className="p-3 font-mono font-bold text-[#B8860B]">{r.folioNo}</td>
                          <td className="p-3">
                            <div className="font-semibold text-slate-900">{formatDateTimeDisplay(r.checkIn)}</div>
                            <div className="text-[11px] text-slate-500">→ {formatDateTimeDisplay(r.checkOut)} ({r.nights} nt)</div>
                            {notes.length > 0 && (
                              <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded max-w-[240px] truncate">
                                <StickyNote className="w-3 h-3 shrink-0" />
                                <span className="truncate">{notes[0]}</span>
                              </div>
                            )}
                          </td>
                          <td className="p-3">
                            <div className="font-bold text-slate-900">{rm ? `Rm ${rm.number}` : 'Unallocated'} · {getCategoryMeta(r.categoryId).shortName}</div>
                            <span className={`inline-block mt-0.5 text-[9px] font-extrabold px-1.5 py-0.5 rounded ${(r.acPreference || 'AC') === 'AC' ? 'bg-sky-100 text-sky-800' : 'bg-amber-100 text-amber-800'}`}>
                              {r.acPreference || 'AC'}
                            </span>
                          </td>
                          <td className="p-3">
                            <div className="font-semibold">{r.source}</div>
                            <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[10px]">{r.status}</span>
                          </td>
                          <td className="p-3 text-right font-mono">
                            <div className="font-bold text-slate-900">{formatINR(sum.grandTotal)}</div>
                            <div className="text-[10px] text-emerald-700 font-bold">Paid {formatINR(sum.netPaid)}</div>
                            {sum.balanceDue > 0 && <div className="text-[10px] text-rose-600 font-bold">Due {formatINR(sum.balanceDue)}</div>}
                          </td>
                          <td className="p-3 text-[11px] space-y-0.5">
                            {r.payments.length === 0 ? (
                              <span className="text-slate-400">No payments logged</span>
                            ) : (
                              r.payments.map((p) => (
                                <div key={p.id} className="font-mono text-slate-700">
                                  {p.type === 'refund' ? 'Ref' : p.mode}: <strong>{formatINR(p.amount)}</strong> · <span className="text-slate-500">{formatShortDate(p.date)}</span>
                                </div>
                              ))
                            )}
                          </td>
                          <td className="p-3 text-right">
                            {onOpenFolio && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedGuestKey(null);
                                  onOpenFolio(r);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-[#141926] text-[#D4AF37] font-bold text-[11px] inline-flex items-center gap-1"
                              >
                                <FileText className="w-3 h-3" /> Open Folio
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
