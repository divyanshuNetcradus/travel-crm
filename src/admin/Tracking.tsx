import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, ExternalLink, Phone, Satellite, Search } from 'lucide-react';
import { useDB } from '../data/store';
import { activeTripForVehicle, byId, nextTripForVehicle, tripEta, tripProgress, vehiclePosition, vehicleStatus } from '../data/selectors';
import { cx, fmtTime, num, relTime } from '../lib/format';
import { routePath } from '../lib/geo';
import { useNow } from '../lib/hooks';
import { navigate, setQuery, useRoute } from '../lib/router';
import { Avatar, Plate, Seg } from '../ui/primitives';
import { VEH_STATUS, VehPill } from '../ui/status';
import type { VehicleStatus } from '../data/types';

const CAR_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17h14M6 17v2M18 17v2M4 13l2-5a2 2 0 0 1 2-1h8a2 2 0 0 1 2 1l2 5v4H4z"/></svg>';
const REFRESH_MS = 5000;

function fleetBounds(list: { pos: { lat: number; lng: number }; trip?: { pickup: { lat: number; lng: number }; drop: { lat: number; lng: number } } }[]) {
  const pts: [number, number][] = [];
  for (const x of list) {
    pts.push([x.pos.lat, x.pos.lng]);
    if (x.trip) pts.push([x.trip.pickup.lat, x.trip.pickup.lng], [x.trip.drop.lat, x.trip.drop.lng]);
  }
  return L.latLngBounds(pts);
}

export function Tracking() {
  const db = useDB();
  const route = useRoute();
  const now = useNow(REFRESH_MS);
  const [filter, setFilter] = useState<'all' | VehicleStatus>('all');
  const [search, setSearch] = useState('');
  const selected = route.query.get('v');
  const mapEl = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const overlay = useRef<L.LayerGroup | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);
  const [zoom, setZoom] = useState(7);

  const vehicles = useMemo(
    () =>
      db.vehicles
        .map((v) => ({ v, st: vehicleStatus(db, v), pos: vehiclePosition(db, v, now), trip: activeTripForVehicle(db, v.id), driver: byId(db.drivers, v.driverId) }))
        .sort((a, b) => (a.st === 'on_trip' ? 0 : 1) - (b.st === 'on_trip' ? 0 : 1)),
    [db, now],
  );
  const shown = vehicles.filter(({ v, st, driver }) => (filter === 'all' || st === filter) && (!search || `${v.reg} ${v.reg.replace(/ /g, '')} ${driver?.name ?? ''}`.toLowerCase().includes(search.toLowerCase())));

  // init map once
  useEffect(() => {
    if (!mapEl.current || map.current) return;
    const m = L.map(mapEl.current, { zoomControl: false, attributionControl: true, preferCanvas: false }).setView([26.9, 76.2], 7);
    L.control.zoom({ position: 'topright' }).addTo(m);
    // Esri light-grey canvas: free basemap, no API key needed for a demo
    const tiles = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Basemap &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors',
      maxZoom: 16,
    }).addTo(m);
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16, pane: 'overlayPane' }).addTo(m);
    tiles.on('tileerror', () => setTilesFailed(true));
    m.on('zoomend', () => setZoom(m.getZoom()));
    overlay.current = L.layerGroup().addTo(m);
    map.current = m;
    const mk = markers.current;
    return () => {
      m.remove();
      map.current = null;
      mk.clear();
    };
  }, []);

  // fit to fleet on first load
  const fitted = useRef(false);
  useEffect(() => {
    if (!map.current || fitted.current || vehicles.length === 0) return;
    map.current.fitBounds(fleetBounds(vehicles).pad(0.12));
    fitted.current = true;
  }, [vehicles]);

  // markers
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const seen = new Set<string>();
    for (const { v, st, pos } of vehicles) {
      seen.add(v.id);
      const color = VEH_STATUS[st].color;
      const full = st === 'on_trip' || selected === v.id || zoom >= 11;
      const html = full
        ? `<div class="veh-marker${selected === v.id ? ' sel' : ''}">${st === 'on_trip' ? '<span class="vm-pulse"></span>' : ''}<div class="vm-pin"><i style="background:${color}">${CAR_SVG}</i>${v.reg.slice(-7)}</div></div>`
        : `<div class="veh-dot" style="background:${color}" title="${v.reg}"></div>`;
      const icon = L.divIcon({ html, className: '', iconSize: [0, 0] });
      let mk = markers.current.get(v.id);
      if (!mk) {
        mk = L.marker([pos.lat, pos.lng], { icon, zIndexOffset: st === 'on_trip' ? 500 : 0, riseOnHover: true }).addTo(m);
        mk.on('click', () => setQuery({ v: v.id }));
        markers.current.set(v.id, mk);
      } else {
        mk.setLatLng([pos.lat, pos.lng]);
        mk.setIcon(icon);
        mk.setZIndexOffset(selected === v.id ? 1000 : st === 'on_trip' ? 500 : 0);
      }
    }
    for (const [id, mk] of markers.current) {
      if (!seen.has(id)) {
        mk.remove();
        markers.current.delete(id);
      }
    }
  }, [vehicles, selected, zoom]);

  // routes for active trips, selected one emphasised
  useEffect(() => {
    const g = overlay.current;
    if (!g) return;
    g.clearLayers();
    for (const { v, trip } of vehicles) {
      if (!trip) continue;
      const path = routePath(trip.pickup, trip.drop);
      const isSel = selected === v.id;
      const p = tripProgress(trip, now);
      const prog = trip.tripType === 'Round trip' ? (p > 0.5 ? 1 : p * 2) : p;
      const cut = Math.max(1, Math.round(prog * (path.length - 1)));
      L.polyline(path.slice(0, cut + 1), { color: '#1f5bc4', weight: isSel ? 4 : 2.5, opacity: isSel ? 0.9 : 0.45 }).addTo(g);
      L.polyline(path.slice(cut), { color: '#1f5bc4', weight: isSel ? 3 : 2, opacity: isSel ? 0.6 : 0.3, dashArray: '6 7' }).addTo(g);
      if (isSel) {
        L.marker([trip.pickup.lat, trip.pickup.lng], { icon: L.divIcon({ html: '<div class="place-marker"></div>', className: '', iconSize: [0, 0] }) }).bindTooltip(trip.pickup.label, { direction: 'top', offset: [0, -6] }).addTo(g);
        L.marker([trip.drop.lat, trip.drop.lng], { icon: L.divIcon({ html: '<div class="place-marker end"></div>', className: '', iconSize: [0, 0] }) }).bindTooltip(trip.drop.label, { direction: 'top', offset: [0, -6], permanent: true }).addTo(g);
      }
    }
  }, [vehicles, selected, now]);

  // pan to selection
  useEffect(() => {
    if (!selected || !map.current) return;
    const x = vehicles.find((y) => y.v.id === selected);
    if (!x) return;
    if (x.trip) {
      map.current.flyToBounds(L.latLngBounds([[x.trip.pickup.lat, x.trip.pickup.lng], [x.trip.drop.lat, x.trip.drop.lng], [x.pos.lat, x.pos.lng]]).pad(0.3), { duration: 0.6 });
    } else map.current.flyTo([x.pos.lat, x.pos.lng], 12, { duration: 0.6 });
    // only on selection change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const sel = vehicles.find((x) => x.v.id === selected);
  const counts = { on_trip: 0, available: 0, maintenance: 0, inactive: 0 };
  vehicles.forEach((x) => counts[x.st]++);

  return (
    <>
      <div className="page-head">
        <div className="ph-text">
          <h1>Live Vehicle Tracking</h1>
          <p>Location, availability and current trip for every vehicle.</p>
        </div>
        <div className="ph-actions">
          <span className="sim-badge" title="No GPS device or phone tracking is connected in this demo"><Satellite /> Simulated GPS · demo data</span>
          <button className="btn btn-secondary" onClick={() => { setQuery({ v: null }); if (map.current) map.current.fitBounds(fleetBounds(vehicles).pad(0.12)); }}>
            <Crosshair /> Fit fleet
          </button>
        </div>
      </div>

      <div className="map-shell">
        <div className="map-side">
          <div style={{ padding: 10, borderBottom: '1px solid var(--border)' }} className="stack-sm">
            <div className="input-affix">
              <span className="affix"><Search /></span>
              <input className="input" placeholder="Vehicle or driver" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Seg value={filter} onChange={setFilter} options={[{ value: 'all', label: `All ${vehicles.length}` }, { value: 'on_trip', label: `On trip ${counts.on_trip}` }, { value: 'available', label: `Free ${counts.available}` }, { value: 'maintenance', label: `Service ${counts.maintenance}` }]} />
          </div>
          <div className="ms-list">
            {shown.map(({ v, st, pos, trip, driver }) => (
              <button key={v.id} className={cx('veh-row', selected === v.id && 'on')} onClick={() => setQuery({ v: selected === v.id ? null : v.id })}>
                <span className="vr-ic" style={{ background: VEH_STATUS[st].color }} />
                <span className="grow">
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="mono" style={{ fontWeight: 600, fontSize: 12.5 }}>{v.reg}</span>
                    <span className="muted" style={{ fontSize: 11.5 }}>{st === 'on_trip' ? `${pos.speed} km/h` : VEH_STATUS[st].label}</span>
                  </div>
                  <div style={{ fontSize: 12.5, marginTop: 2 }}>{driver?.name ?? 'No driver'} <span className="muted">· {v.model.split(' ').slice(0, 2).join(' ')}</span></div>
                  <div className="muted ellipsis" style={{ fontSize: 12, marginTop: 1 }}>{trip ? `${trip.pickup.city} → ${trip.drop.city} · ETA ${fmtTime(tripEta(trip)!)}` : pos.label}</div>
                </span>
              </button>
            ))}
          </div>
          <div className="panel-foot" style={{ fontSize: 11.5 }}>
            Positions refresh every {REFRESH_MS / 1000}s · production target {db.settings.gpsRefreshSec}s via driver-phone GPS
          </div>
        </div>
        <div className="map-canvas">
          <div ref={mapEl} style={{ position: 'absolute', inset: 0 }} />
          {tilesFailed && (
            <div className="map-overlay"><span className="sim-badge">Map tiles need an internet connection — vehicle positions are still shown.</span></div>
          )}
          {sel && <SelectedCard x={sel} now={now} onClose={() => setQuery({ v: null })} />}
        </div>
      </div>
    </>
  );
}

function SelectedCard({ x, now, onClose }: { x: { v: { id: string; reg: string; make: string; model: string; seats: number; odometer: number }; st: VehicleStatus; pos: { label: string; speed: number; lat: number; lng: number }; trip?: ReturnType<typeof activeTripForVehicle>; driver?: { name: string; phone: string } }; now: number; onClose: () => void }) {
  const db = useDB();
  const { v, st, pos, trip, driver } = x;
  const customer = trip ? byId(db.customers, trip.customerId) : undefined;
  const next = !trip ? nextTripForVehicle(db, v.id) : undefined;
  const p = trip ? tripProgress(trip, now) : 0;
  return (
    <div className="map-card">
      <div className="panel-head" style={{ padding: '11px 14px', minHeight: 0 }}>
        <Plate reg={v.reg} />
        <VehPill status={st} />
        <span className="spacer" />
        <button className="btn btn-ghost btn-xs" onClick={onClose}>Close</button>
      </div>
      <div style={{ padding: '12px 14px' }} className="stack-sm">
        <div className="row">
          {driver ? <Avatar name={driver.name} size="sm" /> : null}
          <span className="grow" style={{ fontWeight: 550 }}>{driver?.name ?? 'No driver assigned'}</span>
          {driver && <a className="btn btn-secondary btn-xs" href={`tel:${driver.phone.replace(/\s/g, '')}`}><Phone /> Call</a>}
        </div>
        {trip && customer ? (
          <>
            <dl className="kv" style={{ gridTemplateColumns: '84px 1fr', fontSize: 12.5, gap: '5px 10px', marginTop: 4 }}>
              <dt>Customer</dt><dd>{customer.name}</dd>
              <dt>From</dt><dd>{trip.pickup.label}</dd>
              <dt>To</dt><dd>{trip.drop.label}</dd>
              <dt>Started</dt><dd>{fmtTime(trip.startedAt)} · {relTime(trip.startedAt!)}</dd>
              <dt>Expected</dt><dd>{fmtTime(tripEta(trip)!)}</dd>
              <dt>Speed</dt><dd className="num">{pos.speed} km/h <span className="faint">(simulated)</span></dd>
            </dl>
            <div className="progress-line" style={{ marginTop: 8 }}><span style={{ width: `${p * 100}%` }} /><i style={{ left: `${p * 100}%` }} /></div>
            <div className="row muted" style={{ fontSize: 11.5 }}><span>{num(Math.round(p * trip.distanceKm))} km covered</span><span className="grow" /><span>{num(Math.round((1 - p) * trip.distanceKm))} km to go</span></div>
            <button className="btn btn-secondary btn-sm" style={{ marginTop: 4 }} onClick={() => navigate(`/admin/trips?trip=${trip.id}`)}><ExternalLink /> Open {trip.code}</button>
          </>
        ) : (
          <div className="muted" style={{ fontSize: 12.5 }}>
            Parked at {pos.label}.
            {next ? <> Next trip <button className="link" onClick={() => navigate(`/admin/trips?trip=${next.id}`)}>{next.code}</button> at {fmtTime(next.pickupTime)}, {next.pickup.label}.</> : ' No upcoming trips.'}
          </div>
        )}
      </div>
    </div>
  );
}
