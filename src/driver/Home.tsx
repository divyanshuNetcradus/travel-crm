import { useState, type ReactNode } from 'react';
import { Bell, ChevronRight, CirclePlay, Flag, Phone, Receipt, Scale, UserPlus, Wallet, CircleHelp, X } from 'lucide-react';
import { useDB } from '../data/store';
import { byId, driverAccount, isToday, tripBalance, tripEta, tripProgress } from '../data/selectors';
import { fmtDay, fmtTime, money, plural, relTime } from '../lib/format';
import { useNow } from '../lib/hooks';
import { navigate } from '../lib/router';
import { Avatar } from '../ui/primitives';
import { PayPill, TripPill } from '../ui/status';
import { useDriver, MHeader, toneOf } from './DriverApp';
import { OdoSheet } from './Trips';
import type { Trip } from '../data/types';

export function DriverHome({ unread }: { unread: number }) {
  const db = useDB();
  const driver = useDriver();
  const now = useNow(15_000);
  const [odo, setOdo] = useState<{ trip: Trip; mode: 'start' | 'complete' } | null>(null);

  const mine = db.trips.filter((t) => t.driverId === driver.id);
  const active = mine.find((t) => t.status === 'started');
  const upcoming = mine.filter((t) => t.status === 'assigned').sort((a, b) => (a.date + a.pickupTime).localeCompare(b.date + b.pickupTime));
  const next = upcoming[0];
  const acc = driverAccount(db, driver.id);
  const vehicle = byId(db.vehicles, driver.vehicleId);
  const todayDone = mine.filter((t) => (t.status === 'completed' || t.status === 'settled') && t.completedAt && isToday(t.completedAt));
  const todayCollected = db.payments.filter((p) => p.driverId === driver.id && isToday(p.at)).reduce((s, p) => s + p.amount, 0);
  const unpaid = mine.filter((t) => t.status === 'completed' && tripBalance(db, t) > 0);
  const attention = db.expenses.filter((e) => e.driverId === driver.id && (e.status === 'clarification' || (e.status === 'rejected' && e.reviewedAt && Date.now() - new Date(e.reviewedAt).getTime() < 7 * 864e5)));

  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const hero = active ?? next;
  const customer = hero ? byId(db.customers, hero.customerId) : undefined;
  const p = active ? tripProgress(active, now) : 0;

  return (
    <>
      <MHeader
        title={`${hello}, ${driver.name.split(' ')[0]}`}
        sub={vehicle ? `${vehicle.reg} · ${vehicle.model.split(' ').slice(0, 2).join(' ')}` : 'Relief driver · no fixed vehicle'}
        right={
          <button className="m-icon-btn" aria-label="Notifications" onClick={() => navigate('/driver/notifications')}>
            <Bell />
            {unread > 0 && <span className="dot" />}
          </button>
        }
      />

      {hero && customer ? (
        <div className="hero-trip">
          <div className="ht-top">
            <span className="mono">{hero.code}</span>
            <span>·</span>
            {active ? <span style={{ color: '#f0c46e', fontWeight: 600 }}>● On trip · started {relTime(active.startedAt!)}</span> : <span>Next pickup {isToday(hero.date) ? 'today' : fmtDay(hero.date)} at {fmtTime(hero.pickupTime)}</span>}
          </div>
          <div className="ht-route">
            <div className="ht-stop">
              <div className="ht-place">{hero.pickup.label}</div>
              <div className="ht-meta">{active ? `Picked up ${fmtTime(active.startedAt)}` : `${hero.passengers} passengers · ${hero.tripType}`}</div>
            </div>
            <div className="ht-stop end">
              <div className="ht-place">{hero.drop.label}</div>
              <div className="ht-meta">{active ? `Expected ${fmtTime(tripEta(active)!)} · ${Math.round((1 - p) * active.distanceKm)} km to go` : `≈ ${hero.distanceKm} km`}</div>
            </div>
          </div>
          {active && <div className="progress-line" style={{ margin: '0 0 14px' }}><span style={{ width: `${p * 100}%` }} /><i style={{ left: `${p * 100}%` }} /></div>}
          <div className="ht-cust">
            <Avatar name={customer.name} size="sm" />
            <div>
              <div style={{ color: '#fff', fontWeight: 550, fontSize: 13.5 }}>{customer.name}</div>
              <div style={{ fontSize: 12, color: '#a9bcb3' }}>{customer.phone} · fare {money(hero.fare)}</div>
            </div>
            <a href={`tel:${customer.phone.replace(/\s/g, '')}`} aria-label="Call customer"><Phone /></a>
          </div>
          {hero.notes && <div style={{ fontSize: 12, color: '#c9d6cf', marginTop: 10, position: 'relative', zIndex: 1 }}>Note: {hero.notes}</div>}
          <div className="ht-actions">
            {active ? (
              <>
                <button onClick={() => navigate(`/driver/payment?trip=${active.id}`)}><Wallet />Payment</button>
                <button onClick={() => navigate(`/driver/expense?trip=${active.id}`)}><Receipt />Expense</button>
                <button className="primary" onClick={() => setOdo({ trip: active, mode: 'complete' })}><Flag />Complete</button>
              </>
            ) : (
              <>
                <button onClick={() => navigate(`/driver/trip?id=${hero.id}`)}><ChevronRight />Details</button>
                <a href={`tel:${customer.phone.replace(/\s/g, '')}`} style={{ textDecoration: 'none' }}><button style={{ width: '100%' }}><Phone />Call</button></a>
                <button className="primary" onClick={() => setOdo({ trip: hero, mode: 'start' })}><CirclePlay />Start trip</button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="m-card" style={{ textAlign: 'center', padding: 24 }}>
          <div style={{ fontWeight: 600 }}>No trips assigned right now</div>
          <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>New bookings from the office will appear here. You can also add a walk-in customer.</div>
          <button className="btn btn-primary btn-lg" style={{ marginTop: 14, borderRadius: 14 }} onClick={() => navigate('/driver/new-trip')}><UserPlus /> Add customer</button>
        </div>
      )}

      {attention.length > 0 && (
        <div className="m-list" style={{ marginTop: 12 }}>
          {attention.map((e) => (
            <button key={e.id} className="m-row" onClick={() => navigate('/driver/expenses')}>
              <span className="mr-ic" style={{ background: toneOf(e.status === 'rejected' ? 'red' : 'blue')[0], color: toneOf(e.status === 'rejected' ? 'red' : 'blue')[1] }}>{e.status === 'rejected' ? <X /> : <CircleHelp />}</span>
              <span style={{ minWidth: 0 }}>
                <div className="mr-title">{e.status === 'rejected' ? `${e.category} ${money(e.amount)} rejected` : 'Office has a question'}</div>
                <div className="mr-sub ellipsis" style={{ maxWidth: 230 }}>{e.status === 'rejected' ? e.rejectReason : e.thread[e.thread.length - 1]?.text}</div>
              </span>
              <span className="mr-end"><ChevronRight style={{ width: 16, color: 'var(--faint)' }} /></span>
            </button>
          ))}
        </div>
      )}

      <button className="m-card balance-card" style={{ marginTop: 12 }} onClick={() => navigate('/driver/settlement')}>
        <span className="mr-ic" style={{ width: 42, height: 42, borderRadius: 12, display: 'grid', placeItems: 'center', background: acc.balance < 0 ? 'var(--amber-soft)' : 'var(--accent-soft)', color: acc.balance < 0 ? 'var(--amber)' : 'var(--accent)' }}><Scale style={{ width: 19 }} /></span>
        <span className="grow">
          <div className="bc-label">{acc.balance < 0 ? 'Office owes you' : 'Payable to office'}</div>
          <div className="bc-amt">{money(Math.abs(acc.balance))}</div>
          {acc.pendingExpenses > 0 && <div className="bc-label" style={{ color: 'var(--amber)' }}>{money(acc.pendingExpenses)} expenses pending approval</div>}
        </span>
        <ChevronRight style={{ width: 18, color: 'var(--faint)' }} />
      </button>

      <div className="m-section">Quick actions</div>
      <div className="quick-grid">
        <Quick icon={<UserPlus />} tone="accent" label="Add customer" go="/driver/new-trip" />
        <Quick icon={<Wallet />} tone="green" label="Record payment" go="/driver/payment" />
        <Quick icon={<Receipt />} tone="amber" label="Add expense" go="/driver/expense" />
        <Quick icon={<Scale />} tone="blue" label="Deposit" go="/driver/settlement?deposit=1" />
      </div>

      <div className="stat-pair" style={{ marginTop: 12 }}>
        <div className="m-card"><div className="sp-label">Collected today</div><div className="sp-val">{money(todayCollected)}</div></div>
        <div className="m-card"><div className="sp-label">Trips done today</div><div className="sp-val">{todayDone.length}</div></div>
      </div>

      {unpaid.length > 0 && (
        <>
          <div className="m-section">Payment pending <span className="grow" /><button onClick={() => navigate('/driver/payment')}>Record</button></div>
          {unpaid.map((t) => <TripCard key={t.id} t={t} />)}
        </>
      )}

      <div className="m-section">Upcoming <span className="grow" /><button onClick={() => navigate('/driver/trips')}>All trips</button></div>
      {upcoming.slice(active ? 0 : 1, 4).map((t) => <TripCard key={t.id} t={t} />)}
      {upcoming.length <= (active ? 0 : 1) && <div className="muted" style={{ fontSize: 13, padding: '0 4px' }}>{plural(0, 'more trip')} scheduled.</div>}

      {odo && <OdoSheet trip={odo.trip} mode={odo.mode} onClose={() => setOdo(null)} />}
    </>
  );
}

function Quick({ icon, tone, label, go }: { icon: ReactNode; tone: string; label: string; go: string }) {
  const [bg, fg] = toneOf(tone);
  return (
    <button className="quick" onClick={() => navigate(go)}>
      <span className="q-ic" style={{ background: bg, color: fg }}>{icon}</span>
      {label}
    </button>
  );
}

export function TripCard({ t }: { t: Trip }) {
  const db = useDB();
  const c = byId(db.customers, t.customerId);
  const showPay = t.status === 'completed' || t.status === 'started' || t.status === 'settled';
  return (
    <button className="m-trip" onClick={() => navigate(`/driver/trip?id=${t.id}`)}>
      <div className="mt-top">
        <span className="mono">{t.code}</span>
        <span>·</span>
        <span>{isToday(t.date) ? 'Today' : fmtDay(t.date)}, {fmtTime(t.pickupTime)}</span>
        <span className="grow" style={{ flex: 1 }} />
        <TripPill status={t.status} />
      </div>
      <div className="mt-route">{t.pickup.label}<span className="arrow">→</span>{t.drop.label}</div>
      <div className="mt-foot">
        <span>{c?.name}</span>
        <span>· {t.passengers} pax</span>
        {showPay && <PayPill status={t.status === 'cancelled' ? 'na' : tripBalance(db, t) === 0 ? 'paid' : db.payments.some((p) => p.tripId === t.id) ? 'partial' : 'pending'} />}
        <b>{money(t.fare)}</b>
      </div>
    </button>
  );
}
