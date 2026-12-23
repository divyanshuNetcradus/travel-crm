import { useState } from 'react';
import { Banknote, Clock3, Smartphone } from 'lucide-react';
import type { Attachment, Trip } from '../data/types';
import { markTripDue, recordPayment, useDB } from '../data/store';
import { tripBalance, tripPaid } from '../data/selectors';
import { cx, money } from '../lib/format';
import { Field, FileDrop, Modal, RupeeInput } from '../ui/primitives';
import { toast } from '../ui/toast';

type Mode = 'Cash' | 'UPI' | 'Pending';

export function PaymentForm({ trip, onDone, onCancel, mobile }: { trip: Trip; onDone: () => void; onCancel?: () => void; mobile?: boolean }) {
  const db = useDB();
  const balance = tripBalance(db, trip);
  const paid = tripPaid(db, trip.id);
  const [mode, setMode] = useState<Mode>('Cash');
  const [amount, setAmount] = useState(String(balance));
  const [utr, setUtr] = useState('');
  const [proof, setProof] = useState<Attachment | undefined>();
  const [dueNote, setDueNote] = useState('');
  const [tried, setTried] = useState(false);

  const amt = Number(amount || 0);
  const remaining = Math.max(0, balance - amt);
  const utrOk = /^\d{12}$/.test(utr.trim());
  const errors = {
    amount: mode !== 'Pending' && (amt <= 0 ? 'Enter amount received' : amt > balance ? `Cannot exceed balance of ${money(balance)}` : ''),
    utr: mode === 'UPI' && !utrOk ? 'UPI reference (UTR) is a 12-digit number' : '',
    due: (mode === 'Pending' || remaining > 0) && dueNote.trim().length < 3 ? 'Add a note: who pays and when' : '',
  };
  const valid = !errors.amount && !errors.utr && !errors.due;

  function submit() {
    setTried(true);
    if (!valid) return;
    if (mode === 'Pending') {
      markTripDue(trip.id, dueNote.trim());
      toast(`${trip.code} marked as payment due`, { detail: dueNote.trim() });
    } else {
      recordPayment({ tripId: trip.id, amount: amt, mode, upiRef: mode === 'UPI' ? utr.trim() : undefined, proof, dueNote: remaining > 0 ? dueNote.trim() : undefined });
      toast(`${money(amt)} ${mode} recorded`, { detail: remaining > 0 ? `Partial payment · ${money(remaining)} still due` : `${trip.code} is fully paid` });
    }
    onDone();
  }

  const modes: { v: Mode; label: string; sub: string; icon: JSX.Element }[] = [
    { v: 'Cash', label: 'Cash', sub: 'Collected in hand', icon: <Banknote /> },
    { v: 'UPI', label: 'UPI', sub: 'Needs UTR / ref no.', icon: <Smartphone /> },
    { v: 'Pending', label: 'Not paid', sub: 'Mark as due', icon: <Clock3 /> },
  ];

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="sum-card">
        <div><span>Fare</span><b className="money">{money(trip.fare)}</b></div>
        <div><span>Received</span><b className="money">{money(paid)}</b></div>
        <div><span>Balance</span><b className="money" style={{ color: balance ? 'var(--red)' : 'var(--green)' }}>{money(balance)}</b></div>
      </div>

      <Field label="Payment mode">
        <div className="choice-row" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {modes.map((m) => (
            <button key={m.v} type="button" className={cx('choice', mode === m.v && 'on', mobile && 'tall')} onClick={() => setMode(m.v)}>
              {m.icon}
              <span>
                {m.label}
                <small>{m.sub}</small>
              </span>
            </button>
          ))}
        </div>
      </Field>

      {mode !== 'Pending' && (
        <Field
          label="Amount received"
          error={tried && errors.amount ? errors.amount : ''}
          hint={amt > 0 && remaining > 0 ? <span style={{ color: 'var(--amber)' }}>Partial payment — {money(remaining)} will remain due</span> : amt === balance && balance > 0 ? 'Full balance' : undefined}
        >
          <RupeeInput value={amount} onChange={setAmount} invalid={tried && !!errors.amount} />
          {balance > 0 && (
            <div className="row wrap" style={{ marginTop: 2 }}>
              {[balance, Math.round(balance / 2 / 100) * 100, 1000, 2000].filter((v, i, a) => v > 0 && v <= balance && a.indexOf(v) === i).map((v) => (
                <button key={v} type="button" className="btn btn-secondary btn-xs" onClick={() => setAmount(String(v))}>
                  {v === balance ? `Full ${money(v)}` : money(v)}
                </button>
              ))}
            </div>
          )}
        </Field>
      )}

      {mode === 'UPI' && (
        <>
          <Field label="UPI reference / UTR" error={tried && errors.utr ? errors.utr : ''} hint="12-digit number shown on the customer’s payment screen">
            <input className={cx('input', 'mono', tried && errors.utr && 'invalid')} inputMode="numeric" maxLength={12} value={utr} onChange={(e) => setUtr(e.target.value.replace(/\D/g, ''))} placeholder="e.g. 434812765190" />
          </Field>
          <Field label="Payment screenshot (optional)">
            <FileDrop value={proof} onChange={setProof} label="Attach UPI screenshot" capture={mobile} accept="image/*" />
          </Field>
        </>
      )}

      {(mode === 'Pending' || (amt > 0 && remaining > 0)) && (
        <Field label="Due note" error={tried && errors.due ? errors.due : ''}>
          <input className={cx('input', tried && errors.due && 'invalid')} value={dueNote} onChange={(e) => setDueNote(e.target.value)} placeholder="e.g. Customer will pay balance by UPI tomorrow" />
          <div className="row wrap" style={{ marginTop: 2 }}>
            {['Will pay at drop', 'Corporate – monthly invoice', 'Pays balance tomorrow via UPI'].map((s) => (
              <button key={s} type="button" className="btn btn-secondary btn-xs" onClick={() => setDueNote(s)}>{s}</button>
            ))}
          </div>
        </Field>
      )}

      <div className={cx('row', mobile && 'sticky-actions')} style={{ justifyContent: 'flex-end', marginTop: 4 }}>
        {onCancel && <button className={cx('btn btn-secondary', mobile && 'btn-lg')} onClick={onCancel}>Cancel</button>}
        <button className={cx('btn btn-primary', mobile && 'btn-lg grow')} onClick={submit}>
          {mode === 'Pending' ? 'Mark as due' : `Record ${amt ? money(amt) : 'payment'}`}
        </button>
      </div>
    </div>
  );
}

export function PaymentModal({ trip, onClose }: { trip: Trip | null; onClose: () => void }) {
  return (
    <Modal open={!!trip} onClose={onClose} title="Record payment" description={trip ? `${trip.code} · ${trip.pickup.label} → ${trip.drop.label}` : ''}>
      {trip && <PaymentForm trip={trip} onDone={onClose} onCancel={onClose} />}
    </Modal>
  );
}
