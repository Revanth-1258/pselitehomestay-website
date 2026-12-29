'use client';

import React, { useMemo, useState } from 'react';
import { Shirt, Plus, Trash2, Download, IndianRupee, Clock } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_MODES,
  type ExpenseCategory,
  type LaundryStatus,
  type PaymentMode,
  type PmsStoreData,
} from '@/lib/pms/types';
import { exportToCsv, formatINR, formatShortDate, todayISO } from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  canDelete?: boolean;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<boolean>;
}

const LAUNDRY_STATUSES: LaundryStatus[] = ['Pending', 'Sent to Laundry', 'Ready', 'Delivered'];

export const PmsExpensesView: React.FC<Props> = ({ store, canDelete = false, onAction }) => {
  const [filterCat, setFilterCat] = useState<'ALL' | ExpenseCategory>('ALL');
  const [dateFilter, setDateFilter] = useState('');

  // Quick Entry Form
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState<ExpenseCategory>('Laundry');
  const [title, setTitle] = useState('');
  const [vendor, setVendor] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unitLabel, setUnitLabel] = useState('pcs');
  const [amount, setAmount] = useState<number>(0);
  const [mode, setMode] = useState<PaymentMode>('Cash');
  const [paidStatus, setPaidStatus] = useState<'Paid' | 'Pending'>('Paid');
  const [notes, setNotes] = useState('');

  const filtered = useMemo(() => {
    return store.expenses.filter((e) => {
      if (filterCat !== 'ALL' && e.category !== filterCat) return false;
      if (dateFilter && e.date !== dateFilter) return false;
      return true;
    });
  }, [store.expenses, filterCat, dateFilter]);

  const summary = useMemo(() => {
    const today = todayISO();
    const todayTotal = store.expenses.filter((e) => e.date === today).reduce((a, b) => a + b.amount, 0);
    const laundryTotal = store.expenses.filter((e) => e.category === 'Laundry').reduce((a, b) => a + b.amount, 0);
    const laundryPending = store.expenses.filter((e) => e.category === 'Laundry' && e.laundryStatus && e.laundryStatus !== 'Delivered').length;
    const unpaidTotal = store.expenses.filter((e) => e.paidStatus === 'Pending').reduce((a, b) => a + b.amount, 0);
    const grandTotal = store.expenses.reduce((a, b) => a + b.amount, 0);

    const byCat = EXPENSE_CATEGORIES.map((c) => ({
      cat: c,
      total: store.expenses.filter((e) => e.category === c).reduce((a, b) => a + b.amount, 0),
      count: store.expenses.filter((e) => e.category === c).length,
    })).filter((x) => x.count > 0);

    return { todayTotal, laundryTotal, laundryPending, unpaidTotal, grandTotal, byCat };
  }, [store.expenses]);

  const applyPreset = (cat: ExpenseCategory, presetTitle: string, unit = '') => {
    setCategory(cat);
    setTitle(presetTitle);
    if (unit) setUnitLabel(unit);
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase text-slate-500">Today&apos;s Expenses</span>
          <p className="text-2xl font-extrabold font-mono text-slate-900 mt-1">{formatINR(summary.todayTotal)}</p>
        </div>
        <div className="bg-white rounded-2xl border border-purple-200 p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase text-purple-700 inline-flex items-center gap-1"><Shirt className="w-3.5 h-3.5" /> Total Laundry Spend</span>
          <p className="text-2xl font-extrabold font-mono text-purple-800 mt-1">{formatINR(summary.laundryTotal)}</p>
          <span className="text-[10px] text-purple-600 font-bold">{summary.laundryPending} batch(es) in progress</span>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase text-amber-700 inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> Pending / Unpaid Bills</span>
          <p className="text-2xl font-extrabold font-mono text-amber-800 mt-1">{formatINR(summary.unpaidTotal)}</p>
        </div>
        <div className="bg-[#141926] text-white rounded-2xl p-4 shadow-sm">
          <span className="text-[10px] font-bold uppercase text-[#D4AF37] inline-flex items-center gap-1"><IndianRupee className="w-3.5 h-3.5" /> Total Tracked</span>
          <p className="text-2xl font-extrabold font-mono text-white mt-1">{formatINR(summary.grandTotal)}</p>
        </div>
      </div>

      {/* Consolidated Entry Form */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold uppercase text-slate-900">+ Log Laundry / Property Expense</h2>
          <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
            <button type="button" onClick={() => applyPreset('Laundry', 'Bedsheets & Towels Wash', 'pcs')} className="px-2.5 py-1 rounded-lg bg-purple-50 border border-purple-200 text-purple-700 hover:bg-purple-100">Bedsheets Wash</button>
            <button type="button" onClick={() => applyPreset('Laundry', 'Guest Laundry Pickup', 'pcs')} className="px-2.5 py-1 rounded-lg bg-purple-50 border border-purple-200 text-purple-700 hover:bg-purple-100">Guest Laundry</button>
            <button type="button" onClick={() => applyPreset('Housekeeping Supplies', 'Cleaning Liquid / Phenyl')} className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200">HK Supplies</button>
            <button type="button" onClick={() => applyPreset('Amenities / Toiletries', 'Soaps / Water Bottles')} className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200">Toiletries</button>
            <button type="button" onClick={() => applyPreset('Maintenance / Repairs', 'AC / Plumbing Repair')} className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100">Maintenance</button>
            <button type="button" onClick={() => applyPreset('Electricity / Water / Gas', 'Electricity / Gas Cylinder')} className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100">Utility Bill</button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end">
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono" />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)} className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white font-bold">
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Item / Description *</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. 24 bedsheets + 18 towels to laundry" className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Amount (₹)</label>
            <input type="number" min={0} value={amount || ''} onChange={(e) => setAmount(Number(e.target.value))} placeholder="0" className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold" />
          </div>
          <button
            type="button"
            onClick={async () => {
              if (!title.trim()) { window.alert('Enter item description.'); return; }
              const ok = await onAction('add_expense', {
                date,
                category,
                title: title.trim(),
                vendor: vendor.trim(),
                roomNumber: roomNumber.trim(),
                quantity: quantity ? Number(quantity) : undefined,
                unitLabel: quantity ? unitLabel : undefined,
                amount,
                mode,
                paidStatus,
                laundryStatus: category === 'Laundry' ? 'Sent to Laundry' : undefined,
                notes: notes.trim(),
              });
              if (ok) {
                setTitle('');
                setAmount(0);
                setQuantity('');
                setNotes('');
                setRoomNumber('');
              }
            }}
            className="py-2 px-4 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-extrabold inline-flex items-center justify-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
          <input value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="Vendor / Staff name" className="px-2.5 py-1.5 border border-slate-200 rounded-lg" />
          <input value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} placeholder="Room # (opt)" className="px-2.5 py-1.5 border border-slate-200 rounded-lg" />
          <div className="flex gap-1">
            <input type="number" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="Qty" className="w-1/2 px-2 py-1.5 border border-slate-200 rounded-lg font-mono" />
            <input value={unitLabel} onChange={(e) => setUnitLabel(e.target.value)} placeholder="pcs" className="w-1/2 px-2 py-1.5 border border-slate-200 rounded-lg" />
          </div>
          <select value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)} className="px-2 py-1.5 border border-slate-200 rounded-lg bg-white font-bold">
            {PAYMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <select value={paidStatus} onChange={(e) => setPaidStatus(e.target.value as 'Paid' | 'Pending')} className="px-2 py-1.5 border border-slate-200 rounded-lg bg-white font-bold">
            <option value="Paid">Paid</option>
            <option value="Pending">Pending / Credit</option>
          </select>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes..." className="px-2.5 py-1.5 border border-slate-200 rounded-lg" />
        </div>
      </div>

      {/* Category Totals Pill Row */}
      {summary.byCat.length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          {summary.byCat.map((b) => (
            <button
              key={b.cat}
              type="button"
              onClick={() => setFilterCat(filterCat === b.cat ? 'ALL' : b.cat)}
              className={`px-3 py-1.5 rounded-xl border font-bold ${
                filterCat === b.cat ? 'bg-[#141926] text-[#D4AF37] border-[#141926]' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {b.cat}: <span className="font-mono">{formatINR(b.total)}</span> ({b.count})
            </button>
          ))}
        </div>
      )}

      {/* Consolidated Log Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select value={filterCat} onChange={(e) => setFilterCat(e.target.value as 'ALL' | ExpenseCategory)} className="px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-bold">
              <option value="ALL">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono" />
            {dateFilter && <button type="button" onClick={() => setDateFilter('')} className="text-slate-500 underline font-bold">Clear</button>}
          </div>
          <button
            type="button"
            onClick={() => exportToCsv(
              `ps-elite-expenses-${todayISO()}.csv`,
              ['Date', 'Category', 'Title', 'Vendor', 'Room', 'Qty', 'Amount', 'Mode', 'Paid Status', 'Laundry Status', 'Notes'],
              filtered.map((e) => [e.date, e.category, e.title, e.vendor || '', e.roomNumber || '', e.quantity ? `${e.quantity} ${e.unitLabel || ''}` : '', e.amount, e.mode, e.paidStatus, e.laundryStatus || '', e.notes || ''])
            )}
            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-bold inline-flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs min-w-[820px]">
            <thead>
              <tr className="bg-slate-100 text-[10px] uppercase text-slate-600">
                <th className="p-3">Date</th>
                <th className="p-3">Category</th>
                <th className="p-3">Item / Vendor</th>
                <th className="p-3">Room / Qty</th>
                <th className="p-3">Laundry Status</th>
                <th className="p-3">Payment</th>
                <th className="p-3 text-right">Amount</th>
                <th className="p-3 text-right">Del</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr><td colSpan={8} className="p-8 text-center text-slate-400">No laundry or expense entries logged yet. Use the quick buttons above to add one!</td></tr>
              ) : (
                filtered.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono">{formatShortDate(e.date)}</td>
                    <td className="p-3"><span className={`px-2 py-0.5 rounded font-bold text-[10px] ${e.category === 'Laundry' ? 'bg-purple-100 text-purple-800' : 'bg-slate-100 text-slate-700'}`}>{e.category}</span></td>
                    <td className="p-3">
                      <p className="font-bold text-slate-900">{e.title}</p>
                      {(e.vendor || e.notes) && <p className="text-[10px] text-slate-500">{[e.vendor, e.notes].filter(Boolean).join(' · ')}</p>}
                    </td>
                    <td className="p-3 font-mono text-[11px]">
                      {e.roomNumber ? `Rm ${e.roomNumber}` : 'Property'}
                      {e.quantity ? ` · ${e.quantity} ${e.unitLabel || ''}` : ''}
                    </td>
                    <td className="p-3">
                      {e.category === 'Laundry' ? (
                        <select
                          value={e.laundryStatus || 'Sent to Laundry'}
                          onChange={(ev) => onAction('update_expense', { id: e.id, laundryStatus: ev.target.value })}
                          className="px-2 py-1 rounded border border-purple-200 bg-purple-50 text-purple-800 font-bold text-[10px]"
                        >
                          {LAUNDRY_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                        </select>
                      ) : '—'}
                    </td>
                    <td className="p-3">
                      <button
                        type="button"
                        onClick={() => onAction('update_expense', { id: e.id, paidStatus: e.paidStatus === 'Paid' ? 'Pending' : 'Paid' })}
                        className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${e.paidStatus === 'Paid' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}
                      >
                        {e.paidStatus} · {e.mode}
                      </button>
                    </td>
                    <td className="p-3 text-right font-mono font-bold text-slate-900">{formatINR(e.amount)}</td>
                    <td className="p-3 text-right">
                      {canDelete && (
                        <button type="button" onClick={() => onAction('delete_expense', { id: e.id })} className="text-rose-500 hover:text-rose-700">
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
