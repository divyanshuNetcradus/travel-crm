import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useDB } from '../data/store';
import { byId, driverAccount, vehicleUtilisation } from '../data/selectors';
import { addDays, daysBetween, fmtDate, fmtDay, isoDate, money, num, startOfDay, toDate } from '../lib/format';
import { downloadFile, toCSV } from '../lib/hooks';
import { setQuery, useRoute } from '../lib/router';
import { Avatar, Plate, Seg, Tabs } from '../ui/primitives';
import { CollectionsChart, HBars, Legend, SERIES } from '../ui/charts';
import { CATEGORIES } from './Expenses';
import { toast } from '../ui/toast';

type Tab = 'collections' | 'expenses' | 'settlement' | 'utilisation';
type Range = 'month' | '30' | '90' | 'custom';

export function Reports() {
  const db = useDB();
  const route = useRoute();
  const tab = (route.query.get('tab') as Tab) ?? 'collections';
  const [range, setRange] = useState<Range>('30');
  const [cf, setCf] = useState(isoDate(addDays(new Date(), -13)));
  const [ct, setCt] = useState(isoDate(new Date()));
  const [grain, setGrain] = useState<'day' | 'month'>('day');

  const [from, to] = useMemo<[Date, Date]>(() => {
    const end = addDays(startOfDay(new Date()), 1);
    if (range === 'month') return [new Date(new Date().getFullYear(), new Date().getMonth(), 1), end];
    if (range === 'custom') return [toDate(cf), addDays(toDate(ct), 1)];
    return [addDays(end, -Number(range)), end];
  }, [range, cf, ct]);
  const inRange = (iso: string) => {
    const t = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso).getTime();
    return t >= from.getTime() && t < to.getTime();
  };
  const label = `${fmtDate(from)} – ${fmtDate(addDays(to, -1))}`;

  /* collections */
  const pays = db.payments.filter((p) => inRange(p.at));
  const days = Math.max(1, daysBetween(from, to));
  const daily = Array.from({ length: days }, (_, i) => {
    const d = isoDate(addDays(from, i));
    const ps = pays.filter((p) => isoDate(new Date(p.at)) === d);
    return { date: d, cash: ps.filter((p) => p.mode === 'Cash').reduce((s, p) => s + p.amount, 0), upi: ps.filter((p) => p.mode === 'UPI').reduce((s, p) => s + p.amount, 0) };
  });
  const monthly = Object.values(
    daily.reduce<Record<string, { date: string; cash: number; upi: number }>>((acc, d) => {
      const k = d.date.slice(0, 7);
      acc[k] = acc[k] ?? { date: k + '-01', cash: 0, upi: 0 };
      acc[k].cash += d.cash;
      acc[k].upi += d.upi;
      return acc;
    }, {}),
  );
  const cash = pays.filter((p) => p.mode === 'Cash').reduce((s, p) => s + p.amount, 0);
  const upi = pays.filter((p) => p.mode === 'UPI').reduce((s, p) => s + p.amount, 0);

  /* expenses */
  const exps = db.expenses.filter((e) => inRange(e.date) && e.status === 'approved');
  const expAmt = (e: (typeof exps)[number]) => e.approvedAmount ?? e.amount;
  const byCat = CATEGORIES.map((c) => ({ label: c, value: exps.filter((e) => e.category === c).reduce((s, e) => s + expAmt(e), 0), sub: `${exps.filter((e) => e.category === c).length} bills` })).sort((a, b) => b.value - a.value);
  const pendingInRange = db.expenses.filter((e) => inRange(e.date) && (e.status === 'pending' || e.status === 'clarification'));
  const byDriverExp = db.drivers.map((d) => ({ d, approved: exps.filter((e) => e.driverId === d.id).reduce((s, e) => s + expAmt(e), 0), pending: pendingInRange.filter((e) => e.driverId === d.id).reduce((s, e) => s + e.amount, 0), count: exps.filter((e) => e.driverId === d.id).length })).filter((x) => x.approved || x.pending).sort((a, b) => b.approved - a.approved);
  const byVehicleExp = db.vehicles.map((v) => ({ v, approved: exps.filter((e) => e.vehicleId === v.id).reduce((s, e) => s + expAmt(e), 0), fuel: exps.filter((e) => e.vehicleId === v.id && e.category === 'Fuel').reduce((s, e) => s + expAmt(e), 0) })).filter((x) => x.approved).sort((a, b) => b.approved - a.approved);
  const expTotal = exps.reduce((s, e) => s + expAmt(e), 0);

  /* settlement (all-time running balance, as of today) */
  const settle = db.drivers.map((d) => ({ d, a: driverAccount(db, d.id), last: db.settlements.filter((s) => s.driverId === d.id).sort((x, y) => y.closedAt.localeCompare(x.closedAt))[0] })).filter((x) => x.d.active || Math.abs(x.a.balance) >= 1);

  /* utilisation */
  const util = db.vehicles.map((v) => ({ v, u: vehicleUtilisation(db, v, from, to) }));

  function exportCsv() {
    let rows: (string | number | undefined)[][] = [];
    if (tab === 'collections') rows = [[`Collections report ${label}`], ['Date', 'Cash (INR)', 'UPI (INR)', 'Total (INR)'], ...(grain === 'day' ? daily : monthly).map((d) => [d.date, d.cash, d.upi, d.cash + d.upi]), ['Total', cash, upi, cash + upi]];
    if (tab === 'expenses') rows = [[`Approved expenses ${label}`], ['Category', 'Amount (INR)', 'Bills'], ...byCat.map((c) => [c.label, c.value, c.sub]), [], ['Driver', 'Approved (INR)', 'Pending (INR)'], ...byDriverExp.map((x) => [x.d.name, x.approved, x.pending]), [], ['Vehicle', 'Approved (INR)', 'Fuel (INR)'], ...byVehicleExp.map((x) => [x.v.reg, x.approved, x.fuel])];
    if (tab === 'settlement') rows = [[`Driver settlement as of ${fmtDate(new Date())}`], ['Driver', 'Collections', 'Approved expenses', 'Pending expenses', 'Deposits confirmed', 'Paid to driver', 'Payable to office', 'Last settled'], ...settle.map(({ d, a, last }) => [d.name, a.collections, a.approvedExpenses, a.pendingExpenses, a.depositsConfirmed, a.payouts, a.balance, last ? fmtDate(last.closedAt) : 'Never'])];
    if (tab === 'utilisation') rows = [[`Vehicle utilisation ${label}`], ['Vehicle', 'Type', 'Trips', 'Km', 'Active days', 'Idle days', 'Utilisation %', 'Revenue', 'Approved expenses'], ...util.map(({ v, u }) => [v.reg, v.type, u.trips, u.km, u.activeDays, u.idleDays, Math.round(u.utilisation * 100), u.revenue, u.expenses])];
    downloadFile(`${tab}-report-${isoDate(new Date())}.csv`, toCSV(rows));
    toast('Report exported', { detail: 'CSV opens directly in Excel' });
  }

  return (
    <>
      <div className="page-head">
        <div className="ph-text">
          <h1>Reports</h1>
          <p>{tab === 'settlement' ? `Running balances as of ${fmtDate(new Date())}` : label} · every figure is calculated from trip, payment and expense records.</p>
        </div>
        <div className="ph-actions">
          {tab !== 'settlement' && (
            <>
              <Seg value={range} onChange={setRange} options={[{ value: 'month', label: 'This month' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: 'custom', label: 'Custom' }]} />
              {range === 'custom' && (
                <>
                  <input type="date" className="input" style={{ width: 140 }} value={cf} onChange={(e) => setCf(e.target.value)} aria-label="From" />
                  <input type="date" className="input" style={{ width: 140 }} value={ct} onChange={(e) => setCt(e.target.value)} aria-label="To" />
                </>
              )}
            </>
          )}
          <button className="btn btn-secondary" onClick={() => window.print()}><Printer /> PDF</button>
          <button className="btn btn-secondary" onClick={exportCsv}><Download /> Excel</button>
        </div>
      </div>

      <section className="panel" style={{ marginBottom: 16 }}>
        <Tabs value={tab} onChange={(v) => setQuery({ tab: v })} tabs={[{ value: 'collections', label: 'Collections' }, { value: 'expenses', label: 'Expenses' }, { value: 'settlement', label: 'Driver settlement' }, { value: 'utilisation', label: 'Vehicle utilisation' }]} />
      </section>

      {tab === 'collections' && (
        <div className="col">
          <div className="metric-strip" style={{ ['--cols' as string]: 4 }}>
            <div className="metric"><div className="m-label">Total collected</div><div className="m-value">{money(cash + upi)}</div><div className="m-foot">{pays.length} payments</div></div>
            <div className="metric"><div className="m-label"><span className="legend-dot" style={{ background: SERIES.cash }} />Cash</div><div className="m-value">{money(cash)}</div><div className="m-foot">{cash + upi ? Math.round((cash / (cash + upi)) * 100) : 0}%</div></div>
            <div className="metric"><div className="m-label"><span className="legend-dot" style={{ background: SERIES.upi }} />UPI</div><div className="m-value">{money(upi)}</div><div className="m-foot">{cash + upi ? Math.round((upi / (cash + upi)) * 100) : 0}%</div></div>
            <div className="metric"><div className="m-label">Daily average</div><div className="m-value">{money((cash + upi) / days)}</div><div className="m-foot">over {days} days</div></div>
          </div>
          <section className="panel">
            <div className="panel-head">
              <h3>{grain === 'day' ? 'Daily' : 'Monthly'} collections</h3>
              <Seg value={grain} onChange={setGrain} options={[{ value: 'day', label: 'Daily' }, { value: 'month', label: 'Monthly' }]} />
              <span className="spacer" />
              <Legend items={[{ label: 'Cash', color: SERIES.cash }, { label: 'UPI', color: SERIES.upi }]} />
            </div>
            <div className="panel-body"><CollectionsChart data={grain === 'day' ? daily : monthly} height={230} /></div>
          </section>
          <div className="grid-2">
            <section className="panel">
              <div className="panel-head"><h3>{grain === 'day' ? 'Day-wise' : 'Month-wise'}</h3></div>
              <div className="table-wrap" style={{ maxHeight: 400 }}>
                <table className="table">
                  <thead><tr><th>{grain === 'day' ? 'Date' : 'Month'}</th><th className="r">Cash</th><th className="r">UPI</th><th className="r">Total</th></tr></thead>
                  <tbody>
                    {[...(grain === 'day' ? daily : monthly)].reverse().filter((d) => d.cash + d.upi > 0).map((d) => (
                      <tr key={d.date}><td>{grain === 'day' ? fmtDay(d.date) : toDate(d.date).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</td><td className="r money">{money(d.cash)}</td><td className="r money">{money(d.upi)}</td><td className="r money primary">{money(d.cash + d.upi)}</td></tr>
                    ))}
                  </tbody>
                  <tfoot><tr><td>Total</td><td className="r money">{money(cash)}</td><td className="r money">{money(upi)}</td><td className="r money">{money(cash + upi)}</td></tr></tfoot>
                </table>
              </div>
            </section>
            <section className="panel">
              <div className="panel-head"><h3>By driver</h3></div>
              <table className="table">
                <thead><tr><th>Driver</th><th className="r">Cash</th><th className="r">UPI</th><th className="r">Total</th></tr></thead>
                <tbody>
                  {db.drivers.map((d) => {
                    const ps = pays.filter((p) => p.driverId === d.id);
                    const c = ps.filter((p) => p.mode === 'Cash').reduce((s, p) => s + p.amount, 0);
                    const u = ps.filter((p) => p.mode === 'UPI').reduce((s, p) => s + p.amount, 0);
                    return { d, c, u };
                  }).filter((x) => x.c + x.u > 0).sort((a, b) => b.c + b.u - (a.c + a.u)).map(({ d, c, u }) => (
                    <tr key={d.id}><td><div className="cell-row"><Avatar name={d.name} size="sm" />{d.name}</div></td><td className="r money">{money(c)}</td><td className="r money">{money(u)}</td><td className="r money primary">{money(c + u)}</td></tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="col">
          <div className="metric-strip" style={{ ['--cols' as string]: 3 }}>
            <div className="metric"><div className="m-label">Approved expenses</div><div className="m-value">{money(expTotal)}</div><div className="m-foot">{exps.length} bills</div></div>
            <div className="metric"><div className="m-label">Pending review</div><div className="m-value">{money(pendingInRange.reduce((s, e) => s + e.amount, 0))}</div><div className="m-foot">{pendingInRange.length} claims (not included above)</div></div>
            <div className="metric"><div className="m-label">Expense ratio</div><div className="m-value">{cash + upi ? Math.round((expTotal / (cash + upi)) * 100) : 0}%</div><div className="m-foot">of collections in the period</div></div>
          </div>
          <div className="grid-2">
            <section className="panel">
              <div className="panel-head"><h3>By category</h3><span className="sub">approved only</span></div>
              <div className="panel-body"><HBars rows={byCat} /></div>
            </section>
            <section className="panel">
              <div className="panel-head"><h3>By vehicle</h3></div>
              <table className="table">
                <thead><tr><th>Vehicle</th><th className="r">Fuel</th><th className="r">Total</th></tr></thead>
                <tbody>{byVehicleExp.map(({ v, approved, fuel }) => <tr key={v.id}><td><Plate reg={v.reg} /> <span className="muted" style={{ fontSize: 12 }}>{v.model.split(' ').slice(0, 2).join(' ')}</span></td><td className="r money">{money(fuel)}</td><td className="r money primary">{money(approved)}</td></tr>)}</tbody>
              </table>
            </section>
          </div>
          <section className="panel">
            <div className="panel-head"><h3>By driver</h3></div>
            <table className="table">
              <thead><tr><th>Driver</th><th className="r">Approved bills</th><th className="r">Approved</th><th className="r">Pending</th></tr></thead>
              <tbody>{byDriverExp.map(({ d, approved, pending, count }) => <tr key={d.id}><td><div className="cell-row"><Avatar name={d.name} size="sm" />{d.name}</div></td><td className="r num">{count}</td><td className="r money primary">{money(approved)}</td><td className="r money" style={{ color: pending ? 'var(--amber)' : 'var(--faint)' }}>{pending ? money(pending) : '—'}</td></tr>)}</tbody>
            </table>
          </section>
        </div>
      )}

      {tab === 'settlement' && (
        <section className="panel">
          <div className="panel-head"><h3>Driver settlement & outstanding</h3><span className="sub">Payable = collections − approved expenses − confirmed deposits (+ paid to driver)</span></div>
          <table className="table">
            <thead><tr><th>Driver</th><th className="r">Collections</th><th className="r">Approved exp.</th><th className="r">Deposits</th><th className="r">Paid to driver</th><th className="r">Payable to office</th><th className="r">Pending exp.</th><th>Last settled</th></tr></thead>
            <tbody>
              {settle.map(({ d, a, last }) => (
                <tr key={d.id}>
                  <td><div className="cell-row"><Avatar name={d.name} size="sm" />{d.name}</div></td>
                  <td className="r money">{money(a.collections)}</td>
                  <td className="r money">{money(a.approvedExpenses)}</td>
                  <td className="r money">{money(a.depositsConfirmed)}</td>
                  <td className="r money">{a.payouts ? money(a.payouts) : '—'}</td>
                  <td className="r money primary" style={{ color: a.balance <= -1 ? 'var(--amber)' : undefined }}>{money(a.balance)}</td>
                  <td className="r money muted">{a.pendingExpenses ? money(a.pendingExpenses) : '—'}</td>
                  <td className="muted">{last ? fmtDate(last.closedAt) : 'Never'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td className="r money">{money(settle.reduce((s, x) => s + x.a.collections, 0))}</td>
                <td className="r money">{money(settle.reduce((s, x) => s + x.a.approvedExpenses, 0))}</td>
                <td className="r money">{money(settle.reduce((s, x) => s + x.a.depositsConfirmed, 0))}</td>
                <td className="r money">{money(settle.reduce((s, x) => s + x.a.payouts, 0))}</td>
                <td className="r money">{money(settle.reduce((s, x) => s + x.a.balance, 0))}</td>
                <td className="r money">{money(settle.reduce((s, x) => s + x.a.pendingExpenses, 0))}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </section>
      )}

      {tab === 'utilisation' && (
        <section className="panel">
          <div className="panel-head"><h3>Vehicle utilisation</h3><span className="sub">{days} days · active day = at least one trip started</span></div>
          <table className="table">
            <thead><tr><th>Vehicle</th><th>Type</th><th className="r">Trips</th><th className="r">Km</th><th className="r">Active</th><th className="r">Idle</th><th style={{ width: 160 }}>Utilisation</th><th className="r">Revenue</th><th className="r">Expenses</th><th className="r">Net</th></tr></thead>
            <tbody>
              {util.sort((a, b) => b.u.utilisation - a.u.utilisation).map(({ v, u }) => (
                <tr key={v.id}>
                  <td><Plate reg={v.reg} /><div className="secondary" style={{ marginTop: 3 }}>{byId(db.drivers, v.driverId)?.name ?? 'Unassigned'}</div></td>
                  <td>{v.type}</td>
                  <td className="r num">{u.trips}</td>
                  <td className="r num">{num(u.km)}</td>
                  <td className="r num">{u.activeDays}d</td>
                  <td className="r num">{u.idleDays}d</td>
                  <td><div className="row"><div className="bar grow"><span style={{ width: `${u.utilisation * 100}%`, background: 'var(--accent)', borderRadius: 999 }} /></div><span className="num" style={{ fontSize: 12, width: 34, textAlign: 'right' }}>{Math.round(u.utilisation * 100)}%</span></div></td>
                  <td className="r money">{money(u.revenue)}</td>
                  <td className="r money">{money(u.expenses)}</td>
                  <td className="r money primary">{money(u.revenue - u.expenses)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
