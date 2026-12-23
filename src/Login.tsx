import { useState } from 'react';
import { Building2, ChevronRight, Smartphone } from 'lucide-react';
import { setSession, useDB } from './data/store';
import { navigate } from './lib/router';
import { Avatar } from './ui/primitives';
import { BrandMark } from './ui/brand';
import { driverStats } from './data/selectors';

export function Login() {
  const db = useDB();
  const [pickDriver, setPickDriver] = useState(false);
  const activeDrivers = db.drivers.filter((d) => d.active);
  const onRoad = db.trips.filter((t) => t.status === 'started').length;

  function asAdmin() {
    setSession({ role: 'admin', name: 'Office Admin' });
    navigate('/admin');
  }
  function asDriver(id: string) {
    setSession({ role: 'driver', driverId: id });
    navigate('/driver');
  }

  return (
    <div className="login">
      <div className="login-art">
        <svg className="contours" viewBox="0 0 600 800" preserveAspectRatio="xMidYMid slice" aria-hidden>
          {Array.from({ length: 14 }).map((_, i) => (
            <path
              key={i}
              d={`M -40 ${120 + i * 46} C 120 ${60 + i * 40}, 260 ${220 + i * 42}, 420 ${140 + i * 44} S 680 ${180 + i * 40}, 700 ${160 + i * 46}`}
              fill="none"
              stroke={i === 7 ? '#d99a2b' : '#2b4d44'}
              strokeWidth={i === 7 ? 1.6 : 1}
              strokeDasharray={i === 7 ? '6 8' : undefined}
            />
          ))}
        </svg>
        <div className="la-top">
          <BrandMark size={34} />
          <div>
            <div style={{ fontWeight: 650, color: '#fff', fontSize: 15 }}>Sarathi</div>
            <div style={{ fontSize: 12, color: '#9fb2a9' }}>Travel operations platform</div>
          </div>
        </div>
        <div className="la-copy">
          <h2>Every trip, rupee and vehicle — accounted for.</h2>
          <p>
            Bookings, driver collections, expense approvals and settlements in one ledger, so the office always knows what each driver
            owes and where every vehicle is.
          </p>
          <div className="la-stats">
            <div>
              <b>{db.vehicles.length}</b>
              <span>Vehicles</span>
            </div>
            <div>
              <b>{activeDrivers.length}</b>
              <span>Active drivers</span>
            </div>
            <div>
              <b>{onRoad}</b>
              <span>On the road now</span>
            </div>
          </div>
        </div>
      </div>

      <div className="login-form">
        <div className="login-card">
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent)', letterSpacing: '.04em', textTransform: 'uppercase' }}>{db.settings.companyName}</div>
          <h1 style={{ marginTop: 6 }}>{pickDriver ? 'Choose a driver account' : 'Sign in to continue'}</h1>
          <p className="muted" style={{ marginTop: 6, marginBottom: 22 }}>
            {pickDriver
              ? 'Each driver sees only their own trips, collections, expenses and settlement.'
              : 'This is a demo workspace. Pick a role — you can switch at any time from the top bar.'}
          </p>

          {!pickDriver ? (
            <div className="stack">
              <button className="acct" onClick={asAdmin}>
                <span className="ac-ic" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                  <Building2 />
                </span>
                <span>
                  <div className="ac-title">Office Admin</div>
                  <div className="ac-sub">Owner / office manager · full access</div>
                </span>
                <span className="ac-cred">
                  admin@rajpath
                  <br />
                  demo · 1234
                </span>
              </button>
              <button className="acct" onClick={() => setPickDriver(true)}>
                <span className="ac-ic" style={{ background: 'var(--blue-soft)', color: 'var(--blue)' }}>
                  <Smartphone />
                </span>
                <span>
                  <div className="ac-title">Driver app</div>
                  <div className="ac-sub">Mobile-first · own trips & settlement only</div>
                </span>
                <ChevronRight style={{ marginLeft: 'auto', width: 16, color: 'var(--faint)' }} />
              </button>
              <div className="callout" style={{ marginTop: 8 }}>
                Demo data is stored in this browser. Use <b>Settings → Demo data</b> to reset it before a presentation.
              </div>
            </div>
          ) : (
            <div className="stack-sm">
              {activeDrivers.map((d) => {
                const s = driverStats(db, d);
                const v = db.vehicles.find((x) => x.id === d.vehicleId);
                return (
                  <button key={d.id} className="acct" style={{ padding: '9px 12px' }} onClick={() => asDriver(d.id)}>
                    <Avatar name={d.name} />
                    <span>
                      <div className="ac-title" style={{ fontSize: 13 }}>{d.name}</div>
                      <div className="ac-sub">
                        {v ? v.reg : 'Relief driver'} · {s.active ? 'On a trip now' : `${s.upcoming} upcoming`}
                      </div>
                    </span>
                    <span className="ac-cred">
                      {d.username}
                      <br />
                      PIN 1234
                    </span>
                  </button>
                );
              })}
              <button className="btn btn-ghost" style={{ marginTop: 6 }} onClick={() => setPickDriver(false)}>
                ← Back
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
