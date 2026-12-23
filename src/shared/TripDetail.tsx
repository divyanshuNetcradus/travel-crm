import { useState } from 'react';
import { Ban, Check, CheckCheck, CirclePlay, Flag, MoreHorizontal, Pencil, Phone, Plus, ShieldCheck, Wallet, X } from 'lucide-react';
import type { Trip } from '../data/types';
import { cancelTrip, completeTrip, startTrip, useDB, verifyPayment } from '../data/store';
import { byId, tripBalance, tripEta, tripExpenses, tripPaid, tripPayStatus, tripProgress } from '../data/selectors';
import { cx, durationLabel, fmtDate, fmtDateTime, fmtTime, money, relTime } from '../lib/format';
import { travelMinutes } from '../lib/geo';
import { navigate } from '../lib/router';
import { Avatar, Drawer, Field, Menu, Modal, Plate, PromptModal } from '../ui/primitives';
import { ExpPill, PayPill, TripPill } from '../ui/status';
import { toast } from '../ui/toast';
import { TripForm } from './TripForm';
import { PaymentModal } from './PaymentForm';

export function TripDetail({ tripId, onClose }: { tripId: string | null; onClose: () => void }) {
  const db = useDB();
  const trip = tripId ? byId(db.trips, tripId) : undefined;
  const [edit, setEdit] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [pay, setPay] = useState(false);
  const [odo, setOdo] = useState<null | 'start' | 'complete'>(null);
  if (!trip) return null;

  const customer = byId(db.customers, trip.customerId)!;
  const driver = byId(db.drivers, trip.driverId)!;
  const vehicle = byId(db.vehicles, trip.vehicleId)!;
  const paid = tripPaid(db, trip.id);
  const balance = tripBalance(db, trip);
  const payStatus = tripPayStatus(db, trip);
  const pays = db.payments.filter((p) => p.tripId === trip.id);
  const exps = tripExpenses(db, trip.id);
  const approvedExp = exps.filter((e) => e.status === 'approved').reduce((s, e) => s + (e.approvedAmount ?? e.amount), 0);
  const pendingExp = exps.filter((e) => e.status === 'pending' || e.status === 'clarification').reduce((s, e) => s + e.amount, 0);
  const log = db.audit.filter((a) => a.entity === `trip:${trip.id}`);
  const custTrips = db.trips.filter((t) => t.customerId === customer.id).length;
  const settlement = trip.settlementId ? byId(db.settlements, trip.settlementId) : undefined;
  const eta = tripEta(trip);
  const open = trip.status !== 'cancelled' && trip.status !== 'settled';

  const steps = [
    { key: 'assigned', label: 'Assigned', at: trip.createdAt, meta: `Booked by ${trip.createdBy}` },
    { key: 'started', label: 'Started', at: trip.startedAt, meta: trip.odoStart ? `Odometer ${trip.odoStart.toLocaleString('en-IN')} km` : undefined },
    { key: 'completed', label: 'Completed', at: trip.completedAt, meta: trip.odoEnd ? `Odometer ${trip.odoEnd.toLocaleString('en-IN')} km` : undefined },
    { key: 'settled', label: 'Settled', at: trip.settledAt, meta: settlement ? `Settlement ${settlement.code}` : undefined },
  ];
  const order = ['assigned', 'started', 'completed', 'settled'];
  const idx = order.indexOf(trip.status);

  const primary =
    trip.status === 'assigned' ? (
      <button className="btn btn-primary" onClick={() => setOdo('start')}><CirclePlay /> Mark started</button>
    ) : trip.status === 'started' ? (
      <button className="btn btn-primary" onClick={() => setOdo('complete')}><Flag /> Mark completed</button>
    ) : trip.status === 'completed' && balance > 0 ? (
      <button className="btn btn-primary" onClick={() => setPay(true)}><Wallet /> Record payment</button>
    ) : trip.status === 'completed' ? (
      <button className="btn btn-primary" onClick={() => { onClose(); navigate(`/admin/settlements?driver=${trip.driverId}`); }}><CheckCheck /> Go to settlement</button>
    ) : null;

  return (
    <>
      <Drawer
        open
        size="wide"
        onClose={onClose}
        eyebrow={<><span className="mono">{trip.code}</span><TripPill status={trip.status} /><PayPill status={payStatus} /></>}
        title={<>{trip.pickup.city === trip.drop.city ? trip.pickup.label : trip.pickup.city} → {trip.drop.city === trip.pickup.city ? trip.drop.label : trip.drop.city}</>}
        actions={
          open && (
            <Menu
              trigger={(t) => <button className="btn btn-secondary btn-sm btn-icon" onClick={t} aria-label="More actions"><MoreHorizontal /></button>}
            >
              {(close) => (
                <>
                  <button className="menu-item" onClick={() => { close(); setEdit(true); }}><Pencil /> Edit trip</button>
                  {balance > 0 && <button className="menu-item" onClick={() => { close(); setPay(true); }}><Wallet /> Record payment</button>}
                  {(trip.status === 'assigned' || trip.status === 'started') && (
                    <>
                      <div className="menu-sep" />
                      <button className="menu-item danger" onClick={() => { close(); setCancel(true); }}><Ban /> Cancel trip</button>
                    </>
                  )}
                </>
              )}
            </Menu>
          )
        }
        footer={
          <>
            <span className="muted" style={{ fontSize: 12.5 }}>Created {fmtDateTime(trip.createdAt)} by {trip.createdBy}</span>
            <span className="spacer" />
            {open && trip.status !== 'completed' && <button className="btn btn-secondary" onClick={() => setEdit(true)}><Pencil /> Edit</button>}
            {primary}
          </>
        }
      >
        {trip.status === 'cancelled' && (
          <div className="callout red" style={{ marginBottom: 16 }}>
            <Ban />
            <div><b>Cancelled</b> {fmtDateTime(trip.cancelledAt)} — {trip.cancelReason}</div>
          </div>
        )}

        {trip.status !== 'cancelled' && (
          <div className="d-card" style={{ marginBottom: 14 }}>
            <ol className="timeline horizontal">
              {steps.map((s, i) => (
                <li key={s.key} className={cx(i < idx || trip.status === 'settled' ? 'done' : i === idx ? (trip.status === 'started' ? 'current' : 'done') : '')} style={{ flexDirection: 'column', gap: 6, paddingBottom: 0 }}>
                  <span className="tl-dot">{i <= idx ? <Check /> : null}</span>
                  <div>
                    <div className="tl-title">{s.label}</div>
                    <div className="tl-meta">{s.at ? fmtDateTime(s.at) : i === idx + 1 && trip.status === 'started' && eta ? `ETA ${fmtTime(eta)}` : '—'}</div>
                    {s.meta && s.at && <div className="tl-meta">{s.meta}</div>}
                  </div>
                </li>
              ))}
            </ol>
            {trip.status === 'started' && (
              <div style={{ marginTop: 14 }}>
                <div className="progress-line"><span style={{ width: `${tripProgress(trip) * 100}%` }} /><i style={{ left: `${tripProgress(trip) * 100}%` }} /></div>
                <div className="row muted" style={{ fontSize: 12, marginTop: 8 }}>
                  <span>Started {relTime(trip.startedAt!)}</span>
                  <span className="grow" />
                  <span>{Math.round(tripProgress(trip) * 100)}% · simulated</span>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="detail-grid">
          <div className="d-card">
            <h4>Route</h4>
            <div className="route-card">
              <div className="rc-line"><span className="rc-dot" /><span className="rc-bar" /><span className="rc-dot end" /></div>
              <div>
                <div className="rc-stop">
                  <div className="rc-place">{trip.pickup.label}</div>
                  <div className="rc-meta">{fmtDate(trip.date)} · {fmtTime(trip.pickupTime)}</div>
                </div>
                <div className="rc-stop">
                  <div className="rc-place">{trip.drop.label}</div>
                  <div className="rc-meta">{trip.dropTime ? `Dropped ${fmtTime(trip.dropTime)}` : eta ? `Expected ${fmtTime(eta)}` : `≈ ${durationLabel(travelMinutes(trip.tripType === 'Round trip' ? trip.distanceKm / 2 : trip.distanceKm))} drive`}</div>
                </div>
              </div>
            </div>
            <div className="divider" style={{ margin: '12px 0' }} />
            <dl className="kv" style={{ gridTemplateColumns: '100px 1fr' }}>
              <dt>Trip type</dt><dd>{trip.tripType}</dd>
              <dt>Distance</dt><dd className="num">{trip.distanceKm.toLocaleString('en-IN')} km {trip.odoEnd ? '(odometer)' : '(est.)'}</dd>
              <dt>Passengers</dt><dd className="num">{trip.passengers}</dd>
              {trip.notes && (<><dt>Notes</dt><dd>{trip.notes}</dd></>)}
            </dl>
          </div>

          <div className="stack" style={{ gap: 14 }}>
            <div className="d-card">
              <h4>Customer</h4>
              <div className="row">
                <Avatar name={customer.name} />
                <div className="grow">
                  <button className="link" style={{ color: 'var(--ink)', fontWeight: 600 }} onClick={() => { onClose(); navigate(`/admin/customers?c=${customer.id}`); }}>{customer.name}</button>
                  <div className="muted" style={{ fontSize: 12 }}>{customer.kind} · {customer.city} · {custTrips === 1 ? 'First trip' : `${custTrips} trips`}</div>
                </div>
                <a className="btn btn-secondary btn-sm" href={`tel:${customer.phone.replace(/\s/g, '')}`}><Phone /> {customer.phone}</a>
              </div>
            </div>
            <div className="d-card">
              <h4>Driver & vehicle</h4>
              <div className="row" style={{ marginBottom: 10 }}>
                <Avatar name={driver.name} />
                <div className="grow">
                  <button className="link" style={{ color: 'var(--ink)', fontWeight: 600 }} onClick={() => { onClose(); navigate(`/admin/drivers?d=${driver.id}`); }}>{driver.name}</button>
                  <div className="muted num" style={{ fontSize: 12 }}>{driver.phone}</div>
                </div>
              </div>
              <div className="row">
                <Plate reg={vehicle.reg} />
                <span className="muted" style={{ fontSize: 12.5 }}>{vehicle.make} {vehicle.model} · {vehicle.seats} seats</span>
              </div>
            </div>
          </div>
        </div>

        <div className="section-title" style={{ marginTop: 22 }}>
          Payments <PayPill status={payStatus} />
          <span className="spacer" />
          {balance > 0 && trip.status !== 'cancelled' && <button className="btn btn-secondary btn-sm" onClick={() => setPay(true)}><Plus /> Record payment</button>}
        </div>
        <div className="panel">
          <div className="sum-card flat">
            <div><span>Fare</span><b className="money">{money(trip.fare)}</b></div>
            <div><span>Received</span><b className="money">{money(paid)}</b></div>
            <div><span>Balance due</span><b className="money" style={{ color: balance ? 'var(--red)' : undefined }}>{money(balance)}</b></div>
          </div>
          {trip.dueNote && balance > 0 && <div className="callout amber" style={{ margin: '0 14px 12px' }}>{trip.dueNote}</div>}
          {pays.length > 0 && (
            <table className="table">
              <thead>
                <tr><th>Received</th><th>Mode</th><th>Reference</th><th className="r">Amount</th><th className="r">Verification</th></tr>
              </thead>
              <tbody>
                {pays.map((p) => (
                  <tr key={p.id}>
                    <td>{fmtDateTime(p.at)}</td>
                    <td><span className="tag">{p.mode}</span></td>
                    <td className="mono muted">{p.upiRef ?? '—'}</td>
                    <td className="r money">{money(p.amount)}</td>
                    <td className="r">
                      {p.verified ? (
                        <span className="pill pill-green"><ShieldCheck /> Verified</span>
                      ) : p.mode === 'UPI' ? (
                        <button className="btn btn-secondary btn-xs" onClick={() => { verifyPayment(p.id); toast('UPI payment verified', { detail: `UTR ${p.upiRef} matched with bank statement` }); }}>
                          <ShieldCheck /> Verify
                        </button>
                      ) : (
                        <span className="pill pill-outline">With driver</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="section-title">
          Linked expenses
          <span className="muted" style={{ fontWeight: 400, fontSize: 12.5 }}>{exps.length ? `${money(approvedExp)} approved${pendingExp ? ` · ${money(pendingExp)} pending` : ''}` : ''}</span>
          <span className="spacer" />
          {exps.length > 0 && <span className="muted" style={{ fontSize: 12.5 }}>Trip margin <b className="money" style={{ color: 'var(--ink)' }}>{money(trip.fare - approvedExp)}</b></span>}
        </div>
        <div className="panel">
          {exps.length === 0 ? (
            <div className="empty" style={{ padding: 20 }}><p>No expenses submitted for this trip.</p></div>
          ) : (
            <table className="table">
              <tbody>
                {exps.map((e) => (
                  <tr key={e.id} className="click" onClick={() => { onClose(); navigate(`/admin/expenses?exp=${e.id}`); }}>
                    <td style={{ width: 110 }}><span className="mono muted">{e.code}</span></td>
                    <td><div className="primary">{e.category}</div><div className="secondary">{e.description}</div></td>
                    <td><ExpPill status={e.status} partial={e.status === 'approved' && (e.approvedAmount ?? e.amount) < e.amount} /></td>
                    <td className="r money">{money(e.status === 'approved' ? e.approvedAmount ?? e.amount : e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="section-title">Audit trail</div>
        <ol className="timeline">
          {log.map((a) => (
            <li key={a.id} className="done">
              <span className="tl-dot" style={{ background: 'var(--surface)', borderColor: 'var(--border-2)', color: 'var(--muted)' }}><Check /></span>
              <div>
                <div className="tl-title">{a.action} <span className="muted" style={{ fontWeight: 400 }}>· {a.actor}</span></div>
                <div className="tl-meta">{fmtDateTime(a.at)}{a.detail ? ` — ${a.detail}` : ''}</div>
              </div>
            </li>
          ))}
        </ol>
      </Drawer>

      <TripForm open={edit} onClose={() => setEdit(false)} trip={trip} />
      <PaymentModal trip={pay ? trip : null} onClose={() => setPay(false)} />
      <PromptModal
        open={cancel}
        onClose={() => setCancel(false)}
        title={`Cancel ${trip.code}?`}
        description={`${driver.name} will be notified. This is recorded in the audit log.`}
        label="Reason for cancellation"
        confirmLabel="Cancel trip"
        danger
        suggestions={['Customer cancelled', 'Customer postponed travel', 'Vehicle breakdown', 'Duplicate booking']}
        onSubmit={(r) => {
          cancelTrip(trip.id, r);
          toast(`${trip.code} cancelled`, { kind: 'info' });
        }}
      />
      <OdometerModal
        mode={odo}
        trip={trip}
        defaultOdo={odo === 'start' ? vehicle.odometer : (trip.odoStart ?? vehicle.odometer) + trip.distanceKm}
        onClose={() => setOdo(null)}
      />
    </>
  );
}

export function OdometerModal({ mode, trip, defaultOdo, onClose }: { mode: null | 'start' | 'complete'; trip: Trip; defaultOdo: number; onClose: () => void }) {
  const [val, setVal] = useState('');
  const v = val || String(defaultOdo);
  const n = Number(v);
  const bad = mode === 'complete' && trip.odoStart ? n <= trip.odoStart : n <= 0;
  return (
    <Modal
      open={!!mode}
      onClose={onClose}
      title={mode === 'start' ? `Start ${trip.code}` : `Complete ${trip.code}`}
      description={mode === 'start' ? 'Record the odometer reading at pickup.' : 'Record the odometer reading at drop. Distance will be calculated from the readings.'}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}><X /> Cancel</button>
          <button
            className="btn btn-primary"
            disabled={bad}
            onClick={() => {
              if (mode === 'start') {
                startTrip(trip.id, n);
                toast(`${trip.code} started`, { detail: 'Vehicle is now shown as on trip.' });
              } else {
                completeTrip(trip.id, n);
                toast(`${trip.code} completed`, { detail: trip.odoStart ? `${n - trip.odoStart} km driven` : undefined });
              }
              setVal('');
              onClose();
            }}
          >
            {mode === 'start' ? 'Start trip' : 'Complete trip'}
          </button>
        </>
      }
    >
      <Field label="Odometer (km)" error={bad ? `Must be greater than start reading ${trip.odoStart ?? ''}` : ''} hint={mode === 'complete' && trip.odoStart && !bad ? `${(n - trip.odoStart).toLocaleString('en-IN')} km since start` : undefined}>
        <input className="input num" inputMode="numeric" value={v} onChange={(e) => setVal(e.target.value.replace(/\D/g, ''))} autoFocus />
      </Field>
    </Modal>
  );
}
