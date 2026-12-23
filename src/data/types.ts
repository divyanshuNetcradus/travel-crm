export type ID = string;

export type VehicleType = 'Sedan' | 'SUV' | 'Tempo Traveller' | 'Bus';
/** Manually controlled status. "On trip" is derived from active trips. */
export type VehicleManualStatus = 'active' | 'maintenance' | 'inactive';
export type VehicleStatus = 'available' | 'on_trip' | 'maintenance' | 'inactive';

export type DocKind = 'RC' | 'Insurance' | 'Permit' | 'PUC' | 'Fitness';

export interface VehicleDoc {
  kind: DocKind;
  number: string;
  expiry: string; // ISO date
}

export interface MaintenanceRecord {
  id: ID;
  date: string;
  type: string;
  odometer: number;
  cost: number;
  workshop: string;
  notes?: string;
}

export interface Vehicle {
  id: ID;
  reg: string;
  make: string;
  model: string;
  type: VehicleType;
  seats: number;
  fuel: 'Diesel' | 'Petrol' | 'CNG';
  year: number;
  colour: string;
  driverId: ID | null;
  manualStatus: VehicleManualStatus;
  odometer: number;
  nextServiceKm: number;
  docs: VehicleDoc[];
  maintenance: MaintenanceRecord[];
  /** parked / last known position when not on a trip */
  base: { lat: number; lng: number; label: string };
}

export interface Driver {
  id: ID;
  name: string;
  phone: string;
  username: string;
  licenseNo: string;
  licenseExpiry: string;
  address: string;
  idProof: string; // masked Aadhaar etc.
  joined: string;
  active: boolean;
  vehicleId: ID | null;
  emergencyContact: string;
}

export interface Customer {
  id: ID;
  name: string;
  phone: string;
  email?: string;
  city: string;
  kind: 'Individual' | 'Corporate';
  notes?: string;
  createdAt: string;
  createdBy: string;
}

export type TripStatus = 'assigned' | 'started' | 'completed' | 'settled' | 'cancelled';
export type TripType = 'One-way' | 'Round trip' | 'Local' | 'Outstation';

export interface Place {
  label: string;
  city: string;
  lat: number;
  lng: number;
}

export interface Trip {
  id: ID;
  code: string;
  customerId: ID;
  driverId: ID;
  vehicleId: ID;
  pickup: Place;
  drop: Place;
  date: string; // ISO date of pickup
  pickupTime: string; // HH:mm
  dropTime?: string; // HH:mm when completed
  passengers: number;
  fare: number;
  tripType: TripType;
  notes?: string;
  status: TripStatus;
  distanceKm: number;
  odoStart?: number;
  odoEnd?: number;
  startedAt?: string;
  completedAt?: string;
  settledAt?: string;
  settlementId?: ID;
  cancelledAt?: string;
  cancelReason?: string;
  dueNote?: string;
  createdAt: string;
  createdBy: string; // "Office" or driver name
}

export type PayMode = 'Cash' | 'UPI';

export interface Attachment {
  name: string;
  type: string; // mime
  dataUrl?: string; // uploaded file (compressed)
  generated?: boolean; // seeded demo receipt rendered on the fly
}

export interface Payment {
  id: ID;
  tripId: ID;
  driverId: ID;
  customerId: ID;
  amount: number;
  mode: PayMode;
  upiRef?: string;
  proof?: Attachment;
  at: string; // ISO datetime
  verified: boolean;
  verifiedAt?: string;
  note?: string;
}

export type ExpenseCategory =
  | 'Fuel'
  | 'Food'
  | 'Toll'
  | 'Parking'
  | 'Maintenance'
  | 'Driver allowance'
  | 'Other';

export type ExpenseStatus = 'pending' | 'approved' | 'rejected' | 'clarification';

export interface ExpenseMessage {
  at: string;
  by: 'admin' | 'driver';
  text: string;
}

export interface Expense {
  id: ID;
  code: string;
  driverId: ID;
  vehicleId: ID | null;
  tripId: ID | null;
  category: ExpenseCategory;
  amount: number; // claimed
  approvedAmount?: number; // may be lower (partial approval)
  date: string;
  description: string;
  proof?: Attachment;
  status: ExpenseStatus;
  rejectReason?: string;
  thread: ExpenseMessage[];
  submittedAt: string;
  reviewedAt?: string;
}

export type DepositKind = 'deposit' | 'payout';
export type DepositStatus = 'submitted' | 'confirmed' | 'rejected';

/** deposit = driver hands money to office. payout = office pays driver (when expenses exceed collections). */
export interface Deposit {
  id: ID;
  code: string;
  driverId: ID;
  kind: DepositKind;
  amount: number;
  mode: PayMode;
  ref?: string;
  proof?: Attachment;
  note?: string;
  at: string;
  status: DepositStatus;
  confirmedAt?: string;
  rejectReason?: string;
}

export interface Settlement {
  id: ID;
  code: string;
  driverId: ID;
  from: string;
  to: string;
  tripIds: ID[];
  collections: number;
  approvedExpenses: number;
  deposits: number;
  payouts: number;
  closingBalance: number;
  closedAt: string;
  note?: string;
}

export interface AppNotification {
  id: ID;
  to: 'admin' | ID; // driver id
  kind: 'trip' | 'expense' | 'deposit' | 'payment' | 'fleet' | 'system';
  title: string;
  body: string;
  at: string;
  read: boolean;
  link?: string;
}

export interface AuditEntry {
  id: ID;
  at: string;
  actor: string;
  action: string;
  entity: string; // e.g. trip:TRP-..., expense:EXP-...
  detail?: string;
}

export interface Settings {
  companyName: string;
  legalName: string;
  gstin: string;
  address: string;
  phone: string;
  email: string;
  baseCity: string;
  settlementCycle: 'Per trip' | 'Daily' | 'Weekly';
  receiptRequiredAbove: number;
  docReminderDays: number;
  notifyAdmin: { expenses: boolean; deposits: boolean; trips: boolean };
  notifyDriver: { trips: boolean; expenses: boolean; deposits: boolean };
  gpsRefreshSec: number;
}

export interface DB {
  version: number;
  seededAt: string;
  vehicles: Vehicle[];
  drivers: Driver[];
  customers: Customer[];
  trips: Trip[];
  payments: Payment[];
  expenses: Expense[];
  deposits: Deposit[];
  settlements: Settlement[];
  notifications: AppNotification[];
  audit: AuditEntry[];
  settings: Settings;
  counters: Record<string, number>;
}

export type Session =
  | { role: 'admin'; name: string }
  | { role: 'driver'; driverId: ID; viewAs?: boolean };
