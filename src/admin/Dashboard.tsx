import { useState } from 'react';
import { AlertTriangle, ArrowUpRight, ChevronRight, CreditCard, FileWarning, Plus, Receipt, ShieldAlert, Wallet } from 'lucide-react';
import { useDB } from '../data/store';
import {
  byId,
  collectionsBetween,
  dailyCollections,
  docAlerts,
  driverAccount,
  isToday,
  periodRange,
  tripBalance,
  tripEta,
  tripProgress,
  vehicleStatus,
} from '../data/selectors';
import { fmtTime, money, plural } from '../lib/format';
import { useNow } from '../lib/hooks';
import { navigate } from '../lib/router';
import { Avatar, Plate, Route } from '../ui/primitives';
import { VEH_STATUS, TripPill } from '../ui/status';
import { CollectionsChart, Legend, SERIES } from '../ui/charts';
import { TripForm } from '../shared/TripForm';
import { TripDetail } from '../shared/TripDetail';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function Dashboard() {
  const db = useDB();
  const now = useNow(15_000);
  const [newTrip, setNewTrip] = useState(false);
  const [openTrip, setOpenTrip] = useState<string | null>(null);

  // today's trips (by pickup date)
  const todays = db.trips.filter((t) => isToday(t.date));
  const active = db.trips.filter((t) => t.status === 'started');
  const doneToday = todays.filter((t) => t.status === 'completed' || t.status === 'settled').length;
  const cancelledToday = todays.filter((t) => t.status === 'cancelled').length;
  const upcomingToday = todays.filter((t) => t.status === 'assigned');

  const today = collectionsBetween(db, ...periodRange('today'));
  const week = collectionsBetween(db, ...periodRange('week'));
  const month = collectionsBetween(db, ...periodRange('month'));

  const accounts = db.drivers.filter((d) => d.active).map((d) => ({ d, a: driverAccount(db, d.id) }));
  const owedToOffice = accounts.filter((x) => x.a.balance > 0).reduce((s, x) => s + x.a.balance, 0);
  const owedToDrivers = accounts.filter((x) => x.a.balance < 0).reduce((s, x) => s - x.a.balance, 0);
  const outstanding = accounts.filter((x) => Math.abs(x.a.balance) >= 1).sort((a, b) => b.a.balance - a.a.balance);
  const maxOut = Math.max(1, ...outstanding.map((x) => Math.abs(x.a.balance)));

  const pendingExp = db.expenses.filter((e) => e.status === 'pending');
  const clarify = db.expenses.filter((e) => e.status === 'clarification');
  const pendingDeps = db.deposits.filter((d) => d.status === 'submitted');
  const unverified = db.payments.filter((p) => p.mode === 'UPI' && !p.verified);
  const dues = db.trips.filter((t) => (t.status === 'completed' || t.status === 'started') && tripBalance(db, t) > 0 && (t.status === 'completed' || db.payments.some((p) => p.tripId === t.id)));
  const docs = docAlerts(db);

  const fleet = { available: 0, on_trip: 0, maintenance: 0, inactive: 0 };
  db.vehicles.forEach((v) => fleet[vehicleStatus(db, v)]++);

  const series = dailyCollections(db, 14);
  const fortnight = series.reduce((s, d) => ({ cash: s.cash + d.cash, upi: s.upi + d.upi }), { cash: 0, upi: 0 });

  const attention = [
    { show: pendingExp.length > 0, icon: <Receipt />, tone: 'amber', title: `${plural(pendingExp.length, 'expense')} awaiting approval`, sub: clarify.length ? `${clarify.length} more waiting on driver clarification` : 'Approve, reject or ask for clarification', value: money(pendingExp.reduce((s, e) => s + e.amount, 0)), go: '/admin/expenses?status=pending' },
    { show: pendingDeps.length > 0, icon: <Wallet />, tone: 'green', title: `${plural(pendingDeps.length, 'deposit')} to confirm`, sub: pendingDeps.map((d) => byId(db.drivers, d.driverId)?.name.split(' ')[0]).join(', '), value: money(pendingDeps.reduce((s, d) => s + d.amount, 0)), go: `/admin/settlements?driver=${pendingDeps[0]?.driverId ?? ''}` },
    { show: unverified.length > 0, icon: <CreditCard />, tone: 'blue', title: `${plural(unverified.length, 'UPI payment')} not yet verified`, sub: 'Match UTR numbers against the bank statement', value: money(unverified.reduce((s, p) => s + p.amount, 0)), go: '/admin/payments?tab=unverified' },
    { show: dues.length > 0, icon: <AlertTriangle />, tone: 'red', title: `${plural(dues.length, 'trip')} with customer dues`, sub: 'Partial or pending customer payments', value: money(dues.reduce((s, t) => s + tripBalance(db, t), 0)), go: '/admin/payments?tab=dues' },
    { show: docs.length > 0, icon: <FileWarning />, tone: 'red', title: `${plural(docs.length, 'vehicle document')} expiring`, sub: docs.slice(0, 2).map((d) => `${d.vehicle.reg.slice(-7)} ${d.kind} ${d.days < 0 ? 'expired' : `in ${d.days}d`}`).join(' · '), value: '', go: '/admin/fleet?tab=documents' },
  ].filter((a) => a.show);

  const toneBg: Record<string, [string, string]> = {
    amber: ['var(--amber-soft)', 'var(--amber)'],
    green: ['var(--green-soft)', 'var(--green)'],
    blue: ['var(--blue-soft)', 'var(--blue)'],
    red: ['var(--red-soft)', 'var(--red)'],
  };

  const dateLabel = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <div className="page-head">
        <div className="ph-text">
          <h1>{greeting()}</h1>
          <p>{dateLabel} · {plural(active.length, 'vehicle')} on the road, {plural(upcomingToday.length, 'more pickup')} scheduled today</p>
        </div>
        <div className="ph-actions">
          <button className="btn btn-secondary" onClick={() => navigate('/admin/reports')}>Reports</button>
          <button className="btn btn-primary" onClick={() => setNewTrip(true)}><Plus /> New trip</button>
        </div>
      </div>

      <div className="metric-strip" style={{ ['--cols' as string]: 5 }}>
        <button className="metric" onClick={() => navigate('/admin/trips?when=today')}>
          <div className="m-label">Today’s trips</div>
          <div className="m-value">{todays.length + active.filter((t) => !isToday(t.date)).length}</div>
          <div className="m-foot">
            <span><b>{active.length}</b> active</span>
            <span><b>{doneToday}</b> completed</span>
            <span><b>{upcomingToday.length}</b> scheduled</span>
            <span><b>{cancelledToday}</b> cancelled</span>
          </div>
        </button>
        <CollectionMetric label="Collected today" c={today} />
        <CollectionMetric label="This week" c={week} />
        <CollectionMetric label="This month" c={month} />
        <button className="metric" onClick={() => navigate('/admin/settlements')}>
          <div className="m-label">Outstanding with drivers</div>
          <div className="m-value">{money(owedToOffice)}</div>
          <div className="m-foot">
            <span><b>{accounts.filter((x) => x.a.balance >= 1).length}</b> drivers</span>
            {owedToDrivers > 0 && <span>office owes <b>{money(owedToDrivers)}</b></span>}
          </div>
        </button>
      </div>

      <div className="grid-dash">
        <div className="col">
          <section className="panel">
            <div className="panel-head">
              <h3>On the road</h3>
              <span className="pill pill-blue"><span className="dot live" />{active.length} live</span>
              <span className="spacer" />
              <button className="btn btn-ghost btn-sm" onClick={() => navigate('/admin/tracking')}>Open map <ArrowUpRight /></button>
            </div>
            <table className="table">
              <thead>
                <tr><th>Trip</th><th>Driver & vehicle</th><th style={{ width: '30%' }}>Progress</th><th className="r">ETA</th></tr>
              </thead>
              <tbody>
                {active.map((t) => {
                  const d = byId(db.drivers, t.driverId)!;
                  const v = byId(db.vehicles, t.vehicleId)!;
                  const c = byId(db.customers, t.customerId)!;
                  const p = tripProgress(t, now);
                  return (
                    <tr key={t.id} className="click" onClick={() => setOpenTrip(t.id)}>
                      <td>
                        <div className="primary"><Route from={t.pickup.city} to={t.drop.city === t.pickup.city ? t.drop.label : t.drop.city} compact /></div>
                        <div className="secondary"><span className="mono">{t.code}</span> · {c.name}</div>
                      </td>
                      <td>
                        <div className="cell-row"><Avatar name={d.name} size="sm" /><span className="ellipsis">{d.name}</span></div>
                        <div style={{ marginTop: 4 }}><Plate reg={v.reg} /></div>
                      </td>
                      <td>
                        <div className="progress-line"><span style={{ width: `${p * 100}%` }} /><i style={{ left: `${p * 100}%` }} /></div>
                        <div className="secondary" style={{ marginTop: 6 }}>{Math.round(p * t.distanceKm)} of {t.distanceKm} km</div>
                      </td>
                      <td className="r num" style={{ whiteSpace: 'nowrap' }}>{fmtTime(tripEta(t)!)}</td>
                    </tr>
                  );
                })}
                {upcomingToday.map((t) => {
                  const d = byId(db.drivers, t.driverId)!;
                  const v = byId(db.vehicles, t.vehicleId)!;
                  const c = byId(db.customers, t.customerId)!;
                  return (
                    <tr key={t.id} className="click" onClick={() => setOpenTrip(t.id)}>
                      <td>
                        <div className="primary"><Route from={t.pickup.label} to={t.drop.label} compact /></div>
                        <div className="secondary"><span className="mono">{t.code}</span> · {c.name}</div>
                      </td>
                      <td>
                        <div className="cell-row"><Avatar name={d.name} size="sm" /><span className="ellipsis">{d.name}</span></div>
                        <div style={{ marginTop: 4 }}><Plate reg={v.reg} /></div>
                      </td>
                      <td><TripPill status="assigned" /><div className="muted" style={{ fontSize: 12, marginTop: 4, whiteSpace: 'nowrap' }}>Pickup at {fmtTime(t.pickupTime)}</div></td>
                      <td className="r muted">—</td>
                    </tr>
                  );
                })}
                {active.length + upcomingToday.length === 0 && (
                  <tr><td colSpan={4}><div className="empty" style={{ padding: 18 }}><p>No vehicles on the road right now.</p></div></td></tr>
                )}
              </tbody>
            </table>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h3>Collections</h3>
              <span className="sub">Last 14 days</span>
              <span className="spacer" />
              <Legend items={[{ label: 'Cash', color: SERIES.cash, value: money(fortnight.cash) }, { label: 'UPI', color: SERIES.upi, value: money(fortnight.upi) }]} />
            </div>
            <div className="panel-body">
              <CollectionsChart data={series} />
            </div>
          </section>
        </div>

        <div className="col">
          <section className="panel">
            <div className="panel-head">
              <h3>Needs attention</h3>
              <span className="spacer" />
              {attention.length === 0 && <span className="pill pill-green">All clear</span>}
            </div>
            {attention.map((a) => (
              <button key={a.title} className="attn" onClick={() => navigate(a.go)}>
                <span className="a-ic" style={{ background: toneBg[a.tone][0], color: toneBg[a.tone][1] }}>{a.icon}</span>
                <span style={{ minWidth: 0 }}>
                  <div className="a-title">{a.title}</div>
                  <div className="a-sub ellipsis">{a.sub}</div>
                </span>
                <span className="a-end">{a.value}<ChevronRight /></span>
              </button>
            ))}
            {attention.length === 0 && <div className="empty" style={{ padding: 18 }}><p>Nothing pending. Approvals, deposits and verifications are up to date.</p></div>}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h3>Fleet status</h3>
              <span className="sub">{db.vehicles.length} vehicles</span>
              <span className="spacer" />
              <button className="btn btn-ghost btn-sm" onClick={() => navigate('/admin/fleet')}>Fleet <ChevronRight /></button>
            </div>
            <div className="panel-body">
              <div className="stack-bar">
                {(Object.keys(fleet) as (keyof typeof fleet)[]).filter((k) => fleet[k] > 0).map((k) => (
                  <span key={k} style={{ flexGrow: fleet[k], background: VEH_STATUS[k].color }} title={`${VEH_STATUS[k].label}: ${fleet[k]}`} />
                ))}
              </div>
              <div className="stack-legend">
                {(Object.keys(fleet) as (keyof typeof fleet)[]).map((k) => (
                  <div key={k}>
                    <span className="legend-dot" style={{ background: VEH_STATUS[k].color }} />
                    {VEH_STATUS[k].label}
                    <b>{fleet[k]}</b>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h3>Outstanding by driver</h3>
              <span className="spacer" />
              <button className="btn btn-ghost btn-sm" onClick={() => navigate('/admin/settlements')}>Ledger <ChevronRight /></button>
            </div>
            <div className="driver-list">
              {outstanding.map(({ d, a }) => (
                <button key={d.id} className="dl-item" onClick={() => navigate(`/admin/settlements?driver=${d.id}`)}>
                  <Avatar name={d.name} size="sm" />
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <div className="dl-name ellipsis">{d.name}</div>
                    <div className="bar" style={{ height: 4, marginTop: 5, maxWidth: 180 }}>
                      <span style={{ width: `${(Math.abs(a.balance) / maxOut) * 100}%`, background: a.balance > 0 ? 'var(--accent)' : 'var(--saffron)' }} />
                    </div>
                  </span>
                  <span className="dl-amt">
                    {money(Math.abs(a.balance))}
                    <small>{a.balance > 0 ? 'to office' : 'to driver'}</small>
                  </span>
                </button>
              ))}
              {outstanding.length === 0 && <div className="empty" style={{ padding: 18 }}><ShieldAlert /><p>All drivers are settled.</p></div>}
            </div>
          </section>
        </div>
      </div>

      <TripForm open={newTrip} onClose={() => setNewTrip(false)} onSaved={(id) => setOpenTrip(id)} />
      <TripDetail tripId={openTrip} onClose={() => setOpenTrip(null)} />
    </>
  );
}

function CollectionMetric({ label, c }: { label: string; c: { cash: number; upi: number; total: number } }) {
  const cashPct = c.total ? (c.cash / c.total) * 100 : 0;
  return (
    <button className="metric" onClick={() => navigate('/admin/reports?tab=collections')}>
      <div className="m-label">{label}</div>
      <div className="m-value">{money(c.total)}</div>
      <div className="bar" style={{ height: 4, marginTop: 9, gap: c.cash && c.upi ? 2 : 0, background: c.total ? 'transparent' : undefined }}>
        <span style={{ width: `${cashPct}%`, background: SERIES.cash, borderRadius: 2 }} />
        <span style={{ flex: 1, background: c.total ? SERIES.upi : 'transparent', borderRadius: 2 }} />
      </div>
      <div className="m-foot">
        <span><span className="legend-dot" style={{ background: SERIES.cash }} />Cash <b>{money(c.cash)}</b></span>
        <span><span className="legend-dot" style={{ background: SERIES.upi }} />UPI <b>{money(c.upi)}</b></span>
      </div>
    </button>
  );
}
