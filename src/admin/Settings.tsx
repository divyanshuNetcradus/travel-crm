import { useState } from 'react';
import { Download, RotateCcw, Search } from 'lucide-react';
import type { Settings } from '../data/types';
import { exportData, resetDemo, updateSettings, useDB } from '../data/store';
import { fmtDateTime, isoDate, money } from '../lib/format';
import { downloadFile } from '../lib/hooks';
import { setQuery, useRoute } from '../lib/router';
import { Field, Modal, RupeeInput, Seg, Switch } from '../ui/primitives';
import { toast } from '../ui/toast';

type Section = 'company' | 'operations' | 'notifications' | 'access' | 'audit' | 'demo';

export function SettingsPage() {
  const route = useRoute();
  const section = (route.query.get('s') as Section) ?? 'company';
  const nav: [Section, string][] = [
    ['company', 'Company profile'],
    ['operations', 'Settlement & approvals'],
    ['notifications', 'Notifications'],
    ['access', 'Roles & access'],
    ['audit', 'Audit log'],
    ['demo', 'Demo data'],
  ];
  return (
    <>
      <div className="page-head">
        <div className="ph-text">
          <h1>Settings</h1>
          <p>Company details, business rules and access control.</p>
        </div>
      </div>
      <div className="settings-layout">
        <nav className="settings-nav">
          {nav.map(([k, l]) => (
            <button key={k} className={section === k ? 'on' : ''} onClick={() => setQuery({ s: k })}>{l}</button>
          ))}
        </nav>
        <div>
          {section === 'company' && <Company />}
          {section === 'operations' && <Operations />}
          {section === 'notifications' && <NotificationSettings />}
          {section === 'access' && <Access />}
          {section === 'audit' && <Audit />}
          {section === 'demo' && <Demo />}
        </div>
      </div>
    </>
  );
}

function Company() {
  const db = useDB();
  const [f, setF] = useState<Pick<Settings, 'companyName' | 'legalName' | 'gstin' | 'address' | 'phone' | 'email' | 'baseCity'>>({ ...db.settings });
  const dirty = (Object.keys(f) as (keyof typeof f)[]).some((k) => f[k] !== db.settings[k]);
  return (
    <section className="panel">
      <div className="panel-head"><h3>Company profile</h3><span className="sub">Shown in the sidebar, sign-in screen and exported reports</span></div>
      <div className="panel-body">
        <div className="form-grid">
          <Field label="Display name"><input className="input" value={f.companyName} onChange={(e) => setF({ ...f, companyName: e.target.value })} /></Field>
          <Field label="Legal name"><input className="input" value={f.legalName} onChange={(e) => setF({ ...f, legalName: e.target.value })} /></Field>
          <Field label="GSTIN"><input className="input mono" value={f.gstin} onChange={(e) => setF({ ...f, gstin: e.target.value.toUpperCase() })} /></Field>
          <Field label="Base city"><input className="input" value={f.baseCity} onChange={(e) => setF({ ...f, baseCity: e.target.value })} /></Field>
          <Field label="Office address" className="span-2"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
          <Field label="Phone"><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Email"><input className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        </div>
      </div>
      <div className="panel-foot">
        <span className="grow" />
        <button className="btn btn-secondary btn-sm" disabled={!dirty} onClick={() => setF({ ...db.settings })}>Discard</button>
        <button className="btn btn-primary btn-sm" disabled={!dirty || !f.companyName.trim()} onClick={() => { updateSettings(f); toast('Company profile saved'); }}>Save changes</button>
      </div>
    </section>
  );
}

function Operations() {
  const db = useDB();
  const s = db.settings;
  const [limit, setLimit] = useState(String(s.receiptRequiredAbove));
  return (
    <div className="col">
      <section className="panel">
        <div className="panel-head"><h3>Settlement rules</h3></div>
        <div className="setting-row">
          <div className="sr-text">
            <div className="sr-title">Settlement formula</div>
            <div className="sr-sub">Amount payable to office = total customer collections − approved expenses − deposits already confirmed. Pending expenses never reduce the balance; a negative result is shown as payable to the driver.</div>
          </div>
          <span className="pill pill-green">Locked</span>
        </div>
        <div className="setting-row">
          <div className="sr-text"><div className="sr-title">Settlement cycle</div><div className="sr-sub">How often drivers are expected to deposit and close their ledger.</div></div>
          <Seg value={s.settlementCycle} onChange={(v) => { updateSettings({ settlementCycle: v }); toast(`Settlement cycle set to ${v.toLowerCase()}`); }} options={[{ value: 'Per trip', label: 'Per trip' }, { value: 'Daily', label: 'Daily' }, { value: 'Weekly', label: 'Weekly' }]} />
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><h3>Expense approvals</h3></div>
        <div className="setting-row">
          <div className="sr-text"><div className="sr-title">Bill required above</div><div className="sr-sub">Claims above this amount without a bill are flagged during review. Currently {money(s.receiptRequiredAbove)}.</div></div>
          <div style={{ width: 130 }}><RupeeInput value={limit} onChange={setLimit} /></div>
          <button className="btn btn-secondary btn-sm" disabled={Number(limit) === s.receiptRequiredAbove} onClick={() => { updateSettings({ receiptRequiredAbove: Number(limit) }); toast('Approval rule saved'); }}>Save</button>
        </div>
        <div className="setting-row">
          <div className="sr-text"><div className="sr-title">Document expiry reminder</div><div className="sr-sub">Flag RC, insurance, permit, PUC and fitness this many days before expiry.</div></div>
          <Seg value={String(s.docReminderDays)} onChange={(v) => { updateSettings({ docReminderDays: Number(v) }); toast(`Reminders ${v} days before expiry`); }} options={[{ value: '15', label: '15 days' }, { value: '30', label: '30 days' }, { value: '60', label: '60 days' }]} />
        </div>
        <div className="setting-row">
          <div className="sr-text"><div className="sr-title">Location refresh (production)</div><div className="sr-sub">How often the driver app shares GPS while a trip is active. The demo simulates positions.</div></div>
          <Seg value={String(s.gpsRefreshSec)} onChange={(v) => { updateSettings({ gpsRefreshSec: Number(v) }); toast(`Location refresh set to ${v}s`); }} options={[{ value: '30', label: '30 s' }, { value: '60', label: '60 s' }]} />
        </div>
      </section>
    </div>
  );
}

function NotificationSettings() {
  const db = useDB();
  const a = db.settings.notifyAdmin;
  const d = db.settings.notifyDriver;
  const row = (title: string, sub: string, on: boolean, set: (v: boolean) => void) => (
    <div className="setting-row" key={title}>
      <div className="sr-text"><div className="sr-title">{title}</div><div className="sr-sub">{sub}</div></div>
      <Switch on={on} onChange={(v) => { set(v); toast(`${title} ${v ? 'on' : 'off'}`); }} label={title} />
    </div>
  );
  return (
    <div className="col">
      <section className="panel">
        <div className="panel-head"><h3>Office alerts</h3></div>
        {row('New expense submitted', 'When a driver submits or replies on an expense.', a.expenses, (v) => updateSettings({ notifyAdmin: { ...a, expenses: v } }))}
        {row('Driver deposit submitted', 'When a driver submits cash or UPI for confirmation.', a.deposits, (v) => updateSettings({ notifyAdmin: { ...a, deposits: v } }))}
        {row('Trip started / completed', 'Status updates from drivers on the road.', a.trips, (v) => updateSettings({ notifyAdmin: { ...a, trips: v } }))}
      </section>
      <section className="panel">
        <div className="panel-head"><h3>Driver alerts</h3></div>
        {row('New trip assigned', 'Driver is alerted when the office assigns or reassigns a trip.', d.trips, (v) => updateSettings({ notifyDriver: { ...d, trips: v } }))}
        {row('Expense approved / rejected', 'Including rejection reason and clarification requests.', d.expenses, (v) => updateSettings({ notifyDriver: { ...d, expenses: v } }))}
        {row('Deposit confirmed', 'When the office confirms receipt of a deposit.', d.deposits, (v) => updateSettings({ notifyDriver: { ...d, deposits: v } }))}
        <div className="panel-foot">SMS and WhatsApp channels can be enabled once a provider is connected (Phase 3).</div>
      </section>
    </div>
  );
}

function Access() {
  const rows: [string, string, string[]][] = [
    ['Admin', 'Owner / office manager', ['All modules', 'Approvals & settlements', 'Staff accounts & password reset', 'Reports & exports', 'View as any driver']],
    ['Driver / staff', 'Field staff using the mobile app', ['Own profile & vehicle', 'Own trips & customers', 'Own payments & expenses', 'Own settlement & deposits']],
    ['Accountant (optional)', 'Limited admin — to confirm with client', ['Payments, expenses, settlements', 'Reports', 'No staff or fleet changes']],
  ];
  return (
    <section className="panel">
      <div className="panel-head"><h3>Roles & access</h3><span className="sub">Role-based access is enforced on the server in production; the demo enforces it in the app.</span></div>
      <table className="table">
        <thead><tr><th>Role</th><th>Who</th><th>Can access</th></tr></thead>
        <tbody>
          {rows.map(([r, w, c]) => (
            <tr key={r}><td className="primary">{r}</td><td className="muted">{w}</td><td><div className="row wrap" style={{ gap: 4 }}>{c.map((x) => <span key={x} className="tag">{x}</span>)}</div></td></tr>
          ))}
        </tbody>
      </table>
      <div className="panel-foot">Drivers can never see another driver’s trips, payments or expenses. Sessions time out after 30 minutes of inactivity in production.</div>
    </section>
  );
}

function Audit() {
  const db = useDB();
  const [q, setQ] = useState('');
  const rows = db.audit.filter((a) => !q || `${a.actor} ${a.action} ${a.detail ?? ''}`.toLowerCase().includes(q.toLowerCase())).slice(0, 200);
  return (
    <section className="panel">
      <div className="panel-head"><h3>Audit log</h3><span className="sub">Who created, edited or approved what, and when</span></div>
      <div className="toolbar">
        <div className="input-affix search"><span className="affix"><Search /></span><input className="input" placeholder="Search actor, action, reference" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <span className="muted" style={{ fontSize: 12.5 }}>{db.audit.length} entries</span>
      </div>
      <div className="table-wrap" style={{ maxHeight: 600 }}>
        <table className="table">
          <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Detail</th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}><td className="muted" style={{ whiteSpace: 'nowrap' }}>{fmtDateTime(a.at)}</td><td>{a.actor}</td><td className="primary">{a.action}</td><td className="muted ellipsis" style={{ maxWidth: 380 }}>{a.detail}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Demo() {
  const db = useDB();
  const [confirm, setConfirm] = useState(false);
  return (
    <section className="panel">
      <div className="panel-head"><h3>Demo data</h3></div>
      <div className="setting-row">
        <div className="sr-text">
          <div className="sr-title">Reset demo data</div>
          <div className="sr-sub">Restores {db.vehicles.length >= 10 ? '10' : db.vehicles.length} vehicles, 12 drivers, 20 customers and 25 trips with dates relative to today. Last seeded {fmtDateTime(db.seededAt)}.</div>
        </div>
        <button className="btn btn-danger" onClick={() => setConfirm(true)}><RotateCcw /> Reset</button>
      </div>
      <div className="setting-row">
        <div className="sr-text"><div className="sr-title">Download data (JSON)</div><div className="sr-sub">Every record in the demo, for review by the technical team.</div></div>
        <button className="btn btn-secondary" onClick={() => { downloadFile(`sarathi-demo-${isoDate(new Date())}.json`, exportData(), 'application/json'); toast('Data exported'); }}><Download /> Download</button>
      </div>
      <div className="panel-foot">Data is stored only in this browser (localStorage). No information leaves this device.</div>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Reset all demo data?"
        description="Every change made in this browser — trips, payments, approvals, settlements — will be replaced with the original sample data."
        footer={<><button className="btn btn-secondary" onClick={() => setConfirm(false)}>Cancel</button><button className="btn btn-danger-solid" onClick={() => { resetDemo(); setConfirm(false); toast('Demo data reset'); }}>Reset data</button></>}
      />
    </section>
  );
}
