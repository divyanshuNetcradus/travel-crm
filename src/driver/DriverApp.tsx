import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, Bell, CircleUserRound, House, Plus, Receipt, Route as RouteIcon, Scale, UserPlus, Wallet } from 'lucide-react';
import type { Driver } from '../data/types';
import { setSession, useDB, useSession } from '../data/store';
import { byId } from '../data/selectors';
import { cx } from '../lib/format';
import { navigate, useRoute } from '../lib/router';
import { BrandMark } from '../ui/brand';
import { DriverHome } from './Home';
import { DriverTrips, DriverTripDetail } from './Trips';
import { NewCustomerTrip } from './NewTrip';
import { RecordPayment } from './Payment';
import { AddExpense, MyExpenses } from './Expense';
import { DriverSettlement } from './Settlement';
import { DriverProfile, DriverNotifications } from './Profile';

export function useDriver(): Driver {
  const db = useDB();
  const s = useSession();
  const id = s?.role === 'driver' ? s.driverId : '';
  return byId(db.drivers, id) ?? db.drivers[0];
}

export function Sheet({ open, onClose, title, sub, children }: { open: boolean; onClose: () => void; title?: ReactNode; sub?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="sheet-scrim" onClick={onClose} />
      <div className="sheet m-form" role="dialog" aria-modal="true">
        <div className="sheet-grip" />
        {title && <h3>{title}</h3>}
        {sub && <div className="sheet-sub">{sub}</div>}
        <div style={{ marginTop: title ? 16 : 0 }}>{children}</div>
      </div>
    </>
  );
}

export function MHeader({ title, sub, back, right }: { title: ReactNode; sub?: ReactNode; back?: string | boolean; right?: ReactNode }) {
  return (
    <header className="m-header">
      {back && (
        <button className="m-back" aria-label="Back" onClick={() => (typeof back === 'string' ? navigate(back) : history.back())}>
          <ArrowLeft />
        </button>
      )}
      <div className="grow">
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {right}
    </header>
  );
}

function Clock() {
  const [t, setT] = useState(() => new Date());
  useEffect(() => {
    const i = setInterval(() => setT(new Date()), 15000);
    return () => clearInterval(i);
  }, []);
  return <span>{t.getHours()}:{String(t.getMinutes()).padStart(2, '0')}</span>;
}

export function DriverApp() {
  const route = useRoute();
  const session = useSession();
  const driver = useDriver();
  const db = useDB();
  const [actions, setActions] = useState(false);
  const page = route.segments[1] ?? '';
  const viewAs = session?.role === 'driver' && session.viewAs;
  const unread = db.notifications.filter((n) => n.to === driver.id && !n.read).length;

  // close the action sheet on navigation
  useEffect(() => setActions(false), [route.path]);

  const tabs: { key: string; label: string; icon: ReactNode; match: string[] }[] = [
    { key: '', label: 'Home', icon: <House />, match: [''] },
    { key: 'trips', label: 'My trips', icon: <RouteIcon />, match: ['trips', 'trip'] },
    { key: '+', label: '', icon: null, match: [] },
    { key: 'settlement', label: 'Settle', icon: <Scale />, match: ['settlement'] },
    { key: 'profile', label: 'Profile', icon: <CircleUserRound />, match: ['profile', 'notifications', 'expenses'] },
  ];
  const hideTabs = ['new-trip', 'payment', 'expense', 'trip'].includes(page);

  let screen: ReactNode;
  switch (page) {
    case 'trips': screen = <DriverTrips />; break;
    case 'trip': screen = <DriverTripDetail id={route.query.get('id') ?? ''} />; break;
    case 'new-trip': screen = <NewCustomerTrip />; break;
    case 'payment': screen = <RecordPayment tripId={route.query.get('trip')} />; break;
    case 'expense': screen = <AddExpense tripId={route.query.get('trip')} />; break;
    case 'expenses': screen = <MyExpenses />; break;
    case 'settlement': screen = <DriverSettlement />; break;
    case 'profile': screen = <DriverProfile />; break;
    case 'notifications': screen = <DriverNotifications />; break;
    default: screen = <DriverHome unread={unread} />;
  }

  return (
    <div className="d-stage">
      <aside className="d-aside">
        <BrandMark size={34} />
        <h2>Driver app</h2>
        <p>Mobile-first app for drivers on the road. Open this page on a phone for the full-screen experience — on desktop it is shown in a device frame.</p>
        <div className="stack-sm">
          <div className="callout" style={{ fontSize: 12 }}>Signed in as <b>{driver.name}</b>. Drivers only see their own trips, payments, expenses and settlement.</div>
          <button className="btn btn-secondary" onClick={() => { setSession({ role: 'admin', name: 'Office Admin' }); navigate('/admin'); }}>Switch to Admin portal</button>
          <button className="btn btn-ghost" onClick={() => { setSession(null); navigate('/'); }}>Choose another account</button>
        </div>
      </aside>

      <div className="phone">
        <div className="phone-notch" />
        <div className="phone-screen">
          <div className="m-status"><Clock /><span style={{ letterSpacing: 1 }}>5G ▮▮▮</span></div>
          {viewAs && (
            <div className="viewas">
              Admin view of {driver.name.split(' ')[0]}’s app
              <button onClick={() => { setSession({ role: 'admin', name: 'Office Admin' }); navigate(`/admin/drivers?d=${driver.id}`); }}>Back to admin</button>
            </div>
          )}
          <div className={cx('m-body', hideTabs && 'no-tab')} key={route.path + (route.query.get('id') ?? '')}>{screen}</div>

          {!hideTabs && (
            <nav className="m-tabbar">
              {tabs.map((t) =>
                t.key === '+' ? (
                  <button key="fab" className={cx('m-fab', actions && 'open')} aria-label="Quick actions" onClick={() => setActions(!actions)}>
                    <Plus />
                  </button>
                ) : (
                  <button key={t.key} className={cx('m-tab', t.match.includes(page) && 'on')} onClick={() => navigate(`/driver${t.key ? '/' + t.key : ''}`)}>
                    {t.icon}
                    {t.label}
                    {t.key === 'profile' && unread > 0 && <span className="sr-only">{unread} unread</span>}
                  </button>
                ),
              )}
            </nav>
          )}

          <Sheet open={actions} onClose={() => setActions(false)} title="What would you like to do?">
            <div className="m-list">
              <QuickRow icon={<UserPlus />} tone="accent" title="Add customer & trip" sub="Walk-in or phone booking" go="/driver/new-trip" />
              <QuickRow icon={<Wallet />} tone="green" title="Record payment" sub="Cash or UPI from a customer" go="/driver/payment" />
              <QuickRow icon={<Receipt />} tone="amber" title="Add expense" sub="Fuel, toll, food, parking…" go="/driver/expense" />
              <QuickRow icon={<Scale />} tone="blue" title="Deposit to office" sub="Settle collected money" go="/driver/settlement?deposit=1" />
              <QuickRow icon={<Bell />} tone="slate" title="Notifications" sub={unread ? `${unread} unread` : 'All caught up'} go="/driver/notifications" />
            </div>
          </Sheet>
        </div>
      </div>

      <aside className="d-aside d-aside-r">
        <div className="callout blue" style={{ fontSize: 12 }}>
          Try it: start or complete a trip, record a UPI payment with a reference number, add a fuel bill with a photo, then submit a deposit — and watch the Admin portal update.
        </div>
      </aside>
    </div>
  );
}

const TONES: Record<string, [string, string]> = {
  accent: ['var(--accent-soft)', 'var(--accent)'],
  green: ['var(--green-soft)', 'var(--green)'],
  amber: ['var(--amber-soft)', 'var(--amber)'],
  blue: ['var(--blue-soft)', 'var(--blue)'],
  slate: ['var(--slate-soft)', 'var(--slate)'],
  red: ['var(--red-soft)', 'var(--red)'],
};

export function QuickRow({ icon, tone, title, sub, go, end, onClick }: { icon: ReactNode; tone: string; title: ReactNode; sub?: ReactNode; go?: string; end?: ReactNode; onClick?: () => void }) {
  return (
    <button className="m-row" onClick={() => (onClick ? onClick() : go && navigate(go))}>
      <span className="mr-ic" style={{ background: TONES[tone][0], color: TONES[tone][1] }}>{icon}</span>
      <span style={{ minWidth: 0 }}>
        <div className="mr-title">{title}</div>
        {sub && <div className="mr-sub">{sub}</div>}
      </span>
      {end && <span className="mr-end">{end}</span>}
    </button>
  );
}

export function toneOf(tone: string) {
  return TONES[tone];
}
