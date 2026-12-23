import { useSyncExternalStore } from 'react';
import type {
  AppNotification,
  Attachment,
  Customer,
  DB,
  Deposit,
  Driver,
  Expense,
  ExpenseCategory,
  MaintenanceRecord,
  Payment,
  PayMode,
  Place,
  Session,
  Settings,
  Trip,
  TripType,
  Vehicle,
  VehicleManualStatus,
} from './types';
import { buildSeed, DB_VERSION } from './seed';
import { byId, canCloseSettlement, driverAccount, lastSettlement, settleableTrips, tripBalance } from './selectors';
import { isoDate, money } from '../lib/format';
import { roadKm } from '../lib/geo';

const KEY = 'sarathi.db';
const SESSION_KEY = 'sarathi.session';

/* ----------------------------- state ------------------------------- */

function load(): DB {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DB;
      if (parsed.version === DB_VERSION) return parsed;
    }
  } catch {
    /* corrupted storage → reseed */
  }
  const fresh = buildSeed();
  persist(fresh);
  return fresh;
}

let storageWarning: ((msg: string) => void) | null = null;
export function onStorageWarning(fn: (msg: string) => void) {
  storageWarning = fn;
}

function persist(db: DB) {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {
    storageWarning?.('Browser storage is full — attachments may not be saved. Reset demo data in Settings to free space.');
  }
}

let db: DB = load();
const listeners = new Set<() => void>();
let saveTimer: number | undefined;

function commit(mutator: (draft: DB) => void) {
  const draft: DB = structuredClone(db);
  mutator(draft);
  db = draft;
  listeners.forEach((l) => l());
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => persist(db), 120);
}

export function useDB(): DB {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => db,
  );
}

export function getDB(): DB {
  return db;
}

/* ---------------------------- session ------------------------------ */

let session: Session | null = (() => {
  try {
    const s = localStorage.getItem(SESSION_KEY);
    return s ? (JSON.parse(s) as Session) : null;
  } catch {
    return null;
  }
})();
const sessionListeners = new Set<() => void>();

export function useSession(): Session | null {
  return useSyncExternalStore(
    (cb) => {
      sessionListeners.add(cb);
      return () => sessionListeners.delete(cb);
    },
    () => session,
  );
}

export function setSession(s: Session | null) {
  session = s;
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  else localStorage.removeItem(SESSION_KEY);
  sessionListeners.forEach((l) => l());
}

export const ADMIN_NAME = 'Office (Admin)';

function actorName(d: DB): string {
  if (!session || session.role === 'admin') return ADMIN_NAME;
  const drv = byId(d.drivers, session.driverId);
  return session.viewAs ? `${ADMIN_NAME} as ${drv?.name}` : drv?.name ?? 'Driver';
}

/* ---------------------------- helpers ------------------------------ */

function uid(prefix: string) {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function next(d: DB, key: string): number {
  d.counters[key] = (d.counters[key] ?? 0) + 1;
  return d.counters[key];
}

function audit(d: DB, action: string, entity: string, detail?: string) {
  d.audit.unshift({ id: uid('a'), at: new Date().toISOString(), actor: actorName(d), action, entity, detail });
  if (d.audit.length > 600) d.audit.length = 600;
}

function notify(d: DB, to: AppNotification['to'], kind: AppNotification['kind'], title: string, body: string, link?: string) {
  if (to === 'admin') {
    const pref = d.settings.notifyAdmin;
    if ((kind === 'expense' && !pref.expenses) || (kind === 'deposit' && !pref.deposits) || (kind === 'trip' && !pref.trips)) return;
  } else {
    const pref = d.settings.notifyDriver;
    if ((kind === 'expense' && !pref.expenses) || (kind === 'deposit' && !pref.deposits) || (kind === 'trip' && !pref.trips)) return;
  }
  d.notifications.unshift({ id: uid('n'), to, kind, title, body, at: new Date().toISOString(), read: false, link });
}

const dn = (d: DB, id: string) => byId(d.drivers, id)?.name ?? 'Driver';
const nowISO = () => new Date().toISOString();

/* ---------------------------- customers ---------------------------- */

export interface CustomerInput {
  name: string;
  phone: string;
  email?: string;
  city: string;
  kind: Customer['kind'];
  notes?: string;
}

export function findCustomerByPhone(phone: string): Customer | undefined {
  const norm = (s: string) => s.replace(/\D/g, '').slice(-10);
  const p = norm(phone);
  if (p.length < 10) return undefined;
  return db.customers.find((c) => norm(c.phone) === p);
}

function insertCustomer(d: DB, input: CustomerInput): Customer {
  const c: Customer = { id: uid('c'), ...input, createdAt: nowISO(), createdBy: actorName(d) };
  next(d, 'customer');
  d.customers.unshift(c);
  audit(d, 'Added customer', `customer:${c.id}`, c.name);
  return c;
}

export function addCustomer(input: CustomerInput): string {
  let id = '';
  commit((d) => {
    id = insertCustomer(d, input).id;
  });
  return id;
}

export function updateCustomer(id: string, patch: Partial<CustomerInput>) {
  commit((d) => {
    const c = byId(d.customers, id);
    if (!c) return;
    Object.assign(c, patch);
    audit(d, 'Edited customer', `customer:${id}`, c.name);
  });
}

/* ------------------------------ trips ------------------------------ */

export interface TripInput {
  customerId?: string;
  newCustomer?: CustomerInput;
  driverId: string;
  vehicleId: string;
  pickup: Place;
  drop: Place;
  date: string;
  pickupTime: string;
  passengers: number;
  fare: number;
  tripType: TripType;
  notes?: string;
  startNow?: boolean;
  odoStart?: number;
}

export function createTrip(input: TripInput): string {
  let id = '';
  commit((d) => {
    let customerId = input.customerId;
    if (!customerId && input.newCustomer) customerId = insertCustomer(d, input.newCustomer).id;
    if (!customerId) throw new Error('Customer required');
    const n = next(d, 'trip');
    const t: Trip = {
      id: uid('t'),
      code: `TR-${n}`,
      customerId,
      driverId: input.driverId,
      vehicleId: input.vehicleId,
      pickup: input.pickup,
      drop: input.drop,
      date: input.date,
      pickupTime: input.pickupTime,
      passengers: input.passengers,
      fare: input.fare,
      tripType: input.tripType,
      notes: input.notes,
      status: 'assigned',
      distanceKm: roadKm(input.pickup, input.drop, input.tripType === 'Round trip'),
      createdAt: nowISO(),
      createdBy: actorName(d),
    };
    id = t.id;
    d.trips.unshift(t);
    const cust = byId(d.customers, customerId)!;
    audit(d, 'Created trip', `trip:${t.id}`, `${t.code} · ${cust.name} · assigned to ${dn(d, t.driverId)}`);
    const isDriver = session?.role === 'driver';
    if (isDriver) {
      notify(d, 'admin', 'trip', `New customer trip · ${t.code}`, `${dn(d, t.driverId)} onboarded ${cust.name} · ${t.pickup.label} → ${t.drop.label}.`, `/admin/trips?trip=${t.id}`);
    } else {
      notify(d, t.driverId, 'trip', `New trip assigned · ${t.code}`, `${t.pickup.label} → ${t.drop.label} · ${cust.name} · ${t.passengers} pax.`, `/driver/trip?id=${t.id}`);
    }
    if (input.startNow) {
      t.status = 'started';
      t.startedAt = nowISO();
      t.odoStart = input.odoStart;
      audit(d, 'Started trip', `trip:${t.id}`, input.odoStart ? `Odometer ${input.odoStart}` : undefined);
    }
  });
  return id;
}

export function updateTrip(id: string, patch: Partial<Omit<TripInput, 'newCustomer' | 'startNow'>>) {
  commit((d) => {
    const t = byId(d.trips, id);
    if (!t) return;
    const changes: string[] = [];
    const before = { ...t };
    Object.assign(t, patch);
    if (patch.pickup || patch.drop || patch.tripType) t.distanceKm = roadKm(t.pickup, t.drop, t.tripType === 'Round trip');
    if (before.driverId !== t.driverId) {
      changes.push(`driver ${dn(d, before.driverId)} → ${dn(d, t.driverId)}`);
      notify(d, t.driverId, 'trip', `New trip assigned · ${t.code}`, `${t.pickup.label} → ${t.drop.label}.`, `/driver/trip?id=${t.id}`);
      notify(d, before.driverId, 'trip', `Trip reassigned · ${t.code}`, 'This trip has been moved to another driver by the office.');
    }
    if (before.vehicleId !== t.vehicleId) changes.push(`vehicle ${byId(d.vehicles, before.vehicleId)?.reg} → ${byId(d.vehicles, t.vehicleId)?.reg}`);
    if (before.fare !== t.fare) changes.push(`fare ${money(before.fare)} → ${money(t.fare)}`);
    if (before.date !== t.date || before.pickupTime !== t.pickupTime) changes.push(`pickup ${before.date} ${before.pickupTime} → ${t.date} ${t.pickupTime}`);
    if (before.pickup.label !== t.pickup.label || before.drop.label !== t.drop.label) changes.push('route updated');
    audit(d, 'Edited trip', `trip:${id}`, changes.join('; ') || 'details updated');
  });
}

export function cancelTrip(id: string, reason: string) {
  commit((d) => {
    const t = byId(d.trips, id);
    if (!t) return;
    t.status = 'cancelled';
    t.cancelledAt = nowISO();
    t.cancelReason = reason;
    audit(d, 'Cancelled trip', `trip:${id}`, reason);
    notify(d, t.driverId, 'trip', `Trip cancelled · ${t.code}`, reason);
  });
}

export function startTrip(id: string, odoStart?: number) {
  commit((d) => {
    const t = byId(d.trips, id);
    if (!t || t.status !== 'assigned') return;
    t.status = 'started';
    t.startedAt = nowISO();
    if (odoStart) t.odoStart = odoStart;
    audit(d, 'Started trip', `trip:${id}`, odoStart ? `Odometer ${odoStart}` : undefined);
    notify(d, 'admin', 'trip', `Trip started · ${t.code}`, `${dn(d, t.driverId)} started ${t.pickup.label} → ${t.drop.label}.`, `/admin/trips?trip=${id}`);
  });
}

export function completeTrip(id: string, odoEnd?: number, dropTime?: string) {
  commit((d) => {
    const t = byId(d.trips, id);
    if (!t || t.status !== 'started') return;
    t.status = 'completed';
    t.completedAt = nowISO();
    const now = new Date();
    t.dropTime = dropTime || `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (odoEnd) {
      t.odoEnd = odoEnd;
      if (t.odoStart && odoEnd > t.odoStart) t.distanceKm = odoEnd - t.odoStart;
      const v = byId(d.vehicles, t.vehicleId);
      if (v && odoEnd > v.odometer) v.odometer = odoEnd;
    }
    audit(d, 'Completed trip', `trip:${id}`, odoEnd ? `Odometer ${odoEnd}` : undefined);
    notify(d, 'admin', 'trip', `Trip completed · ${t.code}`, `${dn(d, t.driverId)} completed ${t.pickup.label} → ${t.drop.label}.`, `/admin/trips?trip=${id}`);
  });
}

/* ---------------------------- payments ----------------------------- */

export interface PaymentInput {
  tripId: string;
  amount: number;
  mode: PayMode;
  upiRef?: string;
  proof?: Attachment;
  note?: string;
  dueNote?: string;
}

export function recordPayment(input: PaymentInput) {
  commit((d) => {
    const t = byId(d.trips, input.tripId);
    if (!t) return;
    if (input.amount > 0) {
      const p: Payment = {
        id: uid('p'),
        tripId: t.id,
        driverId: t.driverId,
        customerId: t.customerId,
        amount: input.amount,
        mode: input.mode,
        upiRef: input.mode === 'UPI' ? input.upiRef : undefined,
        proof: input.proof,
        at: nowISO(),
        verified: false,
        note: input.note,
      };
      next(d, 'payment');
      d.payments.push(p);
      audit(d, `Recorded ${p.mode} payment`, `trip:${t.id}`, `${money(p.amount)}${p.upiRef ? ' · UTR ' + p.upiRef : ''}`);
    }
    const remaining = tripBalance(d, t);
    if (remaining > 0 && input.dueNote) t.dueNote = input.dueNote;
    if (remaining === 0) t.dueNote = undefined;
    if (session?.role === 'driver') {
      const status = remaining === 0 ? 'fully paid' : `${money(remaining)} still due`;
      notify(d, 'admin', 'payment', `Payment recorded · ${t.code}`, `${dn(d, t.driverId)} collected ${money(input.amount)} by ${input.mode} — ${status}.`, `/admin/payments`);
    }
  });
}

export function markTripDue(tripId: string, note: string) {
  commit((d) => {
    const t = byId(d.trips, tripId);
    if (!t) return;
    t.dueNote = note;
    audit(d, 'Marked payment as due', `trip:${tripId}`, note);
    if (session?.role === 'driver')
      notify(d, 'admin', 'payment', `Payment pending · ${t.code}`, `${dn(d, t.driverId)}: ${note}`, `/admin/payments?tab=dues`);
  });
}

export function verifyPayment(id: string, verified = true) {
  commit((d) => {
    const p = byId(d.payments, id);
    if (!p) return;
    p.verified = verified;
    p.verifiedAt = verified ? nowISO() : undefined;
    audit(d, verified ? 'Verified payment' : 'Unverified payment', `trip:${p.tripId}`, `${money(p.amount)} ${p.mode}${p.upiRef ? ' · UTR ' + p.upiRef : ''}`);
  });
}

/* ---------------------------- expenses ----------------------------- */

export interface ExpenseInput {
  driverId: string;
  tripId: string | null;
  vehicleId: string | null;
  category: ExpenseCategory;
  amount: number;
  date: string;
  description: string;
  proof?: Attachment;
}

export function addExpense(input: ExpenseInput): string {
  let id = '';
  commit((d) => {
    const n = next(d, 'expense');
    const e: Expense = { id: uid('e'), code: `EX-${n}`, ...input, status: 'pending', thread: [], submittedAt: nowISO() };
    id = e.id;
    d.expenses.unshift(e);
    const t = input.tripId ? byId(d.trips, input.tripId) : undefined;
    audit(d, 'Submitted expense', `expense:${e.id}`, `${e.code} · ${e.category} ${money(e.amount)}`);
    notify(d, 'admin', 'expense', `New expense · ${e.category} ${money(e.amount)}`, `${dn(d, e.driverId)}${t ? ' · ' + t.code : ''} · ${e.description}`, `/admin/expenses?exp=${e.id}`);
  });
  return id;
}

export type ExpenseDecision =
  | { kind: 'approve'; amount?: number; note?: string }
  | { kind: 'reject'; reason: string }
  | { kind: 'clarify'; question: string };

export function reviewExpense(id: string, decision: ExpenseDecision) {
  commit((d) => {
    const e = byId(d.expenses, id);
    if (!e) return;
    e.reviewedAt = nowISO();
    if (decision.kind === 'approve') {
      e.status = 'approved';
      e.approvedAmount = decision.amount ?? e.amount;
      e.rejectReason = undefined;
      const partial = e.approvedAmount < e.amount;
      if (decision.note) e.thread.push({ at: nowISO(), by: 'admin', text: decision.note });
      audit(d, partial ? 'Partially approved expense' : 'Approved expense', `expense:${id}`, `${e.code} · ${money(e.approvedAmount)}${partial ? ' of ' + money(e.amount) : ''}`);
      notify(d, e.driverId, 'expense', `Expense approved · ${money(e.approvedAmount)}`, `${e.category} – ${e.description}${partial ? ` (claimed ${money(e.amount)})` : ''}`, '/driver/expenses');
    } else if (decision.kind === 'reject') {
      e.status = 'rejected';
      e.approvedAmount = undefined;
      e.rejectReason = decision.reason;
      audit(d, 'Rejected expense', `expense:${id}`, `${e.code} · ${decision.reason}`);
      notify(d, e.driverId, 'expense', `Expense rejected · ${money(e.amount)}`, `${e.category}: ${decision.reason}`, '/driver/expenses');
    } else {
      e.status = 'clarification';
      e.thread.push({ at: nowISO(), by: 'admin', text: decision.question });
      audit(d, 'Requested clarification', `expense:${id}`, `${e.code} · ${decision.question}`);
      notify(d, e.driverId, 'expense', `Clarification requested · ${money(e.amount)}`, decision.question, '/driver/expenses');
    }
  });
}

export function bulkApprove(ids: string[]) {
  ids.forEach((id) => reviewExpense(id, { kind: 'approve' }));
}

export function respondToClarification(id: string, text: string, patch: { amount?: number; proof?: Attachment }) {
  commit((d) => {
    const e = byId(d.expenses, id);
    if (!e) return;
    e.thread.push({ at: nowISO(), by: 'driver', text });
    if (patch.amount) e.amount = patch.amount;
    if (patch.proof) e.proof = patch.proof;
    e.status = 'pending';
    audit(d, 'Replied to clarification', `expense:${id}`, text);
    notify(d, 'admin', 'expense', `Clarification received · ${e.code}`, `${dn(d, e.driverId)}: ${text}`, `/admin/expenses?exp=${id}`);
  });
}

/* --------------------------- settlements --------------------------- */

export interface DepositInput {
  driverId: string;
  amount: number;
  mode: PayMode;
  ref?: string;
  note?: string;
  proof?: Attachment;
}

/** Driver submits a deposit; office must confirm it before the balance changes. */
export function submitDeposit(input: DepositInput) {
  commit((d) => {
    const n = next(d, 'deposit');
    const dep: Deposit = { id: uid('dp'), code: `DP-${n}`, kind: 'deposit', status: 'submitted', at: nowISO(), ...input };
    d.deposits.unshift(dep);
    audit(d, 'Submitted deposit', `deposit:${dep.id}`, `${dep.code} · ${dep.mode} ${money(dep.amount)}`);
    notify(d, 'admin', 'deposit', `Deposit submitted · ${money(dep.amount)}`, `${dn(d, dep.driverId)} submitted a ${dep.mode} deposit for confirmation.`, `/admin/settlements?driver=${dep.driverId}`);
  });
}

/** Office records money received / paid directly (confirmed immediately). */
export function recordOfficeTransfer(input: DepositInput & { kind: Deposit['kind'] }) {
  commit((d) => {
    const n = next(d, 'deposit');
    const dep: Deposit = { id: uid('dp'), code: `DP-${n}`, status: 'confirmed', at: nowISO(), confirmedAt: nowISO(), ...input };
    d.deposits.unshift(dep);
    const what = dep.kind === 'deposit' ? 'Received deposit' : 'Paid driver';
    audit(d, what, `deposit:${dep.id}`, `${dep.code} · ${dep.mode} ${money(dep.amount)}`);
    notify(
      d,
      dep.driverId,
      'deposit',
      dep.kind === 'deposit' ? `Deposit received · ${money(dep.amount)}` : `Payment to you · ${money(dep.amount)}`,
      dep.kind === 'deposit' ? 'Office recorded your deposit. Your balance is updated.' : 'Office paid you the balance owed for approved expenses.',
      '/driver/settlement',
    );
  });
}

export function confirmDeposit(id: string) {
  commit((d) => {
    const dep = byId(d.deposits, id);
    if (!dep || dep.status !== 'submitted') return;
    dep.status = 'confirmed';
    dep.confirmedAt = nowISO();
    audit(d, 'Confirmed deposit', `deposit:${id}`, `${dep.code} · ${money(dep.amount)}`);
    notify(d, dep.driverId, 'deposit', `Deposit confirmed · ${money(dep.amount)}`, 'The office confirmed receipt. Your outstanding balance is updated.', '/driver/settlement');
  });
}

export function rejectDeposit(id: string, reason: string) {
  commit((d) => {
    const dep = byId(d.deposits, id);
    if (!dep || dep.status !== 'submitted') return;
    dep.status = 'rejected';
    dep.rejectReason = reason;
    audit(d, 'Rejected deposit', `deposit:${id}`, `${dep.code} · ${reason}`);
    notify(d, dep.driverId, 'deposit', `Deposit not received · ${money(dep.amount)}`, reason, '/driver/settlement');
  });
}

export function closeSettlement(driverId: string, note?: string): string | null {
  const check = canCloseSettlement(db, driverId);
  if (!check.ok) return null;
  let code = '';
  commit((d) => {
    const prev = lastSettlement(d, driverId);
    const since = prev?.closedAt ?? '0000';
    const trips = settleableTrips(d, driverId);
    const inPeriod = (iso?: string) => !!iso && iso > since;
    const collections = d.payments.filter((p) => p.driverId === driverId && inPeriod(p.at)).reduce((s, p) => s + p.amount, 0);
    const approved = d.expenses
      .filter((e) => e.driverId === driverId && e.status === 'approved' && inPeriod(e.reviewedAt))
      .reduce((s, e) => s + (e.approvedAmount ?? e.amount), 0);
    const deps = d.deposits.filter((x) => x.driverId === driverId && x.status === 'confirmed' && inPeriod(x.confirmedAt));
    const n = next(d, 'settlement');
    const closedAt = nowISO();
    const sorted = [...trips].sort((a, b) => a.date.localeCompare(b.date));
    const st = {
      id: uid('st'),
      code: `ST-${n}`,
      driverId,
      from: prev ? isoDate(new Date(prev.closedAt)) : sorted[0]?.date ?? isoDate(new Date()),
      to: isoDate(new Date()),
      tripIds: trips.map((t) => t.id),
      collections,
      approvedExpenses: approved,
      deposits: deps.filter((x) => x.kind === 'deposit').reduce((s, x) => s + x.amount, 0),
      payouts: deps.filter((x) => x.kind === 'payout').reduce((s, x) => s + x.amount, 0),
      closingBalance: driverAccount(d, driverId).balance,
      closedAt,
      note,
    };
    code = st.code;
    d.settlements.unshift(st);
    for (const t of trips) {
      const tt = byId(d.trips, t.id)!;
      tt.status = 'settled';
      tt.settledAt = closedAt;
      tt.settlementId = st.id;
      for (const p of d.payments.filter((p) => p.tripId === t.id && p.mode === 'Cash')) {
        p.verified = true;
        p.verifiedAt = p.verifiedAt ?? closedAt;
      }
      audit(d, 'Settled trip', `trip:${t.id}`, `${t.code} · ${st.code}`);
    }
    audit(d, 'Closed settlement', `settlement:${st.id}`, `${st.code} · ${dn(d, driverId)} · ${trips.length} trips`);
    notify(d, driverId, 'deposit', `Settlement closed · ${st.code}`, `${trips.length} trip${trips.length === 1 ? '' : 's'} settled with the office.`, '/driver/settlement');
  });
  return code;
}

/* ------------------------------ fleet ------------------------------ */

export type VehicleInput = Omit<Vehicle, 'id' | 'maintenance' | 'base'> & { base?: Vehicle['base'] };

export function addVehicle(input: VehicleInput): string {
  let id = '';
  commit((d) => {
    next(d, 'vehicle');
    const v: Vehicle = { ...input, id: uid('v'), maintenance: [], base: input.base ?? { lat: 26.9218, lng: 75.7972, label: 'Office yard, Sindhi Camp' } };
    id = v.id;
    d.vehicles.push(v);
    if (v.driverId) linkDriverVehicle(d, v.driverId, v.id);
    audit(d, 'Added vehicle', `vehicle:${v.id}`, `${v.reg} · ${v.make} ${v.model}`);
  });
  return id;
}

export function updateVehicle(id: string, patch: Partial<VehicleInput>) {
  commit((d) => {
    const v = byId(d.vehicles, id);
    if (!v) return;
    const prevDriver = v.driverId;
    Object.assign(v, patch);
    if ('driverId' in patch && patch.driverId !== prevDriver) {
      if (patch.driverId) linkDriverVehicle(d, patch.driverId, v.id);
      else if (prevDriver) {
        const pd = byId(d.drivers, prevDriver);
        if (pd) pd.vehicleId = null;
      }
    }
    audit(d, 'Edited vehicle', `vehicle:${id}`, v.reg);
  });
}

export function setVehicleStatus(id: string, status: VehicleManualStatus, note?: string) {
  commit((d) => {
    const v = byId(d.vehicles, id);
    if (!v) return;
    v.manualStatus = status;
    const label = status === 'active' ? 'Available' : status === 'maintenance' ? 'Under maintenance' : 'Inactive';
    audit(d, `Set vehicle status: ${label}`, `vehicle:${id}`, note ? `${v.reg} · ${note}` : v.reg);
  });
}

function linkDriverVehicle(d: DB, driverId: string, vehicleId: string) {
  // one driver ↔ one vehicle
  for (const v of d.vehicles) if (v.driverId === driverId && v.id !== vehicleId) v.driverId = null;
  for (const dr of d.drivers) if (dr.vehicleId === vehicleId && dr.id !== driverId) dr.vehicleId = null;
  const v = byId(d.vehicles, vehicleId);
  const dr = byId(d.drivers, driverId);
  if (v) v.driverId = driverId;
  if (dr) dr.vehicleId = vehicleId;
}

export function assignVehicle(driverId: string, vehicleId: string | null) {
  commit((d) => {
    const dr = byId(d.drivers, driverId);
    if (!dr) return;
    if (vehicleId) linkDriverVehicle(d, driverId, vehicleId);
    else {
      const v = byId(d.vehicles, dr.vehicleId);
      if (v) v.driverId = null;
      dr.vehicleId = null;
    }
    const reg = vehicleId ? byId(d.vehicles, vehicleId)?.reg : 'none';
    audit(d, 'Assigned vehicle', `driver:${driverId}`, `${dr.name} → ${reg}`);
    if (vehicleId) notify(d, driverId, 'fleet', `Vehicle assigned · ${reg}`, 'This vehicle is now your default for new trips.', '/driver/profile');
  });
}

export function addMaintenance(vehicleId: string, rec: Omit<MaintenanceRecord, 'id'>) {
  commit((d) => {
    const v = byId(d.vehicles, vehicleId);
    if (!v) return;
    v.maintenance.unshift({ ...rec, id: uid('m') });
    if (rec.odometer > v.odometer) v.odometer = rec.odometer;
    audit(d, 'Logged maintenance', `vehicle:${vehicleId}`, `${v.reg} · ${rec.type} · ${money(rec.cost)}`);
  });
}

export function renewDocument(vehicleId: string, kind: string, expiry: string, number?: string) {
  commit((d) => {
    const v = byId(d.vehicles, vehicleId);
    const doc = v?.docs.find((x) => x.kind === kind);
    if (!v || !doc) return;
    doc.expiry = expiry;
    if (number) doc.number = number;
    audit(d, `Renewed ${kind}`, `vehicle:${vehicleId}`, `${v.reg} · valid till ${expiry}`);
  });
}

/* ----------------------------- drivers ----------------------------- */

export type DriverInput = Omit<Driver, 'id' | 'active'>;

export function addDriver(input: DriverInput): string {
  let id = '';
  commit((d) => {
    next(d, 'driver');
    const dr: Driver = { ...input, id: uid('d'), active: true, vehicleId: null };
    id = dr.id;
    d.drivers.push(dr);
    if (input.vehicleId) linkDriverVehicle(d, dr.id, input.vehicleId);
    audit(d, 'Added driver', `driver:${dr.id}`, dr.name);
  });
  return id;
}

export function updateDriver(id: string, patch: Partial<DriverInput>) {
  commit((d) => {
    const dr = byId(d.drivers, id);
    if (!dr) return;
    const { vehicleId, ...rest } = patch;
    Object.assign(dr, rest);
    if (vehicleId !== undefined && vehicleId !== dr.vehicleId) {
      if (vehicleId) linkDriverVehicle(d, id, vehicleId);
      else {
        const v = byId(d.vehicles, dr.vehicleId);
        if (v) v.driverId = null;
        dr.vehicleId = null;
      }
    }
    audit(d, 'Edited driver', `driver:${id}`, dr.name);
  });
}

export function setDriverActive(id: string, active: boolean) {
  commit((d) => {
    const dr = byId(d.drivers, id);
    if (!dr) return;
    dr.active = active;
    if (!active && dr.vehicleId) {
      const v = byId(d.vehicles, dr.vehicleId);
      if (v) v.driverId = null;
      dr.vehicleId = null;
    }
    audit(d, active ? 'Reactivated driver' : 'Deactivated driver', `driver:${id}`, dr.name);
  });
}

export function resetDriverPassword(id: string): string {
  const pin = String(1000 + Math.floor(Math.random() * 9000));
  commit((d) => {
    const dr = byId(d.drivers, id);
    if (dr) audit(d, 'Reset driver password', `driver:${id}`, `${dr.name} · temporary PIN issued`);
  });
  return pin;
}

/* -------------------------- notifications -------------------------- */

export function markNotificationRead(id: string) {
  commit((d) => {
    const n = byId(d.notifications, id);
    if (n) n.read = true;
  });
}

export function markAllRead(to: string) {
  commit((d) => {
    d.notifications.forEach((n) => {
      if (n.to === to) n.read = true;
    });
  });
}

export function clearNotification(id: string) {
  commit((d) => {
    d.notifications = d.notifications.filter((n) => n.id !== id);
  });
}

/* ----------------------------- settings ---------------------------- */

export function updateSettings(patch: Partial<Settings>) {
  commit((d) => {
    d.settings = { ...d.settings, ...patch };
    audit(d, 'Updated settings', 'settings', Object.keys(patch).join(', '));
  });
}

export function resetDemo() {
  const fresh = buildSeed();
  db = fresh;
  persist(fresh);
  listeners.forEach((l) => l());
}

export function exportData(): string {
  return JSON.stringify(db, null, 2);
}

/* -------------------------- attachments ---------------------------- */

/** Read a file; images are downscaled + JPEG-compressed so they fit in local storage. */
export async function fileToAttachment(file: File): Promise<Attachment> {
  if (file.type.startsWith('image/')) {
    const url = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = rej;
      r.readAsDataURL(file);
    });
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const max = 1100;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { name: file.name, type: 'image/jpeg', dataUrl: canvas.toDataURL('image/jpeg', 0.7) };
  }
  if (file.size <= 600_000) {
    const url = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = rej;
      r.readAsDataURL(file);
    });
    return { name: file.name, type: file.type || 'application/octet-stream', dataUrl: url };
  }
  // large PDFs: keep metadata only in the demo (real build uploads to cloud storage)
  return { name: file.name, type: file.type || 'application/pdf' };
}
