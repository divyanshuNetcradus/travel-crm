import { useMemo, useState } from 'react';
import { Download, Search, ShieldCheck, Undo2 } from 'lucide-react';
import type { Payment } from '../data/types';
import { useDB, verifyPayment } from '../data/store';
import { byId, tripBalance, tripPaid } from '../data/selectors';
import { addDays, daysBetween, fmtDate, fmtDateTime, isoDate, money, startOfDay } from '../lib/format';
import { downloadFile, toCSV } from '../lib/hooks';
import { navigate, setQuery, useRoute } from '../lib/router';
import { Avatar, Empty, Modal, ProofThumb, Seg, Tabs } from '../ui/primitives';
import { ProofView } from '../ui/proof';
import { PaymentModal } from '../shared/PaymentForm';
import { SERIES } from '../ui/charts';
import { toast } from '../ui/toast';

type Tab = 'all' | 'unverified' | 'dues';
type Period = '7' | '30' | 'month' | 'all';

export function Payments() {
  const db = useDB();
  const route = useRoute();
  const tab = (route.query.get('tab') as Tab) ?? 'all';
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'' | 'Cash' | 'UPI'>('');
  const [driver, setDriver] = useState('');
  const [period, setPeriod] = useState<Period>('30');
  const [view, setView] = useState<Payment | null>(null);
  const [payTrip, setPayTrip] = useState<string | null>(null);

  const inPeriod = (iso: string) => {
    if (period === 'all') return true;
    if (period === 'month') {
      const n = new Date();
      return new Date(iso) >= new Date(n.getFullYear(), n.getMonth(), 1);
    }
    return new Date(iso) >= startOfDay(addDays(new Date(), -Number(period) + 1));
  };

  const payments = useMemo(() => {
    const s = search.trim().toLowerCase();
    return db.payments
      .filter((p) => {
        if (!inPeriod(p.at)) return false;
        if (mode && p.mode !== mode) return false;
        if (driver && p.driverId !== driver) return false;
        if (tab === 'unverified' && (p.verified || p.mode !== 'UPI')) return false;
        if (s) {
          const t = byId(db.trips, p.tripId);
          const c = byId(db.customers, p.customerId);
          if (!`${t?.code} ${c?.name} ${p.upiRef ?? ''} ${byId(db.drivers, p.driverId)?.name}`.toLowerCase().includes(s)) return false;
        }
        return true;
      })
      .sort((a, b) => b.at.localeCompare(a.at));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, search, mode, driver, tab, period]);

  const dues = db.trips
    .filter((t) => (t.status === 'completed' || t.status === 'started') && tripBalance(db, t) > 0 && (t.status === 'completed' || tripPaid(db, t.id) > 0))
    .filter((t) => !driver || t.driverId === driver)
    .sort((a, b) => a.date.localeCompare(b.date));

  const all = db.payments.filter((p) => inPeriod(p.at) && (!driver || p.driverId === driver));
  const cash = all.filter((p) => p.mode === 'Cash').reduce((s, p) => s + p.amount, 0);
  const upi = all.filter((p) => p.mode === 'UPI').reduce((s, p) => s + p.amount, 0);
  const unverified = db.payments.filter((p) => p.mode === 'UPI' && !p.verified);
  const dueTotal = dues.reduce((s, t) => s + tripBalance(db, t), 0);

  function exportCsv() {
    downloadFile(
      `payments-${isoDate(new Date())}.csv`,
      toCSV([
        ['Date', 'Trip', 'Customer', 'Driver', 'Mode', 'UPI ref', 'Amount (INR)', 'Verified'],
        ...payments.map((p) => [fmtDateTime(p.at), byId(db.trips, p.tripId)?.code, byId(db.customers, p.customerId)?.name, byId(db.drivers, p.driverId)?.name, p.mode, p.upiRef, p.amount, p.verified ? 'Yes' : 'No']),
      ]),
    );
    toast(`Exported ${payments.length} payments`);
  }

  return (
    <>
      <div className="page-head">
        <div className="ph-text">
          <h1>Payments & Collections</h1>
          <p>Customer payments recorded by drivers, UPI verification and outstanding dues.</p>
        </div>
        <div className="ph-actions">
          <Seg value={period} onChange={setPeriod} options={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: 'month', label: 'This month' }, { value: 'all', label: 'All' }]} />
          <button className="btn btn-secondary" onClick={exportCsv}><Download /> Export</button>
        </div>
      </div>

      <div className="metric-strip" style={{ ['--cols' as string]: 4 }}>
        <div className="metric">
          <div className="m-label">Collected</div>
          <div className="m-value">{money(cash + upi)}</div>
          <div className="m-foot">{all.length} payments</div>
        </div>
        <div className="metric">
          <div className="m-label"><span className="legend-dot" style={{ background: SERIES.cash }} />Cash</div>
          <div className="m-value">{money(cash)}</div>
          <div className="m-foot">{cash + upi ? Math.round((cash / (cash + upi)) * 100) : 0}% of collections</div>
        </div>
        <div className="metric">
          <div className="m-label"><span className="legend-dot" style={{ background: SERIES.upi }} />UPI</div>
          <div className="m-value">{money(upi)}</div>
          <div className="m-foot"><b>{unverified.length}</b> awaiting verification · {money(unverified.reduce((s, p) => s + p.amount, 0))}</div>
        </div>
        <div className="metric">
          <div className="m-label">Customer dues</div>
          <div className="m-value" style={{ color: dueTotal ? 'var(--red)' : undefined }}>{money(dueTotal)}</div>
          <div className="m-foot">{dues.length} trips partial or unpaid</div>
        </div>
      </div>

      <section className="panel">
        <Tabs
          value={tab}
          onChange={(v) => setQuery({ tab: v === 'all' ? null : v })}
          tabs={[
            { value: 'all', label: 'All payments' },
            { value: 'unverified', label: 'UPI to verify', count: unverified.length, alert: true },
            { value: 'dues', label: 'Customer dues', count: dues.length, alert: true },
          ]}
        />
        <div className="toolbar">
          {tab !== 'dues' && (
            <div className="input-affix search">
              <span className="affix"><Search /></span>
              <input className="input" placeholder="Trip, customer, UTR…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          )}
          {tab === 'all' && (
            <select className="select" value={mode} onChange={(e) => setMode(e.target.value as '' | 'Cash' | 'UPI')} aria-label="Mode">
              <option value="">Cash & UPI</option>
              <option>Cash</option>
              <option>UPI</option>
            </select>
          )}
          <select className="select" value={driver} onChange={(e) => setDriver(e.target.value)} aria-label="Driver">
            <option value="">All drivers</option>
            {db.drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          {tab === 'unverified' && unverified.length > 0 && (
            <>
              <span className="spacer" />
              <span className="muted" style={{ fontSize: 12.5 }}>Match each UTR against the office bank statement, then verify.</span>
            </>
          )}
        </div>

        {tab !== 'dues' ? (
          <>
            <table className="table">
              <thead>
                <tr><th>Received</th><th>Trip · Customer</th><th>Collected by</th><th>Mode</th><th>Reference</th><th>Proof</th><th className="r">Amount</th><th className="r">Status</th></tr>
              </thead>
              <tbody>
                {payments.map((p) => {
                  const t = byId(db.trips, p.tripId)!;
                  const c = byId(db.customers, p.customerId)!;
                  const d = byId(db.drivers, p.driverId)!;
                  return (
                    <tr key={p.id} className="click" onClick={() => setView(p)}>
                      <td><div className="primary">{fmtDate(p.at)}</div><div className="secondary">{fmtDateTime(p.at).split(', ')[1]}</div></td>
                      <td><div className="primary ellipsis" style={{ maxWidth: 200 }}>{c.name}</div><div className="secondary mono">{t.code}</div></td>
                      <td><div className="cell-row"><Avatar name={d.name} size="sm" /><span className="ellipsis" style={{ maxWidth: 150 }}>{d.name}</span></div></td>
                      <td><span className="tag">{p.mode}</span></td>
                      <td className="mono muted">{p.upiRef ?? '—'}</td>
                      <td><ProofThumb a={p.proof} /></td>
                      <td className="r money primary">{money(p.amount)}</td>
                      <td className="r" onClick={(e) => e.stopPropagation()}>
                        {p.verified ? (
                          <span className="pill pill-green"><ShieldCheck /> Verified</span>
                        ) : p.mode === 'UPI' ? (
                          <button className="btn btn-secondary btn-xs" onClick={() => { verifyPayment(p.id); toast('Payment verified', { detail: `UTR ${p.upiRef}`, action: { label: 'Undo', run: () => verifyPayment(p.id, false) } }); }}>
                            <ShieldCheck /> Verify
                          </button>
                        ) : (
                          <span className="pill pill-outline" title="Cash is reconciled when the driver deposits it">With driver</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {payments.length === 0 && <Empty title={tab === 'unverified' ? 'All UPI payments are verified' : 'No payments in this period'} />}
          </>
        ) : (
          <>
            <table className="table">
              <thead>
                <tr><th>Trip</th><th>Customer</th><th>Driver</th><th className="r">Fare</th><th className="r">Received</th><th className="r">Balance</th><th>Note</th><th /></tr>
              </thead>
              <tbody>
                {dues.map((t) => {
                  const c = byId(db.customers, t.customerId)!;
                  const age = daysBetween(t.date, new Date());
                  return (
                    <tr key={t.id} className="click" onClick={() => navigate(`/admin/trips?trip=${t.id}`)}>
                      <td><div className="primary mono">{t.code}</div><div className="secondary">{fmtDate(t.date)} · {age === 0 ? 'today' : `${age}d ago`}</div></td>
                      <td><div className="primary">{c.name}</div><div className="secondary num">{c.phone}</div></td>
                      <td>{byId(db.drivers, t.driverId)?.name}</td>
                      <td className="r money">{money(t.fare)}</td>
                      <td className="r money">{money(tripPaid(db, t.id))}</td>
                      <td className="r money primary" style={{ color: 'var(--red)' }}>{money(tripBalance(db, t))}</td>
                      <td className="muted ellipsis" style={{ maxWidth: 240 }}>{t.dueNote ?? '—'}</td>
                      <td className="r" onClick={(e) => e.stopPropagation()}><button className="btn btn-secondary btn-xs" onClick={() => setPayTrip(t.id)}>Record payment</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {dues.length === 0 && <Empty title="No outstanding customer dues" />}
          </>
        )}
      </section>

      <Modal
        open={!!view}
        onClose={() => setView(null)}
        wide
        title={view ? `${money(view.amount)} ${view.mode} · ${byId(db.trips, view.tripId)?.code}` : ''}
        description={view ? `${byId(db.customers, view.customerId)?.name} → ${byId(db.drivers, view.driverId)?.name} · ${fmtDateTime(view.at)}` : ''}
        footer={
          view && (
            <>
              <button className="btn btn-secondary" onClick={() => { navigate(`/admin/trips?trip=${view.tripId}`); setView(null); }}>Open trip</button>
              <span className="grow" />
              {view.mode === 'UPI' && (byId(db.payments, view.id)?.verified ? (
                <button className="btn btn-secondary" onClick={() => { verifyPayment(view.id, false); setView(null); toast('Verification removed', { kind: 'info' }); }}><Undo2 /> Mark unverified</button>
              ) : (
                <button className="btn btn-primary" onClick={() => { verifyPayment(view.id); setView(null); toast('Payment verified', { detail: `UTR ${view.upiRef}` }); }}><ShieldCheck /> Verify payment</button>
              ))}
            </>
          )
        }
      >
        {view && (
          <div className="stack">
            {view.mode === 'UPI' ? (
              <ProofView a={view.proof} payment={view} payer={byId(db.customers, view.customerId)?.name} />
            ) : (
              <div className="callout">Cash payments have no proof. They are reconciled when the driver’s deposit is confirmed and the settlement is closed.</div>
            )}
            {view.upiRef && <dl className="kv"><dt>UPI reference</dt><dd className="mono">{view.upiRef}</dd><dt>Status</dt><dd>{byId(db.payments, view.id)?.verified ? `Verified ${fmtDateTime(byId(db.payments, view.id)?.verifiedAt)}` : 'Not yet verified'}</dd></dl>}
          </div>
        )}
      </Modal>
      <PaymentModal trip={payTrip ? byId(db.trips, payTrip) ?? null : null} onClose={() => setPayTrip(null)} />
    </>
  );
}
