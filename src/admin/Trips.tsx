import { useMemo, useState } from 'react';
import { ArrowDownUp, Download, MoreHorizontal, Plus, Search, X } from 'lucide-react';
import type { TripStatus } from '../data/types';
import { useDB } from '../data/store';
import { byId, tripPaid, tripPayStatus, type PayStatus } from '../data/selectors';
import { addDays, daysBetween, fmtDate, fmtDay, fmtTime, isoDate, money } from '../lib/format';
import { downloadFile, toCSV } from '../lib/hooks';
import { setQuery, useRoute } from '../lib/router';
import { Avatar, Empty, Menu, Plate, Route, Tabs } from '../ui/primitives';
import { PayPill, TripPill } from '../ui/status';
import { TripForm } from '../shared/TripForm';
import { TripDetail } from '../shared/TripDetail';
import { PaymentModal } from '../shared/PaymentForm';
import { toast } from '../ui/toast';

type StatusTab = 'all' | TripStatus;
type When = 'all' | 'today' | 'upcoming' | '7d' | '30d' | 'custom';

export function Trips() {
  const db = useDB();
  const route = useRoute();
  const q = route.query;
  const [search, setSearch] = useState(q.get('q') ?? '');
  const status = (q.get('status') as StatusTab) ?? 'all';
  const [driver, setDriver] = useState(q.get('driver') ?? '');
  const [vehicle, setVehicle] = useState(q.get('vehicle') ?? '');
  const [pay, setPay] = useState<'' | PayStatus>('');
  const [when, setWhen] = useState<When>((q.get('when') as When) ?? 'all');
  const [from, setFrom] = useState(isoDate(addDays(new Date(), -30)));
  const [to, setTo] = useState(isoDate(addDays(new Date(), 7)));
  const [asc, setAsc] = useState(false);
  const [payTrip, setPayTrip] = useState<string | null>(null);
  const [editTrip, setEditTrip] = useState<string | null>(null);

  const base = useMemo(() => {
    const s = search.trim().toLowerCase();
    const today = isoDate(new Date());
    return db.trips.filter((t) => {
      if (driver && t.driverId !== driver) return false;
      if (vehicle && t.vehicleId !== vehicle) return false;
      if (pay && tripPayStatus(db, t) !== pay) return false;
      const dd = daysBetween(new Date(), t.date);
      if (when === 'today' && t.date !== today && t.status !== 'started') return false;
      if (when === 'upcoming' && !(t.status === 'assigned')) return false;
      if (when === '7d' && (dd < -7 || dd > 0)) return false;
      if (when === '30d' && (dd < -30 || dd > 0)) return false;
      if (when === 'custom' && (t.date < from || t.date > to)) return false;
      if (s) {
        const c = byId(db.customers, t.customerId);
        const d = byId(db.drivers, t.driverId);
        const v = byId(db.vehicles, t.vehicleId);
        const hay = [t.code, c?.name, c?.phone, d?.name, v?.reg, t.pickup.label, t.pickup.city, t.drop.label, t.drop.city].join(' ').toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [db, search, driver, vehicle, pay, when, from, to]);

  const rows = useMemo(() => {
    const r = status === 'all' ? base : base.filter((t) => t.status === status);
    return [...r].sort((a, b) => {
      const k = (a.date + a.pickupTime).localeCompare(b.date + b.pickupTime);
      return asc ? k : -k;
    });
  }, [base, status, asc]);

  const count = (s: TripStatus) => base.filter((t) => t.status === s).length;
  const totals = rows.reduce(
    (acc, t) => {
      if (t.status === 'cancelled') return acc;
      acc.fare += t.fare;
      acc.paid += tripPaid(db, t.id);
      return acc;
    },
    { fare: 0, paid: 0 },
  );
  const filtered = !!(search || driver || vehicle || pay || when !== 'all');

  function exportCsv() {
    const data = [
      ['Trip', 'Date', 'Pickup time', 'Customer', 'Phone', 'Pickup', 'Drop', 'Type', 'Pax', 'Driver', 'Vehicle', 'Km', 'Fare (INR)', 'Received (INR)', 'Payment', 'Status'],
      ...rows.map((t) => {
        const c = byId(db.customers, t.customerId);
        return [t.code, t.date, t.pickupTime, c?.name, c?.phone, t.pickup.label, t.drop.label, t.tripType, t.passengers, byId(db.drivers, t.driverId)?.name, byId(db.vehicles, t.vehicleId)?.reg, t.distanceKm, t.fare, tripPaid(db, t.id), tripPayStatus(db, t), t.status];
      }),
    ];
    downloadFile(`trips-${isoDate(new Date())}.csv`, toCSV(data));
    toast(`Exported ${rows.length} trips`, { detail: 'CSV opens directly in Excel.' });
  }

  return (
    <>
      <div className="page-head">
        <div className="ph-text">
          <h1>Trips & Bookings</h1>
          <p>Every booking across all drivers — from assignment to settlement.</p>
        </div>
        <div className="ph-actions">
          <button className="btn btn-secondary" onClick={exportCsv}><Download /> Export</button>
          <button className="btn btn-primary" onClick={() => setQuery({ new: '1' }, false)}><Plus /> New trip</button>
        </div>
      </div>

      <section className="panel">
        <Tabs
          value={status}
          onChange={(v) => setQuery({ status: v === 'all' ? null : v })}
          tabs={[
            { value: 'all', label: 'All trips', count: base.length },
            { value: 'assigned', label: 'Assigned', count: count('assigned') },
            { value: 'started', label: 'On trip', count: count('started') },
            { value: 'completed', label: 'Completed', count: count('completed') },
            { value: 'settled', label: 'Settled', count: count('settled') },
            { value: 'cancelled', label: 'Cancelled', count: count('cancelled') },
          ]}
        />
        <div className="toolbar">
          <div className="input-affix search">
            <span className="affix"><Search /></span>
            <input className="input" placeholder="Trip, customer, phone, city…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select className="select" value={when} onChange={(e) => setWhen(e.target.value as When)} aria-label="Date">
            <option value="all">Any date</option>
            <option value="today">Today</option>
            <option value="upcoming">Upcoming</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="custom">Custom range…</option>
          </select>
          {when === 'custom' && (
            <>
              <input type="date" className="input" style={{ width: 140 }} value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
              <span className="muted">to</span>
              <input type="date" className="input" style={{ width: 140 }} value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
            </>
          )}
          <select className="select" value={driver} onChange={(e) => setDriver(e.target.value)} aria-label="Driver">
            <option value="">All drivers</option>
            {db.drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <select className="select" value={vehicle} onChange={(e) => setVehicle(e.target.value)} aria-label="Vehicle">
            <option value="">All vehicles</option>
            {db.vehicles.map((v) => <option key={v.id} value={v.id}>{v.reg}</option>)}
          </select>
          <select className="select" value={pay} onChange={(e) => setPay(e.target.value as PayStatus | '')} aria-label="Payment">
            <option value="">Any payment</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial</option>
            <option value="pending">Due</option>
          </select>
          {filtered && (
            <button className="btn btn-ghost btn-sm" onClick={() => { setSearch(''); setDriver(''); setVehicle(''); setPay(''); setWhen('all'); }}>
              <X /> Clear
            </button>
          )}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>
                  <button className="row" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit', gap: 4 }} onClick={() => setAsc(!asc)}>
                    Pickup <ArrowDownUp style={{ width: 12, height: 12 }} />
                  </button>
                </th>
                <th>Customer</th>
                <th>Route</th>
                <th>Driver · Vehicle</th>
                <th className="r">Fare</th>
                <th>Payment</th>
                <th>Status</th>
                <th style={{ width: 44 }} />
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => {
                const c = byId(db.customers, t.customerId)!;
                const d = byId(db.drivers, t.driverId)!;
                const v = byId(db.vehicles, t.vehicleId)!;
                const ps = tripPayStatus(db, t);
                return (
                  <tr key={t.id} className="click" onClick={() => setQuery({ trip: t.id }, false)}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div className="primary num">{fmtDay(t.date)}</div>
                      <div className="secondary"><span className="mono">{t.code}</span> · {fmtTime(t.pickupTime)}</div>
                    </td>
                    <td>
                      <div className="primary ellipsis" style={{ maxWidth: 170 }}>{c.name}</div>
                      <div className="secondary num">{c.phone}</div>
                    </td>
                    <td>
                      <div className="primary"><Route from={t.pickup.label} to={t.drop.label} compact /></div>
                      <div className="secondary">{t.tripType} · {t.distanceKm} km · {t.passengers} pax</div>
                    </td>
                    <td>
                      <div className="cell-row"><Avatar name={d.name} size="sm" /><span className="ellipsis" style={{ maxWidth: 140 }}>{d.name}</span></div>
                      <div style={{ marginTop: 4 }}><Plate reg={v.reg} /></div>
                    </td>
                    <td className="r">
                      <div className="primary money">{money(t.fare)}</div>
                      {ps === 'partial' && <div className="secondary money">{money(tripPaid(db, t.id))} received</div>}
                    </td>
                    <td><PayPill status={ps} /></td>
                    <td><TripPill status={t.status} /></td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <Menu trigger={(tg) => <button className="btn btn-ghost btn-sm btn-icon" onClick={tg} aria-label="Actions"><MoreHorizontal /></button>}>
                        {(close) => (
                          <>
                            <button className="menu-item" onClick={() => { close(); setQuery({ trip: t.id }, false); }}>View details</button>
                            {t.status !== 'cancelled' && t.status !== 'settled' && <button className="menu-item" onClick={() => { close(); setEditTrip(t.id); }}>Edit trip</button>}
                            {(ps === 'pending' || ps === 'partial') && t.status !== 'assigned' && <button className="menu-item" onClick={() => { close(); setPayTrip(t.id); }}>Record payment</button>}
                          </>
                        )}
                      </Menu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={4}>{rows.length} trips {filtered && <span className="muted" style={{ fontWeight: 400 }}>· filtered</span>}</td>
                  <td className="r money">{money(totals.fare)}</td>
                  <td colSpan={3} className="muted" style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{money(totals.paid)} received · {money(totals.fare - totals.paid)} balance</td>
                </tr>
              </tfoot>
            )}
          </table>
          {rows.length === 0 && <Empty title="No trips match these filters" body="Try clearing a filter or widening the date range." />}
        </div>
      </section>

      <p className="faint" style={{ fontSize: 12, marginTop: 10 }}>Range shown {when === 'custom' ? `${fmtDate(from)} – ${fmtDate(to)}` : 'by pickup date'} · Click a row for the full trip record and audit trail.</p>

      <TripForm open={q.get('new') === '1'} onClose={() => setQuery({ new: null })} onSaved={(id) => setQuery({ new: null, trip: id })} />
      <TripForm open={!!editTrip} trip={editTrip ? byId(db.trips, editTrip) : undefined} onClose={() => setEditTrip(null)} />
      <TripDetail tripId={q.get('trip')} onClose={() => setQuery({ trip: null })} />
      <PaymentModal trip={payTrip ? byId(db.trips, payTrip) ?? null : null} onClose={() => setPayTrip(null)} />
    </>
  );
}
