'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  LayoutDashboard,
  Calendar,
  ListChecks,
  Grid3x3,
  ClipboardList,
  Shirt,
  Users,
  MoonStar,
  Wallet,
  BarChart3,
  Globe,
  Settings,
  LogOut,
  RefreshCw,
  ArrowLeft,
  Menu,
  X,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Search,
  Lock,
} from 'lucide-react';
import { PROPERTY_INFO, type PmsReservation, type PmsStoreData } from '@/lib/pms/types';
import { fetchPmsStore, sendPmsAction } from '@/lib/pms/client';
import { computeFolioSummary, formatDateTimeDisplay, formatINR, formatShortDate } from '@/lib/pms/helpers';
import { portalLogin, portalLogout, type PortalRole } from '@/services/cloudSync';
import { PmsDashboardView } from './PmsDashboardView';
import { PmsCalendarView } from './PmsCalendarView';
import { PmsReservationsView } from './PmsReservationsView';
import { PmsAvailabilityView } from './PmsAvailabilityView';
import { PmsFrontDeskView } from './PmsFrontDeskView';
import { PmsExpensesView } from './PmsExpensesView';
import { PmsGuestsView } from './PmsGuestsView';
import { PmsNightAuditView } from './PmsNightAuditView';
import { PmsCashFlowReportsView } from './PmsCashFlowReportsView';
import { PmsOtaView } from './PmsOtaView';
import { PmsSettingsView } from './PmsSettingsView';
import { PmsRevenueBreakdownView } from './PmsRevenueBreakdownView';
import { PmsBookingModal } from './PmsBookingModal';
import { PmsFolioModal } from './PmsFolioModal';

type ViewId =
  | 'dashboard'
  | 'calendar'
  | 'reservations'
  | 'frontdesk'
  | 'expenses'
  | 'guests'
  | 'availability'
  | 'cashflow'
  | 'revenue'
  | 'reports'
  | 'nightaudit'
  | 'ota'
  | 'settings';

const NAV_ITEMS: { id: ViewId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: "Today's Overview", icon: LayoutDashboard },
  { id: 'calendar', label: 'Calendar (Hourly)', icon: Calendar },
  { id: 'reservations', label: 'Bookings List', icon: ListChecks },
  { id: 'frontdesk', label: 'Housekeeping & Tasks', icon: ClipboardList },
  { id: 'expenses', label: 'Laundry & Expenses', icon: Shirt },
  { id: 'guests', label: 'Guest Analytics', icon: Users },
  { id: 'availability', label: 'Rates & Stop Sell', icon: Grid3x3 },
  { id: 'cashflow', label: 'Cash Drawer', icon: Wallet },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'nightaudit', label: 'Day Close', icon: MoonStar },
  { id: 'ota', label: 'OTA / Channels', icon: Globe },
  { id: 'settings', label: 'Settings', icon: Settings },
];

interface Props {
  role: PortalRole;
  onLoggedOut: () => void;
}

export const PmsWorkspace: React.FC<Props> = ({ role, onLoggedOut }) => {
  const [store, setStore] = useState<PmsStoreData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<ViewId>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [clockText, setClockText] = useState('');
  const [globalQuery, setGlobalQuery] = useState('');
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [reservationsInitialTab, setReservationsInitialTab] = useState<string>('All');
  const [activeRole, setActiveRole] = useState<PortalRole>(role);
  const [showElevateModal, setShowElevateModal] = useState(false);
  const [elevateRole, setElevateRole] = useState<'admin' | 'owner'>('admin');
  const [elevateKey, setElevateKey] = useState('');
  const [elevateErr, setElevateErr] = useState<string | null>(null);
  const canDelete = activeRole === 'admin' || activeRole === 'owner';

  const [bookingModal, setBookingModal] = useState<{
    open: boolean;
    edit?: PmsReservation | null;
    roomId?: string | null;
    date?: string | null;
    hour?: number | null;
    quick?: boolean;
  }>({ open: false });
  const [folioResId, setFolioResId] = useState<string | null>(null);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await fetchPmsStore();
    if (res.ok && res.data) {
      setStore(res.data);
    } else {
      showToast('err', res.error || 'Could not load PMS data.');
    }
    setLoading(false);
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setClockText(
        now.toLocaleString('en-IN', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        })
      );
    };
    updateClock();
    const timer = setInterval(updateClock, 30_000);
    return () => clearInterval(timer);
  }, []);

  const handleAction = useCallback(
    async (action: string, payload: Record<string, unknown> = {}): Promise<boolean> => {
      const res = await sendPmsAction(action, payload);
      if (res.ok && res.data) {
        setStore(res.data);
        if (res.message) showToast('ok', res.message);
        return true;
      }
      showToast('err', res.error || 'Action failed.');
      return false;
    },
    [showToast]
  );

  const handleLogout = async () => {
    await portalLogout();
    onLoggedOut();
  };

  const activeFolioRes = folioResId && store ? store.reservations.find((r) => r.id === folioResId) || null : null;
  const currentNav = NAV_ITEMS.find((n) => n.id === activeView);

  const globalResults = React.useMemo(() => {
    if (!store || !globalQuery.trim()) return [];
    const q = globalQuery.toLowerCase().trim();
    return store.reservations
      .filter((r) => {
        const rm = r.roomId ? store.rooms.find((x) => x.id === r.roomId)?.number || '' : '';
        return (
          r.guest.name.toLowerCase().includes(q) ||
          r.folioNo.toLowerCase().includes(q) ||
          (r.guest.phone || '').toLowerCase().includes(q) ||
          (r.sourceBookingId || '').toLowerCase().includes(q) ||
          rm.toLowerCase().includes(q)
        );
      })
      .slice(0, 12);
  }, [store, globalQuery]);

  if (loading && !store) {
    return (
      <div className="min-h-screen bg-[#F4F6F9] text-slate-900 flex items-center justify-center">
        <div className="text-center space-y-2">
          <RefreshCw className="w-7 h-7 animate-spin text-[#B8860B] mx-auto" />
          <p className="text-sm font-bold text-slate-700">Loading PS Elite PMS...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-slate-900 flex">
      {sidebarOpen && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      {/* Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-56 bg-[#141926] text-slate-200 flex flex-col transition-transform lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between">
          <div>
            <p className="text-sm font-extrabold tracking-wider text-white uppercase">
              PS Elite <span className="text-[#D4AF37]">PMS</span>
            </p>
            <p className="text-[10px] text-slate-400">{store ? `${store.rooms.filter((r) => r.active && !r.isPseudo).length} Rooms` : 'Tirupati'} · Tirupati</p>
          </div>
          <button type="button" onClick={() => setSidebarOpen(false)} className="lg:hidden text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition-all text-left ${
                  active
                    ? 'bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black shadow-md'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1 text-xs">
          {!canDelete ? (
            <button
              type="button"
              onClick={() => {
                setElevateErr(null);
                setElevateKey('');
                setShowElevateModal(true);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-amber-300 hover:bg-white/10 font-semibold"
              title="Enter Admin or Owner passkey to unlock Delete & Settings controls"
            >
              <Lock className="w-3.5 h-3.5" /> Admin Unlock
            </button>
          ) : (
            <Link href="/admin" className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-slate-300 hover:bg-white/10 font-semibold">
              <ArrowLeft className="w-3.5 h-3.5" /> Admin Dashboard
            </Link>
          )}
          <button type="button" onClick={handleLogout} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-rose-300 hover:bg-rose-500/20 font-semibold">
            <LogOut className="w-3.5 h-3.5" /> Lock PMS Desk
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setSidebarOpen(true)} className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700">
              <Menu className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">
                {activeView === 'revenue' ? 'Revenue & Pending Dues' : currentNav?.label}
              </h1>
              <p className="text-[10px] text-slate-500 hidden sm:block">{PROPERTY_INFO.fullAddress}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {/* Global Search: Guest Name / Folio # / Mobile / Room # */}
            <div className="relative w-48 sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={globalQuery}
                onFocus={() => setGlobalSearchOpen(true)}
                onBlur={() => setTimeout(() => setGlobalSearchOpen(false), 180)}
                onChange={(e) => {
                  setGlobalQuery(e.target.value);
                  setGlobalSearchOpen(true);
                }}
                placeholder="Search name, folio, mobile..."
                className="w-full pl-8 pr-7 py-1.5 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:border-[#B8860B] focus:outline-none text-xs font-medium"
              />
              {globalQuery && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setGlobalQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {globalSearchOpen && globalQuery.trim() && (
                <div className="absolute right-0 mt-1.5 w-80 sm:w-96 max-h-96 overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-2xl z-[150] divide-y divide-slate-100">
                  {globalResults.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">No bookings match &ldquo;{globalQuery}&rdquo;.</div>
                  ) : (
                    globalResults.map((r) => {
                      const rm = r.roomId && store ? store.rooms.find((x) => x.id === r.roomId) : undefined;
                      const sum = computeFolioSummary(r);
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setFolioResId(r.id);
                            setGlobalSearchOpen(false);
                          }}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-amber-50 transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate">
                              {r.guest.name}{' '}
                              <span className="font-mono text-[10px] text-[#B8860B]">{r.folioNo}</span>
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {r.guest.phone || 'No phone'} · {rm ? `Rm ${rm.number}` : 'Unallocated'} · {r.acPreference || 'AC'} · {formatShortDate(r.checkIn)}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="block text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">{r.status}</span>
                            <span className={`text-[10px] font-mono font-bold ${sum.balanceDue > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                              {sum.balanceDue > 0 ? `Due ${formatINR(sum.balanceDue)}` : 'Paid'}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <div className="hidden xl:flex items-center gap-3 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200">
              <div>
                <span className="text-[9px] font-bold uppercase text-slate-400 block">Last Close</span>
                <span className="font-mono font-bold text-slate-700">{store?.settings.lastAuditAt ? formatDateTimeDisplay(store.settings.lastAuditAt) : 'Not Run'}</span>
              </div>
              <div className="w-px h-6 bg-slate-200" />
              <div>
                <span className="text-[9px] font-bold uppercase text-slate-400 block">Time</span>
                <span className="font-mono font-bold text-slate-700">{clockText}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleAction('sync_website_bookings')}
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#B8860B]" />
              <span className="hidden sm:inline">Sync Web</span>
            </button>

            <button
              type="button"
              onClick={() => setBookingModal({ open: true, quick: true })}
              className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-extrabold inline-flex items-center gap-1 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" /> Book Walk-In
            </button>

            <span className="px-2 py-1 rounded-full bg-[#141926] text-[#D4AF37] font-bold uppercase text-[9px]">{activeRole}</span>
          </div>
        </header>

        {toast && (
          <div className="fixed bottom-5 right-5 z-[300] max-w-sm">
            <div className={`px-4 py-3 rounded-xl shadow-xl border text-xs font-bold flex items-center gap-2 ${toast.type === 'ok' ? 'bg-emerald-900 text-white border-emerald-700' : 'bg-rose-900 text-white border-rose-700'}`}>
              {toast.type === 'ok' ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />}
              <span>{toast.text}</span>
            </div>
          </div>
        )}

        <div className="p-4 sm:p-6 flex-1">
          {store && activeView === 'dashboard' && (
            <PmsDashboardView
              store={store}
              onOpenFolio={(res) => setFolioResId(res.id)}
              onQuickBook={(opts) => setBookingModal({ open: true, ...opts })}
              onNavigate={(v) => setActiveView(v as ViewId)}
            />
          )}
          {store && activeView === 'calendar' && (
            <PmsCalendarView
              store={store}
              onAction={handleAction}
              onOpenNewBooking={(opts) => setBookingModal({ open: true, ...opts })}
              onOpenEditBooking={(res) => setBookingModal({ open: true, edit: res })}
              onOpenFolio={(res) => setFolioResId(res.id)}
              onSwitchToList={() => {
                setReservationsInitialTab('Upcoming Unallocated');
                setActiveView('reservations');
              }}
              onSwitchToAvailability={() => setActiveView('availability')}
            />
          )}
          {store && activeView === 'reservations' && (
            <PmsReservationsView
              store={store}
              initialTab={reservationsInitialTab}
              canDelete={canDelete}
              onAction={handleAction}
              onOpenNew={() => setBookingModal({ open: true })}
              onOpenFolio={(res) => setFolioResId(res.id)}
            />
          )}
          {store && activeView === 'frontdesk' && <PmsFrontDeskView store={store} onAction={handleAction} />}
          {store && activeView === 'expenses' && <PmsExpensesView store={store} canDelete={canDelete} onAction={handleAction} />}
          {store && activeView === 'guests' && (
            <PmsGuestsView
              store={store}
              canDelete={canDelete}
              onAction={handleAction}
              onOpenFolio={(res) => setFolioResId(res.id)}
            />
          )}
          {store && activeView === 'availability' && <PmsAvailabilityView store={store} onAction={handleAction} />}
          {store && activeView === 'revenue' && (
            <PmsRevenueBreakdownView
              store={store}
              onOpenFolio={(res) => setFolioResId(res.id)}
              onBack={() => setActiveView('dashboard')}
            />
          )}
          {store && (activeView === 'cashflow' || activeView === 'reports') && <PmsCashFlowReportsView mode={activeView} store={store} canDelete={canDelete} onAction={handleAction} />}
          {store && activeView === 'nightaudit' && <PmsNightAuditView store={store} onAction={handleAction} />}
          {store && activeView === 'ota' && <PmsOtaView store={store} onSyncWebsite={() => handleAction('sync_website_bookings')} onOpenAvailability={() => setActiveView('availability')} />}
          {store && activeView === 'settings' && <PmsSettingsView store={store} onAction={handleAction} />}
        </div>
      </div>

      {store && bookingModal.open && (
        <PmsBookingModal
          store={store}
          initialReservation={bookingModal.edit}
          prefillRoomId={bookingModal.roomId}
          prefillDate={bookingModal.date}
          prefillHour={bookingModal.hour}
          quickMode={bookingModal.quick}
          onClose={() => setBookingModal({ open: false })}
          onSubmit={(action, payload) => handleAction(action, payload)}
        />
      )}

      {store && activeFolioRes && (
        <PmsFolioModal
          store={store}
          reservation={activeFolioRes}
          canDelete={canDelete}
          onClose={() => setFolioResId(null)}
          onAction={handleAction}
          onEdit={(res) => setBookingModal({ open: true, edit: res })}
        />
      )}

      {/* Subtle Admin/Owner Unlock Modal (Server-verified — zero hardcoded passwords!) */}
      {showElevateModal && (
        <div className="fixed inset-0 z-[260] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setShowElevateModal(false)}>
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              setElevateErr(null);
              const res = await portalLogin(elevateRole, elevateKey.trim());
              if (res.ok) {
                setActiveRole(elevateRole);
                setShowElevateModal(false);
                setElevateKey('');
                showToast('ok', `Elevated to ${elevateRole.toUpperCase()} — Delete & Settings unlocked.`);
              } else {
                setElevateErr(res.error || 'Invalid passkey.');
              }
            }}
            className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-sm p-6 space-y-4 text-xs"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#141926] flex items-center justify-center">
                <Lock className="w-4 h-4 text-[#D4AF37]" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Admin / Owner Unlock</h3>
                <p className="text-[11px] text-slate-500">Required to delete bookings or edit policies.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl font-bold">
              <button type="button" onClick={() => setElevateRole('admin')} className={`py-1.5 rounded-lg ${elevateRole === 'admin' ? 'bg-[#141926] text-[#D4AF37]' : 'text-slate-600'}`}>Admin</button>
              <button type="button" onClick={() => setElevateRole('owner')} className={`py-1.5 rounded-lg ${elevateRole === 'owner' ? 'bg-[#141926] text-[#D4AF37]' : 'text-slate-600'}`}>Owner</button>
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">Enter {elevateRole} Passkey</label>
              <input
                type="password"
                autoFocus
                value={elevateKey}
                onChange={(e) => setElevateKey(e.target.value)}
                placeholder={`Enter ${elevateRole} passkey...`}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-[#B8860B] focus:outline-none"
              />
              {elevateErr && <p className="text-rose-600 font-semibold mt-1.5">{elevateErr}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowElevateModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#B8860B] text-black font-extrabold">Unlock</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
