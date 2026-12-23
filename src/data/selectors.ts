import type { DB, Driver, Expense, Trip, Vehicle, VehicleStatus } from './types';
import { addDays, daysBetween, isoDate, startOfDay, toDate } from '../lib/format';
import { pointAlong, travelMinutes } from '../lib/geo';

/* ----------------------------- lookups ----------------------------- */

export const byId = <T extends { id: string }>(list: T[], id: string | null | undefined): T | undefined =>
  id ? list.find((x) => x.id === id) : undefined;

/* ----------------------------- trips ------------------------------- */

export type PayStatus = 'paid' | 'partial' | 'pending' | 'na';

export function tripPaid(db: DB, tripId: string): number {
  return db.payments.filter((p) => p.tripId === tripId).reduce((s, p) => s + p.amount, 0);
}

export function tripPayStatus(db: DB, t: Trip): PayStatus {
  if (t.status === 'cancelled') return 'na';
  const paid = tripPaid(db, t.id);
  if (paid >= t.fare) return 'paid';
  if (paid > 0) return 'partial';
  return 'pending';
}

export function tripBalance(db: DB, t: Trip): number {
  if (t.status === 'cancelled') return 0;
  return Math.max(0, t.fare - tripPaid(db, t.id));
}

export function tripExpenses(db: DB, tripId: string): Expense[] {
  return db.expenses.filter((e) => e.tripId === tripId);
}

export function isToday(iso: string): boolean {
  return daysBetween(iso, new Date()) === 0;
}

/** Expected arrival for an active trip */
export function tripEta(t: Trip): Date | null {
  if (!t.startedAt) return null;
  const mins = travelMinutes(t.tripType === 'Round trip' ? t.distanceKm / 2 : t.distanceKm) + 20;
  return new Date(new Date(t.startedAt).getTime() + mins * 60_000);
}

/** 0–1 progress of an active trip, capped so it never "arrives" without the driver completing it */
export function tripProgress(t: Trip, now = Date.now()): number {
  if (t.status !== 'started' || !t.startedAt) return t.status === 'completed' || t.status === 'settled' ? 1 : 0;
  const eta = tripEta(t)!;
  const start = new Date(t.startedAt).getTime();
  const p = (now - start) / (eta.getTime() - start);
  return Math.max(0.02, Math.min(0.97, p));
}

/* ----------------------------- fleet ------------------------------- */

export function activeTripForVehicle(db: DB, vehicleId: string): Trip | undefined {
  return db.trips.find((t) => t.vehicleId === vehicleId && t.status === 'started');
}

export function nextTripForVehicle(db: DB, vehicleId: string): Trip | undefined {
  return db.trips
    .filter((t) => t.vehicleId === vehicleId && t.status === 'assigned')
    .sort((a, b) => (a.date + a.pickupTime).localeCompare(b.date + b.pickupTime))[0];
}

export function vehicleStatus(db: DB, v: Vehicle): VehicleStatus {
  if (v.manualStatus === 'inactive') return 'inactive';
  if (v.manualStatus === 'maintenance') return 'maintenance';
  if (activeTripForVehicle(db, v.id)) return 'on_trip';
  return 'available';
}

/** Simulated GPS: interpolated along the trip route; small jitter so the board feels live. */
export function vehiclePosition(db: DB, v: Vehicle, now = Date.now()): { lat: number; lng: number; label: string; speed: number; heading: number } {
  const t = activeTripForVehicle(db, v.id);
  if (t) {
    let prog = tripProgress(t, now);
    let a = t.pickup;
    let b = t.drop;
    if (t.tripType === 'Round trip') {
      // out and back
      if (prog > 0.5) {
        a = t.drop;
        b = t.pickup;
        prog = (prog - 0.5) * 2;
      } else prog = prog * 2;
    }
    const p = pointAlong(a, b, prog);
    const q = pointAlong(a, b, Math.min(1, prog + 0.01));
    const heading = (Math.atan2(q.lng - p.lng, q.lat - p.lat) * 180) / Math.PI;
    const wobble = Math.sin(now / 9000 + v.seats) * 6;
    return { ...p, label: `En route to ${b.city}`, speed: Math.round(t.distanceKm < 30 ? 26 + wobble : 62 + wobble), heading };
  }
  return { ...v.base, speed: 0, heading: 0 };
}

export interface DocAlert {
  vehicle: Vehicle;
  kind: string;
  expiry: string;
  days: number;
}

export function docAlerts(db: DB, withinDays = db.settings.docReminderDays): DocAlert[] {
  const out: DocAlert[] = [];
  for (const v of db.vehicles) {
    if (v.manualStatus === 'inactive') continue;
    for (const d of v.docs) {
      const days = daysBetween(new Date(), d.expiry);
      if (days <= withinDays) out.push({ vehicle: v, kind: d.kind, expiry: d.expiry, days });
    }
  }
  return out.sort((a, b) => a.days - b.days);
}

export function docState(expiry: string, within = 30): 'expired' | 'due' | 'ok' {
  const d = daysBetween(new Date(), expiry);
  if (d < 0) return 'expired';
  if (d <= within) return 'due';
  return 'ok';
}

/* --------------------------- settlement ---------------------------- */

export interface DriverAccount {
  collections: number;
  cash: number;
  upi: number;
  approvedExpenses: number;
  pendingExpenses: number;
  pendingExpenseCount: number;
  depositsConfirmed: number;
  depositsSubmitted: number;
  payouts: number;
  /**
   * Amount payable to office = collections − approved expenses − confirmed deposits (+ payouts made to the driver).
   * Negative ⇒ office owes the driver.
   */
  balance: number;
}

export function driverAccount(db: DB, driverId: string): DriverAccount {
  const pays = db.payments.filter((p) => p.driverId === driverId);
  const cash = pays.filter((p) => p.mode === 'Cash').reduce((s, p) => s + p.amount, 0);
  const upi = pays.filter((p) => p.mode === 'UPI').reduce((s, p) => s + p.amount, 0);
  const exps = db.expenses.filter((e) => e.driverId === driverId);
  const approved = exps.filter((e) => e.status === 'approved').reduce((s, e) => s + (e.approvedAmount ?? e.amount), 0);
  const pendingList = exps.filter((e) => e.status === 'pending' || e.status === 'clarification');
  const deps = db.deposits.filter((d) => d.driverId === driverId);
  const confirmed = deps.filter((d) => d.kind === 'deposit' && d.status === 'confirmed').reduce((s, d) => s + d.amount, 0);
  const submitted = deps.filter((d) => d.kind === 'deposit' && d.status === 'submitted').reduce((s, d) => s + d.amount, 0);
  const payouts = deps.filter((d) => d.kind === 'payout' && d.status === 'confirmed').reduce((s, d) => s + d.amount, 0);
  const collections = cash + upi;
  return {
    collections,
    cash,
    upi,
    approvedExpenses: approved,
    pendingExpenses: pendingList.reduce((s, e) => s + e.amount, 0),
    pendingExpenseCount: pendingList.length,
    depositsConfirmed: confirmed,
    depositsSubmitted: submitted,
    payouts,
    balance: collections - approved - confirmed + payouts,
  };
}

export type LedgerKind = 'collection' | 'expense' | 'deposit' | 'payout';
export interface LedgerEntry {
  id: string;
  at: string;
  kind: LedgerKind;
  ref: string;
  description: string;
  credit: number; // increases amount payable to office
  debit: number; // reduces amount payable to office
  balance: number;
  tripId?: string | null;
}

export function driverLedger(db: DB, driverId: string): LedgerEntry[] {
  const rows: Omit<LedgerEntry, 'balance'>[] = [];
  for (const p of db.payments.filter((x) => x.driverId === driverId)) {
    const t = byId(db.trips, p.tripId);
    const c = t && byId(db.customers, t.customerId);
    rows.push({ id: p.id, at: p.at, kind: 'collection', ref: t?.code ?? '', description: `${p.mode} from ${c?.name ?? 'customer'}${p.upiRef ? ' · UTR ' + p.upiRef : ''}`, credit: p.amount, debit: 0, tripId: p.tripId });
  }
  for (const e of db.expenses.filter((x) => x.driverId === driverId && x.status === 'approved')) {
    const amt = e.approvedAmount ?? e.amount;
    rows.push({ id: e.id, at: e.reviewedAt ?? e.submittedAt, kind: 'expense', ref: e.code, description: `${e.category} – ${e.description}${amt < e.amount ? ` (approved ₹${amt} of ₹${e.amount})` : ''}`, credit: 0, debit: amt, tripId: e.tripId });
  }
  for (const d of db.deposits.filter((x) => x.driverId === driverId && x.status === 'confirmed')) {
    if (d.kind === 'deposit') rows.push({ id: d.id, at: d.confirmedAt ?? d.at, kind: 'deposit', ref: d.code, description: `${d.mode} deposit to office${d.ref ? ' · ' + d.ref : ''}`, credit: 0, debit: d.amount });
    else rows.push({ id: d.id, at: d.confirmedAt ?? d.at, kind: 'payout', ref: d.code, description: `Paid to driver (${d.mode})${d.ref ? ' · ' + d.ref : ''}`, credit: d.amount, debit: 0 });
  }
  rows.sort((a, b) => a.at.localeCompare(b.at));
  let bal = 0;
  return rows.map((r) => {
    bal += r.credit - r.debit;
    return { ...r, balance: bal };
  });
}

export function lastSettlement(db: DB, driverId: string) {
  return db.settlements.filter((s) => s.driverId === driverId).sort((a, b) => b.closedAt.localeCompare(a.closedAt))[0];
}

/** Trips that can be marked Settled when the period is closed: completed and fully paid. */
export function settleableTrips(db: DB, driverId: string): Trip[] {
  return db.trips.filter((t) => t.driverId === driverId && t.status === 'completed' && tripPayStatus(db, t) === 'paid');
}

export interface SettlementCheck {
  ok: boolean;
  reasons: string[];
}

export function canCloseSettlement(db: DB, driverId: string): SettlementCheck {
  const acc = driverAccount(db, driverId);
  const reasons: string[] = [];
  if (settleableTrips(db, driverId).length === 0) reasons.push('No completed, fully-paid trips to settle.');
  if (Math.abs(acc.balance) >= 1)
    reasons.push(acc.balance > 0 ? 'Driver still holds money payable to office.' : 'Office still owes the driver — record a payout first.');
  if (acc.depositsSubmitted > 0) reasons.push('A deposit is awaiting confirmation.');
  return { ok: reasons.length === 0, reasons };
}

/* --------------------------- dashboard ----------------------------- */

export function collectionsBetween(db: DB, from: Date, to: Date) {
  const f = from.getTime();
  const t = to.getTime();
  let cash = 0;
  let upi = 0;
  for (const p of db.payments) {
    const x = new Date(p.at).getTime();
    if (x >= f && x < t) {
      if (p.mode === 'Cash') cash += p.amount;
      else upi += p.amount;
    }
  }
  return { cash, upi, total: cash + upi };
}

export function periodRange(kind: 'today' | 'week' | 'month'): [Date, Date] {
  const now = new Date();
  const end = addDays(startOfDay(now), 1);
  if (kind === 'today') return [startOfDay(now), end];
  if (kind === 'week') {
    const d = startOfDay(now);
    const dow = (d.getDay() + 6) % 7; // Monday start
    return [addDays(d, -dow), end];
  }
  return [new Date(now.getFullYear(), now.getMonth(), 1), end];
}

export function dailyCollections(db: DB, days: number) {
  const out: { date: string; cash: number; upi: number }[] = [];
  const today = startOfDay(new Date());
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    const c = collectionsBetween(db, d, addDays(d, 1));
    out.push({ date: isoDate(d), cash: c.cash, upi: c.upi });
  }
  return out;
}

export function driverStats(db: DB, d: Driver) {
  const trips = db.trips.filter((t) => t.driverId === d.id);
  const done = trips.filter((t) => t.status === 'completed' || t.status === 'settled');
  const km = done.reduce((s, t) => s + t.distanceKm, 0);
  return {
    total: trips.length,
    completed: done.length,
    active: trips.filter((t) => t.status === 'started').length,
    upcoming: trips.filter((t) => t.status === 'assigned').length,
    km,
    account: driverAccount(db, d.id),
  };
}

export function vehicleUtilisation(db: DB, v: Vehicle, from: Date, to: Date) {
  const trips = db.trips.filter((t) => {
    if (t.vehicleId !== v.id || t.status === 'cancelled' || t.status === 'assigned') return false;
    const d = toDate(t.date).getTime();
    return d >= from.getTime() && d < to.getTime();
  });
  const days = new Set(trips.map((t) => t.date));
  const totalDays = Math.max(1, daysBetween(from, to));
  const revenue = trips.reduce((s, t) => s + t.fare, 0);
  const expenses = db.expenses
    .filter((e) => e.vehicleId === v.id && e.status === 'approved' && toDate(e.date) >= from && toDate(e.date) < to)
    .reduce((s, e) => s + (e.approvedAmount ?? e.amount), 0);
  return {
    trips: trips.length,
    km: trips.reduce((s, t) => s + t.distanceKm, 0),
    activeDays: days.size,
    idleDays: Math.max(0, totalDays - days.size),
    utilisation: days.size / totalDays,
    revenue,
    expenses,
  };
}
