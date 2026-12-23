import { useState } from 'react';
import { CalendarClock, Pencil, Plus, RefreshCw, Search, Wrench } from 'lucide-react';
import type { DocKind, Vehicle, VehicleManualStatus, VehicleType } from '../data/types';
import { addMaintenance, addVehicle, renewDocument, setVehicleStatus, updateVehicle, useDB } from '../data/store';
import { activeTripForVehicle, byId, docState, nextTripForVehicle, vehicleStatus, vehicleUtilisation } from '../data/selectors';
import { addDays, cx, daysBetween, fmtDate, isoDate, money, num, startOfDay } from '../lib/format';
import { navigate, setQuery, useRoute } from '../lib/router';
import { Avatar, Drawer, Empty, Field, Modal, Plate, RupeeInput, Seg, Tabs } from '../ui/primitives';
import { TripPill, VehPill } from '../ui/status';
import { toast } from '../ui/toast';

const DOCS: DocKind[] = ['RC', 'Insurance', 'Permit', 'PUC', 'Fitness'];
type Tab = 'vehicles' | 'documents' | 'maintenance';

function DocChip({ expiry, within }: { expiry: string; within: number }) {
  const st = docState(expiry, within);
  const d = daysBetween(new Date(), expiry);
  return (
    <span className={cx('pill', st === 'expired' ? 'pill-red' : st === 'due' ? 'pill-amber' : 'pill-outline')} title={`Valid till ${fmtDate(expiry)}`}>
      {st === 'expired' ? `Expired ${-d}d ago` : st === 'due' ? `${d} days left` : fmtDate(expiry, true)}
    </span>
  );
}

export function Fleet() {
  const db = useDB();
  const route = useRoute();
  const tab = (route.query.get('tab') as Tab) ?? 'vehicles';
  const [search, setSearch] = useState('');
  const [type, setType] = useState<'' | VehicleType>('');
  const [edit, setEdit] = useState<Vehicle | 'new' | null>(null);
  const within = db.settings.docReminderDays;

  const rows = db.vehicles.filter((v) => {
    const s = search.trim().toLowerCase();
    if (type && v.type !== type) return false;
    if (s && !`${v.reg} ${v.reg.replace(/ /g, '')} ${v.make} ${v.model} ${byId(db.drivers, v.driverId)?.name ?? ''}`.toLowerCase().includes(s)) return false;
    return true;
  });
  const counts = { available: 0, on_trip: 0, maintenance: 0, inactive: 0 };
  db.vehicles.forEach((v) => counts[vehicleStatus(db, v)]++);
  const docIssues = db.vehicles.flatMap((v) => v.docs.filter((d) => docState(d.expiry, within) !== 'ok'));
  const allMaint = db.vehicles.flatMap((v) => v.maintenance.map((m) => ({ ...m, v }))).sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <div className="page-head">
        <div className="ph-text">
          <h1>Fleet</h1>
          <p>{db.vehicles.length} vehicles · documents, servicing and live availability.</p>
        </div>
        <div className="ph-actions">
          <button className="btn btn-primary" onClick={() => setEdit('new')}><Plus /> Add vehicle</button>
        </div>
      </div>

      <div className="metric-strip" style={{ ['--cols' as string]: 5 }}>
        <div className="metric"><div className="m-label"><span className="legend-dot" style={{ background: '#18794e' }} />Available</div><div className="m-value">{counts.available}</div></div>
        <div className="metric"><div className="m-label"><span className="legend-dot" style={{ background: '#1f5bc4' }} />On trip</div><div className="m-value">{counts.on_trip}</div></div>
        <div className="metric"><div className="m-label"><span className="legend-dot" style={{ background: '#c07a12' }} />Maintenance</div><div className="m-value">{counts.maintenance}</div></div>
        <div className="metric"><div className="m-label"><span className="legend-dot" style={{ background: '#8a8d94' }} />Inactive</div><div className="m-value">{counts.inactive}</div></div>
        <button className="metric" onClick={() => setQuery({ tab: 'documents' })}><div className="m-label">Document alerts</div><div className="m-value" style={{ color: docIssues.length ? 'var(--red)' : undefined }}>{docIssues.length}</div><div className="m-foot">expired or due in {within} days</div></button>
      </div>

      <section className="panel">
        <Tabs value={tab} onChange={(v) => setQuery({ tab: v === 'vehicles' ? null : v })} tabs={[{ value: 'vehicles', label: 'Vehicles', count: db.vehicles.length }, { value: 'documents', label: 'Documents', count: docIssues.length, alert: true }, { value: 'maintenance', label: 'Service log', count: allMaint.length }]} />
        {tab === 'vehicles' && (
          <>
            <div className="toolbar">
              <div className="input-affix search">
                <span className="affix"><Search /></span>
                <input className="input" placeholder="Registration, model, driver" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <Seg value={type} onChange={setType} options={[{ value: '', label: 'All types' }, { value: 'Sedan', label: 'Sedan' }, { value: 'SUV', label: 'SUV' }, { value: 'Tempo Traveller', label: 'Tempo Traveller' }, { value: 'Bus', label: 'Bus' }]} />
            </div>
            <table className="table">
              <thead><tr><th>Vehicle</th><th>Type</th><th className="r">Seats</th><th>Driver</th><th>Status</th><th>Current / next trip</th><th className="r">Odometer</th><th>Documents</th></tr></thead>
              <tbody>
                {rows.map((v) => {
                  const st = vehicleStatus(db, v);
                  const d = byId(db.drivers, v.driverId);
                  const cur = activeTripForVehicle(db, v.id) ?? nextTripForVehicle(db, v.id);
                  const issues = v.docs.filter((x) => docState(x.expiry, within) !== 'ok');
                  const serviceDue = v.nextServiceKm - v.odometer;
                  return (
                    <tr key={v.id} className="click" onClick={() => setQuery({ vehicle: v.id }, false)}>
                      <td><Plate reg={v.reg} /><div className="secondary" style={{ marginTop: 4 }}>{v.make} {v.model}</div></td>
                      <td>{v.type}<div className="secondary">{v.fuel} · {v.year}</div></td>
                      <td className="r num">{v.seats}</td>
                      <td>{d ? <div className="cell-row"><Avatar name={d.name} size="sm" /><span className="ellipsis" style={{ maxWidth: 140 }}>{d.name}</span></div> : <span className="faint">Unassigned</span>}</td>
                      <td><VehPill status={st} /></td>
                      <td>{cur ? <><div className="primary">{cur.pickup.city} → {cur.drop.city}</div><div className="secondary">{cur.status === 'started' ? 'On trip now' : `${fmtDate(cur.date, false)} · ${cur.code}`}</div></> : <span className="faint">—</span>}</td>
                      <td className="r"><div className="num">{num(v.odometer)} km</div><div className="secondary" style={{ color: serviceDue < 1500 ? 'var(--amber)' : undefined }}>service in {num(Math.max(0, serviceDue))} km</div></td>
                      <td>{issues.length ? <span className={cx('pill', issues.some((x) => docState(x.expiry, within) === 'expired') ? 'pill-red' : 'pill-amber')}>{issues.map((x) => x.kind).join(', ')}</span> : <span className="pill pill-green">All valid</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length === 0 && <Empty title="No vehicles match" />}
          </>
        )}
        {tab === 'documents' && (
          <table className="table">
            <thead><tr><th>Vehicle</th>{DOCS.map((k) => <th key={k}>{k}</th>)}</tr></thead>
            <tbody>
              {db.vehicles.map((v) => (
                <tr key={v.id} className="click" onClick={() => setQuery({ vehicle: v.id }, false)}>
                  <td><Plate reg={v.reg} /><div className="secondary" style={{ marginTop: 4 }}>{v.model}</div></td>
                  {DOCS.map((k) => {
                    const d = v.docs.find((x) => x.kind === k);
                    return <td key={k}>{d ? <><DocChip expiry={d.expiry} within={within} /><div className="secondary mono" style={{ marginTop: 3 }}>{d.number}</div></> : '—'}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === 'maintenance' && (
          <table className="table">
            <thead><tr><th>Date</th><th>Vehicle</th><th>Work done</th><th>Workshop</th><th className="r">Odometer</th><th className="r">Cost</th></tr></thead>
            <tbody>
              {allMaint.map((m) => (
                <tr key={m.id} className="click" onClick={() => setQuery({ vehicle: m.v.id }, false)}>
                  <td>{fmtDate(m.date)}</td>
                  <td><Plate reg={m.v.reg} /></td>
                  <td className="primary">{m.type}</td>
                  <td className="muted">{m.workshop}</td>
                  <td className="r num">{num(m.odometer)} km</td>
                  <td className="r money">{m.cost ? money(m.cost) : <span className="faint">Free / pending</span>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={5}>Total service spend</td><td className="r money">{money(allMaint.reduce((s, m) => s + m.cost, 0))}</td></tr></tfoot>
          </table>
        )}
      </section>

      <VehicleDrawer id={route.query.get('vehicle')} onEdit={(v) => setEdit(v)} />
      <VehicleModal value={edit} onClose={() => setEdit(null)} />
    </>
  );
}

function VehicleDrawer({ id, onEdit }: { id: string | null; onEdit: (v: Vehicle) => void }) {
  const db = useDB();
  const [renew, setRenew] = useState<DocKind | null>(null);
  const [service, setService] = useState(false);
  const v = byId(db.vehicles, id);
  if (!v) return null;
  const st = vehicleStatus(db, v);
  const cur = activeTripForVehicle(db, v.id);
  const nxt = nextTripForVehicle(db, v.id);
  const u = vehicleUtilisation(db, v, startOfDay(addDays(new Date(), -29)), addDays(startOfDay(new Date()), 1));
  const recent = db.trips.filter((t) => t.vehicleId === v.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const within = db.settings.docReminderDays;

  return (
    <>
      <Drawer
        open
        onClose={() => setQuery({ vehicle: null })}
        eyebrow={<><VehPill status={st} /> {v.type} · {v.seats} seats</>}
        title={<span className="row"><Plate reg={v.reg} /> {v.make} {v.model}</span>}
        footer={<><span className="spacer" /><button className="btn btn-secondary" onClick={() => onEdit(v)}><Pencil /> Edit vehicle</button></>}
      >
        <div className="d-card" style={{ marginBottom: 14 }}>
          <h4>Availability</h4>
          <div className="row wrap">
            <Seg<VehicleManualStatus>
              value={v.manualStatus}
              onChange={(s) => {
                if (cur && s !== 'active') {
                  toast('Vehicle is on a trip', { kind: 'error', detail: `Complete or reassign ${cur.code} first.` });
                  return;
                }
                setVehicleStatus(v.id, s);
                toast(`${v.reg} marked ${s === 'active' ? 'available' : s === 'maintenance' ? 'under maintenance' : 'inactive'}`);
              }}
              options={[{ value: 'active', label: cur ? 'In service (on trip)' : 'Available' }, { value: 'maintenance', label: 'Maintenance' }, { value: 'inactive', label: 'Inactive' }]}
            />
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>"On trip" is set automatically while a trip is in progress.</div>
        </div>

        <div className="detail-grid">
          <div className="d-card">
            <h4>Assigned driver</h4>
            <select
              className="select"
              value={v.driverId ?? ''}
              onChange={(e) => {
                updateVehicle(v.id, { driverId: e.target.value || null });
                toast(e.target.value ? `Assigned to ${byId(db.drivers, e.target.value)?.name}` : 'Driver unassigned');
              }}
            >
              <option value="">— Unassigned —</option>
              {db.drivers.filter((d) => d.active).map((d) => (
                <option key={d.id} value={d.id}>{d.name}{d.vehicleId && d.vehicleId !== v.id ? ` (has ${byId(db.vehicles, d.vehicleId)?.reg.slice(-7)})` : ''}</option>
              ))}
            </select>
            <div className="divider" style={{ margin: '12px 0' }} />
            <h4>Current trip</h4>
            {cur ? (
              <button className="link" onClick={() => navigate(`/admin/trips?trip=${cur.id}`)}>{cur.code} · {cur.pickup.city} → {cur.drop.city}</button>
            ) : nxt ? (
              <div style={{ fontSize: 13 }}>None · next <button className="link" onClick={() => navigate(`/admin/trips?trip=${nxt.id}`)}>{nxt.code}</button> on {fmtDate(nxt.date, false)}</div>
            ) : (
              <span className="muted">No trip in progress</span>
            )}
          </div>
          <div className="d-card">
            <h4>Specifications</h4>
            <dl className="kv" style={{ gridTemplateColumns: '96px 1fr' }}>
              <dt>Model</dt><dd>{v.make} {v.model}</dd>
              <dt>Fuel</dt><dd>{v.fuel}</dd>
              <dt>Year · colour</dt><dd>{v.year} · {v.colour}</dd>
              <dt>Odometer</dt><dd className="num">{num(v.odometer)} km</dd>
              <dt>Next service</dt><dd className="num">at {num(v.nextServiceKm)} km</dd>
            </dl>
          </div>
        </div>

        <div className="section-title">Last 30 days</div>
        <div className="metric-strip" style={{ ['--cols' as string]: 4, marginBottom: 0 }}>
          <div className="metric"><div className="m-label">Trips</div><div className="m-value">{u.trips}</div><div className="m-foot">{num(u.km)} km</div></div>
          <div className="metric"><div className="m-label">Utilisation</div><div className="m-value">{Math.round(u.utilisation * 100)}%</div><div className="m-foot">{u.idleDays} idle days</div></div>
          <div className="metric"><div className="m-label">Revenue</div><div className="m-value">{money(u.revenue)}</div></div>
          <div className="metric"><div className="m-label">Approved expenses</div><div className="m-value">{money(u.expenses)}</div></div>
        </div>

        <div className="section-title">Documents</div>
        <div className="panel">
          <table className="table">
            <tbody>
              {v.docs.map((d) => (
                <tr key={d.kind}>
                  <td className="primary" style={{ width: 100 }}>{d.kind}</td>
                  <td className="mono muted">{d.number}</td>
                  <td><DocChip expiry={d.expiry} within={within} /></td>
                  <td className="r"><button className="btn btn-secondary btn-xs" onClick={() => setRenew(d.kind)}><RefreshCw /> Renew</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="section-title">Service & maintenance <span className="spacer" /><button className="btn btn-secondary btn-sm" onClick={() => setService(true)}><Wrench /> Log service</button></div>
        <div className="panel">
          <table className="table">
            <tbody>
              {v.maintenance.map((m) => (
                <tr key={m.id}>
                  <td style={{ width: 110 }}>{fmtDate(m.date)}</td>
                  <td><div className="primary">{m.type}</div><div className="secondary">{m.workshop} · {num(m.odometer)} km</div></td>
                  <td className="r money">{m.cost ? money(m.cost) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {v.maintenance.length === 0 && <Empty title="No service records" />}
        </div>

        <div className="section-title">Recent trips</div>
        <div className="panel">
          <table className="table">
            <tbody>
              {recent.map((t) => (
                <tr key={t.id} className="click" onClick={() => navigate(`/admin/trips?trip=${t.id}`)}>
                  <td><span className="mono">{t.code}</span><div className="secondary">{fmtDate(t.date)}</div></td>
                  <td>{t.pickup.city} → {t.drop.city}<div className="secondary">{byId(db.drivers, t.driverId)?.name}</div></td>
                  <td className="r money">{money(t.fare)}</td>
                  <td><TripPill status={t.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          {recent.length === 0 && <Empty title="No trips yet" />}
        </div>
      </Drawer>
      <RenewModal vehicle={v} kind={renew} onClose={() => setRenew(null)} />
      <ServiceModal vehicle={v} open={service} onClose={() => setService(false)} />
    </>
  );
}

function RenewModal({ vehicle, kind, onClose }: { vehicle: Vehicle; kind: DocKind | null; onClose: () => void }) {
  const [date, setDate] = useState(isoDate(addDays(new Date(), 365)));
  const [no, setNo] = useState('');
  return (
    <Modal
      open={!!kind}
      onClose={onClose}
      title={`Renew ${kind} · ${vehicle.reg}`}
      footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={() => { renewDocument(vehicle.id, kind!, date, no || undefined); toast(`${kind} renewed`, { detail: `Valid till ${fmtDate(date)}` }); setNo(''); onClose(); }}><CalendarClock /> Save renewal</button></>}
    >
      <div className="form-grid">
        <Field label="Valid till"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="New document number (optional)"><input className="input mono" value={no} onChange={(e) => setNo(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function ServiceModal({ vehicle, open, onClose }: { vehicle: Vehicle; open: boolean; onClose: () => void }) {
  const [f, setF] = useState({ date: isoDate(new Date()), type: '', odometer: '', cost: '', workshop: '' });
  const ok = f.type.trim().length > 2;
  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={`Log service · ${vehicle.reg}`}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={!ok} onClick={() => { addMaintenance(vehicle.id, { date: f.date, type: f.type.trim(), odometer: Number(f.odometer || vehicle.odometer), cost: Number(f.cost || 0), workshop: f.workshop || '—' }); toast('Service record added'); setF({ date: isoDate(new Date()), type: '', odometer: '', cost: '', workshop: '' }); onClose(); }}>Save record</button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Work done" className="span-2"><input className="input" autoFocus value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} placeholder="e.g. Periodic service, tyre rotation" /></Field>
        <Field label="Date"><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Odometer (km)"><input className="input num" value={f.odometer} placeholder={String(vehicle.odometer)} onChange={(e) => setF({ ...f, odometer: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Cost"><RupeeInput value={f.cost} onChange={(c) => setF({ ...f, cost: c })} /></Field>
        <Field label="Workshop"><input className="input" value={f.workshop} onChange={(e) => setF({ ...f, workshop: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function VehicleModal({ value, onClose }: { value: Vehicle | 'new' | null; onClose: () => void }) {
  if (!value) return null;
  return <VehicleModalInner value={value} onClose={onClose} />;
}

function VehicleModalInner({ value, onClose }: { value: Vehicle | 'new'; onClose: () => void }) {
  const db = useDB();
  const ex = value === 'new' ? null : value;
  const [f, setF] = useState({
    reg: ex?.reg ?? '',
    make: ex?.make ?? '',
    model: ex?.model ?? '',
    type: ex?.type ?? ('Sedan' as VehicleType),
    seats: String(ex?.seats ?? 4),
    fuel: ex?.fuel ?? ('Diesel' as Vehicle['fuel']),
    year: String(ex?.year ?? new Date().getFullYear()),
    colour: ex?.colour ?? 'White',
    odometer: String(ex?.odometer ?? 0),
    nextServiceKm: String(ex?.nextServiceKm ?? 10000),
    driverId: ex?.driverId ?? '',
  });
  const [docs, setDocs] = useState<Record<DocKind, string>>(() => Object.fromEntries(DOCS.map((k) => [k, ex?.docs.find((d) => d.kind === k)?.expiry ?? isoDate(addDays(new Date(), 365))])) as Record<DocKind, string>);
  const [tried, setTried] = useState(false);
  const regOk = /^[A-Z]{2}\s?\d{1,2}\s?[A-Z]{0,3}\s?\d{3,4}$/.test(f.reg.trim().toUpperCase());
  const dup = db.vehicles.find((v) => v.reg.replace(/\s/g, '') === f.reg.replace(/\s/g, '').toUpperCase() && v.id !== ex?.id);
  const errs = { reg: !regOk ? 'Format like RJ14 TA 4521' : dup ? 'Registration already exists' : '', model: !f.make.trim() || !f.model.trim() ? 'Make and model required' : '' };

  function save() {
    setTried(true);
    if (errs.reg || errs.model) return;
    const reg = f.reg.trim().toUpperCase().replace(/\s+/g, ' ');
    const data = {
      reg,
      make: f.make.trim(),
      model: f.model.trim(),
      type: f.type,
      seats: Number(f.seats),
      fuel: f.fuel,
      year: Number(f.year),
      colour: f.colour,
      odometer: Number(f.odometer),
      nextServiceKm: Number(f.nextServiceKm),
      driverId: f.driverId || null,
      manualStatus: ex?.manualStatus ?? ('active' as const),
      docs: DOCS.map((k) => ({ kind: k, number: ex?.docs.find((d) => d.kind === k)?.number ?? (k === 'RC' ? reg.replace(/ /g, '') : '—'), expiry: docs[k] })),
    };
    if (ex) {
      updateVehicle(ex.id, data);
      toast(`${reg} updated`);
    } else {
      const id = addVehicle(data);
      toast(`${reg} added to fleet`, { action: { label: 'View', run: () => setQuery({ vehicle: id }, false) } });
    }
    onClose();
  }

  return (
    <Modal open onClose={onClose} wide title={ex ? `Edit ${ex.reg}` : 'Add vehicle'} footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save}>{ex ? 'Save changes' : 'Add vehicle'}</button></>}>
      <div className="form-grid">
        <Field label="Registration number" error={tried || f.reg.length > 8 ? errs.reg : ''}><input className="input mono" value={f.reg} onChange={(e) => setF({ ...f, reg: e.target.value.toUpperCase() })} placeholder="RJ14 TA 4521" autoFocus /></Field>
        <Field label="Type">
          <select className="select" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as VehicleType, seats: String({ Sedan: 4, SUV: 7, 'Tempo Traveller': 12, Bus: 35 }[e.target.value as VehicleType]) })}>
            <option>Sedan</option><option>SUV</option><option>Tempo Traveller</option><option>Bus</option>
          </select>
        </Field>
        <Field label="Make" error={tried ? errs.model : ''}><input className="input" value={f.make} onChange={(e) => setF({ ...f, make: e.target.value })} placeholder="Toyota" /></Field>
        <Field label="Model"><input className="input" value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} placeholder="Innova Crysta" /></Field>
        <Field label="Seating capacity"><input className="input num" value={f.seats} onChange={(e) => setF({ ...f, seats: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Fuel"><select className="select" value={f.fuel} onChange={(e) => setF({ ...f, fuel: e.target.value as Vehicle['fuel'] })}><option>Diesel</option><option>Petrol</option><option>CNG</option></select></Field>
        <Field label="Year"><input className="input num" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Colour"><input className="input" value={f.colour} onChange={(e) => setF({ ...f, colour: e.target.value })} /></Field>
        <Field label="Odometer (km)"><input className="input num" value={f.odometer} onChange={(e) => setF({ ...f, odometer: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Next service at (km)"><input className="input num" value={f.nextServiceKm} onChange={(e) => setF({ ...f, nextServiceKm: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="Assigned driver" className="span-2">
          <select className="select" value={f.driverId} onChange={(e) => setF({ ...f, driverId: e.target.value })}>
            <option value="">— Unassigned —</option>
            {db.drivers.filter((d) => d.active).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>
      </div>
      <div className="form-section" style={{ marginTop: 16 }}>
        <h4>Document expiry</h4>
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {DOCS.map((k) => (
            <Field key={k} label={k}><input type="date" className="input" value={docs[k]} onChange={(e) => setDocs({ ...docs, [k]: e.target.value })} /></Field>
          ))}
        </div>
      </div>
    </Modal>
  );
}
