import { Bell, CarFront, ChevronRight, IdCard, LogOut, Phone, Receipt, Repeat, ShieldCheck } from 'lucide-react';
import { markAllRead, setSession, useDB } from '../data/store';
import { byId, docState, driverStats } from '../data/selectors';
import { fmtDate, money, num } from '../lib/format';
import { navigate } from '../lib/router';
import { Avatar, Empty, Plate } from '../ui/primitives';
import { NotificationRow } from '../shared/NotificationRow';
import { MHeader, QuickRow, useDriver } from './DriverApp';

export function DriverProfile() {
  const db = useDB();
  const driver = useDriver();
  const v = byId(db.vehicles, driver.vehicleId);
  const s = driverStats(db, driver);
  const lic = docState(driver.licenseExpiry, 30);
  const unread = db.notifications.filter((n) => n.to === driver.id && !n.read).length;
  const pendingExp = db.expenses.filter((e) => e.driverId === driver.id && (e.status === 'pending' || e.status === 'clarification')).length;

  return (
    <>
      <MHeader title="Profile" />
      <div className="m-card row" style={{ gap: 14 }}>
        <Avatar name={driver.name} size="xl" />
        <div className="grow">
          <div style={{ fontWeight: 650, fontSize: 16 }}>{driver.name}</div>
          <div className="muted num" style={{ fontSize: 13 }}>{driver.phone}</div>
          <div className="muted mono" style={{ fontSize: 12 }}>@{driver.username}</div>
        </div>
      </div>

      <div className="stat-pair" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginTop: 12 }}>
        <div className="m-card"><div className="sp-label">Trips</div><div className="sp-val">{s.completed}</div></div>
        <div className="m-card"><div className="sp-label">Km driven</div><div className="sp-val">{num(s.km)}</div></div>
        <div className="m-card"><div className="sp-label">Collected</div><div className="sp-val" style={{ fontSize: 16 }}>{money(s.account.collections)}</div></div>
      </div>

      <div className="m-section">My vehicle</div>
      {v ? (
        <div className="m-card">
          <div className="row"><Plate reg={v.reg} /><span className="muted" style={{ fontSize: 13 }}>{v.make} {v.model}</span></div>
          <div className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>{v.type} · {v.seats} seats · {v.fuel} · {num(v.odometer)} km</div>
          <div className="row wrap" style={{ marginTop: 10, gap: 6 }}>
            {v.docs.map((d) => {
              const st = docState(d.expiry, db.settings.docReminderDays);
              return <span key={d.kind} className={st === 'expired' ? 'pill pill-red' : st === 'due' ? 'pill pill-amber' : 'pill pill-outline'}>{d.kind} {st === 'ok' ? '✓' : st === 'expired' ? 'expired' : `due ${fmtDate(d.expiry, false)}`}</span>;
            })}
          </div>
        </div>
      ) : (
        <div className="m-card muted" style={{ fontSize: 13 }}><CarFront style={{ width: 16, verticalAlign: -3 }} /> No vehicle assigned. The office assigns a vehicle with each trip.</div>
      )}

      <div className="m-section">Account</div>
      <div className="m-list">
        <QuickRow icon={<Bell />} tone="blue" title="Notifications" sub={unread ? `${unread} unread` : 'All caught up'} go="/driver/notifications" />
        <QuickRow icon={<Receipt />} tone="amber" title="My expenses" sub={pendingExp ? `${pendingExp} awaiting office` : 'History & status'} go="/driver/expenses" end={<ChevronRight style={{ width: 16, color: 'var(--faint)' }} />} />
        <QuickRow icon={<IdCard />} tone={lic === 'ok' ? 'green' : 'red'} title="Driving licence" sub={`${driver.licenseNo} · valid till ${fmtDate(driver.licenseExpiry)}`} />
        <QuickRow icon={<ShieldCheck />} tone="slate" title="ID proof" sub={driver.idProof} />
        <QuickRow icon={<Phone />} tone="slate" title="Emergency contact" sub={driver.emergencyContact} />
      </div>

      <div className="m-section">Demo</div>
      <div className="m-list">
        <QuickRow icon={<Repeat />} tone="accent" title="Switch account" sub="Admin or another driver" onClick={() => { setSession(null); navigate('/'); }} />
        <QuickRow icon={<LogOut />} tone="red" title="Sign out" onClick={() => { setSession(null); navigate('/'); }} />
      </div>
      <div className="faint" style={{ fontSize: 11.5, textAlign: 'center', marginTop: 16 }}>{db.settings.companyName} · Sarathi driver app · demo build</div>
    </>
  );
}

export function DriverNotifications() {
  const db = useDB();
  const driver = useDriver();
  const mine = db.notifications.filter((n) => n.to === driver.id);
  return (
    <>
      <MHeader title="Notifications" back right={mine.some((n) => !n.read) ? <button className="btn btn-ghost btn-sm" onClick={() => markAllRead(driver.id)}>Mark read</button> : undefined} />
      <div className="m-list">
        {mine.map((n) => <NotificationRow key={n.id} n={n} />)}
        {mine.length === 0 && <Empty icon={<Bell />} title="No notifications yet" body="Trip assignments and approval updates will appear here." />}
      </div>
    </>
  );
}
