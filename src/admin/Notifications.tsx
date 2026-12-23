import { useState } from 'react';
import { BellOff, CheckCheck } from 'lucide-react';
import type { AppNotification } from '../data/types';
import { markAllRead, useDB } from '../data/store';
import { Empty, Seg } from '../ui/primitives';
import { NotificationRow } from '../shared/NotificationRow';
import { byId } from '../data/selectors';
import { relTime } from '../lib/format';

export function Notifications() {
  const db = useDB();
  const [kind, setKind] = useState<'all' | AppNotification['kind'] | 'unread'>('all');
  const mine = db.notifications.filter((n) => n.to === 'admin');
  const rows = mine.filter((n) => (kind === 'all' ? true : kind === 'unread' ? !n.read : n.kind === kind));
  const outbox = db.notifications.filter((n) => n.to !== 'admin').slice(0, 12);

  return (
    <>
      <div className="page-head">
        <div className="ph-text">
          <h1>Notifications</h1>
          <p>In-app alerts for the office. Drivers receive their own alerts in the driver app.</p>
        </div>
        <div className="ph-actions">
          <button className="btn btn-secondary" onClick={() => markAllRead('admin')}><CheckCheck /> Mark all read</button>
        </div>
      </div>
      <div className="grid-dash">
        <section className="panel">
          <div className="toolbar">
            <Seg
              value={kind}
              onChange={setKind}
              options={[
                { value: 'all', label: 'All' },
                { value: 'unread', label: `Unread ${mine.filter((n) => !n.read).length}` },
                { value: 'trip', label: 'Trips' },
                { value: 'expense', label: 'Expenses' },
                { value: 'deposit', label: 'Deposits' },
                { value: 'payment', label: 'Payments' },
                { value: 'fleet', label: 'Fleet' },
              ]}
            />
          </div>
          {rows.map((n) => <NotificationRow key={n.id} n={n} />)}
          {rows.length === 0 && <Empty icon={<BellOff />} title="No notifications" />}
        </section>
        <section className="panel">
          <div className="panel-head"><h3>Sent to drivers</h3><span className="sub">recent</span></div>
          {outbox.map((n) => (
            <div key={n.id} className="notif" style={{ cursor: 'default' }}>
              <span className="grow">
                <div className="n-title">{n.title}</div>
                <div className="n-body">To {byId(db.drivers, n.to)?.name} · {relTime(n.at)}</div>
              </span>
              <span className={n.read ? 'pill pill-outline' : 'pill pill-blue'}>{n.read ? 'Seen' : 'Delivered'}</span>
            </div>
          ))}
          <div className="panel-foot">Channels: in-app (live). SMS / WhatsApp alerts are planned for Phase 3.</div>
        </section>
      </div>
    </>
  );
}
