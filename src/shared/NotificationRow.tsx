import { CarFront, CreditCard, Info, Receipt, Route as RouteIcon, Wallet } from 'lucide-react';
import type { AppNotification } from '../data/types';
import { markNotificationRead } from '../data/store';
import { navigate } from '../lib/router';
import { cx, relTime } from '../lib/format';

const KIND = {
  trip: { icon: <RouteIcon />, bg: 'var(--blue-soft)', fg: 'var(--blue)' },
  expense: { icon: <Receipt />, bg: 'var(--amber-soft)', fg: 'var(--amber)' },
  deposit: { icon: <Wallet />, bg: 'var(--green-soft)', fg: 'var(--green)' },
  payment: { icon: <CreditCard />, bg: 'var(--accent-soft)', fg: 'var(--accent)' },
  fleet: { icon: <CarFront />, bg: 'var(--red-soft)', fg: 'var(--red)' },
  system: { icon: <Info />, bg: 'var(--surface-3)', fg: 'var(--muted)' },
};

export function NotificationRow({ n, onOpen }: { n: AppNotification; onOpen?: () => void }) {
  const k = KIND[n.kind];
  return (
    <button
      className={cx('notif', !n.read && 'unread')}
      onClick={() => {
        markNotificationRead(n.id);
        onOpen?.();
        if (n.link) navigate(n.link);
      }}
    >
      <span className="n-ic" style={{ background: k.bg, color: k.fg }}>{k.icon}</span>
      <span className="grow">
        <div className="n-title">{n.title}</div>
        <div className="n-body">{n.body}</div>
        <div className="n-time" style={{ marginTop: 3 }}>{relTime(n.at)}</div>
      </span>
      {!n.read && <span className="n-dot" aria-label="Unread" />}
    </button>
  );
}
