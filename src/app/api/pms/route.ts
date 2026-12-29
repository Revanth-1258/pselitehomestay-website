import { NextResponse } from 'next/server';
import { currentRole, type Role } from '@/lib/server/auth';
import {
  appendAudit,
  importWebsiteBookings,
  pushInventoryToWebsite,
  readPmsStore,
  writePmsStore,
} from '@/lib/server/pmsStore';
import {
  addDaysISO,
  computeFolioSummary,
  datePart,
  diffNights,
  findFirstFreeRoom,
  getCategoryMeta,
  getEffectiveGstRate,
  isRoomFree,
  todayISO,
} from '@/lib/pms/helpers';
import type {
  AcPreference,
  BookingSource,
  BookingType,
  CashFlowEntry,
  CollectionType,
  ConsolidatedExpense,
  DiscountRule,
  ExpenseCategory,
  ExtraProduct,
  FolioLineItem,
  FrontDeskTask,
  FrontDeskTaskCategory,
  GstMode,
  HousekeepingStatus,
  LaundryStatus,
  MealPlanCode,
  OtaPayoutPolicy,
  PaymentMode,
  PmsReservation,
  PmsRoom,
  RatePlan,
  ReservationStatus,
  RoomBlock,
  RoomCategoryId,
  RoomOccupancyStatus,
  TaskStatus,
  TpaPartner,
} from '@/lib/pms/types';

// Full server-side PMS REST API protected by `pms`, `admin`, or `owner` httpOnly session cookie.

const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const VALID_RES_STATUSES: ReservationStatus[] = [
  'Arrival',
  'In House',
  'Checked Out',
  'Pending',
  'No Show',
  'Cancelled',
];
const VALID_HK: HousekeepingStatus[] = ['Clean', 'Dirty', 'Inspected', 'Pick Up'];
const VALID_OCC: RoomOccupancyStatus[] = ['Vacant', 'Occupied'];
const VALID_TASK_STATUSES: TaskStatus[] = ['Open', 'In Progress', 'Completed', 'Cancelled'];

function isAllowed(role: Role | null): role is Role {
  return role === 'pms' || role === 'admin' || role === 'owner';
}

function actorLabel(role: Role) {
  return role === 'owner' ? 'Owner' : role === 'admin' ? 'Admin' : 'Front Desk (PMS)';
}

export async function GET() {
  const role = await currentRole();
  if (!isAllowed(role)) return json({ ok: false, error: 'Unauthorized' }, 401);

  try {
    const store = await readPmsStore();
    return json({ ok: true, data: store, role });
  } catch (err) {
    console.error('[pms GET] failed', err);
    return json({ ok: false, error: 'Failed to load PMS data' }, 500);
  }
}

export async function POST(request: Request) {
  const role = await currentRole();
  if (!isAllowed(role)) return json({ ok: false, error: 'Unauthorized' }, 401);

  let body: { action?: string; payload?: Record<string, unknown> };
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Invalid JSON body' }, 400);
  }

  const action = str(body.action, 64);
  const p = (body.payload && typeof body.payload === 'object' ? body.payload : {}) as Record<string, unknown>;
  const actor = actorLabel(role);
  const isAdminOrOwner = role === 'admin' || role === 'owner';

  // Anti-fraud protection: Front-desk (`pms`) sessions can NEVER delete records or alter critical settings.
  const ADMIN_ONLY_ACTIONS = new Set([
    'delete_reservation',
    'remove_folio_item',
    'delete_expense',
    'delete_cashflow',
    'delete_product',
    'delete_discount',
    'delete_tpa',
    'delete_task',
    'save_room',
    'save_ota_policies',
    'save_settings',
  ]);
  if (ADMIN_ONLY_ACTIONS.has(action) && !isAdminOrOwner) {
    return json({ ok: false, error: 'Admin / Owner passkey required for this action.' }, 403);
  }
  if (action === 'bulk_cleanup_reservations' && str(p.mode, 32) === 'delete' && !isAdminOrOwner) {
    return json({ ok: false, error: 'Admin / Owner passkey required to permanently delete bookings.' }, 403);
  }

  try {
    const store = await readPmsStore();
    let message = 'Saved successfully.';

    switch (action) {
      case 'sync_website_bookings': {
        const skipPastPending = p.skipPastPending !== false;
        const { imported, skippedOldOrBlank } = await importWebsiteBookings(store, actor, { skipPastPending });
        const cutoff = store.settings.webSyncCutoffDate || '2026-12-30';
        message =
          imported > 0
            ? `Imported ${imported} valid booking(s) from ${cutoff} onwards (${skippedOldOrBlank} old/blank-date skipped).`
            : `No new valid website bookings on/after ${cutoff} (${skippedOldOrBlank} old/blank-date safely skipped).`;
        break;
      }

      case 'delete_reservation': {
        const id = str(p.id, 64);
        const res = store.reservations.find((r) => r.id === id);
        if (!res) return json({ ok: false, error: 'Reservation not found.' }, 404);
        if (res.status === 'In House' && res.roomId) {
          const rm = store.rooms.find((r) => r.id === res.roomId);
          if (rm) rm.occStatus = 'Vacant';
        }
        store.reservations = store.reservations.filter((r) => r.id !== id);
        appendAudit(store, actor, 'DELETE_RESERVATION', res.folioNo, `Deleted reservation for ${res.guest.name}.`);
        message = `Deleted ${res.folioNo} (${res.guest.name}).`;
        break;
      }

      case 'bulk_cleanup_reservations': {
        const ids = Array.isArray(p.ids) ? new Set(p.ids.map((x) => str(x, 64))) : new Set<string>();
        const mode = str(p.mode, 32); // 'checkout' | 'checkout_paid' | 'cancel' | 'delete'
        const payMode = (str(p.paymentMode, 32) || 'UPI') as PaymentMode;
        if (ids.size === 0) return json({ ok: false, error: 'Select at least one reservation.' }, 400);

        let affected = 0;
        if (mode === 'delete') {
          for (const res of store.reservations) {
            if (!ids.has(res.id)) continue;
            if (res.status === 'In House' && res.roomId) {
              const rm = store.rooms.find((r) => r.id === res.roomId);
              if (rm) rm.occStatus = 'Vacant';
            }
            affected++;
          }
          store.reservations = store.reservations.filter((r) => !ids.has(r.id));
          appendAudit(store, actor, 'BULK_DELETE', 'Reservations', `Deleted ${affected} reservation(s).`);
          message = `Deleted ${affected} reservation(s).`;
        } else {
          for (const res of store.reservations) {
            if (!ids.has(res.id)) continue;
            if (mode === 'cancel') {
              if (res.status === 'In House' && res.roomId) {
                const rm = store.rooms.find((r) => r.id === res.roomId);
                if (rm) rm.occStatus = 'Vacant';
              }
              res.status = 'Cancelled';
              res.updatedAt = new Date().toISOString();
              affected++;
            } else if (mode === 'checkout' || mode === 'checkout_paid') {
              if (res.status === 'In House' && res.roomId) {
                const rm = store.rooms.find((r) => r.id === res.roomId);
                if (rm) rm.occStatus = 'Vacant';
              }
              res.status = 'Checked Out';
              if (mode === 'checkout_paid') {
                const due = computeFolioSummary(res).balanceDue;
                if (due > 0) {
                  res.payments.push({
                    id: `pay-bulk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    date: new Date().toISOString(),
                    amount: due,
                    type: 'payment',
                    mode: payMode,
                    note: 'Historical settlement during cleanup',
                    recordedBy: actor,
                  });
                }
              }
              res.updatedAt = new Date().toISOString();
              affected++;
            }
          }
          const label = mode === 'cancel' ? 'Cancelled' : mode === 'checkout_paid' ? `Checked Out & Paid (${payMode})` : 'Checked Out';
          appendAudit(store, actor, 'BULK_CLEANUP', 'Reservations', `Marked ${affected} reservation(s) as ${label}.`);
          message = `Updated ${affected} reservation(s) → ${label}.`;
        }
        break;
      }

      case 'quick_assign_room': {
        const res = store.reservations.find((r) => r.id === str(p.id, 64));
        if (!res) return json({ ok: false, error: 'Reservation not found.' }, 404);
        const newRoomId = str(p.roomId, 64);
        const newRoom = store.rooms.find((rm) => rm.id === newRoomId);
        if (!newRoom) return json({ ok: false, error: 'Select a valid room.' }, 400);
        if (!store.settings.allowOverbooking && !isRoomFree(store, newRoomId, res.checkIn, res.checkOut, res.id)) {
          return json({ ok: false, error: `Room ${newRoom.number} is already booked for those timings.` }, 409);
        }
        res.roomId = newRoom.id;
        res.categoryId = newRoom.categoryId;
        if (p.acPreference === 'AC' || p.acPreference === 'Non-AC') res.acPreference = p.acPreference;
        if (res.status === 'Pending') res.status = 'Arrival';
        res.updatedAt = new Date().toISOString();
        appendAudit(store, actor, 'ASSIGN_ROOM', res.folioNo, `Assigned Room ${newRoom.number} (${res.acPreference || 'AC'}) to ${res.guest.name}.`);
        message = `Assigned ${newRoom.number} (${res.acPreference || 'AC'}) to ${res.guest.name}.`;
        break;
      }

      case 'sync_inventory_to_site': {
        const days = Math.min(90, Math.max(7, Math.round(num(p.days, 30))));
        const updated = await pushInventoryToWebsite(store, days);
        appendAudit(store, actor, 'SYNC_INVENTORY', 'Website Inventory', `Synced ${updated} days of availability & rates to website.`);
        message = `Synced ${updated} days of live availability & rates to PS Elite website.`;
        break;
      }

      case 'create_reservation': {
        const guestName = str(p.guestName, 120);
        if (!guestName) return json({ ok: false, error: 'Guest name is required.' }, 400);

        const categoryId = str(p.categoryId, 64) as RoomCategoryId;
        const catMeta = getCategoryMeta(categoryId);
        const checkIn = str(p.checkIn, 20) || `${todayISO()}T${store.settings.defaultCheckInTime}`;
        const checkOut =
          str(p.checkOut, 20) || `${addDaysISO(datePart(checkIn), 1)}T${store.settings.defaultCheckOutTime}`;
        const nights = diffNights(checkIn, checkOut);

        // Support multi-room creation via:
        //  (a) explicit roomIds[]
        //  (b) receipt-style categoryCounts { [categoryId]: count } -> auto-assigns free physical rooms
        //  (c) single roomId or auto-assign from categoryId when autoAssign !== false
        const autoAssign = p.autoAssign !== false;
        const usedIds = new Set<string>();
        const roomTargets: { roomId: string | null; categoryId: RoomCategoryId }[] = [];

        const rawCounts = p.categoryCounts && typeof p.categoryCounts === 'object'
          ? (p.categoryCounts as Record<string, unknown>)
          : null;

        if (rawCounts) {
          for (const [catKey, cntRaw] of Object.entries(rawCounts)) {
            const cnt = Math.max(0, Math.min(10, Math.round(num(cntRaw, 0))));
            const cat = catKey as RoomCategoryId;
            for (let k = 0; k < cnt; k++) {
              const free = autoAssign ? findFirstFreeRoom(store, cat, checkIn, checkOut, usedIds) : undefined;
              if (free) {
                usedIds.add(free.id);
                roomTargets.push({ roomId: free.id, categoryId: cat });
              } else {
                roomTargets.push({ roomId: null, categoryId: cat });
              }
            }
          }
        }

        if (roomTargets.length === 0) {
          const rawRoomIds = Array.isArray(p.roomIds)
            ? p.roomIds.map((id) => str(id, 64)).filter(Boolean)
            : p.roomId
              ? [str(p.roomId, 64)]
              : [];
          if (rawRoomIds.length > 0) {
            for (const rid of rawRoomIds) {
              const rm = store.rooms.find((x) => x.id === rid);
              roomTargets.push({ roomId: rid, categoryId: rm?.categoryId || categoryId });
            }
          } else {
            const free = autoAssign ? findFirstFreeRoom(store, categoryId, checkIn, checkOut, usedIds) : undefined;
            roomTargets.push({ roomId: free?.id ?? null, categoryId });
          }
        }

        const groupId = roomTargets.length > 1 ? `GRP-${Date.now().toString(36).toUpperCase()}` : undefined;
        const initialStatus: ReservationStatus = VALID_RES_STATUSES.includes(p.status as ReservationStatus)
          ? (p.status as ReservationStatus)
          : 'Arrival';

        const agreedTotal = p.agreedTotal !== undefined && num(p.agreedTotal, 0) > 0 ? num(p.agreedTotal, 0) : null;
        const ratePerNight = agreedTotal !== null && roomTargets.length > 0
          ? Math.round(agreedTotal / Math.max(1, nights * roomTargets.length))
          : Math.max(0, num(p.ratePerNight, catMeta.baseRate));
        const gstMode: GstMode =
          p.gstMode === '0' || p.gstMode === '5' || p.gstMode === '18' ? p.gstMode : 'AUTO';
        const effectiveTax = getEffectiveGstRate(ratePerNight, gstMode);
        const discountTotal = Math.max(0, num(p.discountAmount, 0));
        const advanceAmount = Math.max(0, num(p.advanceAmount, 0));
        const advanceMode = (str(p.advanceMode, 32) || 'UPI') as PaymentMode;
        const advancePaidAt = str(p.advancePaidAt, 24) || new Date().toISOString();

        const createdFolios: string[] = [];
        const assignedRoomNos: string[] = [];

        for (let i = 0; i < roomTargets.length; i++) {
          const target = roomTargets[i];
          const rId = target.roomId;
          if (rId) {
            const room = store.rooms.find((rm) => rm.id === rId);
            if (!room) return json({ ok: false, error: `Selected room not found: ${rId}` }, 400);
            if (!store.settings.allowOverbooking && !room.isPseudo && !isRoomFree(store, rId, checkIn, checkOut)) {
              return json({ ok: false, error: `Room ${room.number} is already booked or blocked for those exact timings.` }, 409);
            }
          }

          const resolvedRoom = rId ? store.rooms.find((rm) => rm.id === rId) : undefined;
          if (resolvedRoom) assignedRoomNos.push(resolvedRoom.number);
          const resCategory = resolvedRoom ? resolvedRoom.categoryId : target.categoryId;
          const folioNo = `FOL-${store.nextFolioSeq++}`;
          const acPreference: AcPreference = p.acPreference === 'Non-AC' ? 'Non-AC' : 'AC';
          const collectionType: CollectionType = p.collectionType === 'OTA Collect' ? 'OTA Collect' : 'Hotel Collect';
          const roomLabel = resolvedRoom
            ? `${resolvedRoom.number} (${getCategoryMeta(resCategory).shortName} · ${acPreference})`
            : `${getCategoryMeta(resCategory).name} · ${acPreference}`;
          const folioItems: FolioLineItem[] = [
            {
              id: `fi-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
              date: datePart(checkIn),
              category: 'Room Tariff',
              description: `Room Tariff · ${roomLabel} × ${nights} night(s)${p.mealPlan ? ` (${str(p.mealPlan, 8)})` : ''}`,
              rate: agreedTotal !== null && roomTargets.length === 1 ? agreedTotal : ratePerNight,
              qty: agreedTotal !== null && roomTargets.length === 1 ? 1 : nights,
              discount: i === 0 ? discountTotal : 0,
              taxRate: effectiveTax,
              createdAt: new Date().toISOString(),
              createdBy: actor,
            },
          ];

          if (i === 0 && Boolean(p.needExtraBed)) {
            folioItems.push({
              id: `fi-eb-${Date.now()}`,
              date: datePart(checkIn),
              category: 'Extra Bed',
              description: `Extra Bed / Mattress × ${nights} night(s)`,
              rate: 500,
              qty: nights,
              discount: 0,
              taxRate: gstMode === '0' ? 0 : 5,
              createdAt: new Date().toISOString(),
              createdBy: actor,
            });
          }

          const newRes: PmsReservation = {
            id: `res-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
            folioNo,
            groupId,
            bookingType: (['Individual', 'Company', 'TPA'].includes(str(p.bookingType))
              ? str(p.bookingType)
              : 'Individual') as BookingType,
            source: (str(p.source, 40) || 'Walk-In') as BookingSource,
            collectionType,
            acPreference,
            marketSegment: (str(p.marketSegment, 40) || 'Pilgrimage') as PmsReservation['marketSegment'],
            companyName: str(p.companyName, 120) || undefined,
            companyGstin: str(p.companyGstin, 32) || undefined,
            tpaId: str(p.tpaId, 64) || undefined,
            tpaVoucher: str(p.tpaVoucher, 64) || undefined,
            salesPerson: str(p.salesPerson, 80) || undefined,
            status: initialStatus,
            roomId: rId,
            categoryId: resCategory,
            mealPlan: (['EP', 'CP', 'MAP', 'AP'].includes(str(p.mealPlan)) ? str(p.mealPlan) : 'EP') as MealPlanCode,
            checkIn,
            checkOut,
            timingPolicy: str(p.timingPolicy, 100) || store.settings.defaultTimingPolicy,
            nights,
            adults: Math.max(1, Math.round(num(p.adults, 2))),
            children: Math.max(0, Math.round(num(p.children, 0))),
            isHouseUse: Boolean(p.isHouseUse),
            needTemplePickup: Boolean(p.needTemplePickup),
            needExtraBed: Boolean(p.needExtraBed),
            ratePerNight,
            gstMode,
            guest: {
              salutation: str(p.salutation, 16) || undefined,
              name: guestName,
              phone: str(p.guestPhone, 24),
              email: str(p.guestEmail, 160) || undefined,
              gender: str(p.gender, 20) || undefined,
              age: str(p.age, 8) || undefined,
              nationality: str(p.nationality, 60) || 'India',
              address: str(p.address, 240) || undefined,
              city: str(p.city, 80) || undefined,
              state: str(p.state, 80) || undefined,
              zipCode: str(p.zipCode, 16) || undefined,
              idType: (str(p.idType, 32) as PmsReservation['guest']['idType']) || '',
              idNumber: str(p.idNumber, 64) || undefined,
              gstin: str(p.guestGstin, 32) || undefined,
              isVip: Boolean(p.isVip),
            },
            folioItems,
            payments:
              i === 0 && advanceAmount > 0
                ? [
                    {
                      id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      date: advancePaidAt,
                      amount: advanceAmount,
                      type: 'payment',
                      mode: advanceMode,
                      reference: str(p.advanceRef, 64) || undefined,
                      note: 'Advance at booking',
                      recordedBy: actor,
                    },
                  ]
                : [],
            comments: str(p.notes, 400)
              ? [
                  {
                    id: `cmt-${Date.now()}`,
                    text: str(p.notes, 400),
                    createdAt: new Date().toISOString(),
                    createdBy: actor,
                  },
                ]
              : [],
            alerts: str(p.alerts, 200) || undefined,
            arrivalInfo: str(p.arrivalInfo, 160) || undefined,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            createdBy: actor,
          };

          if (initialStatus === 'In House' && resolvedRoom && !resolvedRoom.isPseudo) {
            resolvedRoom.occStatus = 'Occupied';
          }

          store.reservations.unshift(newRes);
          createdFolios.push(folioNo);
        }

        appendAudit(
          store,
          actor,
          'CREATE_RESERVATION',
          createdFolios.join(', '),
          `Created ${createdFolios.length} reservation(s) for ${guestName} (${checkIn} → ${checkOut}).`
        );
        message = `Created ${createdFolios.join(', ')} for ${guestName}${assignedRoomNos.length ? ` · Blocked Room(s): ${assignedRoomNos.join(', ')}` : ' (Unallocated)'}.`;
        break;
      }

      case 'update_reservation': {
        const res = store.reservations.find((r) => r.id === str(p.id, 64));
        if (!res) return json({ ok: false, error: 'Reservation not found.' }, 404);

        const nextCheckIn = str(p.checkIn, 20) || res.checkIn;
        const nextCheckOut = str(p.checkOut, 20) || res.checkOut;
        const nextRoomId = p.roomId === null ? null : p.roomId !== undefined ? str(p.roomId, 64) || null : res.roomId;

        if (nextRoomId && nextRoomId !== res.roomId) {
          const room = store.rooms.find((rm) => rm.id === nextRoomId);
          if (!room) return json({ ok: false, error: 'Target room not found.' }, 400);
          if (!store.settings.allowOverbooking && !room.isPseudo && !isRoomFree(store, nextRoomId, nextCheckIn, nextCheckOut, res.id)) {
            return json({ ok: false, error: `Room ${room.number} is unavailable for the selected dates.` }, 409);
          }
          // Release old room if occupied
          if (res.status === 'In House' && res.roomId) {
            const oldRm = store.rooms.find((rm) => rm.id === res.roomId);
            if (oldRm && !oldRm.isPseudo) oldRm.occStatus = 'Vacant';
          }
          if (res.status === 'In House' && !room.isPseudo) room.occStatus = 'Occupied';
          res.roomId = nextRoomId;
          res.categoryId = room.categoryId;
        }

        res.checkIn = nextCheckIn;
        res.checkOut = nextCheckOut;
        res.nights = diffNights(nextCheckIn, nextCheckOut);
        if (p.categoryId && !nextRoomId) res.categoryId = str(p.categoryId, 64) as RoomCategoryId;
        if (p.source) res.source = str(p.source, 40) as BookingSource;
        if (p.acPreference === 'AC' || p.acPreference === 'Non-AC') res.acPreference = p.acPreference;
        if (p.collectionType === 'Hotel Collect' || p.collectionType === 'OTA Collect') res.collectionType = p.collectionType;
        if (p.bookingType) res.bookingType = str(p.bookingType, 20) as BookingType;
        if (p.marketSegment) res.marketSegment = str(p.marketSegment, 40) as PmsReservation['marketSegment'];
        if (p.mealPlan) res.mealPlan = str(p.mealPlan, 8) as MealPlanCode;
        if (p.timingPolicy !== undefined) res.timingPolicy = str(p.timingPolicy, 100);
        if (p.adults !== undefined) res.adults = Math.max(1, Math.round(num(p.adults, res.adults)));
        if (p.children !== undefined) res.children = Math.max(0, Math.round(num(p.children, res.children)));
        if (p.ratePerNight !== undefined) res.ratePerNight = Math.max(0, num(p.ratePerNight, res.ratePerNight));
        if (p.gstMode === 'AUTO' || p.gstMode === '0' || p.gstMode === '5' || p.gstMode === '18') res.gstMode = p.gstMode;
        if (p.companyName !== undefined) res.companyName = str(p.companyName, 120) || undefined;
        if (p.companyGstin !== undefined) res.companyGstin = str(p.companyGstin, 32) || undefined;
        if (p.tpaVoucher !== undefined) res.tpaVoucher = str(p.tpaVoucher, 64) || undefined;
        if (p.arrivalInfo !== undefined) res.arrivalInfo = str(p.arrivalInfo, 160) || undefined;
        if (p.alerts !== undefined) res.alerts = str(p.alerts, 200) || undefined;
        if (p.needTemplePickup !== undefined) res.needTemplePickup = Boolean(p.needTemplePickup);
        if (p.needExtraBed !== undefined) res.needExtraBed = Boolean(p.needExtraBed);

        if (p.guestName !== undefined) res.guest.name = str(p.guestName, 120) || res.guest.name;
        if (p.guestPhone !== undefined) res.guest.phone = str(p.guestPhone, 24);
        if (p.guestEmail !== undefined) res.guest.email = str(p.guestEmail, 160) || undefined;
        if (p.address !== undefined) res.guest.address = str(p.address, 240) || undefined;
        if (p.city !== undefined) res.guest.city = str(p.city, 80) || undefined;
        if (p.state !== undefined) res.guest.state = str(p.state, 80) || undefined;
        if (p.zipCode !== undefined) res.guest.zipCode = str(p.zipCode, 16) || undefined;
        if (p.nationality !== undefined) res.guest.nationality = str(p.nationality, 60) || undefined;
        if (p.idType !== undefined) res.guest.idType = str(p.idType, 32) as PmsReservation['guest']['idType'];
        if (p.idNumber !== undefined) res.guest.idNumber = str(p.idNumber, 64) || undefined;
        if (p.guestGstin !== undefined) res.guest.gstin = str(p.guestGstin, 32) || undefined;
        if (p.isVip !== undefined) res.guest.isVip = Boolean(p.isVip);

        // Update first Room Tariff line if requested
        if (p.updateTariffLine) {
          const tariffLine = res.folioItems.find((fi) => fi.category === 'Room Tariff');
          if (tariffLine) {
            tariffLine.rate = res.ratePerNight;
            tariffLine.qty = res.nights;
            tariffLine.taxRate = getEffectiveGstRate(res.ratePerNight, res.gstMode);
          }
        }

        res.updatedAt = new Date().toISOString();
        appendAudit(store, actor, 'UPDATE_RESERVATION', res.folioNo, `Updated reservation for ${res.guest.name}.`);
        message = `Updated ${res.folioNo}.`;
        break;
      }

      case 'transition_status': {
        const res = store.reservations.find((r) => r.id === str(p.id, 64));
        if (!res) return json({ ok: false, error: 'Reservation not found.' }, 404);
        const status = str(p.status, 32) as ReservationStatus;
        if (!VALID_RES_STATUSES.includes(status)) return json({ ok: false, error: 'Invalid status.' }, 400);

        const prev = res.status;
        res.status = status;
        res.updatedAt = new Date().toISOString();

        const room = res.roomId ? store.rooms.find((rm) => rm.id === res.roomId) : undefined;
        if (room && !room.isPseudo) {
          if (status === 'In House') {
            room.occStatus = 'Occupied';
          } else if (status === 'Checked Out') {
            room.occStatus = 'Vacant';
            room.hkStatus = 'Dirty';
            if (!res.invoiceNo) res.invoiceNo = `PSE-TAX-${store.nextInvoiceSeq++}`;
          } else if (status === 'Cancelled' || status === 'No Show') {
            if (prev === 'In House') room.occStatus = 'Vacant';
          }
        } else if (status === 'Checked Out' && !res.invoiceNo) {
          res.invoiceNo = `PSE-TAX-${store.nextInvoiceSeq++}`;
        }

        appendAudit(store, actor, 'STATUS_CHANGE', res.folioNo, `${prev} → ${status} (${res.guest.name})`);
        message = `${res.folioNo} marked as ${status}.`;
        break;
      }

      case 'bulk_check_in': {
        const ids = Array.isArray(p.ids) ? p.ids.map((i) => str(i, 64)) : [];
        let count = 0;
        for (const id of ids) {
          const res = store.reservations.find((r) => r.id === id);
          if (res && (res.status === 'Arrival' || res.status === 'Pending')) {
            res.status = 'In House';
            res.updatedAt = new Date().toISOString();
            const room = res.roomId ? store.rooms.find((rm) => rm.id === res.roomId) : undefined;
            if (room && !room.isPseudo) room.occStatus = 'Occupied';
            count++;
          }
        }
        appendAudit(store, actor, 'BULK_CHECK_IN', 'Reservations', `Bulk checked in ${count} reservation(s).`);
        message = `Checked in ${count} reservation(s).`;
        break;
      }

      case 'change_room': {
        const res = store.reservations.find((r) => r.id === str(p.id, 64));
        if (!res) return json({ ok: false, error: 'Reservation not found.' }, 404);
        const newRoomId = str(p.newRoomId, 64);
        const newRoom = store.rooms.find((rm) => rm.id === newRoomId);
        if (!newRoom) return json({ ok: false, error: 'Target room not found.' }, 404);
        if (!store.settings.allowOverbooking && !newRoom.isPseudo && !isRoomFree(store, newRoomId, res.checkIn, res.checkOut, res.id)) {
          return json({ ok: false, error: `Room ${newRoom.number} is not free for these dates.` }, 409);
        }
        const oldRoom = res.roomId ? store.rooms.find((rm) => rm.id === res.roomId) : undefined;
        if (oldRoom && !oldRoom.isPseudo && res.status === 'In House') {
          oldRoom.occStatus = 'Vacant';
          oldRoom.hkStatus = 'Dirty';
        }
        res.roomId = newRoom.id;
        res.categoryId = newRoom.categoryId;
        if (!newRoom.isPseudo && res.status === 'In House') {
          newRoom.occStatus = 'Occupied';
        }
        res.updatedAt = new Date().toISOString();
        appendAudit(store, actor, 'CHANGE_ROOM', res.folioNo, `${oldRoom?.number || 'Unallocated'} → ${newRoom.number}`);
        message = `Moved ${res.folioNo} to room ${newRoom.number}.`;
        break;
      }

      case 'deallocate_room': {
        const res = store.reservations.find((r) => r.id === str(p.id, 64));
        if (!res) return json({ ok: false, error: 'Reservation not found.' }, 404);
        const oldRoom = res.roomId ? store.rooms.find((rm) => rm.id === res.roomId) : undefined;
        if (oldRoom && !oldRoom.isPseudo && res.status === 'In House') oldRoom.occStatus = 'Vacant';
        res.roomId = null;
        res.updatedAt = new Date().toISOString();
        appendAudit(store, actor, 'DEALLOCATE_ROOM', res.folioNo, `Released room ${oldRoom?.number || ''}`);
        message = `Room deallocated from ${res.folioNo}.`;
        break;
      }

      case 'update_room_hk': {
        const room = store.rooms.find((rm) => rm.id === str(p.roomId, 64));
        const hk = str(p.hkStatus, 20) as HousekeepingStatus;
        if (!room || !VALID_HK.includes(hk)) return json({ ok: false, error: 'Invalid room or HK status.' }, 400);
        room.hkStatus = hk;
        appendAudit(store, actor, 'HK_STATUS', `Room ${room.number}`, `Housekeeping → ${hk}`);
        message = `Room ${room.number} HK set to ${hk}.`;
        break;
      }

      case 'update_room_status': {
        const room = store.rooms.find((rm) => rm.id === str(p.roomId, 64));
        const occ = str(p.occStatus, 20) as RoomOccupancyStatus;
        if (!room || !VALID_OCC.includes(occ)) return json({ ok: false, error: 'Invalid room or occupancy status.' }, 400);
        room.occStatus = occ;
        appendAudit(store, actor, 'ROOM_STATUS', `Room ${room.number}`, `Occupancy → ${occ}`);
        message = `Room ${room.number} marked ${occ}.`;
        break;
      }

      case 'save_room': {
        const roomNumber = str(p.number, 24);
        if (!roomNumber) return json({ ok: false, error: 'Room number is required.' }, 400);
        const existingId = str(p.id, 64);
        const catId = (str(p.categoryId, 64) || 'standard-room') as RoomCategoryId;
        const catMeta = getCategoryMeta(catId);
        if (existingId) {
          const room = store.rooms.find((r) => r.id === existingId);
          if (!room) return json({ ok: false, error: 'Room not found.' }, 404);
          room.number = roomNumber;
          room.name = str(p.name, 80) || `${roomNumber} · ${catMeta.shortName}`;
          room.floor = str(p.floor, 40) || room.floor;
          room.categoryId = catId;
          room.baseRate = Math.max(0, num(p.baseRate, catMeta.baseRate));
          room.maxGuests = Math.max(0, Math.round(num(p.maxGuests, catMeta.maxGuests)));
          room.isAC = Boolean(p.isAC);
          room.active = p.active === undefined ? room.active : Boolean(p.active);
          room.notes = str(p.notes, 200) || undefined;
          appendAudit(store, actor, 'EDIT_ROOM', `Room ${room.number}`, `Updated room configuration.`);
        } else {
          const newRoom: PmsRoom = {
            id: `room-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            number: roomNumber,
            name: str(p.name, 80) || `${roomNumber} · ${catMeta.shortName}`,
            floor: str(p.floor, 40) || '1st Floor',
            categoryId: catId,
            baseRate: Math.max(0, num(p.baseRate, catMeta.baseRate)),
            maxGuests: Math.max(1, Math.round(num(p.maxGuests, catMeta.maxGuests))),
            isAC: p.isAC === undefined ? true : Boolean(p.isAC),
            isPseudo: false,
            active: true,
            hkStatus: 'Inspected',
            occStatus: 'Vacant',
            notes: str(p.notes, 200) || undefined,
          };
          store.rooms.push(newRoom);
          appendAudit(store, actor, 'ADD_ROOM', `Room ${newRoom.number}`, `Added new physical room.`);
        }
        message = `Saved room ${roomNumber}.`;
        break;
      }

      case 'create_block': {
        const roomId = str(p.roomId, 64);
        const room = store.rooms.find((r) => r.id === roomId);
        if (!room) return json({ ok: false, error: 'Room not found.' }, 404);
        const startDate = datePart(str(p.startDate, 20) || todayISO());
        const endDate = datePart(str(p.endDate, 20) || startDate);
        if (endDate < startDate) return json({ ok: false, error: 'End date must be on or after start date.' }, 400);
        const block: RoomBlock = {
          id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          roomId,
          type: p.type === 'OOS' ? 'OOS' : 'OOO',
          startDate,
          endDate,
          blockInventory: p.blockInventory === undefined ? true : Boolean(p.blockInventory),
          remarks: str(p.remarks, 240) || 'Maintenance / inspection',
          createdAt: new Date().toISOString(),
          createdBy: actor,
        };
        store.blocks.unshift(block);
        appendAudit(store, actor, 'CREATE_BLOCK', `Room ${room.number}`, `${block.type} ${startDate} → ${endDate}: ${block.remarks}`);
        message = `Room ${room.number} marked ${block.type} (${startDate} to ${endDate}).`;
        break;
      }

      case 'delete_block': {
        const id = str(p.id, 64);
        store.blocks = store.blocks.filter((b) => b.id !== id);
        appendAudit(store, actor, 'REMOVE_BLOCK', id, 'Removed OOO/OOS room block.');
        message = 'Room block removed.';
        break;
      }

      case 'add_folio_item': {
        const res = store.reservations.find((r) => r.id === str(p.reservationId, 64));
        if (!res) return json({ ok: false, error: 'Reservation not found.' }, 404);
        const description = str(p.description, 160);
        if (!description) return json({ ok: false, error: 'Charge description required.' }, 400);
        const item: FolioLineItem = {
          id: `fi-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          date: datePart(str(p.date, 20) || todayISO()),
          category: (str(p.category, 32) || 'Add-on') as FolioLineItem['category'],
          description,
          rate: Math.max(0, num(p.rate, 0)),
          qty: Math.max(1, num(p.qty, 1)),
          discount: Math.max(0, num(p.discount, 0)),
          taxRate: Math.max(0, num(p.taxRate, 5)),
          createdAt: new Date().toISOString(),
          createdBy: actor,
        };
        res.folioItems.push(item);
        res.updatedAt = new Date().toISOString();
        appendAudit(store, actor, 'ADD_CHARGE', res.folioNo, `${item.description} (₹${item.rate} × ${item.qty})`);
        message = 'Charge posted to folio.';
        break;
      }

      case 'remove_folio_item': {
        const res = store.reservations.find((r) => r.id === str(p.reservationId, 64));
        if (!res) return json({ ok: false, error: 'Reservation not found.' }, 404);
        res.folioItems = res.folioItems.filter((fi) => fi.id !== str(p.itemId, 64));
        res.updatedAt = new Date().toISOString();
        appendAudit(store, actor, 'REMOVE_CHARGE', res.folioNo, `Removed charge line.`);
        message = 'Charge removed.';
        break;
      }

      case 'batch_post_charge': {
        const reservationIds = Array.isArray(p.reservationIds)
          ? p.reservationIds.map((id) => str(id, 64))
          : [];
        const description = str(p.description, 160);
        const rate = Math.max(0, num(p.rate, 0));
        const perAdult = Boolean(p.perAdult);
        const taxRate = Math.max(0, num(p.taxRate, 5));
        const category = (str(p.category, 32) || 'Add-on') as FolioLineItem['category'];
        if (!description || reservationIds.length === 0) {
          return json({ ok: false, error: 'Select rooms and enter a charge description.' }, 400);
        }
        let posted = 0;
        for (const id of reservationIds) {
          const res = store.reservations.find((r) => r.id === id);
          if (!res) continue;
          res.folioItems.push({
            id: `fi-bp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            date: datePart(str(p.date, 20) || todayISO()),
            category,
            description,
            rate,
            qty: perAdult ? Math.max(1, res.adults) : Math.max(1, num(p.qty, 1)),
            discount: 0,
            taxRate,
            createdAt: new Date().toISOString(),
            createdBy: actor,
          });
          res.updatedAt = new Date().toISOString();
          posted++;
        }
        appendAudit(store, actor, 'BATCH_POST', 'Folios', `Posted "${description}" to ${posted} folio(s).`);
        message = `Posted "${description}" to ${posted} room folio(s).`;
        break;
      }

      case 'add_payment':
      case 'add_refund': {
        const res = store.reservations.find((r) => r.id === str(p.reservationId, 64));
        if (!res) return json({ ok: false, error: 'Reservation not found.' }, 404);
        const amount = Math.max(0, num(p.amount, 0));
        if (amount <= 0) return json({ ok: false, error: 'Amount must be greater than zero.' }, 400);
        const mode = (str(p.mode, 32) || 'Cash') as PaymentMode;
        const type = action === 'add_refund' ? 'refund' : 'payment';
        res.payments.push({
          id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          date: str(p.date, 24) || new Date().toISOString(),
          amount,
          type,
          mode,
          reference: str(p.reference, 80) || undefined,
          note: str(p.note, 200) || undefined,
          recordedBy: actor,
        });
        res.updatedAt = new Date().toISOString();

        // Mirror cash payments/refunds into Cash Flow ledger automatically when requested
        if (mode === 'Cash' && p.recordCashFlow !== false) {
          store.cashFlow.unshift({
            id: `cf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            date: todayISO(),
            type: type === 'payment' ? 'IN' : 'OUT',
            amount,
            mode: 'Cash',
            personName: res.guest.name,
            phone: res.guest.phone,
            category: type === 'payment' ? 'Guest Payment' : 'Guest Refund',
            description: `${res.folioNo} · ${str(p.note, 120) || (type === 'payment' ? 'Stay Payment' : 'Refund')}`,
            createdAt: new Date().toISOString(),
            createdBy: actor,
          });
        }

        appendAudit(store, actor, type === 'payment' ? 'PAYMENT' : 'REFUND', res.folioNo, `₹${amount} via ${mode}`);
        message = `${type === 'payment' ? 'Payment' : 'Refund'} of ₹${amount.toLocaleString('en-IN')} recorded.`;
        break;
      }

      case 'apply_folio_discount': {
        const res = store.reservations.find((r) => r.id === str(p.reservationId, 64));
        if (!res) return json({ ok: false, error: 'Reservation not found.' }, 404);
        const amount = Math.max(0, num(p.amount, 0));
        const target = res.folioItems.find((fi) => fi.category === 'Room Tariff') ?? res.folioItems[0];
        if (!target) return json({ ok: false, error: 'No folio items to discount.' }, 400);
        target.discount = amount;
        res.updatedAt = new Date().toISOString();
        appendAudit(store, actor, 'DISCOUNT', res.folioNo, `Set discount to ₹${amount}.`);
        message = `Discount of ₹${amount.toLocaleString('en-IN')} applied.`;
        break;
      }

      case 'add_comment': {
        const res = store.reservations.find((r) => r.id === str(p.reservationId, 64));
        if (!res) return json({ ok: false, error: 'Reservation not found.' }, 404);
        const text = str(p.text, 400);
        if (!text) return json({ ok: false, error: 'Comment cannot be empty.' }, 400);
        res.comments.unshift({
          id: `cmt-${Date.now()}`,
          text,
          createdAt: new Date().toISOString(),
          createdBy: actor,
        });
        appendAudit(store, actor, 'COMMENT', res.folioNo, text.slice(0, 80));
        message = 'Note added.';
        break;
      }

      case 'create_task': {
        const title = str(p.title, 140);
        if (!title) return json({ ok: false, error: 'Task title is required.' }, 400);
        const rm = p.roomId ? store.rooms.find((r) => r.id === str(p.roomId, 64)) : undefined;
        const task: FrontDeskTask = {
          id: `tsk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          requestNo: `REQ-${store.nextTaskSeq++}`,
          category: (str(p.category, 40) || 'Miscellaneous') as FrontDeskTaskCategory,
          roomId: rm?.id,
          roomNumber: rm?.number || str(p.roomNumber, 20) || undefined,
          guestName: str(p.guestName, 120) || undefined,
          guestPhone: str(p.guestPhone, 24) || undefined,
          title,
          details: str(p.details, 300) || undefined,
          priority: (['Low', 'Normal', 'High', 'Urgent'].includes(str(p.priority)) ? str(p.priority) : 'Normal') as FrontDeskTask['priority'],
          status: 'Open',
          dueTime: str(p.dueTime, 32) || undefined,
          assignedTo: str(p.assignedTo, 80) || undefined,
          createdAt: new Date().toISOString(),
          createdBy: actor,
        };
        store.tasks.unshift(task);
        appendAudit(store, actor, 'CREATE_TASK', task.requestNo, `${task.category}: ${task.title}`);
        message = `Created request ${task.requestNo}.`;
        break;
      }

      case 'update_task_status': {
        const task = store.tasks.find((t) => t.id === str(p.id, 64));
        const status = str(p.status, 24) as TaskStatus;
        if (!task || !VALID_TASK_STATUSES.includes(status)) return json({ ok: false, error: 'Invalid task/status.' }, 400);
        task.status = status;
        appendAudit(store, actor, 'TASK_STATUS', task.requestNo, `Status → ${status}`);
        message = `${task.requestNo} updated to ${status}.`;
        break;
      }

      case 'delete_task': {
        const id = str(p.id, 64);
        store.tasks = store.tasks.filter((t) => t.id !== id);
        message = 'Task deleted.';
        break;
      }

      case 'add_expense': {
        const title = str(p.title, 140);
        const amount = Math.max(0, num(p.amount, 0));
        if (!title) return json({ ok: false, error: 'Expense title is required.' }, 400);
        const category = (str(p.category, 40) || 'Misc Expense') as ExpenseCategory;
        const paidStatus: 'Paid' | 'Pending' = p.paidStatus === 'Pending' ? 'Pending' : 'Paid';
        const mode = (str(p.mode, 32) || 'Cash') as PaymentMode;
        const date = datePart(str(p.date, 20) || todayISO());
        const exp: ConsolidatedExpense = {
          id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          date,
          category,
          title,
          vendor: str(p.vendor, 100) || undefined,
          roomNumber: str(p.roomNumber, 24) || undefined,
          quantity: p.quantity !== undefined && num(p.quantity, 0) > 0 ? num(p.quantity, 0) : undefined,
          unitLabel: str(p.unitLabel, 20) || undefined,
          amount,
          mode,
          paidStatus,
          laundryStatus: category === 'Laundry' ? ((str(p.laundryStatus, 24) || 'Sent to Laundry') as LaundryStatus) : undefined,
          notes: str(p.notes, 240) || undefined,
          createdAt: new Date().toISOString(),
          createdBy: actor,
        };
        store.expenses.unshift(exp);

        // Auto-record Paid Cash expenses in Cash Drawer (Cash Flow OUT)
        if (paidStatus === 'Paid' && amount > 0 && mode === 'Cash') {
          store.cashFlow.unshift({
            id: `cf-exp-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            date,
            type: 'OUT',
            amount,
            mode: 'Cash',
            personName: exp.vendor || category,
            category,
            description: `${title}${exp.roomNumber ? ` (Room ${exp.roomNumber})` : ''}`,
            createdAt: new Date().toISOString(),
            createdBy: actor,
          });
        }
        appendAudit(store, actor, 'ADD_EXPENSE', category, `${title} — ₹${amount} (${paidStatus})`);
        message = `Logged ${category} expense: ${title}.`;
        break;
      }

      case 'update_expense': {
        const exp = store.expenses.find((e) => e.id === str(p.id, 64));
        if (!exp) return json({ ok: false, error: 'Expense not found.' }, 404);
        if (p.paidStatus === 'Paid' || p.paidStatus === 'Pending') exp.paidStatus = p.paidStatus;
        if (p.laundryStatus) exp.laundryStatus = str(p.laundryStatus, 24) as LaundryStatus;
        if (p.amount !== undefined) exp.amount = Math.max(0, num(p.amount, exp.amount));
        appendAudit(store, actor, 'UPDATE_EXPENSE', exp.category, `Updated ${exp.title}`);
        message = `Updated ${exp.title}.`;
        break;
      }

      case 'delete_expense': {
        store.expenses = store.expenses.filter((e) => e.id !== str(p.id, 64));
        message = 'Expense removed.';
        break;
      }

      case 'add_cashflow': {
        const amount = Math.max(0, num(p.amount, 0));
        if (amount <= 0) return json({ ok: false, error: 'Amount must be greater than zero.' }, 400);
        const entry: CashFlowEntry = {
          id: `cf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          date: datePart(str(p.date, 20) || todayISO()),
          type: p.type === 'OUT' ? 'OUT' : 'IN',
          amount,
          mode: (str(p.mode, 32) || 'Cash') as PaymentMode,
          personName: str(p.personName, 120) || 'Front Desk',
          phone: str(p.phone, 24) || undefined,
          category: str(p.category, 60) || 'General',
          description: str(p.description, 240) || '',
          createdAt: new Date().toISOString(),
          createdBy: actor,
        };
        store.cashFlow.unshift(entry);
        appendAudit(store, actor, 'CASH_FLOW', entry.type, `₹${amount} · ${entry.category} (${entry.personName})`);
        message = 'Cash flow entry recorded.';
        break;
      }

      case 'delete_cashflow': {
        store.cashFlow = store.cashFlow.filter((c) => c.id !== str(p.id, 64));
        message = 'Cash flow entry removed.';
        break;
      }

      case 'toggle_stop_sell': {
        const date = datePart(str(p.date, 20) || todayISO());
        const categoryId = str(p.categoryId, 64) as RoomCategoryId;
        const stopSell = Boolean(p.stopSell);
        if (!store.dailyMatrix[date]) store.dailyMatrix[date] = {};
        store.dailyMatrix[date][categoryId] = {
          ...(store.dailyMatrix[date][categoryId] || {}),
          stopSell,
        };
        appendAudit(store, actor, 'STOP_SELL', categoryId, `${date} → ${stopSell ? 'STOP SELL ON' : 'OPEN'}`);
        message = `${getCategoryMeta(categoryId).shortName} on ${date} is now ${stopSell ? 'Stop Sell' : 'Open'}.`;
        break;
      }

      case 'bulk_rate_update': {
        const startDate = datePart(str(p.startDate, 20) || todayISO());
        const endDate = datePart(str(p.endDate, 20) || startDate);
        const categoryId = str(p.categoryId, 64);
        const rateOverride = p.rateOverride !== undefined && p.rateOverride !== '' ? Math.max(0, num(p.rateOverride, 0)) : undefined;
        const stopSell = p.stopSell === undefined ? undefined : Boolean(p.stopSell);

        const targetCats: RoomCategoryId[] =
          categoryId === 'ALL'
            ? ['budget-room', 'standard-room', 'deluxe-king-room', 'superior-terrace-1bhk', 'family-double-2bhk']
            : [categoryId as RoomCategoryId];

        let cur = startDate;
        let days = 0;
        while (cur <= endDate && days < 180) {
          if (!store.dailyMatrix[cur]) store.dailyMatrix[cur] = {};
          for (const c of targetCats) {
            store.dailyMatrix[cur][c] = {
              ...(store.dailyMatrix[cur][c] || {}),
              ...(rateOverride !== undefined ? { rateOverride } : {}),
              ...(stopSell !== undefined ? { stopSell } : {}),
            };
          }
          cur = addDaysISO(cur, 1);
          days++;
        }
        appendAudit(store, actor, 'BULK_RATE_UPDATE', categoryId, `${startDate} → ${endDate} (${days} days)`);
        message = `Updated ${days} day(s) across ${targetCats.length} room type(s).`;
        break;
      }

      case 'save_rate_plan': {
        const id = str(p.id, 64);
        const plan: RatePlan = {
          id: id || `rp-${Date.now()}`,
          code: str(p.code, 24).toUpperCase() || 'PLAN',
          name: str(p.name, 80) || 'Rate Plan',
          categoryId: (str(p.categoryId, 64) || 'standard-room') as RoomCategoryId,
          mealPlan: (['EP', 'CP', 'MAP', 'AP'].includes(str(p.mealPlan)) ? str(p.mealPlan) : 'EP') as MealPlanCode,
          baseRate: Math.max(0, num(p.baseRate, 0)),
          extraAdultRate: Math.max(0, num(p.extraAdultRate, 500)),
          active: p.active === undefined ? true : Boolean(p.active),
        };
        const idx = store.ratePlans.findIndex((r) => r.id === plan.id);
        if (idx >= 0) store.ratePlans[idx] = plan;
        else store.ratePlans.push(plan);
        message = `Saved rate plan ${plan.code}.`;
        break;
      }

      case 'save_product': {
        const prod: ExtraProduct = {
          id: str(p.id, 64) || `prod-${Date.now()}`,
          name: str(p.name, 100) || 'Extra Charge',
          category: (str(p.category, 32) || 'Add-on') as FolioLineItem['category'],
          price: Math.max(0, num(p.price, 0)),
          taxRate: Math.max(0, num(p.taxRate, 5)),
          active: p.active === undefined ? true : Boolean(p.active),
        };
        const idx = store.products.findIndex((x) => x.id === prod.id);
        if (idx >= 0) store.products[idx] = prod;
        else store.products.push(prod);
        message = `Saved product "${prod.name}".`;
        break;
      }

      case 'delete_product': {
        store.products = store.products.filter((x) => x.id !== str(p.id, 64));
        message = 'Product deleted.';
        break;
      }

      case 'save_discount': {
        const disc: DiscountRule = {
          id: str(p.id, 64) || `disc-${Date.now()}`,
          code: str(p.code, 32).toUpperCase() || 'DISC',
          name: str(p.name, 100) || 'Discount',
          type: p.type === 'flat' ? 'flat' : 'percent',
          value: Math.max(0, num(p.value, 0)),
          scope: p.scope === 'SELECTED NIGHTS' ? 'SELECTED NIGHTS' : 'OVERALL',
          active: p.active === undefined ? true : Boolean(p.active),
        };
        const idx = store.discounts.findIndex((x) => x.id === disc.id);
        if (idx >= 0) store.discounts[idx] = disc;
        else store.discounts.push(disc);
        message = `Saved discount ${disc.code}.`;
        break;
      }

      case 'delete_discount': {
        store.discounts = store.discounts.filter((x) => x.id !== str(p.id, 64));
        message = 'Discount deleted.';
        break;
      }

      case 'save_tpa': {
        const tpa: TpaPartner = {
          id: str(p.id, 64) || `tpa-${Date.now()}`,
          name: str(p.name, 120) || 'Travel Partner',
          sourceCode: str(p.sourceCode, 40) || 'TPA / Agent',
          contactName: str(p.contactName, 80),
          phone: str(p.phone, 24),
          email: str(p.email, 160) || undefined,
          state: str(p.state, 60) || undefined,
          commissionPct: Math.max(0, Math.min(100, num(p.commissionPct, 0))),
          gstin: str(p.gstin, 32) || undefined,
          notes: str(p.notes, 240) || undefined,
        };
        const idx = store.tpas.findIndex((x) => x.id === tpa.id);
        if (idx >= 0) store.tpas[idx] = tpa;
        else store.tpas.push(tpa);
        message = `Saved partner "${tpa.name}".`;
        break;
      }

      case 'delete_tpa': {
        store.tpas = store.tpas.filter((x) => x.id !== str(p.id, 64));
        message = 'Partner deleted.';
        break;
      }

      case 'save_ota_policies': {
        const policiesRaw = Array.isArray(p.policies) ? p.policies : [];
        const sanitized: OtaPayoutPolicy[] = policiesRaw.map((raw) => {
          const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
          const payoutBase: OtaPayoutPolicy['payoutBase'] = item.payoutBase === 'Check-Out' ? 'Check-Out' : 'Check-In';
          const defaultCollection: CollectionType = item.defaultCollection === 'Hotel Collect' ? 'Hotel Collect' : 'OTA Collect';
          return {
            source: str(item.source, 40) as BookingSource,
            payoutBase,
            payoutDays: Math.max(0, Math.min(90, Math.round(num(item.payoutDays, 0)))),
            bufferDays: Math.max(0, Math.min(30, Math.round(num(item.bufferDays, 2)))),
            defaultCollection,
            commissionPct: Math.max(0, Math.min(100, num(item.commissionPct, 0))),
          };
        }).filter((x) => Boolean(x.source));
        store.settings.otaPolicies = sanitized;
        appendAudit(store, actor, 'OTA_POLICIES', 'Settings', `Updated ${sanitized.length} OTA payout settlement policies.`);
        message = 'OTA payout policies saved.';
        break;
      }

      case 'save_settings': {
        store.settings = {
          ...store.settings,
          defaultCheckInTime: str(p.defaultCheckInTime, 10) || store.settings.defaultCheckInTime,
          defaultCheckOutTime: str(p.defaultCheckOutTime, 10) || store.settings.defaultCheckOutTime,
          defaultTimingPolicy: str(p.defaultTimingPolicy, 120) || store.settings.defaultTimingPolicy,
          allowOverbooking:
            p.allowOverbooking === undefined ? store.settings.allowOverbooking : Boolean(p.allowOverbooking),
          is24HourOps: p.is24HourOps === undefined ? store.settings.is24HourOps : Boolean(p.is24HourOps),
          cancellationPolicy: str(p.cancellationPolicy, 300) || store.settings.cancellationPolicy,
          noShowCutoffTime: str(p.noShowCutoffTime, 10) || store.settings.noShowCutoffTime,
          webSyncCutoffDate:
            typeof p.webSyncCutoffDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.webSyncCutoffDate.trim())
              ? p.webSyncCutoffDate.trim()
              : store.settings.webSyncCutoffDate,
        };
        appendAudit(store, actor, 'UPDATE_SETTINGS', 'Property Settings', 'Updated operational settings.');
        message = 'Property settings saved.';
        break;
      }

      case 'complete_night_audit': {
        const bDate = datePart(str(p.businessDate, 20) || todayISO());
        const occupiedRooms = store.rooms.filter((r) => !r.isPseudo && r.occStatus === 'Occupied').length;
        const arrivalsRemaining = store.reservations.filter(
          (r) => (r.status === 'Arrival' || r.status === 'Pending') && datePart(r.checkIn) === bDate
        ).length;
        const checkoutsCompleted = store.reservations.filter(
          (r) => r.status === 'Checked Out' && datePart(r.checkOut) === bDate
        ).length;
        let revenuePosted = 0;
        let cashCollected = 0;
        let upiCollected = 0;
        for (const r of store.reservations) {
          if (r.status !== 'Cancelled' && r.status !== 'No Show' && datePart(r.checkIn) <= bDate && datePart(r.checkOut) >= bDate) {
            revenuePosted += computeFolioSummary(r).grandTotal;
          }
          for (const pay of r.payments) {
            if (pay.type === 'payment' && datePart(pay.date) === bDate) {
              if (pay.mode === 'Cash') cashCollected += pay.amount;
              if (pay.mode === 'UPI') upiCollected += pay.amount;
            }
          }
        }
        store.nightAudits.unshift({
          id: `na-${Date.now()}`,
          businessDate: bDate,
          completedAt: new Date().toISOString(),
          completedBy: actor,
          occupiedRooms,
          arrivalsRemaining,
          checkoutsCompleted,
          revenuePosted: Math.round(revenuePosted),
          cashCollected: Math.round(cashCollected),
          upiCollected: Math.round(upiCollected),
          notes: str(p.notes, 300) || undefined,
        });
        store.settings.lastAuditAt = new Date().toISOString();
        store.settings.lastBusinessDate = bDate;
        appendAudit(store, actor, 'NIGHT_AUDIT', bDate, `Completed night audit (${occupiedRooms} occupied).`);
        message = `Night Audit completed for ${bDate}.`;
        break;
      }

      default:
        return json({ ok: false, error: `Unknown PMS action: ${action}` }, 400);
    }

    await writePmsStore(store);
    return json({ ok: true, message, data: store });
  } catch (err) {
    console.error(`[pms POST ${action}] failed`, err);
    return json({ ok: false, error: 'Failed to process PMS action.' }, 500);
  }
}
