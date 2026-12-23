import { useMemo, useState } from 'react';
import { AlertTriangle, Search, UserCheck } from 'lucide-react';
import type { Trip, TripType, VehicleType } from '../data/types';
import { createTrip, findCustomerByPhone, updateTrip, useDB } from '../data/store';
import { byId, vehicleStatus } from '../data/selectors';
import { PLACES, resolvePlace, roadKm, travelMinutes } from '../lib/geo';
import { cx, durationLabel, fmtDate, money, todayISO } from '../lib/format';
import { Drawer, Field, RupeeInput, Seg, Avatar } from '../ui/primitives';
import { toast } from '../ui/toast';

const TYPES: TripType[] = ['Local', 'One-way', 'Round trip', 'Outstation'];
const RATE: Record<VehicleType, number> = { Sedan: 12, SUV: 17, 'Tempo Traveller': 26, Bus: 58 };
const MIN_FARE: Record<VehicleType, number> = { Sedan: 900, SUV: 1300, 'Tempo Traveller': 2800, Bus: 9000 };

export function suggestFare(km: number, type: VehicleType | undefined): number {
  if (!type) return 0;
  return Math.max(MIN_FARE[type], Math.round((km * RATE[type]) / 100) * 100);
}

export function TripForm({ open, onClose, trip, onSaved, presetCustomerId }: { open: boolean; onClose: () => void; trip?: Trip; onSaved?: (id: string) => void; presetCustomerId?: string }) {
  if (!open) return null;
  return <TripFormInner onClose={onClose} trip={trip} onSaved={onSaved} presetCustomerId={presetCustomerId} />;
}

function TripFormInner({ onClose, trip, onSaved, presetCustomerId }: { onClose: () => void; trip?: Trip; onSaved?: (id: string) => void; presetCustomerId?: string }) {
  const db = useDB();
  const editing = !!trip;
  const [custMode, setCustMode] = useState<'existing' | 'new'>('existing');
  const [customerId, setCustomerId] = useState(trip?.customerId ?? presetCustomerId ?? '');
  const [custQuery, setCustQuery] = useState('');
  const [nc, setNc] = useState({ name: '', phone: '', city: db.settings.baseCity, email: '', kind: 'Individual' as 'Individual' | 'Corporate' });
  const [pickup, setPickup] = useState(trip?.pickup.label ?? '');
  const [drop, setDrop] = useState(trip?.drop.label ?? '');
  const [tripType, setTripType] = useState<TripType>(trip?.tripType ?? 'One-way');
  const [date, setDate] = useState(trip?.date ?? todayISO());
  const [time, setTime] = useState(trip?.pickupTime ?? '09:00');
  const [pax, setPax] = useState(String(trip?.passengers ?? 2));
  const [driverId, setDriverId] = useState(trip?.driverId ?? '');
  const [vehicleId, setVehicleId] = useState(trip?.vehicleId ?? '');
  const [fare, setFare] = useState(trip ? String(trip.fare) : '');
  const [notes, setNotes] = useState(trip?.notes ?? '');
  const [tried, setTried] = useState(false);

  const vehicle = byId(db.vehicles, vehicleId);
  const pickupPlace = pickup.trim() ? resolvePlace(pickup) : null;
  const dropPlace = drop.trim() ? resolvePlace(drop, pickupPlace ?? undefined) : null;
  const km = pickupPlace && dropPlace ? roadKm(pickupPlace, dropPlace, tripType === 'Round trip') : 0;
  const suggested = suggestFare(km, vehicle?.type);
  const repeat = custMode === 'new' ? findCustomerByPhone(nc.phone) : undefined;

  const customers = useMemo(() => {
    const s = custQuery.trim().toLowerCase();
    const list = db.customers.filter((c) => !s || c.name.toLowerCase().includes(s) || c.phone.replace(/\s/g, '').includes(s.replace(/\s/g, '')));
    return list.slice(0, 6);
  }, [custQuery, db.customers]);
  const selectedCustomer = byId(db.customers, customerId);

  // driver availability on chosen date
  const driverInfo = (id: string) => {
    const busy = db.trips.filter((t) => t.driverId === id && t.id !== trip?.id && ((t.status === 'assigned' && t.date === date) || t.status === 'started'));
    return busy;
  };

  const errors = {
    customer: custMode === 'existing' ? (!customerId ? 'Select a customer' : '') : !nc.name.trim() ? 'Enter customer name' : nc.phone.replace(/\D/g, '').length < 10 ? 'Enter a 10-digit mobile number' : '',
    pickup: !pickup.trim() ? 'Required' : '',
    drop: !drop.trim() ? 'Required' : '',
    driver: !driverId ? 'Assign a driver' : '',
    vehicle: !vehicleId ? 'Assign a vehicle' : '',
    fare: !fare || Number(fare) <= 0 ? 'Enter the agreed fare' : '',
    pax: !pax || Number(pax) < 1 ? 'At least 1' : '',
  };
  const valid = Object.values(errors).every((e) => !e);
  const seatsWarn = vehicle && Number(pax) > vehicle.seats;
  const vStatus = vehicle ? vehicleStatus(db, vehicle) : null;

  function pickDriver(id: string) {
    setDriverId(id);
    const d = byId(db.drivers, id);
    if (d?.vehicleId && !editing) setVehicleId(d.vehicleId);
  }

  function save() {
    setTried(true);
    if (!valid || !pickupPlace || !dropPlace) {
      toast('Please complete the highlighted fields', { kind: 'error' });
      return;
    }
    if (repeat && custMode === 'new') {
      toast('This phone number belongs to an existing customer', { kind: 'error', detail: 'Use the existing record to keep trip history together.' });
      return;
    }
    const base = { driverId, vehicleId, pickup: pickupPlace, drop: dropPlace, date, pickupTime: time, passengers: Number(pax), fare: Number(fare), tripType, notes: notes.trim() || undefined };
    if (editing && trip) {
      updateTrip(trip.id, { ...base, customerId });
      toast(`${trip.code} updated`, { detail: 'Changes recorded in the audit log.' });
      onSaved?.(trip.id);
    } else {
      const id = createTrip(
        custMode === 'existing'
          ? { ...base, customerId }
          : { ...base, newCustomer: { name: nc.name.trim(), phone: formatPhone(nc.phone), city: nc.city, email: nc.email || undefined, kind: nc.kind } },
      );
      toast('Trip created and assigned', { detail: `${byId(db.drivers, driverId)?.name} has been notified.` });
      onSaved?.(id);
    }
    onClose();
  }

  return (
    <Drawer
      open
      onClose={onClose}
      eyebrow={editing ? <>Edit booking · <span className="mono">{trip!.code}</span></> : 'New booking'}
      title={editing ? 'Edit trip' : 'Create trip & assign'}
      footer={
        <>
          {km > 0 && (
            <span className="muted" style={{ fontSize: 12.5 }}>
              ≈ {km} km · {durationLabel(travelMinutes(tripType === 'Round trip' ? km / 2 : km))} drive{tripType === 'Round trip' ? ' each way' : ''}
            </span>
          )}
          <span className="spacer" />
          <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={save}>{editing ? 'Save changes' : 'Create & assign'}</button>
        </>
      }
    >
      <datalist id="places">
        {PLACES.map((p) => (
          <option key={p.label} value={p.label} />
        ))}
      </datalist>

      <div className="form-section">
        <h4>Customer</h4>
        {!editing && (
          <div style={{ marginBottom: 12 }}>
            <Seg value={custMode} onChange={setCustMode} options={[{ value: 'existing', label: 'Existing customer' }, { value: 'new', label: 'New customer' }]} />
          </div>
        )}
        {custMode === 'existing' ? (
          selectedCustomer ? (
            <div className="file-chip">
              <Avatar name={selectedCustomer.name} />
              <div className="grow">
                <div className="name">{selectedCustomer.name}</div>
                <div className="muted" style={{ fontSize: 12 }}>
                  {selectedCustomer.phone} · {selectedCustomer.city} · {db.trips.filter((t) => t.customerId === selectedCustomer.id).length} trips
                </div>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setCustomerId('')}>Change</button>
            </div>
          ) : (
            <div className="stack-sm">
              <div className="input-affix">
                <span className="affix"><Search /></span>
                <input className={cx('input', tried && errors.customer && 'invalid')} placeholder="Search name or phone" value={custQuery} onChange={(e) => setCustQuery(e.target.value)} autoFocus />
              </div>
              <div className="panel" style={{ boxShadow: 'none' }}>
                {customers.map((c) => (
                  <button key={c.id} className="menu-item" style={{ padding: '8px 10px' }} onClick={() => setCustomerId(c.id)}>
                    <Avatar name={c.name} size="sm" />
                    <span className="grow ellipsis">{c.name}</span>
                    <span className="faint num" style={{ fontSize: 12 }}>{c.phone}</span>
                  </button>
                ))}
                {customers.length === 0 && (
                  <div className="empty" style={{ padding: 16 }}>
                    <p>No match. <button className="link" onClick={() => setCustMode('new')}>Add as new customer</button></p>
                  </div>
                )}
              </div>
              {tried && errors.customer && <span className="err" style={{ fontSize: 12, color: 'var(--red)' }}>{errors.customer}</span>}
            </div>
          )
        ) : (
          <div className="form-grid">
            <Field label="Full name" error={tried ? (errors.customer && !nc.name.trim() ? errors.customer : '') : ''}>
              <input className="input" value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} placeholder="e.g. Ritu Sharma" autoFocus />
            </Field>
            <Field label="Mobile number" error={tried && nc.name.trim() ? errors.customer : ''}>
              <input className="input num" value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} placeholder="+91 98XXX XXXXX" inputMode="tel" />
            </Field>
            {repeat && (
              <div className="callout green span-2">
                <UserCheck />
                <span className="grow">
                  <b>{repeat.name}</b> is already a customer ({db.trips.filter((t) => t.customerId === repeat.id).length} previous trips).{' '}
                  <button
                    className="link"
                    onClick={() => {
                      setCustMode('existing');
                      setCustomerId(repeat.id);
                    }}
                  >
                    Use existing record
                  </button>
                </span>
              </div>
            )}
            <Field label="City">
              <input className="input" value={nc.city} onChange={(e) => setNc({ ...nc, city: e.target.value })} />
            </Field>
            <Field label="Customer type">
              <select className="select" value={nc.kind} onChange={(e) => setNc({ ...nc, kind: e.target.value as 'Individual' | 'Corporate' })}>
                <option>Individual</option>
                <option>Corporate</option>
              </select>
            </Field>
            <Field label="Email (optional)" className="span-2">
              <input className="input" type="email" value={nc.email} onChange={(e) => setNc({ ...nc, email: e.target.value })} />
            </Field>
          </div>
        )}
      </div>

      <div className="form-section">
        <h4>Route & schedule</h4>
        <div className="form-grid">
          <Field label="Pickup" error={tried ? errors.pickup : ''}>
            <input className={cx('input', tried && errors.pickup && 'invalid')} list="places" value={pickup} onChange={(e) => setPickup(e.target.value)} placeholder="Address or landmark" />
          </Field>
          <Field label="Drop" error={tried ? errors.drop : ''}>
            <input className={cx('input', tried && errors.drop && 'invalid')} list="places" value={drop} onChange={(e) => setDrop(e.target.value)} placeholder="Address or landmark" />
          </Field>
          <Field label="Trip type" className="span-2">
            <div className="choice-row">
              {TYPES.map((t) => (
                <button key={t} type="button" className={cx('choice', tripType === t && 'on')} onClick={() => setTripType(t)} style={{ justifyContent: 'center' }}>
                  {t}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Pickup date">
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <div className="form-grid" style={{ gap: 12 }}>
            <Field label="Pickup time">
              <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
            <Field label="Passengers" error={tried ? errors.pax : ''}>
              <input className="input num" type="number" min={1} value={pax} onChange={(e) => setPax(e.target.value)} />
            </Field>
          </div>
        </div>
      </div>

      <div className="form-section">
        <h4>Assignment</h4>
        <div className="form-grid">
          <Field label="Driver" error={tried ? errors.driver : ''}>
            <select className={cx('select', tried && errors.driver && 'invalid')} value={driverId} onChange={(e) => pickDriver(e.target.value)}>
              <option value="">Select driver</option>
              {db.drivers
                .filter((d) => d.active || d.id === driverId)
                .map((d) => {
                  const busy = driverInfo(d.id);
                  return (
                    <option key={d.id} value={d.id}>
                      {d.name}
                      {busy.some((b) => b.status === 'started') ? ' — on a trip now' : busy.length ? ` — ${busy.length} trip(s) on ${fmtDate(date, false)}` : ' — free'}
                    </option>
                  );
                })}
            </select>
          </Field>
          <Field label="Vehicle" error={tried ? errors.vehicle : ''} hint={vehicle ? `${vehicle.type} · ${vehicle.seats} seats · ${vehicle.make} ${vehicle.model}` : 'Auto-filled from the driver’s assigned vehicle'}>
            <select className={cx('select', tried && errors.vehicle && 'invalid')} value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
              <option value="">Select vehicle</option>
              {db.vehicles.map((v) => {
                const st = vehicleStatus(db, v);
                return (
                  <option key={v.id} value={v.id} disabled={st === 'inactive'}>
                    {v.reg} · {v.model} ({v.seats}){st === 'maintenance' ? ' — in maintenance' : st === 'on_trip' ? ' — on trip' : ''}
                  </option>
                );
              })}
            </select>
          </Field>
          {(seatsWarn || vStatus === 'maintenance' || (driverId && driverInfo(driverId).length > 0)) && (
            <div className="callout amber span-2">
              <AlertTriangle />
              <div>
                {seatsWarn && <div>{pax} passengers exceeds the {vehicle!.seats}-seat capacity of {vehicle!.reg}.</div>}
                {vStatus === 'maintenance' && <div>{vehicle!.reg} is currently under maintenance.</div>}
                {driverId && driverInfo(driverId).length > 0 && (
                  <div>
                    {byId(db.drivers, driverId)?.name} already has {driverInfo(driverId).map((t) => t.code).join(', ')} around this time.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="form-section">
        <h4>Fare</h4>
        <div className="form-grid">
          <Field label="Agreed fare" error={tried ? errors.fare : ''} hint={suggested ? <>Suggested for {km} km by {vehicle?.type}: <button className="link" type="button" onClick={() => setFare(String(suggested))}>{money(suggested)}</button></> : 'Fixed, per-km or negotiated'}>
            <RupeeInput value={fare} onChange={setFare} invalid={tried && !!errors.fare} />
          </Field>
          <Field label="Notes for driver">
            <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Flight no., landmarks, special requests" />
          </Field>
        </div>
      </div>
    </Drawer>
  );
}

export function formatPhone(raw: string): string {
  const d = raw.replace(/\D/g, '');
  if (d.length === 10) return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
  if (d.length === 12 && d.startsWith('91')) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  return raw.trim();
}
