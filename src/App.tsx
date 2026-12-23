import { useEffect } from 'react';
import { navigate, useRoute } from './lib/router';
import { onStorageWarning, useSession } from './data/store';
import { Toaster, toast } from './ui/toast';
import { Login } from './Login';
import { AdminApp } from './admin/AdminApp';
import { DriverApp } from './driver/DriverApp';

export function App() {
  const session = useSession();
  const route = useRoute();
  const area = route.segments[0];

  useEffect(() => {
    onStorageWarning((m) => toast(m, { kind: 'error', ms: 6000 }));
  }, []);

  // route guards: keep each role inside its own portal
  useEffect(() => {
    if (!session) {
      if (area) navigate('/', { replace: true });
      return;
    }
    if (session.role === 'admin' && area !== 'admin') navigate('/admin', { replace: true });
    if (session.role === 'driver' && area !== 'driver') navigate('/driver', { replace: true });
  }, [session, area]);

  let view = <Login />;
  if (session?.role === 'admin' && area === 'admin') view = <AdminApp />;
  else if (session?.role === 'driver' && area === 'driver') view = <DriverApp />;

  return (
    <>
      {view}
      <Toaster />
    </>
  );
}
