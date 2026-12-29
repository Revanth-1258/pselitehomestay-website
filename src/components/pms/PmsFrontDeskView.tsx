'use client';

import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Sparkles, CheckCircle2 } from 'lucide-react';
import {
  TASK_CATEGORIES,
  type FrontDeskTaskCategory,
  type HousekeepingStatus,
  type PmsStoreData,
  type TaskStatus,
} from '@/lib/pms/types';
import { formatDateTimeDisplay, getCategoryMeta } from '@/lib/pms/helpers';

interface Props {
  store: PmsStoreData;
  onAction: (action: string, payload: Record<string, unknown>) => Promise<boolean>;
}

export const PmsFrontDeskView: React.FC<Props> = ({ store, onAction }) => {
  const [activeTab, setActiveTab] = useState<'HK_BOARD' | 'OOO' | FrontDeskTaskCategory>('HK_BOARD');
  const [title, setTitle] = useState('');
  const [roomId, setRoomId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [priority, setPriority] = useState<'Low' | 'Normal' | 'High' | 'Urgent'>('Normal');
  const [details, setDetails] = useState('');
  const [dueTime, setDueTime] = useState('');

  const physicalRooms = useMemo(() => store.rooms.filter((r) => !r.isPseudo && r.active), [store.rooms]);

  const filteredTasks = useMemo(() => {
    if (activeTab === 'HK_BOARD' || activeTab === 'OOO') return [];
    return store.tasks.filter((t) => t.category === activeTab);
  }, [store.tasks, activeTab]);

  return (
    <div className="space-y-4">
      {/* Tabs (eHOTL Front Desk parity) */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('HK_BOARD')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 ${
            activeTab === 'HK_BOARD' ? 'bg-[#141926] text-[#D4AF37]' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" /> Housekeeping Board
        </button>
        {TASK_CATEGORIES.map((cat) => {
          const openCount = store.tasks.filter((t) => t.category === cat && t.status !== 'Completed' && t.status !== 'Cancelled').length;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveTab(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                activeTab === cat ? 'bg-[#141926] text-[#D4AF37]' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat}{openCount > 0 ? ` (${openCount})` : ''}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setActiveTab('OOO')}
          className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
            activeTab === 'OOO' ? 'bg-purple-700 text-white' : 'bg-purple-50 text-purple-700 hover:bg-purple-100'
          }`}
        >
          OOO / OOS ({store.blocks.length})
        </button>
      </div>

      {/* Housekeeping Board */}
      {activeTab === 'HK_BOARD' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {physicalRooms.map((room) => {
            const cat = getCategoryMeta(room.categoryId);
            const hkTone =
              room.hkStatus === 'Inspected'
                ? 'border-blue-300 bg-blue-50/40'
                : room.hkStatus === 'Clean'
                  ? 'border-emerald-300 bg-emerald-50/40'
                  : room.hkStatus === 'Dirty'
                    ? 'border-rose-300 bg-rose-50/50'
                    : 'border-amber-300 bg-amber-50/50';
            return (
              <div key={room.id} className={`rounded-2xl border p-4 bg-white shadow-sm ${hkTone}`}>
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-lg font-extrabold text-slate-900">{room.number}</h3>
                    <p className="text-[11px] font-semibold text-slate-500">{cat.name} · {room.floor}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    room.occStatus === 'Occupied' ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'
                  }`}>
                    {room.occStatus}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(['Inspected', 'Clean', 'Dirty', 'Pick Up'] as HousekeepingStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => onAction('update_room_hk', { roomId: room.id, hkStatus: st })}
                      className={`px-2 py-1 rounded-md text-[10px] font-bold border transition-all ${
                        room.hkStatus === st
                          ? 'bg-[#141926] text-[#D4AF37] border-[#141926]'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* OOO / OOS List */}
      {activeTab === 'OOO' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-[10px] uppercase text-slate-600">
                <th className="p-3">Room</th>
                <th className="p-3">Type</th>
                <th className="p-3">Dates</th>
                <th className="p-3">Blocks Inv?</th>
                <th className="p-3">Remarks</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {store.blocks.length === 0 ? (
                <tr><td colSpan={6} className="p-8 text-center text-slate-400">No rooms are currently blocked for maintenance (OOO/OOS).</td></tr>
              ) : (
                store.blocks.map((b) => {
                  const rm = store.rooms.find((r) => r.id === b.roomId);
                  return (
                    <tr key={b.id}>
                      <td className="p-3 font-extrabold">{rm?.number || b.roomId}</td>
                      <td className="p-3"><span className={`px-2 py-0.5 rounded font-bold text-[10px] text-white ${b.type === 'OOO' ? 'bg-purple-600' : 'bg-slate-500'}`}>{b.type}</span></td>
                      <td className="p-3 font-mono">{b.startDate} → {b.endDate}</td>
                      <td className="p-3">{b.blockInventory ? 'Yes' : 'No'}</td>
                      <td className="p-3 text-slate-600">{b.remarks}</td>
                      <td className="p-3 text-right">
                        <button type="button" onClick={() => onAction('delete_block', { id: b.id })} className="text-rose-600 hover:underline font-bold">Release</button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Task Queue Tabs */}
      {activeTab !== 'HK_BOARD' && activeTab !== 'OOO' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 text-xs">
            <h3 className="font-extrabold uppercase text-slate-700">+ New {activeTab} Request</h3>
            <div className="grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end">
              <div className="sm:col-span-2">
                <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Request / Task Title *</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`e.g. ${activeTab === 'Wake-Up Call' ? '4:30 AM Alipiri wake-up' : activeTab === 'Darshan / Cab Pickup' ? 'Drop at Alipiri Footpath' : 'Request details'}`} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Room</label>
                <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white">
                  <option value="">Any / N/A</option>
                  {physicalRooms.map((r) => <option key={r.id} value={r.id}>{r.number}</option>)}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Guest Name</label>
                <input value={guestName} onChange={(e) => setGuestName(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Priority / Time</label>
                <select value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)} className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-bold">
                  <option value="Low">Low</option>
                  <option value="Normal">Normal</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>
              <button
                type="button"
                onClick={async () => {
                  if (!title.trim()) return;
                  const ok = await onAction('create_task', {
                    category: activeTab,
                    title,
                    roomId,
                    guestName,
                    guestPhone,
                    priority,
                    details,
                    dueTime,
                  });
                  if (ok) {
                    setTitle('');
                    setDetails('');
                    setDueTime('');
                    setGuestName('');
                    setGuestPhone('');
                  }
                }}
                className="py-2 px-4 rounded-lg bg-[#141926] text-[#D4AF37] font-extrabold inline-flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} placeholder="Guest Phone (optional)" className="px-3 py-1.5 rounded-lg border border-slate-200" />
              <input value={dueTime} onChange={(e) => setDueTime(e.target.value)} placeholder="Scheduled Time (e.g. 05:00 AM)" className="px-3 py-1.5 rounded-lg border border-slate-200" />
              <input value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Additional notes / cab driver / room issue..." className="px-3 py-1.5 rounded-lg border border-slate-200" />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-[10px] uppercase text-slate-600">
                  <th className="p-3">Req #</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Room</th>
                  <th className="p-3">Request</th>
                  <th className="p-3">Guest</th>
                  <th className="p-3">Priority / Time</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredTasks.length === 0 ? (
                  <tr><td colSpan={7} className="p-8 text-center text-slate-400 inline-flex w-full items-center justify-center gap-1.5"><CheckCircle2 className="w-4 h-4" /> No {activeTab} requests yet.</td></tr>
                ) : (
                  filteredTasks.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-bold text-[#B8860B]">{t.requestNo}</td>
                      <td className="p-3">
                        <select
                          value={t.status}
                          onChange={(e) => onAction('update_task_status', { id: t.id, status: e.target.value as TaskStatus })}
                          className="px-2 py-1 rounded border border-slate-300 bg-white font-bold text-[11px]"
                        >
                          <option value="Open">Open</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Completed">Completed</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                      </td>
                      <td className="p-3 font-bold">{t.roomNumber || '—'}</td>
                      <td className="p-3">
                        <p className="font-bold text-slate-900">{t.title}</p>
                        {t.details && <p className="text-[11px] text-slate-500">{t.details}</p>}
                      </td>
                      <td className="p-3">{t.guestName || '—'}{t.guestPhone ? <span className="block text-[10px] text-slate-500">{t.guestPhone}</span> : null}</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          t.priority === 'Urgent' ? 'bg-rose-100 text-rose-700' : t.priority === 'High' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                        }`}>{t.priority}</span>
                        <span className="block text-[10px] text-slate-500 mt-0.5">{t.dueTime || formatDateTimeDisplay(t.createdAt)}</span>
                      </td>
                      <td className="p-3 text-right">
                        <button type="button" onClick={() => onAction('delete_task', { id: t.id })} className="text-rose-500 hover:text-rose-700">
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
