import { useEffect, useMemo, useState } from 'react';
import { Check, CheckCheck, ChevronLeft, ChevronRight, CircleHelp, Download, Search, X } from 'lucide-react';
import type { Expense, ExpenseCategory, ExpenseStatus } from '../data/types';
import { bulkApprove, reviewExpense, useDB } from '../data/store';
import { byId } from '../data/selectors';
import { fmtDate, fmtDateTime, isoDate, money } from '../lib/format';
import { downloadFile, toCSV } from '../lib/hooks';
import { navigate, setQuery, useRoute } from '../lib/router';
import { Avatar, Drawer, Empty, Field, Plate, PromptModal, ProofThumb, RupeeInput, Tabs } from '../ui/primitives';
import { ExpPill } from '../ui/status';
import { ProofView } from '../ui/proof';
import { toast } from '../ui/toast';

export const CATEGORIES: ExpenseCategory[] = ['Fuel', 'Food', 'Toll', 'Parking', 'Maintenance', 'Driver allowance', 'Other'];
type Tab = 'pending' | 'clarification' | 'approved' | 'rejected' | 'all';

export function Expenses() {
  const db = useDB();
  const route = useRoute();
  const tab = (route.query.get('status') as Tab) ?? 'pending';
  const [search, setSearch] = useState('');
  const [driver, setDriver] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [cat, setCat] = useState<'' | ExpenseCategory>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());

  const base = useMemo(() => {
    const s = search.trim().toLowerCase();
    return db.expenses.filter((e) => {
      if (driver && e.driverId !== driver) return false;
      if (vehicle && e.vehicleId !== vehicle) return false;
      if (cat && e.category !== cat) return false;
      if (from && e.date < from) return false;
      if (to && e.date > to) return false;
      if (s) {
        const t = byId(db.trips, e.tripId);
        if (!`${e.code} ${e.description} ${t?.code ?? ''} ${byId(db.drivers, e.driverId)?.name}`.toLowerCase().includes(s)) return false;
      }
      return true;
    });
  }, [db, search, driver, vehicle, cat, from, to]);

  const rows = (tab === 'all' ? base : base.filter((e) => e.status === tab)).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  const c = (s: ExpenseStatus) => base.filter((e) => e.status === s).length;
  const sum = (s: ExpenseStatus) => base.filter((e) => e.status === s).reduce((a, e) => a + (s === 'approved' ? e.approvedAmount ?? e.amount : e.amount), 0);

  useEffect(() => setSel(new Set()), [tab]);
  const selectable = rows.filter((e) => e.status === 'pending');
  const selTotal = rows.filter((e) => sel.has(e.id)).reduce((s, e) => s + e.amount, 0);
  const openId = route.query.get('exp');

  function exportCsv() {
    downloadFile(
      `expenses-${isoDate(new Date())}.csv`,
      toCSV([
        ['Code', 'Date', 'Driver', 'Vehicle', 'Trip', 'Category', 'Description', 'Claimed (INR)', 'Approved (INR)', 'Status', 'Reason'],
        ...rows.map((e) => [e.code, e.date, byId(db.drivers, e.driverId)?.name, byId(db.vehicles, e.vehicleId)?.reg, byId(db.trips, e.tripId)?.code, e.category, e.description, e.amount, e.approvedAmount ?? '', e.status, e.rejectReason ?? '']),
      ]),
    );
    toast(`Exported ${rows.length} expenses`);
  }

  return (
    <>
      <div className="page-head">
        <div className="ph-text">
          <h1>Expenses & Approvals</h1>
          <p>Only approved expenses reduce what a driver owes the office. Pending claims are shown separately.</p>
        </div>
        <div className="ph-actions">
          <button className="btn btn-secondary" onClick={exportCsv}><Download /> Export</button>
        </div>
      </div>

      <div className="metric-strip" style={{ ['--cols' as string]: 4 }}>
        <button className="metric" onClick={() => setQuery({ status: 'pending' })}><div className="m-label">Awaiting approval</div><div className="m-value">{money(sum('pending'))}</div><div className="m-foot">{c('pending')} claims</div></button>
        <button className="metric" onClick={() => setQuery({ status: 'clarification' })}><div className="m-label">Clarification requested</div><div className="m-value">{money(sum('clarification'))}</div><div className="m-foot">{c('clarification')} waiting on driver</div></button>
        <button className="metric" onClick={() => setQuery({ status: 'approved' })}><div className="m-label">Approved</div><div className="m-value">{money(sum('approved'))}</div><div className="m-foot">{c('approved')} claims</div></button>
        <button className="metric" onClick={() => setQuery({ status: 'rejected' })}><div className="m-label">Rejected</div><div className="m-value">{money(sum('rejected'))}</div><div className="m-foot">{c('rejected')} claims</div></button>
      </div>

      <section className="panel">
        <Tabs
          value={tab}
          onChange={(v) => setQuery({ status: v, exp: null })}
          tabs={[
            { value: 'pending', label: 'Pending', count: c('pending'), alert: true },
            { value: 'clarification', label: 'Clarification', count: c('clarification') },
            { value: 'approved', label: 'Approved', count: c('approved') },
            { value: 'rejected', label: 'Rejected', count: c('rejected') },
            { value: 'all', label: 'All', count: base.length },
          ]}
        />
        <div className="toolbar">
          {sel.size > 0 ? (
            <>
              <span style={{ fontWeight: 550 }}>{sel.size} selected · {money(selTotal)}</span>
              <button className="btn btn-primary btn-sm" onClick={() => { bulkApprove([...sel]); toast(`${sel.size} expenses approved`, { detail: `${money(selTotal)} deducted from driver balances` }); setSel(new Set()); }}>
                <CheckCheck /> Approve selected
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => setSel(new Set())}>Clear</button>
            </>
          ) : (
            <>
              <div className="input-affix search">
                <span className="affix"><Search /></span>
                <input className="input" placeholder="Code, trip, description…" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <select className="select" value={driver} onChange={(e) => setDriver(e.target.value)} aria-label="Driver">
                <option value="">All drivers</option>
                {db.drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <select className="select" value={vehicle} onChange={(e) => setVehicle(e.target.value)} aria-label="Vehicle">
                <option value="">All vehicles</option>
                {db.vehicles.map((v) => <option key={v.id} value={v.id}>{v.reg}</option>)}
              </select>
              <select className="select" value={cat} onChange={(e) => setCat(e.target.value as ExpenseCategory | '')} aria-label="Category">
                <option value="">All categories</option>
                {CATEGORIES.map((x) => <option key={x}>{x}</option>)}
              </select>
              <input type="date" className="input" style={{ width: 140 }} value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
              <input type="date" className="input" style={{ width: 140 }} value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
              {(search || driver || vehicle || cat || from || to) && <button className="btn btn-ghost btn-sm" onClick={() => { setSearch(''); setDriver(''); setVehicle(''); setCat(''); setFrom(''); setTo(''); }}><X /> Clear</button>}
            </>
          )}
        </div>
        <table className="table">
          <thead>
            <tr>
              <th style={{ width: 36 }}>
                {selectable.length > 0 && (
                  <input type="checkbox" aria-label="Select all pending" checked={sel.size > 0 && sel.size === selectable.length} onChange={(e) => setSel(e.target.checked ? new Set(selectable.map((x) => x.id)) : new Set())} style={{ accentColor: 'var(--accent)' }} />
                )}
              </th>
              <th>Submitted</th><th>Driver</th><th>Category</th><th>Trip</th><th>Proof</th><th className="r">Amount</th><th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => {
              const d = byId(db.drivers, e.driverId)!;
              const t = byId(db.trips, e.tripId);
              const partial = e.status === 'approved' && (e.approvedAmount ?? e.amount) < e.amount;
              return (
                <tr key={e.id} className={`click${openId === e.id ? ' sel' : ''}`} onClick={() => setQuery({ exp: e.id }, false)}>
                  <td onClick={(ev) => ev.stopPropagation()}>
                    {e.status === 'pending' && (
                      <input
                        type="checkbox"
                        aria-label={`Select ${e.code}`}
                        style={{ accentColor: 'var(--accent)' }}
                        checked={sel.has(e.id)}
                        onChange={(ev) => {
                          const n = new Set(sel);
                          if (ev.target.checked) n.add(e.id);
                          else n.delete(e.id);
                          setSel(n);
                        }}
                      />
                    )}
                  </td>
                  <td><div className="primary">{fmtDate(e.date)}</div><div className="secondary mono">{e.code}</div></td>
                  <td><div className="cell-row"><Avatar name={d.name} size="sm" /><span className="ellipsis" style={{ maxWidth: 150 }}>{d.name}</span></div></td>
                  <td><div className="primary">{e.category}</div><div className="secondary ellipsis" style={{ maxWidth: 260 }}>{e.description}</div></td>
                  <td>{t ? <span className="mono">{t.code}</span> : <span className="faint">—</span>}</td>
                  <td><ProofThumb a={e.proof} /></td>
                  <td className="r">
                    <div className="primary money">{money(e.status === 'approved' ? e.approvedAmount ?? e.amount : e.amount)}</div>
                    {partial && <div className="secondary money" style={{ textDecoration: 'line-through' }}>{money(e.amount)}</div>}
                  </td>
                  <td><ExpPill status={e.status} partial={partial} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <Empty icon={<Check />} title={tab === 'pending' ? 'Nothing waiting for approval' : 'No expenses here'} body={tab === 'pending' ? 'New claims from drivers will appear here.' : undefined} />}
      </section>

      <ExpenseReview id={openId} queue={rows} />
    </>
  );
}

function ExpenseReview({ id, queue }: { id: string | null; queue: Expense[] }) {
  const db = useDB();
  const e = byId(db.expenses, id);
  const [amount, setAmount] = useState('');
  const [partial, setPartial] = useState(false);
  const [reject, setReject] = useState(false);
  const [clarify, setClarify] = useState(false);
  useEffect(() => {
    setPartial(false);
    setAmount(e ? String(e.amount) : '');
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!e) return null;

  const d = byId(db.drivers, e.driverId)!;
  const t = byId(db.trips, e.tripId);
  const v = byId(db.vehicles, e.vehicleId);
  const idx = queue.findIndex((x) => x.id === e.id);
  const prev = idx > 0 ? queue[idx - 1] : undefined;
  const next = idx >= 0 && idx < queue.length - 1 ? queue[idx + 1] : undefined;
  const reviewable = e.status === 'pending' || e.status === 'clarification';
  const needsProof = !e.proof && e.amount > db.settings.receiptRequiredAbove;
  const sameTrip = t ? db.expenses.filter((x) => x.tripId === t.id && x.id !== e.id) : [];
  const amt = Number(amount || 0);

  function advance() {
    // after a decision move to the next pending claim, if any
    const nextPending = queue.find((x, i) => i > idx && x.status === 'pending') ?? queue.find((x) => x.status === 'pending' && x.id !== e!.id);
    setQuery({ exp: nextPending ? nextPending.id : null }, true);
  }

  function approve() {
    const value = partial ? amt : e!.amount;
    if (partial && (amt <= 0 || amt > e!.amount)) {
      toast('Approved amount must be between ₹1 and the claimed amount', { kind: 'error' });
      return;
    }
    reviewExpense(e!.id, { kind: 'approve', amount: value });
    toast(`${e!.code} approved · ${money(value)}`, { detail: `${d.name}'s payable balance reduced by ${money(value)}` });
    advance();
  }

  return (
    <>
      <Drawer
        open
        size="wide"
        onClose={() => setQuery({ exp: null })}
        eyebrow={<><span className="mono">{e.code}</span><ExpPill status={e.status} partial={e.status === 'approved' && (e.approvedAmount ?? e.amount) < e.amount} />{idx >= 0 && <span>{idx + 1} of {queue.length}</span>}</>}
        title={<>{e.category} · {money(e.amount)}</>}
        actions={
          <div className="row" style={{ gap: 4 }}>
            <button className="btn btn-secondary btn-sm btn-icon" disabled={!prev} onClick={() => prev && setQuery({ exp: prev.id })} aria-label="Previous"><ChevronLeft /></button>
            <button className="btn btn-secondary btn-sm btn-icon" disabled={!next} onClick={() => next && setQuery({ exp: next.id })} aria-label="Next"><ChevronRight /></button>
          </div>
        }
        footer={
          reviewable ? (
            <>
              <button className="btn btn-danger" onClick={() => setReject(true)}><X /> Reject</button>
              <button className="btn btn-secondary" onClick={() => setClarify(true)}><CircleHelp /> Ask driver</button>
              <span className="spacer" />
              <button className="btn btn-primary" onClick={approve}><Check /> Approve {partial ? money(amt) : money(e.amount)}</button>
            </>
          ) : (
            <span className="muted" style={{ fontSize: 12.5 }}>Reviewed {fmtDateTime(e.reviewedAt)} · decisions are kept in the audit log</span>
          )
        }
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.1fr) minmax(0, 1fr)', gap: 20 }}>
          <div>
            <ProofView a={e.proof} expense={e} />
            {e.proof && <div className="faint" style={{ fontSize: 12, marginTop: 6 }}>{e.proof.name}{e.proof.generated ? ' · sample bill (demo data)' : ''}</div>}
          </div>
          <div className="stack" style={{ gap: 16 }}>
            {needsProof && reviewable && (
              <div className="callout amber">No bill attached. Your policy requires a receipt for claims above {money(db.settings.receiptRequiredAbove)}.</div>
            )}
            {e.status === 'rejected' && <div className="callout red"><X /><div><b>Rejected:</b> {e.rejectReason}</div></div>}
            <dl className="kv" style={{ gridTemplateColumns: '96px 1fr' }}>
              <dt>Driver</dt>
              <dd className="row"><Avatar name={d.name} size="sm" /> {d.name}</dd>
              <dt>Vehicle</dt>
              <dd>{v ? <Plate reg={v.reg} /> : '—'}</dd>
              <dt>Trip</dt>
              <dd>{t ? <button className="link" onClick={() => navigate(`/admin/trips?trip=${t.id}`)}>{t.code} · {t.pickup.city} → {t.drop.city}</button> : 'Not linked to a trip'}</dd>
              <dt>Expense date</dt>
              <dd>{fmtDate(e.date)}</dd>
              <dt>Submitted</dt>
              <dd>{fmtDateTime(e.submittedAt)}</dd>
              <dt>Description</dt>
              <dd>{e.description}</dd>
              <dt>Claimed</dt>
              <dd className="money" style={{ fontWeight: 600 }}>{money(e.amount)}</dd>
              {e.status === 'approved' && (<><dt>Approved</dt><dd className="money" style={{ fontWeight: 600, color: 'var(--green)' }}>{money(e.approvedAmount ?? e.amount)}</dd></>)}
            </dl>

            {reviewable && (
              <div className="d-card" style={{ background: 'var(--surface-2)' }}>
                <label className="check">
                  <input type="checkbox" checked={partial} onChange={(ev) => setPartial(ev.target.checked)} />
                  Approve a lower amount (partial approval)
                </label>
                {partial && (
                  <div style={{ marginTop: 10 }}>
                    <Field label="Approved amount" hint={amt > 0 && amt < e.amount ? `${money(e.amount - amt)} will not be reimbursed` : undefined}>
                      <RupeeInput value={amount} onChange={setAmount} autoFocus />
                    </Field>
                  </div>
                )}
              </div>
            )}

            {e.thread.length > 0 && (
              <div>
                <div className="section-title" style={{ marginTop: 0 }}>Conversation</div>
                <div className="thread">
                  {e.thread.map((m, i) => (
                    <div key={i} className={`msg ${m.by}`}><small>{m.by === 'admin' ? 'Office' : d.name.split(' ')[0]} · {fmtDateTime(m.at)}</small>{m.text}</div>
                  ))}
                </div>
              </div>
            )}

            {t && sameTrip.length > 0 && (
              <div>
                <div className="section-title" style={{ marginTop: 0 }}>Other claims on {t.code}</div>
                <div className="stack-sm">
                  {sameTrip.map((x) => (
                    <button key={x.id} className="row" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', fontSize: 12.5 }} onClick={() => setQuery({ exp: x.id })}>
                      <span className="grow ellipsis">{x.category} — {x.description}</span>
                      <span className="money">{money(x.amount)}</span>
                      <ExpPill status={x.status} />
                    </button>
                  ))}
                </div>
                <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>Trip fare {money(t.fare)} · claims total {money([e, ...sameTrip].filter((x) => x.status !== 'rejected').reduce((s, x) => s + x.amount, 0))}</div>
              </div>
            )}
          </div>
        </div>
      </Drawer>

      <PromptModal
        open={reject}
        onClose={() => setReject(false)}
        title={`Reject ${e.code}?`}
        description="The reason is shown to the driver in their app."
        label="Reason (visible to driver)"
        confirmLabel="Reject expense"
        danger
        suggestions={['No bill attached. Please resubmit with the receipt.', 'Covered by driver allowance.', 'Not related to an official trip.', 'Amount does not match the bill.']}
        onSubmit={(reason) => {
          reviewExpense(e.id, { kind: 'reject', reason });
          toast(`${e.code} rejected`, { kind: 'info', detail: `${d.name} has been notified` });
          advance();
        }}
      />
      <PromptModal
        open={clarify}
        onClose={() => setClarify(false)}
        title="Request clarification"
        description={`${d.name.split(' ')[0]} can reply and attach a corrected bill. The claim stays out of the settlement until resolved.`}
        label="Question for the driver"
        confirmLabel="Send to driver"
        suggestions={['Please upload a clearer photo of the bill.', 'Which trip was this for?', 'Bill amount differs from the claim — please confirm.']}
        onSubmit={(question) => {
          reviewExpense(e.id, { kind: 'clarify', question });
          toast('Clarification requested', { detail: `${d.name} will see your question` });
          advance();
        }}
      />
    </>
  );
}
