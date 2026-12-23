import { useState } from 'react';
import { Banknote, Smartphone } from 'lucide-react';
import type { Attachment, PayMode } from '../data/types';
import { submitDeposit, useDB } from '../data/store';
import { byId, driverAccount, lastSettlement } from '../data/selectors';
import { cx, fmtDate, fmtDateTime, money } from '../lib/format';
import { setQuery, useRoute } from '../lib/router';
import { Field, FileDrop, RupeeInput } from '../ui/primitives';
import { DepositPill } from '../ui/status';
import { toast } from '../ui/toast';
import { MHeader, Sheet, useDriver } from './DriverApp';

export function DriverSettlement() {
  const db = useDB();
  const driver = useDriver();
  const route = useRoute();
  const depositOpen = route.query.get('deposit') === '1';
  const a = driverAccount(db, driver.id);
  const last = lastSettlement(db, driver.id);
  const deposits = db.deposits.filter((d) => d.driverId === driver.id).sort((x, y) => y.at.localeCompare(x.at));
  const settlements = db.settlements.filter((s) => s.driverId === driver.id).sort((x, y) => y.closedAt.localeCompare(x.closedAt));
  const owes = a.balance >= 1;
  const owed = a.balance <= -1;
  const afterPending = a.balance - a.depositsSubmitted;

  return (
    <>
      <MHeader title="Settlement" sub={last ? `Last settled ${fmtDate(last.closedAt)}` : 'Not settled yet'} />

      <div className="m-card" style={{ padding: 18 }}>
        <div className="muted" style={{ fontSize: 12.5 }}>{owed ? 'Office owes you' : 'You owe the office'}</div>
        <div style={{ fontSize: 34, fontWeight: 680, letterSpacing: '-0.035em', marginTop: 2, color: owed ? 'var(--amber)' : Math.abs(a.balance) < 1 ? 'var(--green)' : 'var(--ink)' }} className="money">
          {money(Math.abs(a.balance))}
        </div>
        {a.depositsSubmitted > 0 && <div className="pill pill-amber" style={{ marginTop: 6 }}>{money(a.depositsSubmitted)} deposit awaiting office confirmation</div>}
        <table className="calc" style={{ marginTop: 14 }}>
          <tbody>
            <tr><td>Collected from customers</td><td>{money(a.collections)}</td></tr>
            <tr className="op minus"><td>Approved expenses</td><td>{money(a.approvedExpenses)}</td></tr>
            <tr className="op minus"><td>Deposits confirmed</td><td>{money(a.depositsConfirmed)}</td></tr>
            {a.payouts > 0 && <tr className="op plus"><td>Paid to you by office</td><td>{money(a.payouts)}</td></tr>}
            <tr className="result"><td>{owed ? 'Payable to you' : 'Payable to office'}</td><td>{money(Math.abs(a.balance))}</td></tr>
            {a.pendingExpenses > 0 && <tr className="note"><td colSpan={2}>{money(a.pendingExpenses)} in pending expenses is not deducted until approved.</td></tr>}
          </tbody>
        </table>
        {owes && (
          <button className="btn btn-primary btn-lg btn-block" style={{ marginTop: 14, borderRadius: 14 }} onClick={() => setQuery({ deposit: '1' })}>
            Deposit {money(Math.max(0, afterPending))} to office
          </button>
        )}
        {owed && <div className="callout amber" style={{ marginTop: 12 }}>Your approved expenses are more than your collections. The office will pay you this amount.</div>}
        {!owes && !owed && <div className="callout green" style={{ marginTop: 12 }}>You are fully settled with the office.</div>}
      </div>

      <div className="stat-pair" style={{ marginTop: 12 }}>
        <div className="m-card"><div className="sp-label">Cash collected</div><div className="sp-val">{money(a.cash)}</div></div>
        <div className="m-card"><div className="sp-label">UPI collected</div><div className="sp-val">{money(a.upi)}</div></div>
      </div>

      <div className="m-section">Deposits</div>
      {deposits.length ? (
        <div className="m-list">
          {deposits.slice(0, 8).map((d) => (
            <div key={d.id} className="m-row">
              <span className="mr-ic">{d.mode === 'Cash' ? <Banknote /> : <Smartphone />}</span>
              <span style={{ minWidth: 0 }}>
                <div className="mr-title">{d.kind === 'payout' ? 'Paid to you' : `${d.mode} deposit`}</div>
                <div className="mr-sub">{fmtDateTime(d.at)}</div>
                {d.rejectReason && <div className="mr-sub" style={{ color: 'var(--red)' }}>{d.rejectReason}</div>}
              </span>
              <span className="mr-end">{money(d.amount)}<small style={{ marginTop: 3 }}><DepositPill d={d} /></small></span>
            </div>
          ))}
        </div>
      ) : (
        <div className="muted" style={{ fontSize: 13, padding: '0 4px' }}>No deposits yet.</div>
      )}

      <div className="m-section">Settlement history</div>
      {settlements.length ? (
        <div className="m-list">
          {settlements.map((s) => (
            <div key={s.id} className="m-row">
              <span style={{ minWidth: 0 }}>
                <div className="mr-title">{s.code} · {s.tripIds.length} trip{s.tripIds.length === 1 ? '' : 's'}</div>
                <div className="mr-sub">{fmtDate(s.from, false)} – {fmtDate(s.to, false)} · {s.tripIds.map((id) => byId(db.trips, id)?.code).join(', ')}</div>
              </span>
              <span className="mr-end">{money(s.collections)}<small className="muted">collected</small></span>
            </div>
          ))}
        </div>
      ) : (
        <div className="muted" style={{ fontSize: 13, padding: '0 4px' }}>No settlements closed yet.</div>
      )}

      {depositOpen && <DepositSheet suggested={Math.max(0, afterPending)} onClose={() => setQuery({ deposit: null })} />}
    </>
  );
}

function DepositSheet({ suggested, onClose }: { suggested: number; onClose: () => void }) {
  const driver = useDriver();
  const [mode, setMode] = useState<PayMode>('Cash');
  const [amount, setAmount] = useState(suggested ? String(suggested) : '');
  const [ref, setRef] = useState('');
  const [proof, setProof] = useState<Attachment | undefined>();
  const [tried, setTried] = useState(false);
  const n = Number(amount || 0);
  const errs = { amount: n <= 0 ? 'Enter amount' : '', ref: mode === 'UPI' && !/^\d{12}$/.test(ref) ? 'Enter the 12-digit UTR' : '' };
  return (
    <Sheet open onClose={onClose} title="Deposit to office" sub="The office confirms the deposit once received. Your balance updates after confirmation.">
      <div className="stack">
        <Field label="Mode">
          <div className="choice-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <button type="button" className={cx('choice', mode === 'Cash' && 'on')} onClick={() => setMode('Cash')}><Banknote /><span>Cash<small>Hand over at office</small></span></button>
            <button type="button" className={cx('choice', mode === 'UPI' && 'on')} onClick={() => setMode('UPI')}><Smartphone /><span>UPI<small>To office account</small></span></button>
          </div>
        </Field>
        <Field label="Amount" error={tried ? errs.amount : ''}>
          <RupeeInput value={amount} onChange={setAmount} invalid={tried && !!errs.amount} />
        </Field>
        <Field label={mode === 'UPI' ? 'UPI reference (UTR)' : 'Receipt number / handed to'} error={tried ? errs.ref : ''}>
          <input className={cx('input', mode === 'UPI' && 'mono')} inputMode={mode === 'UPI' ? 'numeric' : 'text'} value={ref} onChange={(e) => setRef(mode === 'UPI' ? e.target.value.replace(/\D/g, '').slice(0, 12) : e.target.value)} placeholder={mode === 'UPI' ? '12-digit number' : 'e.g. Handed to Mr. Agarwal'} />
        </Field>
        <Field label={mode === 'UPI' ? 'Screenshot (optional)' : 'Receipt photo (optional)'}>
          <FileDrop value={proof} onChange={setProof} capture label="Attach photo" accept="image/*" />
        </Field>
        <button
          className="btn btn-primary btn-lg btn-block"
          onClick={() => {
            setTried(true);
            if (errs.amount || errs.ref) return;
            submitDeposit({ driverId: driver.id, amount: n, mode, ref: ref || undefined, proof });
            toast('Deposit submitted', { detail: 'Waiting for office confirmation' });
            onClose();
          }}
        >
          Submit deposit {n ? money(n) : ''}
        </button>
      </div>
    </Sheet>
  );
}
