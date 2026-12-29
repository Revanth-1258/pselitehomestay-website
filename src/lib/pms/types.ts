// Shared client + server types and PS Elite Homestay seed data for /admin/pms.

export const PROPERTY_INFO = {
  name: 'PS Elite Homestay',
  legalName: 'PS Elite Homestay',
  tagline: 'Feels Like Home',
  addressLine1: '19-4-9/D/9A, STV Nagar, Air Bypass Road',
  addressLine2: 'Behind Jewelnidhi, Tirupati - 517501, Andhra Pradesh',
  fullAddress: 'STV Nagar, Air Bypass Road, Behind Jewelnidhi, Tirupati - 517501, Andhra Pradesh',
  city: 'Tirupati',
  state: 'Andhra Pradesh',
  pincode: '517501',
  phone: '+91 93927 39715',
  secondaryPhone: '+91 94403 11716',
  email: 'pselitehomestays@gmail.com',
  website: 'https://www.pselitehomestays.com',
  gstin: '37ASOPP1099G1Z7',
  sac: '996311',
  googleReviewUrl: 'https://g.page/r/CUrLKvmEc7ihEAE/review',
} as const;

export type RoomCategoryId =
  | 'budget-room'
  | 'standard-room'
  | 'deluxe-king-room'
  | 'superior-terrace-1bhk'
  | 'family-double-2bhk';

export interface RoomCategoryMeta {
  id: RoomCategoryId;
  name: string;
  shortName: string;
  baseRate: number;
  maxGuests: number;
  color: string;
  badgeBg: string;
  isPseudo?: boolean;
}

export const ROOM_CATEGORIES: RoomCategoryMeta[] = [
  {
    id: 'budget-room',
    name: 'Budget Room',
    shortName: 'Budget',
    baseRate: 1000,
    maxGuests: 2,
    color: '#059669',
    badgeBg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  {
    id: 'standard-room',
    name: 'Standard Room',
    shortName: 'Standard',
    baseRate: 1699,
    maxGuests: 2,
    color: '#2563EB',
    badgeBg: 'bg-blue-100 text-blue-800 border-blue-200',
  },
  {
    id: 'deluxe-king-room',
    name: 'Deluxe Room',
    shortName: 'Deluxe',
    baseRate: 2499,
    maxGuests: 3,
    color: '#B8860B',
    badgeBg: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  {
    id: 'superior-terrace-1bhk',
    name: 'Penthouse (1BHK)',
    shortName: 'Penthouse',
    baseRate: 2799,
    maxGuests: 4,
    color: '#7C3AED',
    badgeBg: 'bg-purple-100 text-purple-800 border-purple-200',
  },
  {
    id: 'family-double-2bhk',
    name: 'Family Room 2BHK',
    shortName: 'Family 2BHK',
    baseRate: 3499,
    maxGuests: 6,
    color: '#0F172A',
    badgeBg: 'bg-slate-200 text-slate-900 border-slate-300',
  },
];

export type HousekeepingStatus = 'Clean' | 'Dirty' | 'Inspected' | 'Pick Up';
export type RoomOccupancyStatus = 'Vacant' | 'Occupied';

export interface PmsRoom {
  id: string;
  number: string;
  name: string;
  floor: string;
  categoryId: RoomCategoryId;
  baseRate: number;
  maxGuests: number;
  isAC: boolean;
  isPseudo: boolean;
  active: boolean;
  hkStatus: HousekeepingStatus;
  occStatus: RoomOccupancyStatus;
  notes?: string;
}

/** Exact 16 physical rooms of PS Elite Homestay + 1 pseudo Pay Master room. */
export const DEFAULT_ROOMS: PmsRoom[] = [
  // Ground Floor
  { id: 'room-G1', number: 'G1', name: 'G1 · Budget Room', floor: 'Ground Floor', categoryId: 'budget-room', baseRate: 1000, maxGuests: 2, isAC: false, isPseudo: false, active: true, hkStatus: 'Inspected', occStatus: 'Vacant' },
  // 1st Floor
  { id: 'room-101', number: '101', name: '101 · Family 2BHK', floor: '1st Floor', categoryId: 'family-double-2bhk', baseRate: 3499, maxGuests: 6, isAC: true, isPseudo: false, active: true, hkStatus: 'Inspected', occStatus: 'Vacant' },
  { id: 'room-102', number: '102', name: '102 · Family 2BHK', floor: '1st Floor', categoryId: 'family-double-2bhk', baseRate: 3499, maxGuests: 6, isAC: true, isPseudo: false, active: true, hkStatus: 'Inspected', occStatus: 'Vacant' },
  { id: 'room-103', number: '103', name: '103 · Standard Room', floor: '1st Floor', categoryId: 'standard-room', baseRate: 1699, maxGuests: 2, isAC: true, isPseudo: false, active: true, hkStatus: 'Clean', occStatus: 'Vacant' },
  // 2nd Floor
  { id: 'room-201', number: '201', name: '201 · Family 2BHK', floor: '2nd Floor', categoryId: 'family-double-2bhk', baseRate: 3499, maxGuests: 6, isAC: true, isPseudo: false, active: true, hkStatus: 'Inspected', occStatus: 'Vacant' },
  { id: 'room-202', number: '202', name: '202 · Family 2BHK', floor: '2nd Floor', categoryId: 'family-double-2bhk', baseRate: 3499, maxGuests: 6, isAC: true, isPseudo: false, active: true, hkStatus: 'Clean', occStatus: 'Vacant' },
  { id: 'room-203', number: '203', name: '203 · Standard Room', floor: '2nd Floor', categoryId: 'standard-room', baseRate: 1699, maxGuests: 2, isAC: true, isPseudo: false, active: true, hkStatus: 'Inspected', occStatus: 'Vacant' },
  // 3rd Floor
  { id: 'room-301', number: '301', name: '301 · Family 2BHK', floor: '3rd Floor', categoryId: 'family-double-2bhk', baseRate: 3499, maxGuests: 6, isAC: true, isPseudo: false, active: true, hkStatus: 'Inspected', occStatus: 'Vacant' },
  { id: 'room-302', number: '302', name: '302 · Family 2BHK', floor: '3rd Floor', categoryId: 'family-double-2bhk', baseRate: 3499, maxGuests: 6, isAC: true, isPseudo: false, active: true, hkStatus: 'Clean', occStatus: 'Vacant' },
  { id: 'room-303', number: '303', name: '303 · Standard Room', floor: '3rd Floor', categoryId: 'standard-room', baseRate: 1699, maxGuests: 2, isAC: true, isPseudo: false, active: true, hkStatus: 'Inspected', occStatus: 'Vacant' },
  // 4th Floor
  { id: 'room-401', number: '401', name: '401 · Deluxe Room', floor: '4th Floor', categoryId: 'deluxe-king-room', baseRate: 2499, maxGuests: 3, isAC: true, isPseudo: false, active: true, hkStatus: 'Inspected', occStatus: 'Vacant' },
  { id: 'room-402', number: '402', name: '402 · Deluxe Room', floor: '4th Floor', categoryId: 'deluxe-king-room', baseRate: 2499, maxGuests: 3, isAC: true, isPseudo: false, active: true, hkStatus: 'Clean', occStatus: 'Vacant' },
  { id: 'room-403', number: '403', name: '403 · Deluxe Room', floor: '4th Floor', categoryId: 'deluxe-king-room', baseRate: 2499, maxGuests: 3, isAC: true, isPseudo: false, active: true, hkStatus: 'Inspected', occStatus: 'Vacant' },
  { id: 'room-404', number: '404', name: '404 · Deluxe Room', floor: '4th Floor', categoryId: 'deluxe-king-room', baseRate: 2499, maxGuests: 3, isAC: true, isPseudo: false, active: true, hkStatus: 'Inspected', occStatus: 'Vacant' },
  { id: 'room-405', number: '405', name: '405 · Standard Room', floor: '4th Floor', categoryId: 'standard-room', baseRate: 1699, maxGuests: 2, isAC: true, isPseudo: false, active: true, hkStatus: 'Clean', occStatus: 'Vacant' },
  // 5th Floor
  { id: 'room-501', number: '501', name: '501 · Penthouse', floor: '5th Floor', categoryId: 'superior-terrace-1bhk', baseRate: 2799, maxGuests: 4, isAC: true, isPseudo: false, active: true, hkStatus: 'Inspected', occStatus: 'Vacant' },
];

export type ReservationStatus =
  | 'Arrival'
  | 'In House'
  | 'Checked Out'
  | 'Pending'
  | 'No Show'
  | 'Cancelled';

export type BookingType = 'Individual' | 'Company' | 'TPA';

export type BookingSource =
  | 'Direct Website'
  | 'Walk-In'
  | 'Phone'
  | 'WhatsApp'
  | 'Booking.com'
  | 'MakeMyTrip'
  | 'Goibibo'
  | 'Agoda'
  | 'Airbnb'
  | 'Corporate'
  | 'TPA / Agent';

export const BOOKING_SOURCES: BookingSource[] = [
  'Direct Website',
  'Walk-In',
  'Phone',
  'WhatsApp',
  'Booking.com',
  'MakeMyTrip',
  'Goibibo',
  'Agoda',
  'Airbnb',
  'Corporate',
  'TPA / Agent',
];

export type MealPlanCode = 'EP' | 'CP' | 'MAP' | 'AP';

export type PaymentMode = 'Cash' | 'UPI' | 'Card' | 'Bank Transfer' | 'OTA Collect';

export const PAYMENT_MODES: PaymentMode[] = ['Cash', 'UPI', 'Card', 'Bank Transfer', 'OTA Collect'];

export interface FolioLineItem {
  id: string;
  date: string; // YYYY-MM-DD
  category: 'Room Tariff' | 'Extra Bed' | 'Add-on' | 'Early/Late' | 'Transport' | 'Laundry' | 'Misc';
  description: string;
  rate: number;
  qty: number;
  discount: number;
  taxRate: number; // e.g. 0, 5, 18
  createdAt: string;
  createdBy: string;
}

export interface PaymentRecord {
  id: string;
  date: string; // ISO string or YYYY-MM-DDTHH:mm
  amount: number;
  type: 'payment' | 'refund';
  mode: PaymentMode;
  reference?: string;
  note?: string;
  recordedBy: string;
}

export interface PmsComment {
  id: string;
  text: string;
  createdAt: string;
  createdBy: string;
}

export type GstMode = 'AUTO' | '0' | '5' | '18';

export type AcPreference = 'AC' | 'Non-AC';
export type CollectionType = 'Hotel Collect' | 'OTA Collect';

export interface OtaPayoutPolicy {
  source: BookingSource;
  payoutBase: 'Check-In' | 'Check-Out';
  payoutDays: number; // Days after base date when payout is expected
  bufferDays: number; // Extra bank reflection buffer days
  defaultCollection: CollectionType;
  commissionPct: number;
}

export const DEFAULT_OTA_POLICIES: OtaPayoutPolicy[] = [
  { source: 'Booking.com', payoutBase: 'Check-Out', payoutDays: 14, bufferDays: 3, defaultCollection: 'OTA Collect', commissionPct: 15 },
  { source: 'MakeMyTrip', payoutBase: 'Check-In', payoutDays: 3, bufferDays: 2, defaultCollection: 'OTA Collect', commissionPct: 18 },
  { source: 'Goibibo', payoutBase: 'Check-In', payoutDays: 3, bufferDays: 2, defaultCollection: 'OTA Collect', commissionPct: 18 },
  { source: 'Agoda', payoutBase: 'Check-Out', payoutDays: 7, bufferDays: 3, defaultCollection: 'OTA Collect', commissionPct: 18 },
  { source: 'Airbnb', payoutBase: 'Check-In', payoutDays: 1, bufferDays: 2, defaultCollection: 'OTA Collect', commissionPct: 14 },
  { source: 'Direct Website', payoutBase: 'Check-In', payoutDays: 0, bufferDays: 1, defaultCollection: 'Hotel Collect', commissionPct: 0 },
  { source: 'TPA / Agent', payoutBase: 'Check-Out', payoutDays: 7, bufferDays: 2, defaultCollection: 'OTA Collect', commissionPct: 10 },
];

export interface PmsReservation {
  id: string;
  folioNo: string;
  sourceBookingId?: string; // linked public website bookingId if imported
  groupId?: string;
  bookingType: BookingType;
  source: BookingSource;
  collectionType?: CollectionType; // 'Hotel Collect' | 'OTA Collect'
  acPreference?: AcPreference; // Guest-chosen 'AC' or 'Non-AC' regardless of room default
  marketSegment: 'Pilgrimage' | 'Family' | 'Leisure' | 'Business' | 'Wedding / Group' | 'OTA' | 'Other';
  companyName?: string;
  companyGstin?: string;
  tpaId?: string;
  tpaVoucher?: string;
  salesPerson?: string;
  status: ReservationStatus;
  roomId: string | null; // null if not yet allocated
  categoryId: RoomCategoryId;
  mealPlan: MealPlanCode;
  checkIn: string; // YYYY-MM-DDTHH:mm
  checkOut: string; // YYYY-MM-DDTHH:mm
  timingPolicy: string;
  nights: number;
  adults: number;
  children: number;
  isHouseUse?: boolean;
  needTemplePickup?: boolean;
  needExtraBed?: boolean;
  ratePerNight: number;
  gstMode: GstMode;
  invoiceNo?: string;
  guest: {
    salutation?: string;
    name: string;
    phone: string;
    email?: string;
    gender?: string;
    age?: string;
    nationality?: string;
    address?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    idType?: 'Aadhaar' | 'Passport' | 'Driving License' | 'Voter ID' | 'PAN' | '';
    idNumber?: string;
    gstin?: string;
    isVip?: boolean;
  };
  folioItems: FolioLineItem[];
  payments: PaymentRecord[];
  comments: PmsComment[];
  alerts?: string;
  arrivalInfo?: string; // e.g. train/flight/ETA
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface RoomBlock {
  id: string;
  roomId: string;
  type: 'OOO' | 'OOS'; // Out of Order / Out of Service
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD (inclusive)
  blockInventory: boolean;
  remarks: string;
  createdAt: string;
  createdBy: string;
}

export type FrontDeskTaskCategory =
  | 'Housekeeping'
  | 'Bell Boy'
  | 'Darshan / Cab Pickup'
  | 'Early/Late Request'
  | 'Room Upgrade'
  | 'Engineering'
  | 'Wake-Up Call'
  | 'Checkout Request'
  | 'Miscellaneous';

export const TASK_CATEGORIES: FrontDeskTaskCategory[] = [
  'Housekeeping',
  'Bell Boy',
  'Darshan / Cab Pickup',
  'Early/Late Request',
  'Room Upgrade',
  'Engineering',
  'Wake-Up Call',
  'Checkout Request',
  'Miscellaneous',
];

export type TaskStatus = 'Open' | 'In Progress' | 'Completed' | 'Cancelled';

export interface FrontDeskTask {
  id: string;
  requestNo: string;
  category: FrontDeskTaskCategory;
  roomId?: string;
  roomNumber?: string;
  guestName?: string;
  guestPhone?: string;
  title: string;
  details?: string;
  priority: 'Low' | 'Normal' | 'High' | 'Urgent';
  status: TaskStatus;
  dueTime?: string;
  assignedTo?: string;
  createdAt: string;
  createdBy: string;
}

export interface CashFlowEntry {
  id: string;
  date: string; // YYYY-MM-DD
  type: 'IN' | 'OUT';
  amount: number;
  mode: PaymentMode;
  personName: string;
  phone?: string;
  category: string;
  description: string;
  createdAt: string;
  createdBy: string;
}

export interface RatePlan {
  id: string;
  code: string;
  name: string;
  categoryId: RoomCategoryId;
  mealPlan: MealPlanCode;
  baseRate: number;
  extraAdultRate: number;
  active: boolean;
}

export interface ExtraProduct {
  id: string;
  name: string;
  category: FolioLineItem['category'];
  price: number;
  taxRate: number;
  active: boolean;
}

export interface DiscountRule {
  id: string;
  code: string;
  name: string;
  type: 'percent' | 'flat';
  value: number;
  scope: 'OVERALL' | 'SELECTED NIGHTS';
  active: boolean;
}

export interface TpaPartner {
  id: string;
  name: string;
  sourceCode: string;
  contactName: string;
  phone: string;
  email?: string;
  state?: string;
  commissionPct: number;
  gstin?: string;
  notes?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  entity: string;
  details: string;
}

export interface NightAuditRecord {
  id: string;
  businessDate: string; // YYYY-MM-DD
  completedAt: string;
  completedBy: string;
  occupiedRooms: number;
  arrivalsRemaining: number;
  checkoutsCompleted: number;
  revenuePosted: number;
  cashCollected: number;
  upiCollected: number;
  notes?: string;
}

export interface PmsSettings {
  defaultCheckInTime: string; // '12:00'
  defaultCheckOutTime: string; // '11:00'
  defaultTimingPolicy: string;
  allowOverbooking: boolean;
  is24HourOps: boolean;
  cancellationPolicy: string;
  noShowCutoffTime: string;
  lastAuditAt: string | null;
  lastBusinessDate: string | null;
  webSyncCutoffDate?: string; // Only import website bookings on/after YYYY-MM-DD
  otaPolicies?: OtaPayoutPolicy[];
}

/** Date -> RoomCategoryId -> { stopSell, rateOverride?, availableOverride? } */
export type DailyRateMatrix = Record<
  string,
  Partial<Record<RoomCategoryId, { stopSell?: boolean; rateOverride?: number; minLos?: number }>>
>;

export type ExpenseCategory =
  | 'Laundry'
  | 'Housekeeping Supplies'
  | 'Electricity / Water / Gas'
  | 'Maintenance / Repairs'
  | 'Staff / Salary / Food'
  | 'Cab / Auto / Darshan'
  | 'Amenities / Toiletries'
  | 'Internet / Cable'
  | 'Misc Expense';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Laundry',
  'Housekeeping Supplies',
  'Electricity / Water / Gas',
  'Maintenance / Repairs',
  'Staff / Salary / Food',
  'Cab / Auto / Darshan',
  'Amenities / Toiletries',
  'Internet / Cable',
  'Misc Expense',
];

export type LaundryStatus = 'Pending' | 'Sent to Laundry' | 'Ready' | 'Delivered';

export interface ConsolidatedExpense {
  id: string;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  title: string;
  vendor?: string;
  roomNumber?: string;
  quantity?: number;
  unitLabel?: string; // e.g. 'pcs', 'kg', 'items'
  amount: number;
  mode: PaymentMode;
  paidStatus: 'Paid' | 'Pending';
  laundryStatus?: LaundryStatus;
  notes?: string;
  createdAt: string;
  createdBy: string;
}

export interface PmsStoreData {
  rooms: PmsRoom[];
  reservations: PmsReservation[];
  blocks: RoomBlock[];
  tasks: FrontDeskTask[];
  expenses: ConsolidatedExpense[];
  cashFlow: CashFlowEntry[];
  ratePlans: RatePlan[];
  products: ExtraProduct[];
  discounts: DiscountRule[];
  tpas: TpaPartner[];
  dailyMatrix: DailyRateMatrix;
  nightAudits: NightAuditRecord[];
  auditLogs: AuditLogEntry[];
  settings: PmsSettings;
  nextFolioSeq: number;
  nextInvoiceSeq: number;
  nextTaskSeq: number;
  updatedAt: string;
}

export const DEFAULT_RATE_PLANS: RatePlan[] = [
  { id: 'rp-budget-ep', code: 'BUD-EP', name: 'Budget Room · Room Only', categoryId: 'budget-room', mealPlan: 'EP', baseRate: 1000, extraAdultRate: 400, active: true },
  { id: 'rp-std-ep', code: 'STD-EP', name: 'Standard AC · Room Only', categoryId: 'standard-room', mealPlan: 'EP', baseRate: 1699, extraAdultRate: 500, active: true },
  { id: 'rp-std-cp', code: 'STD-CP', name: 'Standard AC · w/ Breakfast', categoryId: 'standard-room', mealPlan: 'CP', baseRate: 1999, extraAdultRate: 600, active: true },
  { id: 'rp-dlx-ep', code: 'DLX-EP', name: 'Deluxe AC · Room Only', categoryId: 'deluxe-king-room', mealPlan: 'EP', baseRate: 2499, extraAdultRate: 600, active: true },
  { id: 'rp-dlx-cp', code: 'DLX-CP', name: 'Deluxe AC · w/ Breakfast', categoryId: 'deluxe-king-room', mealPlan: 'CP', baseRate: 2899, extraAdultRate: 700, active: true },
  { id: 'rp-pent-ep', code: 'PNT-EP', name: 'Penthouse 1BHK · Room Only', categoryId: 'superior-terrace-1bhk', mealPlan: 'EP', baseRate: 2799, extraAdultRate: 600, active: true },
  { id: 'rp-2bhk-ep', code: 'FAM-EP', name: 'Family 2BHK · Room Only', categoryId: 'family-double-2bhk', mealPlan: 'EP', baseRate: 3499, extraAdultRate: 600, active: true },
  { id: 'rp-2bhk-cp', code: 'FAM-CP', name: 'Family 2BHK · w/ Breakfast', categoryId: 'family-double-2bhk', mealPlan: 'CP', baseRate: 3999, extraAdultRate: 750, active: true },
];

export const DEFAULT_PRODUCTS: ExtraProduct[] = [
  { id: 'prod-extra-bed', name: 'Extra Bed / Mattress', category: 'Extra Bed', price: 500, taxRate: 5, active: true },
  { id: 'prod-early-ci', name: 'Early Check-In Charge', category: 'Early/Late', price: 500, taxRate: 5, active: true },
  { id: 'prod-late-co', name: 'Late Check-Out Charge', category: 'Early/Late', price: 500, taxRate: 5, active: true },
  { id: 'prod-darshan-cab', name: 'Tirumala / Alipiri Cab Pickup', category: 'Transport', price: 700, taxRate: 5, active: true },
  { id: 'prod-station-pick', name: 'Railway / Bus Stand Pickup', category: 'Transport', price: 300, taxRate: 0, active: true },
  { id: 'prod-laundry', name: 'Laundry Service', category: 'Laundry', price: 200, taxRate: 5, active: true },
  { id: 'prod-water', name: 'Water Bottle / Refreshments', category: 'Add-on', price: 100, taxRate: 5, active: true },
  { id: 'prod-damage', name: 'Room Damage / Breakdown Charge', category: 'Misc', price: 500, taxRate: 0, active: true },
];

export const DEFAULT_DISCOUNTS: DiscountRule[] = [
  { id: 'disc-pselite15', code: 'PSELITE15', name: 'VIP Direct Booking 15% Off', type: 'percent', value: 15, scope: 'OVERALL', active: true },
  { id: 'disc-pilgrim10', code: 'PILGRIM10', name: 'Pilgrim Special ₹1,000 Off', type: 'flat', value: 1000, scope: 'OVERALL', active: true },
];

export const DEFAULT_TPAS: TpaPartner[] = [
  { id: 'tpa-mmt', name: 'MakeMyTrip / Goibibo', sourceCode: 'MakeMyTrip', contactName: 'Extranet Desk', phone: '+91 93927 39715', commissionPct: 18, notes: 'Manual entry until channel manager is connected.' },
  { id: 'tpa-bdc', name: 'Booking.com', sourceCode: 'Booking.com', contactName: 'Extranet Desk', phone: '+91 93927 39715', commissionPct: 15, notes: 'Manual entry until channel manager is connected.' },
  { id: 'tpa-agoda', name: 'Agoda', sourceCode: 'Agoda', contactName: 'YCS Desk', phone: '+91 93927 39715', commissionPct: 18 },
  { id: 'tpa-airbnb', name: 'Airbnb', sourceCode: 'Airbnb', contactName: 'Host Portal', phone: '+91 93927 39715', commissionPct: 14 },
];

export const DEFAULT_SETTINGS: PmsSettings = {
  defaultCheckInTime: '12:00',
  defaultCheckOutTime: '11:00',
  defaultTimingPolicy: '24-Hour Flexible Check-In / Check-Out',
  allowOverbooking: false,
  is24HourOps: true,
  cancellationPolicy: 'Free cancellation up to 24 hours before check-in.',
  noShowCutoffTime: '22:00',
  lastAuditAt: null,
  lastBusinessDate: null,
  webSyncCutoffDate: '2026-12-30',
  otaPolicies: DEFAULT_OTA_POLICIES.map((p) => ({ ...p })),
};

export function createSeedPmsStore(): PmsStoreData {
  return {
    rooms: DEFAULT_ROOMS.map((r) => ({ ...r })),
    reservations: [],
    blocks: [],
    tasks: [],
    expenses: [],
    cashFlow: [],
    ratePlans: DEFAULT_RATE_PLANS.map((p) => ({ ...p })),
    products: DEFAULT_PRODUCTS.map((p) => ({ ...p })),
    discounts: DEFAULT_DISCOUNTS.map((d) => ({ ...d })),
    tpas: DEFAULT_TPAS.map((t) => ({ ...t })),
    dailyMatrix: {},
    nightAudits: [],
    auditLogs: [],
    settings: { ...DEFAULT_SETTINGS },
    nextFolioSeq: 1001,
    nextInvoiceSeq: 1001,
    nextTaskSeq: 101,
    updatedAt: new Date().toISOString(),
  };
}
