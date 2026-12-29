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
} from 'lucide-react';
import type { PmsStoreData } from '@/lib/pms/types';
import { buildWhatsAppLink, computeFolioSummary, exportToCsv, formatINR, formatShortDate, todayISO } from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<boolean>;
}

export const PmsGuestsView: React.FC<Props> = ({ store, onAction }) => {
  const [tab, setTab] = useState<'analytics' | 'tpa'>('analytics');
  const [search, setSearch] = useState('');

  // TPA Form
  const [tName, setTName] = useState('');
  const [tCode, setTCode] = useState('TPA / Agent');
  const [tPhone, setTPhone] = useState('');
  const [tComm, setTComm] = useState(15);

  const analytics = useMemo(() => {
    const map = new Map<
      string,
      { key: string; name: string; phone: string; email: string; city: string; stays: number; totalSpent: number; lastStay: string; isVip: boolean; idInfo: string }
    >();
    const bySource: Record<string, number> = {};
    const bySegment: Record<string, number> = {};
    const byCity: Record<string, number> = {};
    let withIdCount = 0;

    for (const r of store.reservations) {
      if (r.status === 'Cancelled') continue;
      const key = (r.guest.phone || r.guest.email || r.guest.name).toLowerCase().trim();
      if (!key) continue;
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
    const activeResCount = store.reservations.filter((r) => r.status !== 'Cancelled').length;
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
  }, [store.reservations]);

  const filteredGuests = analytics.guests.filter((g) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return g.name.toLowerCase().includes(q) || g.phone.toLowerCase().includes(q) || g.city.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5">
          <button type="button" onClick={() => setTab('analytics')} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${tab === 'analytics' ? 'bg-[#141926] text-[#D4AF37]' : 'bg-slate-100 text-slate-600'}`}>
            <Users className="w-3.5 h-3.5" /> Guest Analytics &amp; CRM ({analytics.guests.length})
          </button>
          <button type="button" onClick={() => setTab('tpa')} className={`px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 ${tab === 'tpa' ? 'bg-[#141926] text-[#D4AF37]' : 'bg-slate-100 text-slate-600'}`}>
            <Building2 className="w-3.5 h-3.5" /> OTA / Travel Partners ({store.tpas.length})
          </button>
        </div>

        {tab === 'analytics' && (
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search guest, phone, city..." className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs" />
            </div>
            <button
              type="button"
              onClick={() =>
                exportToCsv(
                  `ps-elite-guests-${todayISO()}.csv`,
                  ['Guest', 'Phone', 'Email', 'City', 'Stays', 'Total Spent', 'Last Stay', 'VIP', 'ID'],
                  filteredGuests.map((g) => [g.name, g.phone, g.email, g.city, g.stays, g.totalSpent, formatShortDate(g.lastStay), g.isVip ? 'Yes' : 'No', g.idInfo])
                )
              }
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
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
                    <tr key={g.key} className="hover:bg-slate-50">
                      <td className="p-3 font-bold text-slate-900">
                        {g.name}{' '}
                        {g.isVip && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-[#B8860B] text-[9px] font-extrabold uppercase">VIP</span>}
                        {g.stays > 1 && <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-extrabold uppercase ml-1">Repeat</span>}
                      </td>
                      <td className="p-3 font-mono">{g.phone || '—'}</td>
                      <td className="p-3 text-slate-600">{g.city || '—'}</td>
                      <td className="p-3">{g.idInfo || '—'}</td>
                      <td className="p-3 text-center font-bold">{g.stays}</td>
                      <td className="p-3 font-mono">{formatShortDate(g.lastStay)}</td>
                      <td className="p-3 text-right font-mono font-bold text-emerald-700">{formatINR(g.totalSpent)}</td>
                      <td className="p-3 text-right">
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
                    <td className="p-3 text-right"><button type="button" onClick={() => onAction('delete_tpa', { id: t.id })} className="text-rose-500"><Trash2 className="w-3.5 h-3.5 inline" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
