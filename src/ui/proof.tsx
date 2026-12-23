import { FileText } from 'lucide-react';
import type { Attachment, Expense, Payment } from '../data/types';
import { fmtDate, fmtTime, money } from '../lib/format';

const MERCHANT: Record<string, [string, string]> = {
  Fuel: ['HINDUSTAN PETROLEUM', 'Auto Fuel Station, NH-48'],
  Toll: ['NHAI FASTag RECEIPT', 'Toll Plaza – Electronic Collection'],
  Food: ['SHREE BALAJI DHABA', 'Highway Food Court'],
  Parking: ['PARKING RECEIPT', 'Authorised Parking Contractor'],
  Maintenance: ['SITAPURA AUTO WORKS', 'Sitapura Industrial Area, Jaipur'],
  'Driver allowance': ['ALLOWANCE VOUCHER', 'Self-declared · Office voucher'],
  Other: ['CASH MEMO', 'Local vendor'],
};

/** A rendered demo receipt for seeded records (clearly watermarked as sample data). */
function GeneratedReceipt({ exp }: { exp: Expense }) {
  const [m1, m2] = MERCHANT[exp.category] ?? MERCHANT.Other;
  const lines: [string, string][] =
    exp.category === 'Fuel'
      ? [['Product', /CNG/i.test(exp.description) ? 'CNG' : /petrol/i.test(exp.description) ? 'Petrol' : 'HSD (Diesel)'], ['Rate', /CNG/i.test(exp.description) ? '₹89.40/kg' : '₹92.47/L'], ['Volume', exp.description.match(/[\d.]+ ?L/)?.[0] ?? '—']]
      : [['Item', exp.description.slice(0, 26)], ['Qty', '1']];
  return (
    <svg viewBox="0 0 300 420" width="300" style={{ maxWidth: '100%', filter: 'drop-shadow(0 6px 18px rgba(0,0,0,.12))' }} role="img" aria-label="Sample receipt">
      <path d="M10 6 H290 V404 l-10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 -10 -8 -10 8 Z" fill="#fffef9" stroke="#e7e3d6" />
      <g fontFamily="Geist Mono Variable, monospace" fill="#2a2b2e">
        <text x="150" y="40" textAnchor="middle" fontSize="13" fontWeight="700">{m1}</text>
        <text x="150" y="58" textAnchor="middle" fontSize="9.5" fill="#666">{m2}</text>
        <text x="150" y="72" textAnchor="middle" fontSize="9.5" fill="#666">GSTIN 08AAACH1118Q1Z{(exp.amount % 9) + 1}</text>
        <line x1="26" x2="274" y1="86" y2="86" stroke="#bbb" strokeDasharray="3 3" />
        <text x="26" y="106" fontSize="10">Bill No: {exp.code.replace('EX-', 'B')}{(exp.amount * 7) % 1000}</text>
        <text x="26" y="122" fontSize="10">Date: {fmtDate(exp.date)}  {fmtTime(exp.submittedAt)}</text>
        <text x="26" y="138" fontSize="10">Vehicle: {exp.vehicleId ? 'RJ14 ••••' : '—'}</text>
        <line x1="26" x2="274" y1="152" y2="152" stroke="#bbb" strokeDasharray="3 3" />
        {lines.map(([k, v], i) => (
          <g key={k}>
            <text x="26" y={174 + i * 18} fontSize="10.5">{k}</text>
            <text x="274" y={174 + i * 18} fontSize="10.5" textAnchor="end">{v}</text>
          </g>
        ))}
        <line x1="26" x2="274" y1="236" y2="236" stroke="#bbb" strokeDasharray="3 3" />
        <text x="26" y="262" fontSize="13" fontWeight="700">TOTAL</text>
        <text x="274" y="262" fontSize="13" fontWeight="700" textAnchor="end">{money(exp.amount)}</text>
        <text x="26" y="282" fontSize="9.5" fill="#666">Paid: {exp.category === 'Toll' ? 'FASTag' : 'Cash'}</text>
        <text x="150" y="330" textAnchor="middle" fontSize="9.5" fill="#666">Thank you · Visit again</text>
      </g>
      <text x="150" y="215" textAnchor="middle" fontSize="30" fontWeight="700" fill="#d99a2b" opacity="0.18" transform="rotate(-24 150 215)" fontFamily="Geist Variable, sans-serif">SAMPLE</text>
    </svg>
  );
}

function GeneratedUpi({ p, payer }: { p: Payment; payer?: string }) {
  return (
    <svg viewBox="0 0 260 420" width="260" style={{ maxWidth: '100%', filter: 'drop-shadow(0 6px 18px rgba(0,0,0,.12))' }} role="img" aria-label="Sample UPI confirmation">
      <rect x="4" y="4" width="252" height="412" rx="22" fill="#fff" stroke="#e2e2e2" />
      <rect x="4" y="4" width="252" height="150" rx="22" fill="#0f7b52" />
      <rect x="4" y="120" width="252" height="34" fill="#0f7b52" />
      <circle cx="130" cy="62" r="24" fill="#fff" opacity="0.18" />
      <path d="M119 62 l8 8 l15 -16" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <g fontFamily="Geist Variable, sans-serif" textAnchor="middle" fill="#fff">
        <text x="130" y="110" fontSize="12">Payment successful</text>
        <text x="130" y="138" fontSize="24" fontWeight="700">{money(p.amount)}</text>
      </g>
      <g fontFamily="Geist Variable, sans-serif" fontSize="10.5" fill="#333">
        <text x="22" y="186" fill="#777">Paid by</text>
        <text x="238" y="186" textAnchor="end">{payer ?? 'Customer'}</text>
        <text x="22" y="212" fill="#777">To</text>
        <text x="238" y="212" textAnchor="end">Driver UPI · rajpath@okaxis</text>
        <text x="22" y="238" fill="#777">Date</text>
        <text x="238" y="238" textAnchor="end">{fmtDate(p.at)}, {fmtTime(p.at)}</text>
        <text x="22" y="264" fill="#777">UPI Ref / UTR</text>
        <text x="238" y="264" textAnchor="end" fontFamily="Geist Mono Variable, monospace">{p.upiRef}</text>
      </g>
      <text x="130" y="330" textAnchor="middle" fontSize="30" fontWeight="700" fill="#d99a2b" opacity="0.2" transform="rotate(-24 130 330)" fontFamily="Geist Variable, sans-serif">SAMPLE</text>
    </svg>
  );
}

export function ProofView({ a, expense, payment, payer }: { a?: Attachment; expense?: Expense; payment?: Payment; payer?: string }) {
  if (!a) {
    return (
      <div className="proof-frame">
        <div className="empty">
          <div className="e-ic"><FileText /></div>
          <h4>No proof attached</h4>
          <p>The driver did not upload a bill for this entry.</p>
        </div>
      </div>
    );
  }
  if (a.generated && expense) return <div className="proof-frame" style={{ padding: 22 }}><GeneratedReceipt exp={expense} /></div>;
  if (a.generated && payment) return <div className="proof-frame" style={{ padding: 22 }}><GeneratedUpi p={payment} payer={payer} /></div>;
  if (a.dataUrl && a.type.startsWith('image/')) return <div className="proof-frame"><img src={a.dataUrl} alt={a.name} /></div>;
  if (a.dataUrl && a.type.includes('pdf')) return <div className="proof-frame"><iframe src={a.dataUrl} title={a.name} /></div>;
  return (
    <div className="proof-frame">
      <div className="empty">
        <div className="e-ic"><FileText /></div>
        <h4>{a.name}</h4>
        <p>File received. Large files are stored in cloud storage in the production build.</p>
      </div>
    </div>
  );
}
