import { useState } from 'react';
import { CirclePlay, Flag, Phone, Receipt, Wallet } from 'lucide-react';
import type { Trip } from '../data/types';
import { completeTrip, startTrip, useDB } from '../data/store';
import { byId, tripBalance, tripEta, tripExpenses, tripPaid, tripPayStatus, tripProgress } from '../data/selectors';
import { cx, fmtDate, fmtDateTime, fmtTime, money, num } from '../lib/format';
import { useNow } from '../lib/hooks';
import { navigate } from '../lib/router';
import { Avatar, Empty, Field, Plate } from '../ui/primitives';
import { ExpPill, PayPill, TripPill } from '../ui/status';
import { toast } from '../ui/toast';
import { MHeader, Sheet, useDriver } from './DriverApp';
import { TripCard } from './Home';

type Tab = 'upcoming' | 'active' | 'done' | 'all';

export function DriverTrips() {
  const db = useDB();
  const driver = useDriver();
  const mine = db.trips.filter((t) => t.driverId === driver.id);
  const groups: Record<Tab, Trip[]> = {
    active: mine.filter((t) => t.status === 'started'),
    upcoming: mine.filter((t) => t.status === 'assigned').sort((a, b) => (a.date + a.pickupTime).localeCompare(b.date + b.pickupTime)),
    done: mine.filter((t) => t.status === 'completed' || t.status === 'settled').sort((a, b) => b.date.localeCompare(a.date)),
    all: [...mine].sort((a, b) => b.date.localeCompare(a.date)),
  };
  const [tab, setTab] = useState<Tab>(groups.active.length ? 'active' : 'upcoming');
  const list = groups[tab];
  return (
    <>
      <MHeader title="My trips" sub={`${mine.filter((t) => t.status === 'completed' || t.status === 'settled').length} completed · ${groups.upcoming.length} upcoming`} />
      <div className="m-tabs">
        {(['active', 'upcoming', 'done', 'all'] as Tab[]).map((k) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {k === 'active' ? 'On trip' : k === 'upcoming' ? 'Upcoming' : k === 'done' ? 'Completed' : 'All'}
            <span className="c">{groups[k].length}</span>
          </button>
        ))}
      </div>
      {list.map((t) => <TripCard key={t.id} t={t} />)}
      {list.length === 0 && <div className="m-card"><Empty title={tab === 'active' ? 'Not on a trip' : 'No trips here'} body={tab === 'upcoming' ? 'New assignments from the office will appear here.' : undefined} /></div>}
    </>
  );
}

export function DriverTripDetail({ id }: { id: string }) {
  const db = useDB();
  const driver = useDriver();
  const now = useNow(15_000);
  const [odo, setOdo] = useState<null | 'start' | 'complete'>(null);
  const t = byId(db.trips, id);
  if (!t || t.driverId !== driver.id) {
    return (
      <>
        <MHeader title="Trip" back="/driver/trips" />
        <div className="m-card"><Empty title="Trip not available" body="This trip is not assigned to you." /></div>
      </>
    );
  }
  const c = byId(db.customers, t.customerId)!;
  const v = byId(db.vehicles, t.vehicleId)!;
  const paid = tripPaid(db, t.id);
  const bal = tripBalance(db, t);
  const pays = db.payments.filter((p) => p.tripId === t.id);
  const exps = tripExpenses(db, t.id);
  const p = tripProgress(t, now);

  return (
    <>
      <MHeader title={<span className="mono" style={{ fontSize: 17 }}>{t.code}</span>} sub={`${fmtDate(t.date)} · ${fmtTime(t.pickupTime)}`} back="/driver/trips" right={<TripPill status={t.status} />} />

      <div className="m-card">
        <div className="route-card">
          <div className="rc-line"><span className="rc-dot" /><span className="rc-bar" /><span className="rc-dot end" /></div>
          <div>
            <div className="rc-stop"><div className="rc-place">{t.pickup.label}</div><div className="rc-meta">{t.startedAt ? `Started ${fmtTime(t.startedAt)}` : `Pickup ${fmtTime(t.pickupTime)}`}</div></div>
            <div className="rc-stop"><div className="rc-place">{t.drop.label}</div><div className="rc-meta">{t.dropTime ? `Dropped ${fmtTime(t.dropTime)}` : t.status === 'started' ? `Expected ${fmtTime(tripEta(t)!)}` : `≈ ${t.distanceKm} km`}</div></div>
          </div>
        </div>
        {t.status === 'started' && (
          <div style={{ marginTop: 14 }}>
            <div className="progress-line"><span style={{ width: `${p * 100}%` }} /><i style={{ left: `${p * 100}%` }} /></div>
          </div>
        )}
        <div className="divider" style={{ margin: '14px 0' }} />
        <div className="row">
          <Avatar name={c.name} />
          <div className="grow"><div style={{ fontWeight: 600 }}>{c.name}</div><div className="muted num" style={{ fontSize: 12.5 }}>{c.phone}</div></div>
          <a className="m-icon-btn" href={`tel:${c.phone.replace(/\s/g, '')}`} aria-label="Call customer" style={{ background: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' }}><Phone /></a>
        </div>
        {t.notes && <div className="callout" style={{ marginTop: 12 }}>{t.notes}</div>}
        <dl className="kv" style={{ gridTemplateColumns: '100px 1fr', marginTop: 14 }}>
          <dt>Trip type</dt><dd>{t.tripType}</dd>
          <dt>Passengers</dt><dd>{t.passengers}</dd>
          <dt>Vehicle</dt><dd><Plate reg={v.reg} /></dd>
          {t.odoStart && (<><dt>Odometer</dt><dd className="num">{num(t.odoStart)}{t.odoEnd ? ` → ${num(t.odoEnd)} (${num(t.odoEnd - t.odoStart)} km)` : ''}</dd></>)}
        </dl>
      </div>

      {t.status === 'cancelled' && <div className="callout red" style={{ marginTop: 12 }}>Cancelled by office: {t.cancelReason}</div>}

      {t.status !== 'cancelled' && (
        <>
          <div className="m-section">Payment <span className="grow" /><PayPill status={tripPayStatus(db, t)} /></div>
          <div className="m-card">
            <div className="stat-pair" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              <div><div className="sp-label">Fare</div><div className="sp-val" style={{ fontSize: 16 }}>{money(t.fare)}</div></div>
              <div><div className="sp-label">Received</div><div className="sp-val" style={{ fontSize: 16 }}>{money(paid)}</div></div>
              <div><div className="sp-label">Balance</div><div className="sp-val" style={{ fontSize: 16, color: bal ? 'var(--red)' : 'var(--green)' }}>{money(bal)}</div></div>
            </div>
            {t.dueNote && bal > 0 && <div className="callout amber" style={{ marginTop: 12 }}>{t.dueNote}</div>}
            {pays.map((x) => (
              <div key={x.id} className="row" style={{ marginTop: 10, fontSize: 13 }}>
                <span className="tag">{x.mode}</span>
                <span className="muted grow">{fmtDateTime(x.at)}{x.upiRef ? ` · ${x.upiRef}` : ''}</span>
                <b className="money">{money(x.amount)}</b>
              </div>
            ))}
          </div>

          <div className="m-section">Expenses <span className="grow" /><button onClick={() => navigate(`/driver/expense?trip=${t.id}`)}>+ Add</button></div>
          {exps.length ? (
            <div className="m-list">
              {exps.map((e) => (
                <div key={e.id} className="m-row">
                  <span style={{ minWidth: 0 }}><div className="mr-title">{e.category}</div><div className="mr-sub ellipsis" style={{ maxWidth: 200 }}>{e.description}</div></span>
                  <span className="mr-end">{money(e.amount)}<small><ExpPill status={e.status} /></small></span>
                </div>
              ))}
            </div>
          ) : (
            <div className="muted" style={{ fontSize: 13, padding: '0 4px' }}>No expenses added for this trip.</div>
          )}
        </>
      )}

      <div className="sticky-actions" style={{ display: 'grid', gap: 8, gridTemplateColumns: t.status === 'started' ? '1fr 1fr' : '1fr', marginTop: 12 }}>
        {t.status === 'assigned' && <button className="btn btn-primary btn-lg" style={{ borderRadius: 14 }} onClick={() => setOdo('start')}><CirclePlay /> Start trip</button>}
        {t.status === 'started' && (
          <>
            <button className="btn btn-secondary btn-lg" style={{ borderRadius: 14 }} onClick={() => navigate(`/driver/payment?trip=${t.id}`)}><Wallet /> Payment</button>
            <button className="btn btn-primary btn-lg" style={{ borderRadius: 14 }} onClick={() => setOdo('complete')}><Flag /> Complete trip</button>
          </>
        )}
        {t.status === 'completed' && bal > 0 && <button className="btn btn-primary btn-lg" style={{ borderRadius: 14 }} onClick={() => navigate(`/driver/payment?trip=${t.id}`)}><Wallet /> Record payment · {money(bal)}</button>}
        {t.status === 'completed' && bal === 0 && <button className="btn btn-secondary btn-lg" style={{ borderRadius: 14 }} onClick={() => navigate(`/driver/expense?trip=${t.id}`)}><Receipt /> Add expense</button>}
      </div>

      {odo && <OdoSheet trip={t} mode={odo} onClose={() => setOdo(null)} />}
    </>
  );
}

/** Bottom sheet to start / complete a trip with odometer reading. */
export function OdoSheet({ trip, mode, onClose }: { trip: Trip; mode: 'start' | 'complete'; onClose: () => void }) {
  const db = useDB();
  const v = byId(db.vehicles, trip.vehicleId)!;
  const suggested = mode === 'start' ? v.odometer : (trip.odoStart ?? v.odometer) + trip.distanceKm;
  const [val, setVal] = useState(String(suggested));
  const n = Number(val || 0);
  const bad = mode === 'complete' ? (trip.odoStart ? n <= trip.odoStart : n <= 0) : n <= 0;
  const bal = tripBalance(db, trip);
  return (
    <Sheet
      open
      onClose={onClose}
      title={mode === 'start' ? 'Start trip' : 'Complete trip'}
      sub={`${trip.pickup.label} → ${trip.drop.label}`}
    >
      <div className="stack">
        <Field label="Odometer reading (km)" error={bad ? `Must be more than ${trip.odoStart ?? 0}` : undefined} hint={mode === 'complete' && trip.odoStart && !bad ? `${num(n - trip.odoStart)} km this trip` : 'Read from the dashboard'}>
          <input className="input num" inputMode="numeric" value={val} autoFocus onChange={(e) => setVal(e.target.value.replace(/\D/g, ''))} style={{ fontSize: 20, fontWeight: 600, height: 54 }} />
        </Field>
        {mode === 'complete' && bal > 0 && <div className="callout amber">Customer balance of {money(bal)} is still due. You can record the payment right after completing.</div>}
        <button
          className={cx('btn btn-primary btn-lg btn-block')}
          disabled={bad}
          onClick={() => {
            if (mode === 'start') {
              startTrip(trip.id, n);
              toast('Trip started', { detail: 'Office has been notified. Drive safe!' });
            } else {
              completeTrip(trip.id, n);
              toast('Trip completed', { detail: bal > 0 ? 'Now record the customer payment' : 'Great job!' });
              if (bal > 0) navigate(`/driver/payment?trip=${trip.id}`);
            }
            onClose();
          }}
        >
          {mode === 'start' ? <><CirclePlay /> Start now</> : <><Flag /> Complete trip</>}
        </button>
      </div>
    </Sheet>
  );
}
