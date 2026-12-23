import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  CarFront,
  ChartColumn,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  CreditCard,
  IdCard,
  LayoutDashboard,
  LogOut,
  MapPinned,
  Receipt,
  Scale,
  Search,
  Settings as SettingsIcon,
  Smartphone,
  UsersRound,
  Building2,
  Route as RouteIcon,
} from 'lucide-react';
import { navigate, useRoute } from '../lib/router';
import { markAllRead, setSession, useDB } from '../data/store';
import { Avatar, Menu } from '../ui/primitives';
import { BrandMark } from '../ui/brand';
import { NotificationRow } from '../shared/NotificationRow';
import { Dashboard } from './Dashboard';
import { Trips } from './Trips';
import { Customers } from './Customers';
import { Payments } from './Payments';
import { Expenses } from './Expenses';
import { Settlements } from './Settlements';
import { Fleet } from './Fleet';
import { Tracking } from './Tracking';
import { Drivers } from './Drivers';
import { Reports } from './Reports';
import { Notifications } from './Notifications';
import { SettingsPage } from './Settings';
import { cx } from '../lib/format';
import { byId } from '../data/selectors';

interface NavDef {
  key: string;
  label: string;
  icon: ReactNode;
  badge?: number;
  badgeKind?: 'blue';
  live?: boolean;
}

const PAGES: Record<string, () => ReactNode> = {
  '': () => <Dashboard />,
  trips: () => <Trips />,
  customers: () => <Customers />,
  payments: () => <Payments />,
  expenses: () => <Expenses />,
  settlements: () => <Settlements />,
  fleet: () => <Fleet />,
  tracking: () => <Tracking />,
  drivers: () => <Drivers />,
  reports: () => <Reports />,
  notifications: () => <Notifications />,
  settings: () => <SettingsPage />,
};

export function AdminApp() {
  const db = useDB();
  const route = useRoute();
  const page = route.segments[1] ?? '';
  const [cmdOpen, setCmdOpen] = useState(false);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const pendingExp = db.expenses.filter((e) => e.status === 'pending').length;
  const pendingDep = db.deposits.filter((d) => d.status === 'submitted').length;
  const unverified = db.payments.filter((p) => p.mode === 'UPI' && !p.verified).length;
  const onTrip = db.trips.filter((t) => t.status === 'started').length;

  const groups: { label: string; items: NavDef[] }[] = [
    {
      label: 'Operations',
      items: [
        { key: '', label: 'Dashboard', icon: <LayoutDashboard /> },
        { key: 'trips', label: 'Trips & Bookings', icon: <RouteIcon />, badge: onTrip, badgeKind: 'blue' },
        { key: 'customers', label: 'Customers', icon: <UsersRound /> },
        { key: 'tracking', label: 'Live Tracking', icon: <MapPinned />, live: true },
      ],
    },
    {
      label: 'Accounts',
      items: [
        { key: 'payments', label: 'Payments', icon: <CreditCard />, badge: unverified },
        { key: 'expenses', label: 'Expenses', icon: <Receipt />, badge: pendingExp },
        { key: 'settlements', label: 'Settlements', icon: <Scale />, badge: pendingDep },
      ],
    },
    {
      label: 'Fleet & Staff',
      items: [
        { key: 'fleet', label: 'Fleet', icon: <CarFront /> },
        { key: 'drivers', label: 'Drivers', icon: <IdCard /> },
      ],
    },
    {
      label: 'Insights',
      items: [
        { key: 'reports', label: 'Reports', icon: <ChartColumn /> },
        { key: 'notifications', label: 'Notifications', icon: <Bell /> },
        { key: 'settings', label: 'Settings', icon: <SettingsIcon /> },
      ],
    },
  ];
  const current = groups.flatMap((g) => g.items).find((i) => i.key === page);
  const render = PAGES[page] ?? PAGES[''];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <BrandMark />
          <div className="b-text" style={{ minWidth: 0 }}>
            <div className="b-name">{db.settings.companyName}</div>
            <div className="b-sub">Sarathi · Operations</div>
          </div>
        </div>
        <nav>
          {groups.map((g) => (
            <div className="nav-group" key={g.label}>
              <div className="nav-group-label">{g.label}</div>
              {g.items.map((i) => (
                <a key={i.key} href={`#/admin${i.key ? '/' + i.key : ''}`} className={cx('nav-item', page === i.key && 'on')} title={i.label}>
                  {i.icon}
                  <span className="nav-label">{i.label}</span>
                  {i.live ? <span className="live-dot" title="Simulated live feed" /> : i.badge ? <span className={cx('badge', i.badgeKind)}>{i.badge}</span> : null}
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="org-card">
            <Avatar name="Office Admin" size="sm" />
            <div className="o-text" style={{ minWidth: 0 }}>
              <div className="o-name">Office Admin</div>
              <div className="o-sub">Owner · Full access</div>
            </div>
          </div>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="crumbs">
            <span>{db.settings.companyName}</span>
            <ChevronRight />
            <strong>{current?.label ?? 'Dashboard'}</strong>
          </div>
          <div className="spacer" />
          <button className="search-trigger" onClick={() => setCmdOpen(true)}>
            <Search />
            Search trips, customers, vehicles…
            <kbd>Ctrl K</kbd>
          </button>
          <NotificationBell />
          <RoleSwitcher />
        </header>
        <main className="page" key={page}>
          {render()}
        </main>
      </div>
      {cmdOpen && <CommandPalette onClose={() => setCmdOpen(false)} />}
    </div>
  );
}

function NotificationBell() {
  const db = useDB();
  const mine = db.notifications.filter((n) => n.to === 'admin');
  const unread = mine.filter((n) => !n.read).length;
  return (
    <Menu
      width={380}
      trigger={(toggle) => (
        <button className="icon-btn" onClick={toggle} aria-label={`Notifications, ${unread} unread`}>
          <Bell />
          {unread > 0 && <span className="unread">{unread}</span>}
        </button>
      )}
    >
      {(close) => (
        <div className="notif-pop" style={{ margin: -5 }}>
          <div className="np-head">
            <strong style={{ fontSize: 13.5 }}>Notifications</strong>
            <span className="grow" />
            <button className="link" style={{ fontSize: 12.5 }} onClick={() => markAllRead('admin')} disabled={!unread}>
              Mark all read
            </button>
          </div>
          <div className="np-list">
            {mine.slice(0, 8).map((n) => (
              <NotificationRow key={n.id} n={n} onOpen={close} />
            ))}
            {mine.length === 0 && <div className="empty"><p>You're all caught up.</p></div>}
          </div>
          <div className="panel-foot" style={{ justifyContent: 'center' }}>
            <button
              className="link"
              onClick={() => {
                close();
                navigate('/admin/notifications');
              }}
            >
              View all notifications
            </button>
          </div>
        </div>
      )}
    </Menu>
  );
}

function RoleSwitcher() {
  const db = useDB();
  const drivers = db.drivers.filter((d) => d.active);
  return (
    <Menu
      width={300}
      trigger={(toggle) => (
        <button className="role-btn" onClick={toggle}>
          <Avatar name="Office Admin" size="sm" />
          Admin
          <span className="role-tag">Office</span>
          <ChevronDown />
        </button>
      )}
    >
      {(close) => (
        <>
          <div className="menu-label">Switch demo account</div>
          <button className="menu-item" onClick={close}>
            <Building2 /> Office Admin <span className="grow" /> <span className="pill pill-green" style={{ height: 18 }}>Current</span>
          </button>
          <div className="menu-sep" />
          <div className="menu-label">Open driver app as</div>
          <div style={{ maxHeight: 260, overflowY: 'auto' }}>
            {drivers.map((d) => (
              <button
                key={d.id}
                className="menu-item"
                onClick={() => {
                  close();
                  setSession({ role: 'driver', driverId: d.id });
                  navigate('/driver');
                }}
              >
                <Smartphone />
                <span className="grow ellipsis">{d.name}</span>
                <span className="faint mono" style={{ fontSize: 11 }}>{byId(db.vehicles, d.vehicleId)?.reg.slice(-4) ?? 'relief'}</span>
              </button>
            ))}
          </div>
          <div className="menu-sep" />
          <button
            className="menu-item"
            onClick={() => {
              close();
              setSession(null);
              navigate('/');
            }}
          >
            <LogOut /> Sign out
          </button>
        </>
      )}
    </Menu>
  );
}

/* ------------------------------ command palette ------------------------------ */

interface CmdItem {
  group: string;
  id: string;
  title: string;
  sub: string;
  icon: ReactNode;
  go: string;
}

function CommandPalette({ onClose }: { onClose: () => void }) {
  const db = useDB();
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const items = useMemo<CmdItem[]>(() => {
    const s = q.trim().toLowerCase();
    const pages: CmdItem[] = [
      ['Dashboard', ''],
      ['Trips & Bookings', 'trips'],
      ['New trip', 'trips?new=1'],
      ['Expenses awaiting approval', 'expenses?status=pending'],
      ['Settlements & driver ledger', 'settlements'],
      ['Live vehicle tracking', 'tracking'],
      ['Reports', 'reports'],
    ].map(([t, k]) => ({ group: 'Go to', id: 'p' + k, title: t, sub: '', icon: <ChevronRight />, go: `/admin/${k}` }));
    if (!s) return pages;
    const has = (...v: (string | undefined)[]) => v.some((x) => x?.toLowerCase().includes(s));
    const out: CmdItem[] = [];
    for (const t of db.trips) {
      const c = byId(db.customers, t.customerId);
      if (has(t.code, c?.name, t.pickup.label, t.drop.label, t.drop.city))
        out.push({ group: 'Trips', id: t.id, title: `${t.code} · ${c?.name}`, sub: `${t.pickup.label} → ${t.drop.label}`, icon: <RouteIcon />, go: `/admin/trips?trip=${t.id}` });
    }
    for (const c of db.customers)
      if (has(c.name, c.phone, c.city)) out.push({ group: 'Customers', id: c.id, title: c.name, sub: `${c.phone} · ${c.city}`, icon: <UsersRound />, go: `/admin/customers?c=${c.id}` });
    for (const d of db.drivers)
      if (has(d.name, d.phone)) out.push({ group: 'Drivers', id: d.id, title: d.name, sub: d.phone, icon: <IdCard />, go: `/admin/drivers?d=${d.id}` });
    for (const v of db.vehicles)
      if (has(v.reg, v.reg.replace(/ /g, ''), v.model, v.make)) out.push({ group: 'Vehicles', id: v.id, title: v.reg, sub: `${v.make} ${v.model}`, icon: <CarFront />, go: `/admin/fleet?vehicle=${v.id}` });
    for (const e of db.expenses)
      if (has(e.code)) out.push({ group: 'Expenses', id: e.id, title: e.code, sub: `${e.category} · ${e.description}`, icon: <ClipboardList />, go: `/admin/expenses?exp=${e.id}` });
    return [...out.slice(0, 30), ...pages.filter((p) => has(p.title))];
  }, [q, db]);

  useEffect(() => setIdx(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector('.cmdk-item.on')?.scrollIntoView({ block: 'nearest' });
  }, [idx]);

  function open(i: CmdItem) {
    onClose();
    navigate(i.go);
  }

  let lastGroup = '';
  return (
    <>
      <div className="scrim" style={{ zIndex: 79 }} onClick={onClose} />
      <div className="cmdk" role="dialog" aria-label="Search">
        <div className="cmdk-input">
          <Search />
          <input
            autoFocus
            placeholder="Search by trip code, customer, phone, vehicle number…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && items[idx]) open(items[idx]);
              else if (e.key === 'Escape') onClose();
            }}
          />
          <kbd className="mono faint" style={{ fontSize: 11 }}>Esc</kbd>
        </div>
        <div className="cmdk-list" ref={listRef}>
          {items.length === 0 && <div className="empty"><p>No matches for “{q}”.</p></div>}
          {items.map((it, i) => {
            const header = it.group !== lastGroup ? <div className="cmdk-group">{it.group}</div> : null;
            lastGroup = it.group;
            return (
              <div key={it.group + it.id}>
                {header}
                <button className={cx('cmdk-item', i === idx && 'on')} onMouseEnter={() => setIdx(i)} onClick={() => open(it)}>
                  <span className="ci-ic">{it.icon}</span>
                  <span className="grow" style={{ minWidth: 0 }}>
                    <div className="ellipsis">{it.title}</div>
                    {it.sub && <div className="ci-sub ellipsis">{it.sub}</div>}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
