import { useDB } from '../data/store';
import { byId, tripBalance } from '../data/selectors';
import { fmtDay, money } from '../lib/format';
import { navigate } from '../lib/router';
import { Empty } from '../ui/primitives';
import { PaymentForm } from '../shared/PaymentForm';
import { MHeader, useDriver } from './DriverApp';

export function RecordPayment({ tripId }: { tripId: string | null }) {
  const db = useDB();
  const driver = useDriver();
  const trip = tripId ? byId(db.trips, tripId) : undefined;

  if (trip && trip.driverId === driver.id) {
    const c = byId(db.customers, trip.customerId);
    return (
      <div className="m-form">
        <MHeader title="Record payment" sub={`${trip.code} · ${c?.name}`} back />
        <PaymentForm trip={trip} mobile onDone={() => navigate(`/driver/trip?id=${trip.id}`, { replace: true })} />
      </div>
    );
  }

  // choose a trip with a balance
  const due = db.trips
    .filter((t) => t.driverId === driver.id && (t.status === 'started' || t.status === 'completed') && tripBalance(db, t) > 0)
    .sort((a, b) => (a.status === 'started' ? -1 : 1) - (b.status === 'started' ? -1 : 1) || b.date.localeCompare(a.date));

  return (
    <>
      <MHeader title="Record payment" sub="Choose the trip the customer is paying for" back="/driver" />
      {due.length ? (
        due.map((t) => {
          const c = byId(db.customers, t.customerId);
          return (
            <button key={t.id} className="m-trip" onClick={() => navigate(`/driver/payment?trip=${t.id}`)}>
              <div className="mt-top"><span className="mono">{t.code}</span><span>· {fmtDay(t.date)}</span><span style={{ flex: 1 }} />{t.status === 'started' ? <span className="pill pill-blue"><span className="dot live" />On trip</span> : <span className="pill pill-green">Completed</span>}</div>
              <div className="mt-route">{c?.name}</div>
              <div className="mt-foot"><span>{t.pickup.city} → {t.drop.city}</span><b style={{ color: 'var(--red)' }}>{money(tripBalance(db, t))} due</b></div>
            </button>
          );
        })
      ) : (
        <div className="m-card"><Empty title="No payments pending" body="All your trips are fully paid." /></div>
      )}
    </>
  );
}
