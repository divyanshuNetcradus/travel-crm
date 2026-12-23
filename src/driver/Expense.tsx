import { useState, type ReactNode } from 'react';
import { Car, CircleEllipsis, Coffee, Fuel, HandCoins, ParkingSquare, Plus, Ticket, Wrench } from 'lucide-react';
import type { Attachment, Expense, ExpenseCategory } from '../data/types';
import { addExpense, respondToClarification, useDB } from '../data/store';
import { byId } from '../data/selectors';
import { cx, fmtDate, fmtDateTime, money, todayISO } from '../lib/format';
import { navigate } from '../lib/router';
import { Empty, Field, FileDrop, RupeeInput } from '../ui/primitives';
import { ExpPill } from '../ui/status';
import { toast } from '../ui/toast';
import { MHeader, Sheet, useDriver } from './DriverApp';

const CATS: { c: ExpenseCategory; label: string; icon: ReactNode }[] = [
  { c: 'Fuel', label: 'Fuel', icon: <Fuel /> },
  { c: 'Toll', label: 'Toll', icon: <Ticket /> },
  { c: 'Food', label: 'Food', icon: <Coffee /> },
  { c: 'Parking', label: 'Parking', icon: <ParkingSquare /> },
  { c: 'Maintenance', label: 'Repair', icon: <Wrench /> },
  { c: 'Driver allowance', label: 'Allowance', icon: <HandCoins /> },
  { c: 'Other', label: 'Other', icon: <CircleEllipsis /> },
];

export function AddExpense({ tripId }: { tripId: string | null }) {
  const db = useDB();
  const driver = useDriver();
  const myTrips = db.trips
    .filter((t) => t.driverId === driver.id && (t.status === 'started' || t.status === 'completed'))
    .sort((a, b) => (a.status === 'started' ? -1 : 1) - (b.status === 'started' ? -1 : 1) || b.date.localeCompare(a.date));
  const [cat, setCat] = useState<ExpenseCategory | null>(null);
  const [amount, setAmount] = useState('');
  const [trip, setTrip] = useState(tripId ?? myTrips[0]?.id ?? '');
  const [date, setDate] = useState(todayISO());
  const [desc, setDesc] = useState('');
  const [proof, setProof] = useState<Attachment | undefined>();
  const [tried, setTried] = useState(false);
  const limit = db.settings.receiptRequiredAbove;
  const amt = Number(amount || 0);

  const errs = {
    cat: !cat ? 'Choose a category' : '',
    amount: amt <= 0 ? 'Enter amount' : '',
    proof: !proof && amt > limit && cat !== 'Driver allowance' ? `Bill photo needed above ${money(limit)}` : '',
  };

  function submit() {
    setTried(true);
    if (errs.cat || errs.amount || errs.proof) {
      toast(errs.cat || errs.amount || errs.proof, { kind: 'error' });
      return;
    }
    const t = byId(db.trips, trip);
    addExpense({
      driverId: driver.id,
      tripId: t?.id ?? null,
      vehicleId: t?.vehicleId ?? driver.vehicleId,
      category: cat!,
      amount: amt,
      date,
      description: desc.trim() || `${cat}${t ? ` – ${t.pickup.city} → ${t.drop.city}` : ''}`,
      proof,
    });
    toast('Expense submitted for approval', { detail: 'It will reduce your balance once approved' });
    navigate('/driver/expenses', { replace: true });
  }

  return (
    <div className="m-form">
      <MHeader title="Add expense" sub="Submitted to office for approval" back />
      <div className="stack" style={{ gap: 16 }}>
        <Field label="Category" error={tried ? errs.cat : ''}>
          <div className="cat-grid">
            {CATS.map((x) => (
              <button key={x.c} type="button" className={cx('cat', cat === x.c && 'on')} onClick={() => setCat(x.c)}>
                {x.icon}
                {x.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Amount" error={tried ? errs.amount : ''}>
          <RupeeInput value={amount} onChange={setAmount} invalid={tried && !!errs.amount} />
        </Field>
        <Field label="Bill / receipt" error={tried ? errs.proof : ''} hint={!errs.proof ? 'Take a clear photo of the bill' : undefined}>
          <FileDrop value={proof} onChange={setProof} label="Take photo of bill" capture />
        </Field>
        <Field label="Trip">
          <select className="select" value={trip} onChange={(e) => setTrip(e.target.value)}>
            <option value="">Not for a specific trip</option>
            {myTrips.map((t) => <option key={t.id} value={t.id}>{t.code} · {t.pickup.city} → {t.drop.city}{t.status === 'started' ? ' (current)' : ''}</option>)}
          </select>
        </Field>
        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1.4fr', gap: 10 }}>
          <Field label="Date"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Description"><input className="input" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={cat === 'Fuel' ? 'e.g. Diesel 30 L – Behror' : 'Short note'} /></Field>
        </div>
      </div>
      <div className="sticky-actions">
        <button className="btn btn-primary btn-lg btn-block" onClick={submit}>Submit {amt ? money(amt) : 'expense'}</button>
      </div>
    </div>
  );
}

export function MyExpenses() {
  const db = useDB();
  const driver = useDriver();
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [reply, setReply] = useState<Expense | null>(null);
  const mine = db.expenses.filter((e) => e.driverId === driver.id).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  const list = mine.filter((e) => filter === 'all' || (filter === 'pending' ? e.status === 'pending' || e.status === 'clarification' : e.status === filter));
  const count = (f: typeof filter) => mine.filter((e) => f === 'all' || (f === 'pending' ? e.status === 'pending' || e.status === 'clarification' : e.status === f)).length;

  return (
    <>
      <MHeader title="My expenses" back="/driver/profile" right={<button className="m-icon-btn" aria-label="Add expense" onClick={() => navigate('/driver/expense')}><Plus /></button>} />
      <div className="m-tabs">
        {(['all', 'pending', 'approved', 'rejected'] as const).map((k) => (
          <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{k[0].toUpperCase() + k.slice(1)}<span className="c">{count(k)}</span></button>
        ))}
      </div>
      {list.map((e) => {
        const t = byId(db.trips, e.tripId);
        const partial = e.status === 'approved' && (e.approvedAmount ?? e.amount) < e.amount;
        return (
          <div key={e.id} className="m-card" style={{ padding: 14 }}>
            <div className="row">
              <span className="mr-ic" style={{ width: 36, height: 36, borderRadius: 10, display: 'grid', placeItems: 'center', background: 'var(--surface-3)', flex: 'none' }}>{CATS.find((c) => c.c === e.category)?.icon ?? <Car />}</span>
              <div className="grow" style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{e.category}</div>
                <div className="muted ellipsis" style={{ fontSize: 12.5 }}>{e.description}</div>
              </div>
              <div className="r">
                <div className="money" style={{ fontWeight: 650 }}>{money(e.status === 'approved' ? e.approvedAmount ?? e.amount : e.amount)}</div>
                {partial && <div className="muted money" style={{ fontSize: 11.5, textDecoration: 'line-through' }}>{money(e.amount)}</div>}
              </div>
            </div>
            <div className="row" style={{ marginTop: 10, fontSize: 12 }}>
              <ExpPill status={e.status} partial={partial} />
              <span className="muted">{fmtDate(e.date)}{t ? ` · ${t.code}` : ''} · {e.code}</span>
            </div>
            {e.status === 'rejected' && <div className="callout red" style={{ marginTop: 10 }}>Reason: {e.rejectReason}</div>}
            {e.status === 'clarification' && (
              <div className="callout blue" style={{ marginTop: 10, flexDirection: 'column', gap: 8 }}>
                <div><b>Office asks:</b> {e.thread.filter((m) => m.by === 'admin').slice(-1)[0]?.text}</div>
                <button className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setReply(e)}>Reply</button>
              </div>
            )}
          </div>
        );
      })}
      {list.length === 0 && <div className="m-card"><Empty title="No expenses" body="Tap + to add a fuel bill, toll or other expense." /></div>}
      {reply && <ReplySheet e={reply} onClose={() => setReply(null)} />}
    </>
  );
}

function ReplySheet({ e, onClose }: { e: Expense; onClose: () => void }) {
  const [text, setText] = useState('');
  const [amount, setAmount] = useState(String(e.amount));
  const [proof, setProof] = useState<Attachment | undefined>();
  return (
    <Sheet open onClose={onClose} title="Reply to office" sub={`${e.code} · ${e.category} ${money(e.amount)}`}>
      <div className="stack">
        <div className="thread">
          {e.thread.map((m, i) => <div key={i} className={`msg ${m.by}`}><small>{m.by === 'admin' ? 'Office' : 'You'} · {fmtDateTime(m.at)}</small>{m.text}</div>)}
        </div>
        <Field label="Your answer"><textarea className="textarea" value={text} onChange={(ev) => setText(ev.target.value)} placeholder="Explain or correct the claim" autoFocus /></Field>
        <Field label="Correct amount (if changed)"><RupeeInput value={amount} onChange={setAmount} /></Field>
        <Field label="Updated bill (optional)"><FileDrop value={proof} onChange={setProof} capture label="Attach new photo" /></Field>
        <button
          className="btn btn-primary btn-lg btn-block"
          disabled={text.trim().length < 2}
          onClick={() => {
            respondToClarification(e.id, text.trim(), { amount: Number(amount) !== e.amount ? Number(amount) : undefined, proof });
            toast('Reply sent', { detail: 'Expense is back in the approval queue' });
            onClose();
          }}
        >
          Send reply
        </button>
      </div>
    </Sheet>
  );
}
