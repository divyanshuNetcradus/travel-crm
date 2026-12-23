import { useState } from 'react';
import { Eye, KeyRound, Pencil, Plus, Power, Search } from 'lucide-react';
import type { Attachment, Driver } from '../data/types';
import { addDriver, assignVehicle, resetDriverPassword, setDriverActive, setSession, updateDriver, useDB } from '../data/store';
import { byId, driverStats, docState, vehicleStatus } from '../data/selectors';
import { cx, daysBetween, fmtDate, isoDate, money, num, addDays } from '../lib/format';
import { navigate, setQuery, useRoute } from '../lib/router';
import { Avatar, Drawer, Empty, Field, FileDrop, Modal, Plate, Seg } from '../ui/primitives';
import { TripPill } from '../ui/status';
import { toast } from '../ui/toast';
import { formatPhone } from '../shared/TripForm';

export function Drivers() {
  const db = useDB();
  const route = useRoute();
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<'active' | 'inactive' | 'all'>('active');
  const [edit, setEdit] = useState<Driver | 'new' | null>(null);

  const rows = db.drivers.filter((d) => {
    if (show === 'active' && !d.active) return false;
    if (show === 'inactive' && d.active) return false;
    const s = search.toLowerCase();
    return !s || `${d.name} ${d.phone} ${d.licenseNo}`.toLowerCase().includes(s);
  });

  return (
    <>
      <div className="page-head">
        <div className="ph-text">
          <h1>Drivers</h1>
          <p>{db.drivers.filter((d) => d.active).length} active drivers · accounts, licences, vehicle assignment and performance.</p>
        </div>
        <div className="ph-actions">
          <button className="btn btn-primary" onClick={() => setEdit('new')}><Plus /> Add driver</button>
        </div>
      </div>
      <section className="panel">
        <div className="toolbar">
          <div className="input-affix search">
            <span className="affix"><Search /></span>
            <input className="input" placeholder="Name, phone, licence" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Seg value={show} onChange={setShow} options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }, { value: 'all', label: 'All' }]} />
        </div>
        <table className="table">
          <thead>
            <tr><th>Driver</th><th>Vehicle</th><th>Licence</th><th className="r">Trips done</th><th className="r">Km</th><th className="r">Collections</th><th className="r">Approved exp.</th><th className="r">Outstanding</th></tr>
          </thead>
          <tbody>
            {rows.map((d) => {
              const s = driverStats(db, d);
              const v = byId(db.vehicles, d.vehicleId);
              const lic = docState(d.licenseExpiry, 30);
              return (
                <tr key={d.id} className="click" onClick={() => setQuery({ d: d.id }, false)} style={{ opacity: d.active ? 1 : 0.6 }}>
                  <td>
                    <div className="cell-row">
                      <Avatar name={d.name} />
                      <div>
                        <div className="primary">{d.name} {!d.active && <span className="tag">Inactive</span>}</div>
                        <div className="secondary num">{d.phone}</div>
                      </div>
                    </div>
                  </td>
                  <td>{v ? <Plate reg={v.reg} /> : <span className="faint">{d.active ? 'Relief / unassigned' : '—'}</span>}{s.active > 0 && <div className="secondary" style={{ color: 'var(--blue)', marginTop: 3 }}>On a trip now</div>}</td>
                  <td>
                    <div className="mono" style={{ fontSize: 12 }}>{d.licenseNo}</div>
                    <div className="secondary" style={{ color: lic === 'expired' ? 'var(--red)' : lic === 'due' ? 'var(--amber)' : undefined }}>
                      {lic === 'expired' ? 'Expired ' : 'Valid till '}{fmtDate(d.licenseExpiry)}
                    </div>
                  </td>
                  <td className="r num">{s.completed}</td>
                  <td className="r num">{num(s.km)}</td>
                  <td className="r money">{money(s.account.collections)}</td>
                  <td className="r money">{money(s.account.approvedExpenses)}</td>
                  <td className="r money primary" style={{ color: s.account.balance <= -1 ? 'var(--amber)' : Math.abs(s.account.balance) < 1 ? 'var(--faint)' : undefined }}>
                    {Math.abs(s.account.balance) < 1 ? 'Settled' : money(Math.abs(s.account.balance))}
                    {s.account.balance <= -1 && <div className="secondary">owed to driver</div>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <Empty title="No drivers here" />}
      </section>
      <DriverDrawer id={route.query.get('d')} onEdit={(d) => setEdit(d)} />
      <DriverModal value={edit} onClose={() => setEdit(null)} />
    </>
  );
}

function DriverDrawer({ id, onEdit }: { id: string | null; onEdit: (d: Driver) => void }) {
  const db = useDB();
  const [pin, setPin] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const d = byId(db.drivers, id);
  if (!d) return null;
  const s = driverStats(db, d);
  const v = byId(db.vehicles, d.vehicleId);
  const trips = db.trips.filter((t) => t.driverId === d.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const licDays = daysBetween(new Date(), d.licenseExpiry);

  return (
    <>
      <Drawer
        open
        onClose={() => setQuery({ d: null })}
        eyebrow={<>{d.active ? <span className="pill pill-green"><span className="dot" />Active</span> : <span className="pill">Inactive</span>} Joined {fmtDate(d.joined)}</>}
        title={d.name}
        footer={
          <>
            <button className={cx('btn', d.active ? 'btn-danger' : 'btn-secondary')} onClick={() => (d.active ? setConfirmOff(true) : (setDriverActive(d.id, true), toast(`${d.name} reactivated`)))}>
              <Power /> {d.active ? 'Deactivate' : 'Reactivate'}
            </button>
            <button className="btn btn-secondary" onClick={() => setPin(resetDriverPassword(d.id))}><KeyRound /> Reset password</button>
            <span className="spacer" />
            <button className="btn btn-secondary" onClick={() => onEdit(d)}><Pencil /> Edit</button>
            {d.active && (
              <button className="btn btn-primary" onClick={() => { setSession({ role: 'driver', driverId: d.id, viewAs: true }); navigate('/driver'); toast(`Viewing the driver app as ${d.name}`, { kind: 'info' }); }}>
                <Eye /> View as driver
              </button>
            )}
          </>
        }
      >
        <div className="metric-strip" style={{ ['--cols' as string]: 4 }}>
          <div className="metric"><div className="m-label">Trips completed</div><div className="m-value">{s.completed}</div><div className="m-foot">{s.upcoming} upcoming</div></div>
          <div className="metric"><div className="m-label">Collections</div><div className="m-value">{money(s.account.collections)}</div></div>
          <div className="metric"><div className="m-label">Approved expenses</div><div className="m-value">{money(s.account.approvedExpenses)}</div><div className="m-foot">{money(s.account.pendingExpenses)} pending</div></div>
          <button className="metric" onClick={() => navigate(`/admin/settlements?driver=${d.id}`)}><div className="m-label">Outstanding</div><div className="m-value" style={{ color: s.account.balance <= -1 ? 'var(--amber)' : undefined }}>{money(Math.abs(s.account.balance))}</div><div className="m-foot">{s.account.balance > 0 ? 'to office' : s.account.balance < 0 ? 'to driver' : 'settled'} · ledger →</div></button>
        </div>

        <div className="detail-grid">
          <div className="d-card">
            <h4>Profile</h4>
            <dl className="kv" style={{ gridTemplateColumns: '100px 1fr' }}>
              <dt>Phone</dt><dd className="num">{d.phone}</dd>
              <dt>Login</dt><dd className="mono">{d.username}</dd>
              <dt>Address</dt><dd>{d.address}</dd>
              <dt>ID proof</dt><dd>{d.idProof}</dd>
              <dt>Emergency</dt><dd>{d.emergencyContact}</dd>
            </dl>
          </div>
          <div className="stack" style={{ gap: 14 }}>
            <div className="d-card">
              <h4>Driving licence</h4>
              <div className="mono">{d.licenseNo}</div>
              <div style={{ marginTop: 6 }}>
                <span className={cx('pill', licDays < 0 ? 'pill-red' : licDays <= 30 ? 'pill-amber' : 'pill-green')}>
                  {licDays < 0 ? `Expired ${-licDays} days ago` : licDays <= 30 ? `Expires in ${licDays} days` : `Valid till ${fmtDate(d.licenseExpiry)}`}
                </span>
              </div>
            </div>
            <div className="d-card">
              <h4>Assigned vehicle</h4>
              <select
                className="select"
                value={d.vehicleId ?? ''}
                disabled={!d.active}
                onChange={(e) => { assignVehicle(d.id, e.target.value || null); toast(e.target.value ? `${byId(db.vehicles, e.target.value)?.reg} assigned to ${d.name}` : 'Vehicle unassigned'); }}
              >
                <option value="">— No vehicle (relief) —</option>
                {db.vehicles.filter((x) => vehicleStatus(db, x) !== 'inactive').map((x) => (
                  <option key={x.id} value={x.id}>{x.reg} · {x.model}{x.driverId && x.driverId !== d.id ? ` (now: ${byId(db.drivers, x.driverId)?.name.split(' ')[0]})` : ''}</option>
                ))}
              </select>
              {v && <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>{v.type} · {v.seats} seats · {num(v.odometer)} km</div>}
            </div>
          </div>
        </div>

        <div className="section-title">Recent trips</div>
        <div className="panel">
          <table className="table">
            <tbody>
              {trips.map((t) => (
                <tr key={t.id} className="click" onClick={() => navigate(`/admin/trips?trip=${t.id}`)}>
                  <td><span className="mono">{t.code}</span><div className="secondary">{fmtDate(t.date)}</div></td>
                  <td>{t.pickup.city} → {t.drop.city}<div className="secondary">{byId(db.customers, t.customerId)?.name}</div></td>
                  <td className="r money">{money(t.fare)}</td>
                  <td><TripPill status={t.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {trips.length === 0 && <Empty title="No trips yet" />}
        </div>
      </Drawer>

      <Modal open={!!pin} onClose={() => setPin(null)} title="Temporary PIN issued" description={`Share this with ${d.name} by phone. They will be asked to set a new PIN at next login.`} footer={<button className="btn btn-primary" onClick={() => setPin(null)}>Done</button>}>
        <div style={{ fontFamily: 'var(--mono)', fontSize: 30, letterSpacing: '.3em', textAlign: 'center', padding: '10px 0' }}>{pin}</div>
        <div className="callout">In production this is sent by SMS/OTP. Recorded in the audit log.</div>
      </Modal>
      <Modal
        open={confirmOff}
        onClose={() => setConfirmOff(false)}
        title={`Deactivate ${d.name}?`}
        description="They will no longer be able to sign in or receive trips. Their records and ledger are kept."
        footer={<><button className="btn btn-secondary" onClick={() => setConfirmOff(false)}>Cancel</button><button className="btn btn-danger-solid" onClick={() => { setDriverActive(d.id, false); setConfirmOff(false); toast(`${d.name} deactivated`, { kind: 'info' }); }}>Deactivate</button></>}
      >
        {(s.active > 0 || s.upcoming > 0 || Math.abs(s.account.balance) >= 1) && (
          <div className="callout amber">
            {s.active + s.upcoming > 0 && <div>{s.active + s.upcoming} open trip(s) should be reassigned.</div>}
            {Math.abs(s.account.balance) >= 1 && <div>Outstanding balance of {money(Math.abs(s.account.balance))} is not settled.</div>}
          </div>
        )}
      </Modal>
    </>
  );
}

function DriverModal({ value, onClose }: { value: Driver | 'new' | null; onClose: () => void }) {
  if (!value) return null;
  return <DriverModalInner value={value} onClose={onClose} />;
}

function DriverModalInner({ value, onClose }: { value: Driver | 'new'; onClose: () => void }) {
  const db = useDB();
  const ex = value === 'new' ? null : value;
  const [f, setF] = useState({
    name: ex?.name ?? '',
    phone: ex?.phone ?? '',
    username: ex?.username ?? '',
    licenseNo: ex?.licenseNo ?? '',
    licenseExpiry: ex?.licenseExpiry ?? isoDate(addDays(new Date(), 1825)),
    address: ex?.address ?? '',
    idProof: ex?.idProof ?? '',
    emergencyContact: ex?.emergencyContact ?? '',
    vehicleId: ex?.vehicleId ?? '',
    joined: ex?.joined ?? isoDate(new Date()),
  });
  const [doc, setDoc] = useState<Attachment | undefined>();
  const [tried, setTried] = useState(false);
  const errs = {
    name: f.name.trim().length < 3 ? 'Enter full name' : '',
    phone: f.phone.replace(/\D/g, '').length < 10 ? 'Enter a 10-digit mobile number' : '',
    licenseNo: f.licenseNo.trim().length < 8 ? 'Enter licence number' : '',
  };
  function save() {
    setTried(true);
    if (Object.values(errs).some(Boolean)) return;
    const data = {
      ...f,
      name: f.name.trim(),
      phone: formatPhone(f.phone),
      username: f.username.trim() || f.name.trim().toLowerCase().split(' ').slice(0, 2).join('.'),
      idProof: f.idProof || (doc ? `Uploaded: ${doc.name}` : 'Pending'),
      vehicleId: f.vehicleId || null,
    };
    if (ex) {
      updateDriver(ex.id, data);
      toast('Driver updated');
    } else {
      const id = addDriver(data);
      toast(`${data.name} added`, { detail: `Login: ${data.username} · temporary PIN sent by SMS`, action: { label: 'View', run: () => setQuery({ d: id }, false) } });
    }
    onClose();
  }
  return (
    <Modal open onClose={onClose} wide title={ex ? `Edit ${ex.name}` : 'Add driver'} footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>{ex ? 'Save changes' : 'Add driver'}</button></>}>
      <div className="form-grid">
        <Field label="Full name" error={tried ? errs.name : ''}><input className="input" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Mobile (login via OTP)" error={tried ? errs.phone : ''}><input className="input num" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+91 98XXX XXXXX" /></Field>
        <Field label="Licence number" error={tried ? errs.licenseNo : ''}><input className="input mono" value={f.licenseNo} onChange={(e) => setF({ ...f, licenseNo: e.target.value.toUpperCase() })} placeholder="RJ14 20XX0000000" /></Field>
        <Field label="Licence valid till"><input type="date" className="input" value={f.licenseExpiry} onChange={(e) => setF({ ...f, licenseExpiry: e.target.value })} /></Field>
        <Field label="Address" className="span-2"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <Field label="ID proof reference"><input className="input" value={f.idProof} onChange={(e) => setF({ ...f, idProof: e.target.value })} placeholder="Aadhaar •••• 1234" /></Field>
        <Field label="Emergency contact"><input className="input" value={f.emergencyContact} onChange={(e) => setF({ ...f, emergencyContact: e.target.value })} /></Field>
        <Field label="Assign vehicle">
          <select className="select" value={f.vehicleId} onChange={(e) => setF({ ...f, vehicleId: e.target.value })}>
            <option value="">— None (relief driver) —</option>
            {db.vehicles.map((v) => <option key={v.id} value={v.id}>{v.reg} · {v.model}{v.driverId && v.driverId !== ex?.id ? ' (reassign)' : ''}</option>)}
          </select>
        </Field>
        <Field label="Username"><input className="input mono" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} placeholder="auto from name" /></Field>
        {!ex && (
          <Field label="ID proof upload" className="span-2"><FileDrop value={doc} onChange={setDoc} label="Upload Aadhaar / licence scan" /></Field>
        )}
      </div>
    </Modal>
  );
}
