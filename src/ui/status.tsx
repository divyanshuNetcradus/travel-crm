import { Check, CircleHelp, Clock3, X } from 'lucide-react';
import type { Deposit, ExpenseStatus, TripStatus, VehicleStatus } from '../data/types';
import type { PayStatus } from '../data/selectors';

export const TRIP_STATUS: Record<TripStatus, { label: string; cls: string }> = {
  assigned: { label: 'Assigned', cls: 'pill' },
  started: { label: 'On trip', cls: 'pill pill-blue' },
  completed: { label: 'Completed', cls: 'pill pill-green' },
  settled: { label: 'Settled', cls: 'pill pill-ink' },
  cancelled: { label: 'Cancelled', cls: 'pill pill-red' },
};

export function TripPill({ status }: { status: TripStatus }) {
  const s = TRIP_STATUS[status];
  return (
    <span className={s.cls}>
      {status === 'settled' ? <Check /> : <span className={`dot${status === 'started' ? ' live' : ''}`} />}
      {s.label}
    </span>
  );
}

export const PAY_STATUS: Record<PayStatus, { label: string; cls: string }> = {
  paid: { label: 'Paid', cls: 'pill pill-green' },
  partial: { label: 'Partial', cls: 'pill pill-amber' },
  pending: { label: 'Due', cls: 'pill pill-red' },
  na: { label: '—', cls: 'pill pill-outline' },
};

export function PayPill({ status }: { status: PayStatus }) {
  const s = PAY_STATUS[status];
  return <span className={s.cls}>{s.label}</span>;
}

export const EXP_STATUS: Record<ExpenseStatus, { label: string; cls: string }> = {
  pending: { label: 'Pending', cls: 'pill pill-amber' },
  approved: { label: 'Approved', cls: 'pill pill-green' },
  rejected: { label: 'Rejected', cls: 'pill pill-red' },
  clarification: { label: 'Clarification', cls: 'pill pill-blue' },
};

export function ExpPill({ status, partial }: { status: ExpenseStatus; partial?: boolean }) {
  const s = EXP_STATUS[status];
  const Icon = status === 'approved' ? Check : status === 'rejected' ? X : status === 'clarification' ? CircleHelp : Clock3;
  return (
    <span className={s.cls}>
      <Icon />
      {partial ? 'Part-approved' : s.label}
    </span>
  );
}

export const VEH_STATUS: Record<VehicleStatus, { label: string; cls: string; color: string }> = {
  available: { label: 'Available', cls: 'pill pill-green', color: '#18794e' },
  on_trip: { label: 'On trip', cls: 'pill pill-blue', color: '#1f5bc4' },
  maintenance: { label: 'Maintenance', cls: 'pill pill-amber', color: '#c07a12' },
  inactive: { label: 'Inactive', cls: 'pill', color: '#8a8d94' },
};

export function VehPill({ status }: { status: VehicleStatus }) {
  const s = VEH_STATUS[status];
  return (
    <span className={s.cls}>
      <span className={`dot${status === 'on_trip' ? ' live' : ''}`} />
      {s.label}
    </span>
  );
}

export function DepositPill({ d }: { d: Deposit }) {
  if (d.status === 'confirmed') return <span className="pill pill-green"><Check />Confirmed</span>;
  if (d.status === 'rejected') return <span className="pill pill-red"><X />Not received</span>;
  return <span className="pill pill-amber"><Clock3 />Awaiting confirmation</span>;
}
