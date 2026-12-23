import { useState } from 'react';
import { UserCheck } from 'lucide-react';
import type { TripType } from '../data/types';
import { createTrip, findCustomerByPhone, useDB } from '../data/store';
import { byId } from '../data/selectors';
import { PLACES, resolvePlace, roadKm } from '../lib/geo';
import { cx, money, todayISO } from '../lib/format';
import { navigate } from '../lib/router';
import { Field, RupeeInput, Switch } from '../ui/primitives';
import { toast } from '../ui/toast';
import { formatPhone, suggestFare } from '../shared/TripForm';
import { MHeader, useDriver } from './DriverApp';

const TYPES: TripType[] = ['Local', 'One-way', 'Round trip', 'Outstation'];

export function NewCustomerTrip() {
  const db = useDB();
  const driver = useDriver();
  const vehicle = byId(db.vehicles, driver.vehicleId);
  const busy = db.trips.some((t) => t.driverId === driver.id && t.status === 'started');
  const now = new Date();
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [pickup, setPickup] = useState('');
  const [drop, setDrop] = useState('');
  const [type, setType] = useState<TripType>('Local');
  const [pax, setPax] = useState('2');
  const [fare, setFare] = useState('');
  const [date, setDate] = useState(todayISO());
  const [time, setTime] = useState(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
  const [notes, setNotes] = useState('');
  const [startNow, setStartNow] = useState(!busy);
  const [tried, setTried] = useState(false);

  const existing = findCustomerByPhone(phone);
  const prevTrips = existing ? db.trips.filter((t) => t.customerId === existing.id).length : 0;
  const pp = pickup.trim() ? resolvePlace(pickup) : null;
  const dp = drop.trim() ? resolvePlace(drop, pp ?? undefined) : null;
  const km = pp && dp ? roadKm(pp, dp, type === 'Round trip') : 0;
  const suggested = suggestFare(km, vehicle?.type);

  const errs = {
    phone: phone.replace(/\D/g, '').length < 10 ? 'Enter 10-digit mobile number' : '',
    name: !existing && name.trim().length < 2 ? 'Enter customer name' : '',
    pickup: !pickup.trim() ? 'Required' : '',
    drop: !drop.trim() ? 'Required' : '',
    fare: !fare || Number(fare) <= 0 ? 'Enter agreed fare' : '',
    vehicle: !vehicle ? 'No vehicle assigned — contact office' : '',
  };
  const valid = Object.values(errs).every((e) => !e);

  function submit() {
    setTried(true);
    if (!valid || !pp || !dp || !vehicle) {
      toast('Please fill the highlighted fields', { kind: 'error' });
      return;
    }
    const id = createTrip({
      customerId: existing?.id,
      newCustomer: existing ? undefined : { name: name.trim(), phone: formatPhone(phone), city: db.settings.baseCity, kind: 'Individual' },
      driverId: driver.id,
      vehicleId: vehicle.id,
      pickup: pp,
      drop: dp,
      date,
      pickupTime: time,
      passengers: Number(pax || 1),
      fare: Number(fare),
      tripType: type,
      notes: notes.trim() || undefined,
      startNow,
      odoStart: startNow ? vehicle.odometer : undefined,
    });
    toast(startNow ? 'Customer added · trip started' : 'Customer & trip saved', { detail: 'Office has been notified' });
    navigate(`/driver/trip?id=${id}`, { replace: true });
  }

  return (
    <div className="m-form">
      <MHeader title="Add customer" sub="Record a walk-in or phone booking" back="/driver" />
      <datalist id="m-places">{PLACES.map((p) => <option key={p.label} value={p.label} />)}</datalist>

      <div className="stack" style={{ gap: 14 }}>
        <Field label="Customer mobile" error={tried ? errs.phone : ''}>
          <input className={cx('input num', tried && errs.phone && 'invalid')} type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98XXX XXXXX" autoFocus />
        </Field>
        {existing ? (
          <div className="callout green"><UserCheck /><div><b>{existing.name}</b> — returning customer · {prevTrips} previous trip{prevTrips === 1 ? '' : 's'}</div></div>
        ) : (
          <Field label="Customer name" error={tried ? errs.name : ''}>
            <input className={cx('input', tried && errs.name && 'invalid')} value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" autoCapitalize="words" />
          </Field>
        )}
        <Field label="Pickup" error={tried ? errs.pickup : ''}>
          <input className={cx('input', tried && errs.pickup && 'invalid')} list="m-places" value={pickup} onChange={(e) => setPickup(e.target.value)} placeholder="Where are you picking up?" />
        </Field>
        <Field label="Drop" error={tried ? errs.drop : ''}>
          <input className={cx('input', tried && errs.drop && 'invalid')} list="m-places" value={drop} onChange={(e) => setDrop(e.target.value)} placeholder="Destination" />
        </Field>
        <Field label="Trip type">
          <div className="choice-row" style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}>
            {TYPES.map((t) => <button key={t} type="button" className={cx('choice', type === t && 'on')} style={{ justifyContent: 'center' }} onClick={() => setType(t)}>{t}</button>)}
          </div>
        </Field>
        <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr 0.7fr', gap: 10 }}>
          <Field label="Date"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Time"><input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
          <Field label="Pax"><input className="input num" inputMode="numeric" value={pax} onChange={(e) => setPax(e.target.value.replace(/\D/g, ''))} /></Field>
        </div>
        <Field label="Agreed fare" error={tried ? errs.fare : ''} hint={suggested ? <>≈ {km} km · suggested <button className="link" type="button" onClick={() => setFare(String(suggested))}>{money(suggested)}</button></> : undefined}>
          <RupeeInput value={fare} onChange={setFare} invalid={tried && !!errs.fare} />
        </Field>
        <Field label="Notes (optional)">
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Luggage, landmark, return time…" />
        </Field>
        <div className="m-card row" style={{ padding: 14 }}>
          <div className="grow">
            <div style={{ fontWeight: 550 }}>Start trip now</div>
            <div className="muted" style={{ fontSize: 12.5 }}>{busy ? 'You already have a trip in progress' : `Vehicle ${vehicle?.reg ?? '—'} · odometer ${vehicle?.odometer.toLocaleString('en-IN') ?? '—'}`}</div>
          </div>
          <Switch on={startNow} onChange={(v) => !busy && setStartNow(v)} label="Start trip now" />
        </div>
        {tried && errs.vehicle && <div className="callout red">{errs.vehicle}</div>}
      </div>
      <div className="sticky-actions">
        <button className="btn btn-primary btn-lg btn-block" onClick={submit}>{startNow ? 'Save & start trip' : 'Save trip'}</button>
      </div>
    </div>
  );
}
