import 'server-only';
import {
  createSeedPmsStore,
  type PmsStoreData,
  type RoomCategoryId,
  type PmsReservation,
} from '@/lib/pms/types';
import {
  activeBackend,
  getFirestore,
  readStore as readWebsiteStore,
  writeStore as writeWebsiteStore,
} from './store';
import { addDaysISO, computeDailyCategoryAvailability, datePart, diffNights, todayISO } from '@/lib/pms/helpers';

// Private persistent store for PS Elite PMS (separate key/doc/row from website `ps_elite_store`).
// Uses the exact same backend priority as store.ts: KV/Upstash -> Firebase Firestore -> Supabase -> memory (dev).

const PMS_KEY = 'ps_elite_pms';

let memoryPms: PmsStoreData | null = null;

function kvConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

async function firestore() {
  return getFirestore();
}

function normalizePms(raw: unknown): PmsStoreData | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<PmsStoreData>;
  const seed = createSeedPmsStore();
  const filteredRooms = Array.isArray(r.rooms) && r.rooms.length > 0
    ? r.rooms.filter((rm) => !rm.isPseudo && rm.number !== 'PM-1')
    : seed.rooms;
  return {
    rooms: filteredRooms.length > 0 ? filteredRooms : seed.rooms,
    reservations: Array.isArray(r.reservations) ? r.reservations : [],
    blocks: Array.isArray(r.blocks) ? r.blocks : [],
    tasks: Array.isArray(r.tasks) ? r.tasks : [],
    expenses: Array.isArray(r.expenses) ? r.expenses : [],
    cashFlow: Array.isArray(r.cashFlow) ? r.cashFlow : [],
    ratePlans: Array.isArray(r.ratePlans) && r.ratePlans.length > 0 ? r.ratePlans : seed.ratePlans,
    products: Array.isArray(r.products) && r.products.length > 0 ? r.products : seed.products,
    discounts: Array.isArray(r.discounts) ? r.discounts : seed.discounts,
    tpas: Array.isArray(r.tpas) ? r.tpas : seed.tpas,
    dailyMatrix: r.dailyMatrix && typeof r.dailyMatrix === 'object' ? r.dailyMatrix : {},
    nightAudits: Array.isArray(r.nightAudits) ? r.nightAudits : [],
    auditLogs: Array.isArray(r.auditLogs) ? r.auditLogs : [],
    settings:
      r.settings && typeof r.settings === 'object'
        ? {
            ...seed.settings,
            ...r.settings,
            otaPolicies:
              Array.isArray(r.settings.otaPolicies) && r.settings.otaPolicies.length > 0
                ? r.settings.otaPolicies
                : seed.settings.otaPolicies,
          }
        : seed.settings,
    nextFolioSeq: typeof r.nextFolioSeq === 'number' ? r.nextFolioSeq : seed.nextFolioSeq,
    nextInvoiceSeq: typeof r.nextInvoiceSeq === 'number' ? r.nextInvoiceSeq : seed.nextInvoiceSeq,
    nextTaskSeq: typeof r.nextTaskSeq === 'number' ? r.nextTaskSeq : seed.nextTaskSeq,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : seed.updatedAt,
  };
}

export async function readPmsStore(): Promise<PmsStoreData> {
  const backend = activeBackend();
  if (backend === 'kv') {
    const { url, token } = kvConfig()!;
    const res = await fetch(`${url}/get/${PMS_KEY}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`PMS KV read failed: ${res.status}`);
    const { result } = (await res.json()) as { result: string | null };
    return (result ? normalizePms(JSON.parse(result)) : null) ?? createSeedPmsStore();
  }
  if (backend === 'firebase') {
    const doc = await (await firestore()).collection(PMS_KEY).doc('global').get();
    return (doc.exists ? normalizePms(doc.data()?.data) : null) ?? createSeedPmsStore();
  }
  if (backend === 'supabase') {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${PMS_KEY}?select=data&id=eq.global`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: 'no-store',
    });
    if (!res.ok) {
      // Table might not exist yet: seed in memory so UI clearly renders until owner creates it.
      console.error(`[pmsStore] Supabase read failed (${res.status}). Ensure table '${PMS_KEY}' exists.`);
      return memoryPms ?? createSeedPmsStore();
    }
    const rows = (await res.json()) as { data?: unknown }[];
    return (normalizePms(rows?.[0]?.data)) ?? createSeedPmsStore();
  }
  if (!memoryPms) memoryPms = createSeedPmsStore();
  return memoryPms;
}

export async function writePmsStore(data: PmsStoreData): Promise<void> {
  const next: PmsStoreData = { ...data, updatedAt: new Date().toISOString() };
  const backend = activeBackend();
  if (backend === 'kv') {
    const { url, token } = kvConfig()!;
    const res = await fetch(`${url}/set/${PMS_KEY}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(next),
    });
    if (!res.ok) throw new Error(`PMS KV write failed: ${res.status}`);
    return;
  }
  if (backend === 'firebase') {
    await (await firestore()).collection(PMS_KEY).doc('global').set({ data: next, updatedAt: next.updatedAt });
    return;
  }
  if (backend === 'supabase') {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
    const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/${PMS_KEY}`, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({ id: 'global', data: next }),
    });
    if (!res.ok) throw new Error(`PMS Supabase write failed: ${res.status}`);
    return;
  }
  memoryPms = next;
}

export function appendAudit(store: PmsStoreData, actor: string, action: string, entity: string, details: string) {
  store.auditLogs.unshift({
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actor,
    action,
    entity,
    details,
  });
  if (store.auditLogs.length > 300) {
    store.auditLogs = store.auditLogs.slice(0, 300);
  }
}

function mapCategory(roomId: string | undefined, roomName: string | undefined): RoomCategoryId {
  const id = (roomId || '').toLowerCase();
  const n = (roomName || '').toLowerCase();
  if (id === 'budget-room' || n.includes('budget')) return 'budget-room';
  if (id === 'standard-room' || n.includes('standard')) return 'standard-room';
  if (id === 'deluxe-king-room' || n.includes('deluxe')) return 'deluxe-king-room';
  if (id === 'superior-terrace-1bhk' || n.includes('penthouse') || n.includes('terrace') || n.includes('1bhk')) {
    return 'superior-terrace-1bhk';
  }
  if (id === 'family-double-2bhk' || n.includes('family') || n.includes('2bhk')) return 'family-double-2bhk';
  return 'standard-room';
}

/** Pulls ONLY new, valid website bookings created/dated on or after `settings.webSyncCutoffDate`.
 *  Never invents today's date for blank check-in/out records and never re-imports old junk. */
export async function importWebsiteBookings(
  store: PmsStoreData,
  actor: string,
  options: { skipPastPending?: boolean } = { skipPastPending: true }
): Promise<{ imported: number; skippedOldOrBlank: number }> {
  const webStore = await readWebsiteStore();
  const today = todayISO();
  const cutoff = store.settings.webSyncCutoffDate || '2026-12-30';
  let imported = 0;
  let skippedOldOrBlank = 0;

  for (const raw of webStore.bookings) {
    const bId = typeof raw.bookingId === 'string' ? raw.bookingId : '';
    if (!bId) continue;
    if (store.reservations.some((r) => r.sourceBookingId === bId)) continue;

    // Require real checkIn date — NEVER silently replace blank dates with todayISO()!
    const rawCi = typeof raw.checkIn === 'string' ? raw.checkIn.trim() : '';
    if (!/^\d{4}-\d{2}-\d{2}/.test(rawCi)) {
      skippedOldOrBlank++;
      continue;
    }

    // Ignore historical website bookings created & checking-in before the cutoff date!
    const ciDate = datePart(rawCi);
    const createdDate = typeof raw.createdAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.createdAt)
      ? datePart(raw.createdAt)
      : ciDate;
    if (createdDate < cutoff && ciDate < cutoff) {
      skippedOldOrBlank++;
      continue;
    }

    const roomObj = (raw.room && typeof raw.room === 'object' ? raw.room : {}) as Record<string, unknown>;
    const roomName = String(roomObj.name || '');
    const categoryId = mapCategory(String(roomObj.id || ''), roomName);
    const rawCo = typeof raw.checkOut === 'string' && /^\d{4}-\d{2}-\d{2}/.test(raw.checkOut.trim())
      ? raw.checkOut.trim()
      : addDaysISO(ciDate, 1);
    const checkIn = rawCi.includes('T') ? rawCi.slice(0, 16) : `${ciDate}T${store.settings.defaultCheckInTime}`;
    const checkOut = rawCo.includes('T') ? rawCo.slice(0, 16) : `${datePart(rawCo)}T${store.settings.defaultCheckOutTime}`;
    const isPastStay = datePart(checkOut) < today;
    const rawStatus = String(raw.status || 'Pending');

    // Skip abandoned past Pending website attempts when requested so they don't clutter active desk queues.
    if (options.skipPastPending && isPastStay && rawStatus === 'Pending') {
      skippedOldOrBlank++;
      continue;
    }

    const nights = Number(raw.nights) > 0 ? Number(raw.nights) : diffNights(checkIn, checkOut);
    const totalAmount = Number(raw.totalAmount) || 0;
    const ratePerNight =
      Number(roomObj.pricePerNight) > 0
        ? Number(roomObj.pricePerNight)
        : nights > 0
          ? Math.round(totalAmount / nights)
          : 1699;
    const discountAmount = Math.max(0, Number(raw.discountAmount) || 0);
    const advancePaid = Math.max(0, Number(raw.advancePaid) || 0);
    const status: PmsReservation['status'] =
      rawStatus === 'Checked In'
        ? isPastStay ? 'Checked Out' : 'In House'
        : rawStatus === 'Cancelled'
          ? 'Cancelled'
          : rawStatus === 'Confirmed'
            ? isPastStay ? 'Checked Out' : 'Arrival'
            : 'Pending';
    const acPreference: PmsReservation['acPreference'] = roomName.toLowerCase().includes('non-ac') ? 'Non-AC' : 'AC';

    const folioNo = `FOL-${store.nextFolioSeq++}`;
    const res: PmsReservation = {
      id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      folioNo,
      sourceBookingId: bId,
      bookingType: 'Individual',
      source: String(raw.paymentMethod || '').toLowerCase().includes('custom') ? 'Walk-In' : 'Direct Website',
      collectionType: 'Hotel Collect',
      acPreference,
      marketSegment: 'Pilgrimage',
      status,
      roomId: null,
      categoryId,
      mealPlan: 'EP',
      checkIn,
      checkOut,
      timingPolicy: store.settings.defaultTimingPolicy,
      nights,
      adults: Math.max(1, Number(raw.guestsCount) || 2),
      children: 0,
      needTemplePickup: Boolean(raw.needTemplePickup),
      needExtraBed: Boolean(raw.needExtraBed),
      ratePerNight,
      gstMode: Number(raw.gstTaxes) > 0 ? 'AUTO' : '0',
      guest: {
        name: String(raw.guestName || 'Guest'),
        phone: String(raw.guestPhone || ''),
        email: String(raw.guestEmail || ''),
      },
      folioItems: [
        {
          id: `fi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          date: datePart(checkIn),
          category: 'Room Tariff',
          description: `Room Tariff (${String(roomObj.name || categoryId)}) × ${nights} night(s)`,
          rate: ratePerNight,
          qty: nights,
          discount: discountAmount,
          taxRate: Number(raw.gstTaxes) > 0 ? 5 : 0,
          createdAt: new Date().toISOString(),
          createdBy: actor,
        },
      ],
      payments:
        advancePaid > 0
          ? [
              {
                id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                date: String(raw.createdAt || new Date().toISOString()),
                amount: advancePaid,
                type: 'payment',
                mode: String(raw.paymentMethod || '').toLowerCase().includes('upi') ? 'UPI' : 'Bank Transfer',
                reference: typeof raw.utrNumber === 'string' ? raw.utrNumber : undefined,
                note: `Imported from website booking ${bId}`,
                recordedBy: actor,
              },
            ]
          : [],
      comments: [
        {
          id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          text: `Imported from website booking (${bId})`,
          createdAt: new Date().toISOString(),
          createdBy: actor,
        },
      ],
      createdAt: String(raw.createdAt || new Date().toISOString()),
      updatedAt: new Date().toISOString(),
      createdBy: actor,
    };

    store.reservations.unshift(res);
    imported++;
  }

  if (imported > 0) {
    appendAudit(store, actor, 'SYNC_WEBSITE', 'Reservations', `Imported ${imported} booking(s) from website (skipped ${skippedOldOrBlank} old/blank-date records).`);
  }
  return { imported, skippedOldOrBlank };
}

/** Pushes calculated 30-day availability & rate overrides from PMS back to the public website store. */
export async function pushInventoryToWebsite(store: PmsStoreData, days = 30): Promise<number> {
  const webStore = await readWebsiteStore();
  const categories: RoomCategoryId[] = [
    'budget-room',
    'standard-room',
    'deluxe-king-room',
    'superior-terrace-1bhk',
    'family-double-2bhk',
  ];
  const today = todayISO();
  let updatedDates = 0;

  for (let i = 0; i < days; i++) {
    const d = addDaysISO(today, i);
    const dayEntry: Record<string, { available: number; rateOverride: number }> = {
      ...(webStore.inventory[d] || {}),
    };
    for (const catId of categories) {
      const stats = computeDailyCategoryAvailability(store, catId, d);
      dayEntry[catId] = { available: stats.available, rateOverride: stats.rate };
    }
    webStore.inventory[d] = dayEntry;
    updatedDates++;
  }

  await writeWebsiteStore(webStore);
  return updatedDates;
}
