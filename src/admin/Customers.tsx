import { useMemo, useState } from 'react';
import { Building2, Download, Mail, Pencil, Phone, Plus, Repeat, Search, User } from 'lucide-react';
import type { Customer } from '../data/types';
import { addCustomer, findCustomerByPhone, updateCustomer, useDB } from '../data/store';
import { byId, tripBalance, tripPaid, tripPayStatus } from '../data/selectors';
import { fmtDate, isoDate, money } from '../lib/format';
import { downloadFile, toCSV } from '../lib/hooks';
import { navigate, setQuery, useRoute } from '../lib/router';
import { Avatar, Drawer, Empty, Field, Modal, Route, Seg } from '../ui/primitives';
import { PayPill, TripPill } from '../ui/status';
import { toast } from '../ui/toast';
import { TripForm, formatPhone } from '../shared/TripForm';

export function Customers() {
  const db = useDB();
  const route = useRoute();
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<'all' | 'Individual' | 'Corporate' | 'repeat'>('all');
  const [edit, setEdit] = useState<Customer | 'new' | null>(null);

  const stats = useMemo(() => {
    const m = new Map<string, { trips: number; billed: number; due: number; last?: string }>();
    for (const c of db.customers) m.set(c.id, { trips: 0, billed: 0, due: 0 });
    for (const t of db.trips) {
      const s = m.get(t.customerId);
      if (!s || t.status === 'cancelled') continue;
      s.trips++;
      s.billed += t.fare;
      if (t.status !== 'assigned') s.due += tripBalance(db, t);
      if (!s.last || t.date > s.last) s.last = t.date;
    }
    return m;
  }, [db]);

  const rows = db.customers
    .filter((c) => {
      const s = search.trim().toLowerCase();
      if (s && !`${c.name} ${c.phone} ${c.city} ${c.email ?? ''}`.toLowerCase().includes(s)) return false;
      if (kind === 'repeat') return (stats.get(c.id)?.trips ?? 0) > 1;
      if (kind !== 'all' && c.kind !== kind) return false;
      return true;
    })
    .sort((a, b) => (stats.get(b.id)?.last ?? '').localeCompare(stats.get(a.id)?.last ?? ''));

  const repeatCount = db.customers.filter((c) => (stats.get(c.id)?.trips ?? 0) > 1).length;

  function exportCsv() {
    downloadFile(
      `customers-${isoDate(new Date())}.csv`,
      toCSV([['Name', 'Phone', 'Email', 'City', 'Type', 'Trips', 'Billed (INR)', 'Due (INR)', 'Last trip'], ...rows.map((c) => { const s = stats.get(c.id)!; return [c.name, c.phone, c.email, c.city, c.kind, s.trips, s.billed, s.due, s.last]; })]),
    );
    toast(`Exported ${rows.length} customers`);
  }

  return (
    <>
      <div className="page-head">
        <div className="ph-text">
          <h1>Customers</h1>
          <p>{db.customers.length} customers · {repeatCount} repeat · trip history and dues in one place.</p>
        </div>
        <div className="ph-actions">
          <button className="btn btn-secondary" onClick={exportCsv}><Download /> Export</button>
          <button className="btn btn-primary" onClick={() => setEdit('new')}><Plus /> Add customer</button>
        </div>
      </div>
      <section className="panel">
        <div className="toolbar">
          <div className="input-affix search">
            <span className="affix"><Search /></span>
            <input className="input" placeholder="Name, phone, city, email" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Seg value={kind} onChange={setKind} options={[{ value: 'all', label: 'All' }, { value: 'Individual', label: 'Individual' }, { value: 'Corporate', label: 'Corporate' }, { value: 'repeat', label: 'Repeat' }]} />
        </div>
        <table className="table">
          <thead>
            <tr><th>Customer</th><th>Contact</th><th>Type</th><th className="r">Trips</th><th className="r">Billed</th><th className="r">Due</th><th>Last trip</th></tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const s = stats.get(c.id)!;
              return (
                <tr key={c.id} className="click" onClick={() => setQuery({ c: c.id }, false)}>
                  <td>
                    <div className="cell-row">
                      <Avatar name={c.name} square={c.kind === 'Corporate'} />
                      <div style={{ minWidth: 0 }}>
                        <div className="primary ellipsis" style={{ maxWidth: 260 }}>{c.name}</div>
                        <div className="secondary">{c.city}</div>
                      </div>
                    </div>
                  </td>
                  <td><div className="num">{c.phone}</div><div className="secondary">{c.email ?? '—'}</div></td>
                  <td><span className="tag">{c.kind}</span></td>
                  <td className="r num">
                    {s.trips > 1 && <Repeat style={{ width: 12, height: 12, color: 'var(--accent)', marginRight: 6, verticalAlign: -1 }} />}
                    {s.trips}
                  </td>
                  <td className="r money">{money(s.billed)}</td>
                  <td className="r money" style={{ color: s.due ? 'var(--red)' : 'var(--faint)' }}>{s.due ? money(s.due) : '—'}</td>
                  <td className="muted">{s.last ? fmtDate(s.last) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <Empty title="No customers found" body="Try another name or phone number." />}
      </section>

      <CustomerDrawer id={route.query.get('c')} onEdit={(c) => setEdit(c)} />
      <CustomerModal value={edit} onClose={() => setEdit(null)} />
    </>
  );
}

function CustomerDrawer({ id, onEdit }: { id: string | null; onEdit: (c: Customer) => void }) {
  const db = useDB();
  const [newTrip, setNewTrip] = useState(false);
  const c = byId(db.customers, id);
  if (!c) return null;
  const trips = db.trips.filter((t) => t.customerId === c.id).sort((a, b) => b.date.localeCompare(a.date));
  const live = trips.filter((t) => t.status !== 'cancelled');
  const billed = live.reduce((s, t) => s + t.fare, 0);
  const paid = live.reduce((s, t) => s + tripPaid(db, t.id), 0);
  const due = live.filter((t) => t.status !== 'assigned').reduce((s, t) => s + tripBalance(db, t), 0);

  return (
    <>
      <Drawer
        open
        onClose={() => setQuery({ c: null })}
        eyebrow={<>{c.kind === 'Corporate' ? <Building2 style={{ width: 13 }} /> : <User style={{ width: 13 }} />} {c.kind} customer · since {fmtDate(c.createdAt)}</>}
        title={c.name}
        footer={
          <>
            <span className="muted" style={{ fontSize: 12.5 }}>Added by {c.createdBy}</span>
            <span className="spacer" />
            <button className="btn btn-secondary" onClick={() => onEdit(c)}><Pencil /> Edit</button>
            <button className="btn btn-primary" onClick={() => setNewTrip(true)}><Plus /> New trip</button>
          </>
        }
      >
        <div className="row wrap" style={{ gap: 8, marginBottom: 16 }}>
          <a className="btn btn-secondary btn-sm" href={`tel:${c.phone.replace(/\s/g, '')}`}><Phone /> {c.phone}</a>
          {c.email && <a className="btn btn-secondary btn-sm" href={`mailto:${c.email}`}><Mail /> {c.email}</a>}
          <span className="tag">{c.city}</span>
        </div>
        {c.notes && <div className="callout" style={{ marginBottom: 16 }}>{c.notes}</div>}
        <div className="metric-strip" style={{ ['--cols' as string]: 4 }}>
          <div className="metric"><div className="m-label">Trips</div><div className="m-value">{live.length}</div></div>
          <div className="metric"><div className="m-label">Billed</div><div className="m-value">{money(billed)}</div></div>
          <div className="metric"><div className="m-label">Received</div><div className="m-value">{money(paid)}</div></div>
          <div className="metric"><div className="m-label">Due</div><div className="m-value" style={{ color: due ? 'var(--red)' : undefined }}>{money(due)}</div></div>
        </div>
        <div className="section-title">Trip history</div>
        <div className="panel">
          <table className="table">
            <tbody>
              {trips.map((t) => (
                <tr key={t.id} className="click" onClick={() => navigate(`/admin/trips?trip=${t.id}`)}>
                  <td><div className="primary">{fmtDate(t.date)}</div><div className="secondary mono">{t.code}</div></td>
                  <td><Route from={t.pickup.label} to={t.drop.label} compact /><div className="secondary">{byId(db.drivers, t.driverId)?.name}</div></td>
                  <td className="r money">{money(t.fare)}</td>
                  <td><PayPill status={tripPayStatus(db, t)} /></td>
                  <td><TripPill status={t.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {trips.length === 0 && <Empty title="No trips yet" />}
        </div>
      </Drawer>
      <TripForm open={newTrip} presetCustomerId={c.id} onClose={() => setNewTrip(false)} onSaved={(tid) => navigate(`/admin/trips?trip=${tid}`)} />
    </>
  );
}

function CustomerModal({ value, onClose }: { value: Customer | 'new' | null; onClose: () => void }) {
  if (!value) return null;
  return <CustomerModalInner value={value} onClose={onClose} />;
}

function CustomerModalInner({ value, onClose }: { value: Customer | 'new'; onClose: () => void }) {
  const existing = value === 'new' ? null : value;
  const [f, setF] = useState({ name: existing?.name ?? '', phone: existing?.phone ?? '', email: existing?.email ?? '', city: existing?.city ?? 'Jaipur', kind: existing?.kind ?? ('Individual' as Customer['kind']), notes: existing?.notes ?? '' });
  const [tried, setTried] = useState(false);
  const dup = findCustomerByPhone(f.phone);
  const errs = {
    name: f.name.trim().length < 2 ? 'Enter a name' : '',
    phone: f.phone.replace(/\D/g, '').length < 10 ? 'Enter a valid mobile or landline' : dup && dup.id !== existing?.id ? `Already registered to ${dup.name}` : '',
  };
  function save() {
    setTried(true);
    if (errs.name || errs.phone) return;
    const data = { ...f, name: f.name.trim(), phone: formatPhone(f.phone), email: f.email || undefined, notes: f.notes || undefined };
    if (existing) {
      updateCustomer(existing.id, data);
      toast('Customer updated');
    } else {
      const id = addCustomer(data);
      toast('Customer added', { action: { label: 'View', run: () => setQuery({ c: id }, false) } });
    }
    onClose();
  }
  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={existing ? 'Edit customer' : 'Add customer'}
      footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>{existing ? 'Save' : 'Add customer'}</button></>}
    >
      <div className="form-grid">
        <Field label="Name" error={tried ? errs.name : ''}><input className="input" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Phone" error={tried || (dup && dup.id !== existing?.id) ? errs.phone : ''}><input className="input num" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+91 98XXX XXXXX" /></Field>
        <Field label="Email"><input className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="City"><input className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
        <Field label="Type">
          <select className="select" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Customer['kind'] })}><option>Individual</option><option>Corporate</option></select>
        </Field>
        <Field label="Notes"><input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="Preferences, billing terms" /></Field>
      </div>
    </Modal>
  );
}
