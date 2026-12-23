import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Check, CheckCheck, Download, Info, Lock, Printer, X } from 'lucide-react';
import type { Driver, PayMode } from '../data/types';
import { closeSettlement, confirmDeposit, recordOfficeTransfer, rejectDeposit, useDB } from '../data/store';
import { byId, canCloseSettlement, driverAccount, driverLedger, lastSettlement, settleableTrips, tripPaid, tripPayStatus } from '../data/selectors';
import { cx, fmtDate, fmtDateTime, isoDate, money } from '../lib/format';
import { downloadFile, toCSV } from '../lib/hooks';
import { navigate, setQuery, useRoute } from '../lib/router';
import { Avatar, Empty, Field, Modal, Plate, PromptModal, RupeeInput, Seg, Tabs } from '../ui/primitives';
import { DepositPill, ExpPill, PayPill, TripPill } from '../ui/status';
import { toast } from '../ui/toast';

type Filter = 'all' | 'office' | 'driver' | 'clear';
type Tab = 'ledger' | 'trips' | 'pending' | 'deposits' | 'history';

export function Settlements() {
  const db = useDB();
  const route = useRoute();
  const [filter, setFilter] = useState<Filter>('all');
  const drivers = db.drivers.filter((d) => d.active || Math.abs(driverAccount(db, d.id).balance) >= 1);
  const list = drivers
    .map((d) => ({ d, a: driverAccount(db, d.id), waiting: db.deposits.filter((x) => x.driverId === d.id && x.status === 'submitted').length }))
    .filter(({ a }) => (filter === 'office' ? a.balance >= 1 : filter === 'driver' ? a.balance <= -1 : filter === 'clear' ? Math.abs(a.balance) < 1 : true))
    .sort((x, y) => y.waiting - x.waiting || y.a.balance - x.a.balance);
  const selectedId = route.query.get('driver') || list[0]?.d.id;
  const selected = byId(db.drivers, selectedId);

  const totals = drivers.map((d) => driverAccount(db, d.id));
  const toOffice = totals.filter((a) => a.balance > 0).reduce((s, a) => s + a.balance, 0);
  const toDrivers = totals.filter((a) => a.balance < 0).reduce((s, a) => s - a.balance, 0);
  const waiting = db.deposits.filter((d) => d.status === 'submitted');

  return (
    <>
      <div className="page-head">
        <div className="ph-text">
          <h1>Settlements & Driver Ledger</h1>
          <p>Payable to office = customer collections − approved expenses − confirmed deposits. Pending expenses never reduce the balance.</p>
        </div>
      </div>

      <div className="metric-strip" style={{ ['--cols' as string]: 4 }}>
        <div className="metric"><div className="m-label">Payable to office</div><div className="m-value">{money(toOffice)}</div><div className="m-foot">held by {totals.filter((a) => a.balance >= 1).length} drivers</div></div>
        <div className="metric"><div className="m-label">Payable to drivers</div><div className="m-value">{money(toDrivers)}</div><div className="m-foot">expenses exceeded collections</div></div>
        <div className="metric"><div className="m-label">Deposits to confirm</div><div className="m-value">{money(waiting.reduce((s, d) => s + d.amount, 0))}</div><div className="m-foot">{waiting.length} submitted by drivers</div></div>
        <div className="metric"><div className="m-label">Pending expense claims</div><div className="m-value">{money(totals.reduce((s, a) => s + a.pendingExpenses, 0))}</div><div className="m-foot">not deducted until approved</div></div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '300px minmax(0, 1fr)', gap: 16, alignItems: 'start' }}>
        <section className="panel" style={{ position: 'sticky', top: 70 }}>
          <div className="panel-head" style={{ padding: '10px 12px' }}>
            <Seg value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'office', label: 'Owes office' }, { value: 'driver', label: 'Owed' }, { value: 'clear', label: 'Clear' }]} />
          </div>
          <div className="driver-list" style={{ maxHeight: 'calc(100vh - 290px)', overflowY: 'auto' }}>
            {list.map(({ d, a, waiting: w }) => (
              <button key={d.id} className={cx('dl-item', d.id === selectedId && 'on')} onClick={() => setQuery({ driver: d.id })}>
                <Avatar name={d.name} size="sm" />
                <span style={{ minWidth: 0 }}>
                  <div className="dl-name ellipsis">{d.name}</div>
                  <div className="dl-sub">{w ? <span style={{ color: 'var(--amber)', fontWeight: 600 }}>{w} deposit to confirm</span> : byId(db.vehicles, d.vehicleId)?.reg ?? 'No vehicle'}</div>
                </span>
                <span className="dl-amt" style={{ color: a.balance <= -1 ? 'var(--amber)' : Math.abs(a.balance) < 1 ? 'var(--faint)' : undefined }}>
                  {Math.abs(a.balance) < 1 ? 'Settled' : money(Math.abs(a.balance))}
                  {Math.abs(a.balance) >= 1 && <small>{a.balance > 0 ? 'to office' : 'to driver'}</small>}
                </span>
              </button>
            ))}
            {list.length === 0 && <Empty title="No drivers in this view" />}
          </div>
        </section>

        {selected ? <DriverSettlement driver={selected} /> : <section className="panel"><Empty title="Select a driver" /></section>}
      </div>
    </>
  );
}

function DriverSettlement({ driver }: { driver: Driver }) {
  const db = useDB();
  const [tab, setTab] = useState<Tab>('ledger');
  const [transfer, setTransfer] = useState<null | 'deposit' | 'payout'>(null);
  const [closing, setClosing] = useState(false);
  const [rejecting, setRejecting] = useState<string | null>(null);

  const a = driverAccount(db, driver.id);
  const ledger = driverLedger(db, driver.id);
  const vehicle = byId(db.vehicles, driver.vehicleId);
  const last = lastSettlement(db, driver.id);
  const waiting = db.deposits.filter((d) => d.driverId === driver.id && d.status === 'submitted');
  const deposits = db.deposits.filter((d) => d.driverId === driver.id).sort((x, y) => y.at.localeCompare(x.at));
  const pending = db.expenses.filter((e) => e.driverId === driver.id && (e.status === 'pending' || e.status === 'clarification'));
  const openTrips = db.trips.filter((t) => t.driverId === driver.id && (t.status === 'completed' || t.status === 'started'));
  const settleable = settleableTrips(db, driver.id);
  const history = db.settlements.filter((s) => s.driverId === driver.id).sort((x, y) => y.closedAt.localeCompare(x.closedAt));
  const check = canCloseSettlement(db, driver.id);
  const owesDriver = a.balance <= -1;

  function exportLedger() {
    downloadFile(
      `ledger-${driver.username}-${isoDate(new Date())}.csv`,
      toCSV([
        [`Driver ledger — ${driver.name}`],
        ['Date', 'Type', 'Reference', 'Description', 'Collected (+)', 'Deducted (−)', 'Balance payable to office'],
        ...ledger.map((l) => [fmtDateTime(l.at), l.kind, l.ref, l.description, l.credit || '', l.debit || '', l.balance]),
        [],
        ['', '', '', 'Pending expenses (not deducted)', '', a.pendingExpenses, ''],
      ]),
    );
    toast('Ledger exported');
  }

  return (
    <div className="col">
      <section className="panel">
        <div className="panel-head" style={{ padding: '14px 18px' }}>
          <Avatar name={driver.name} size="lg" />
          <div className="grow">
            <h3 style={{ fontSize: 15.5 }}>{driver.name}</h3>
            <div className="row muted" style={{ fontSize: 12.5, marginTop: 3 }}>
              {vehicle && <Plate reg={vehicle.reg} />}
              <span>{driver.phone}</span>
              <span>· Last settled {last ? fmtDate(last.closedAt) : 'never'}</span>
            </div>
          </div>
          <button className="btn btn-secondary btn-sm" onClick={() => setTransfer('deposit')}><ArrowDownLeft /> Receive deposit</button>
          {owesDriver && <button className="btn btn-secondary btn-sm" onClick={() => setTransfer('payout')}><ArrowUpRight /> Pay driver</button>}
          <button className="btn btn-primary btn-sm" onClick={() => setClosing(true)}><Lock /> Close settlement</button>
        </div>
        <div className="panel-body">
          <div className="statement">
            <div>
              <div className="s-label">Customer collections</div>
              <div className="s-val">{money(a.collections)}</div>
              <div className="s-foot">Cash {money(a.cash)} · UPI {money(a.upi)}</div>
            </div>
            <div>
              <span className="s-op">−</span>
              <div className="s-label">Approved expenses</div>
              <div className="s-val">{money(a.approvedExpenses)}</div>
              <div className="s-foot" style={{ color: a.pendingExpenses ? 'var(--amber)' : undefined }}>{a.pendingExpenses ? `${money(a.pendingExpenses)} pending — excluded` : 'No pending claims'}</div>
            </div>
            <div>
              <span className="s-op">−</span>
              <div className="s-label">Deposits confirmed</div>
              <div className="s-val">{money(a.depositsConfirmed)}</div>
              <div className="s-foot" style={{ color: a.depositsSubmitted ? 'var(--amber)' : undefined }}>{a.depositsSubmitted ? `${money(a.depositsSubmitted)} awaiting confirmation` : 'All deposits confirmed'}</div>
            </div>
            <div>
              <span className="s-op">+</span>
              <div className="s-label">Paid to driver</div>
              <div className="s-val">{money(a.payouts)}</div>
              <div className="s-foot">when office owed the driver</div>
            </div>
            <div className={cx('s-result', owesDriver && 'owe-driver')}>
              <span className="s-op">=</span>
              <div className="s-label" style={{ fontWeight: 600, color: 'var(--ink-2)' }}>{owesDriver ? 'Payable to driver' : 'Payable to office'}</div>
              <div className="s-val" style={{ color: owesDriver ? 'var(--amber)' : Math.abs(a.balance) < 1 ? 'var(--green)' : 'var(--ink)' }}>{money(Math.abs(a.balance))}</div>
              <div className="s-foot">{Math.abs(a.balance) < 1 ? 'Fully settled' : owesDriver ? 'Expenses exceed collections' : 'Cash/UPI held by driver'}</div>
            </div>
          </div>
        </div>
      </section>

      {waiting.length > 0 && (
        <section className="panel" style={{ borderColor: '#f0d9a8' }}>
          <div className="panel-head" style={{ background: '#fffaf0', borderRadius: '10px 10px 0 0' }}>
            <h3>Deposits awaiting confirmation</h3>
            <span className="sub">Confirm only after the cash is in hand or the UPI credit shows in the bank account.</span>
          </div>
          <table className="table">
            <tbody>
              {waiting.map((dp) => (
                <tr key={dp.id}>
                  <td><div className="primary mono">{dp.code}</div><div className="secondary">{fmtDateTime(dp.at)}</div></td>
                  <td><span className="tag">{dp.mode}</span></td>
                  <td><div className="mono muted">{dp.ref ?? '—'}</div><div className="secondary">{dp.note}</div></td>
                  <td className="r money primary" style={{ fontSize: 14 }}>{money(dp.amount)}</td>
                  <td className="r" style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => setRejecting(dp.id)}><X /> Not received</button>{' '}
                    <button className="btn btn-primary btn-sm" onClick={() => { confirmDeposit(dp.id); toast(`Deposit ${money(dp.amount)} confirmed`, { detail: `${driver.name}'s balance updated` }); }}><Check /> Confirm receipt</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="panel">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'ledger', label: 'Ledger', count: ledger.length },
            { value: 'trips', label: 'Open trips', count: openTrips.length },
            { value: 'pending', label: 'Pending expenses', count: pending.length, alert: true },
            { value: 'deposits', label: 'Deposits', count: deposits.length },
            { value: 'history', label: 'Settlement history', count: history.length },
          ]}
        />
        {tab === 'ledger' && (
          <>
            <div className="toolbar">
              <span className="muted" style={{ fontSize: 12.5 }}>Running statement · collections add to the balance; approved expenses and deposits reduce it.</span>
              <span className="spacer" />
              <button className="btn btn-secondary btn-sm" onClick={() => window.print()}><Printer /> Print</button>
              <button className="btn btn-secondary btn-sm" onClick={exportLedger}><Download /> Export</button>
            </div>
            <div className="table-wrap" style={{ maxHeight: 520 }}>
              <table className="table">
                <thead><tr><th>Date</th><th>Entry</th><th>Description</th><th className="r">Collected</th><th className="r">Deducted</th><th className="r">Balance</th></tr></thead>
                <tbody>
                  {[...ledger].reverse().map((l) => (
                    <tr key={l.kind + l.id} className={l.tripId ? 'click' : ''} onClick={() => l.tripId && navigate(`/admin/trips?trip=${l.tripId}`)}>
                      <td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(l.at)}</td>
                      <td>
                        <span className={cx('pill', l.kind === 'collection' ? 'pill-green' : l.kind === 'expense' ? 'pill-amber' : l.kind === 'deposit' ? 'pill-blue' : 'pill-ink')}>
                          {l.kind === 'collection' ? 'Collection' : l.kind === 'expense' ? 'Expense' : l.kind === 'deposit' ? 'Deposit' : 'Paid to driver'}
                        </span>
                        <div className="secondary mono" style={{ marginTop: 3 }}>{l.ref}</div>
                      </td>
                      <td className="ellipsis" style={{ maxWidth: 320 }}>{l.description}</td>
                      <td className="r money">{l.credit ? money(l.credit) : ''}</td>
                      <td className="r money">{l.debit ? money(l.debit) : ''}</td>
                      <td className="r money primary" style={{ color: l.balance < 0 ? 'var(--amber)' : undefined }}>{money(l.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {ledger.length === 0 && <Empty title="No ledger entries yet" />}
            </div>
          </>
        )}
        {tab === 'trips' && (
          <>
            <table className="table">
              <thead><tr><th>Trip</th><th>Route</th><th className="r">Fare</th><th className="r">Collected</th><th>Payment</th><th>Status</th><th>Settle</th></tr></thead>
              <tbody>
                {openTrips.map((t) => (
                  <tr key={t.id} className="click" onClick={() => navigate(`/admin/trips?trip=${t.id}`)}>
                    <td><div className="primary mono">{t.code}</div><div className="secondary">{fmtDate(t.date)}</div></td>
                    <td>{t.pickup.city} → {t.drop.city}</td>
                    <td className="r money">{money(t.fare)}</td>
                    <td className="r money">{money(tripPaid(db, t.id))}</td>
                    <td><PayPill status={tripPayStatus(db, t)} /></td>
                    <td><TripPill status={t.status} /></td>
                    <td>{settleable.some((s) => s.id === t.id) ? <span className="pill pill-green"><Check />Ready</span> : <span className="muted" style={{ fontSize: 12 }}>{t.status === 'started' ? 'In progress' : 'Payment due'}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {openTrips.length === 0 && <Empty title="No open trips" body="All of this driver's trips are settled." />}
          </>
        )}
        {tab === 'pending' && (
          <>
            <table className="table">
              <tbody>
                {pending.map((e) => (
                  <tr key={e.id} className="click" onClick={() => navigate(`/admin/expenses?status=${e.status}&exp=${e.id}`)}>
                    <td><div className="primary mono">{e.code}</div><div className="secondary">{fmtDate(e.date)}</div></td>
                    <td><div className="primary">{e.category}</div><div className="secondary">{e.description}</div></td>
                    <td><ExpPill status={e.status} /></td>
                    <td className="r money primary">{money(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pending.length === 0 ? <Empty title="No pending claims" /> : <div className="panel-foot"><Info style={{ width: 14 }} /> These {money(a.pendingExpenses)} are shown for information only — they will reduce the balance once approved.</div>}
          </>
        )}
        {tab === 'deposits' && (
          <>
            <table className="table">
              <thead><tr><th>Reference</th><th>Type</th><th>Mode</th><th>Details</th><th className="r">Amount</th><th>Status</th></tr></thead>
              <tbody>
                {deposits.map((dp) => (
                  <tr key={dp.id}>
                    <td><div className="primary mono">{dp.code}</div><div className="secondary">{fmtDateTime(dp.at)}</div></td>
                    <td>{dp.kind === 'deposit' ? 'Driver → office' : 'Office → driver'}</td>
                    <td><span className="tag">{dp.mode}</span></td>
                    <td><div className="mono muted ellipsis" style={{ maxWidth: 220 }}>{dp.ref ?? '—'}</div>{dp.rejectReason && <div className="secondary" style={{ color: 'var(--red)' }}>{dp.rejectReason}</div>}</td>
                    <td className="r money primary">{money(dp.amount)}</td>
                    <td><DepositPill d={dp} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {deposits.length === 0 && <Empty title="No deposits yet" />}
          </>
        )}
        {tab === 'history' && (
          <>
            <table className="table">
              <thead><tr><th>Settlement</th><th>Period</th><th className="r">Trips</th><th className="r">Collections</th><th className="r">Approved exp.</th><th className="r">Deposited</th><th className="r">Closing</th></tr></thead>
              <tbody>
                {history.map((s) => (
                  <tr key={s.id}>
                    <td><div className="primary mono">{s.code}</div><div className="secondary">Closed {fmtDateTime(s.closedAt)}</div></td>
                    <td>{fmtDate(s.from, false)} – {fmtDate(s.to, false)}</td>
                    <td className="r num">{s.tripIds.map((id) => byId(db.trips, id)?.code).join(', ')}</td>
                    <td className="r money">{money(s.collections)}</td>
                    <td className="r money">{money(s.approvedExpenses)}</td>
                    <td className="r money">{money(s.deposits - s.payouts)}</td>
                    <td className="r"><span className="pill pill-green"><CheckCheck />{money(s.closingBalance)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {history.length === 0 && <Empty title="No settlements closed yet" />}
          </>
        )}
      </section>

      <TransferModal driver={driver} kind={transfer} balance={a.balance} onClose={() => setTransfer(null)} />
      <Modal
        open={closing}
        onClose={() => setClosing(false)}
        title={`Close settlement for ${driver.name}`}
        description="Marks every completed, fully-paid trip as Settled and records a settlement statement."
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setClosing(false)}>Cancel</button>
            <button
              className="btn btn-primary"
              disabled={!check.ok}
              onClick={() => {
                const code = closeSettlement(driver.id);
                setClosing(false);
                if (code) {
                  toast(`Settlement ${code} closed`, { detail: `${settleable.length} trip(s) marked Settled` });
                  setTab('history');
                }
              }}
            >
              <Lock /> Close settlement
            </button>
          </>
        }
      >
        <div className="stack">
          <table className="sum-table">
            <tbody>
              <tr><td>Trips to settle</td><td>{settleable.map((t) => t.code).join(', ') || '—'}</td></tr>
              <tr><td>Balance payable to office</td><td className="money">{money(a.balance)}</td></tr>
              <tr className="sub"><td>Pending expenses carried forward</td><td>{money(a.pendingExpenses)}</td></tr>
              <tr className="sub"><td>Trips with customer dues (stay open)</td><td>{openTrips.filter((t) => t.status === 'completed' && !settleable.includes(t)).length}</td></tr>
            </tbody>
          </table>
          {check.ok ? (
            <div className="callout green"><Check />Balance is zero — ready to close.</div>
          ) : (
            <div className="callout amber">
              <Info />
              <div>
                {check.reasons.map((r) => <div key={r}>{r}</div>)}
                {a.balance >= 1 && <div style={{ marginTop: 4 }}>Record or confirm a deposit of <b>{money(a.balance)}</b> first.</div>}
              </div>
            </div>
          )}
        </div>
      </Modal>
      <PromptModal
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        title="Mark deposit as not received?"
        description="The driver will see this reason and the amount stays in their balance."
        label="Reason"
        confirmLabel="Mark not received"
        danger
        suggestions={['UPI credit not found in bank statement', 'Cash count short — please re-submit', 'Duplicate entry']}
        onSubmit={(r) => {
          if (rejecting) rejectDeposit(rejecting, r);
          toast('Deposit marked not received', { kind: 'info' });
        }}
      />
    </div>
  );
}

function TransferModal({ driver, kind, balance, onClose }: { driver: Driver; kind: null | 'deposit' | 'payout'; balance: number; onClose: () => void }) {
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<PayMode>('Cash');
  const [ref, setRef] = useState('');
  const suggested = kind === 'deposit' ? Math.max(0, balance) : Math.max(0, -balance);
  const v = amount === '' ? String(suggested || '') : amount;
  const n = Number(v || 0);
  function close() {
    setAmount('');
    setRef('');
    onClose();
  }
  return (
    <Modal
      open={!!kind}
      onClose={close}
      title={kind === 'deposit' ? `Receive deposit from ${driver.name}` : `Pay ${driver.name}`}
      description={kind === 'deposit' ? 'Use when the driver hands cash at the office or transfers by UPI. Recorded as confirmed.' : 'Reimburse the driver when approved expenses exceed collections.'}
      footer={
        <>
          <button className="btn btn-secondary" onClick={close}>Cancel</button>
          <button
            className="btn btn-primary"
            disabled={n <= 0}
            onClick={() => {
              recordOfficeTransfer({ driverId: driver.id, amount: n, mode, ref: ref || undefined, kind: kind! });
              toast(kind === 'deposit' ? `Deposit ${money(n)} received` : `${money(n)} paid to driver`, { detail: 'Ledger and balance updated' });
              close();
            }}
          >
            {kind === 'deposit' ? 'Record deposit' : 'Record payment'}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="form-grid">
          <Field label="Amount" hint={suggested ? `Current balance ${money(suggested)}` : undefined}>
            <RupeeInput value={v} onChange={setAmount} autoFocus />
          </Field>
          <Field label="Mode">
            <Seg value={mode} onChange={setMode} options={[{ value: 'Cash', label: 'Cash' }, { value: 'UPI', label: 'UPI' }]} />
          </Field>
        </div>
        <Field label={mode === 'UPI' ? 'UPI reference (UTR)' : 'Receipt / note'}>
          <input className="input" value={ref} onChange={(e) => setRef(e.target.value)} placeholder={mode === 'UPI' ? '12-digit UTR' : 'Cash receipt number'} />
        </Field>
        {kind === 'deposit' && n > suggested && suggested >= 0 && <div className="callout amber">This is more than the current balance — the office will then owe the driver {money(n - suggested)}.</div>}
      </div>
    </Modal>
  );
}
