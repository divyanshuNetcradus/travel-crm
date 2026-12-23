import type { Place } from '../data/types';

/** Places used across the demo — a Jaipur-based agency serving the Rajasthan / Golden Triangle circuit. */
export const PLACES: Place[] = [
  { label: 'Jaipur City', city: 'Jaipur', lat: 26.9124, lng: 75.7873 },
  { label: 'Jaipur Airport (JAI)', city: 'Jaipur', lat: 26.8242, lng: 75.8122 },
  { label: 'Jaipur Junction Railway Station', city: 'Jaipur', lat: 26.9196, lng: 75.7878 },
  { label: 'Amer Fort', city: 'Jaipur', lat: 26.9855, lng: 75.8513 },
  { label: 'Hawa Mahal, Badi Chaupar', city: 'Jaipur', lat: 26.9239, lng: 75.8267 },
  { label: 'Malviya Nagar', city: 'Jaipur', lat: 26.8549, lng: 75.8243 },
  { label: 'Vaishali Nagar', city: 'Jaipur', lat: 26.9118, lng: 75.7426 },
  { label: 'C-Scheme', city: 'Jaipur', lat: 26.9036, lng: 75.8019 },
  { label: 'Delhi IGI Airport T3', city: 'New Delhi', lat: 28.5562, lng: 77.1 },
  { label: 'Connaught Place', city: 'New Delhi', lat: 28.6315, lng: 77.2167 },
  { label: 'Gurugram Cyber City', city: 'Gurugram', lat: 28.495, lng: 77.0895 },
  { label: 'Agra – Taj East Gate', city: 'Agra', lat: 27.1717, lng: 78.0476 },
  { label: 'Ajmer Sharif Dargah', city: 'Ajmer', lat: 26.4563, lng: 74.6283 },
  { label: 'Pushkar', city: 'Pushkar', lat: 26.4897, lng: 74.5511 },
  { label: 'Udaipur – City Palace', city: 'Udaipur', lat: 24.5764, lng: 73.6835 },
  { label: 'Jodhpur – Clock Tower', city: 'Jodhpur', lat: 26.2961, lng: 73.0247 },
  { label: 'Sawai Madhopur (Ranthambore)', city: 'Sawai Madhopur', lat: 26.0173, lng: 76.3564 },
  { label: 'Mathura – Krishna Janmabhoomi', city: 'Mathura', lat: 27.5046, lng: 77.6697 },
  { label: 'Khatu Shyam Ji', city: 'Khatu', lat: 27.3636, lng: 75.3986 },
  { label: 'Salasar Balaji', city: 'Salasar', lat: 27.7271, lng: 74.7111 },
  { label: 'Chittorgarh Fort', city: 'Chittorgarh', lat: 24.8869, lng: 74.6457 },
  { label: 'Bikaner – Junagarh Fort', city: 'Bikaner', lat: 28.0229, lng: 73.3119 },
  { label: 'Mount Abu', city: 'Mount Abu', lat: 24.5926, lng: 72.7156 },
];

export function place(label: string): Place {
  const p = PLACES.find((x) => x.label === label);
  if (!p) throw new Error('Unknown place ' + label);
  return { ...p };
}

/** Look up a known place, or fall back to a point near the base city for free-typed addresses. */
export function resolvePlace(label: string, fallbackNear?: Place): Place {
  const hit = PLACES.find((x) => x.label.toLowerCase() === label.trim().toLowerCase());
  if (hit) return { ...hit };
  const base = fallbackNear ?? PLACES[0];
  // deterministic small offset so free-text addresses still plot sensibly
  let h = 0;
  for (const c of label) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const dLat = ((h % 1000) / 1000 - 0.5) * 0.08;
  const dLng = (((h >> 10) % 1000) / 1000 - 0.5) * 0.08;
  return { label: label.trim(), city: base.city, lat: base.lat + dLat, lng: base.lng + dLng };
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Approximate road distance (straight line × road factor), minimum 8 km for local trips. */
export function roadKm(a: Place, b: Place, roundTrip = false): number {
  const km = Math.max(8, Math.round(haversineKm(a, b) * 1.28));
  return roundTrip ? km * 2 : km;
}

/** Average 48 km/h on Indian highways incl. stops; slower in city. */
export function travelMinutes(km: number): number {
  const speed = km < 30 ? 24 : 48;
  return Math.round((km / speed) * 60);
}

/** Point along a gently curved path between a and b (looks more like a road than a straight line). */
export function pointAlong(a: Place, b: Place, t: number): { lat: number; lng: number } {
  const mx = (a.lat + b.lat) / 2;
  const my = (a.lng + b.lng) / 2;
  const dx = b.lat - a.lat;
  const dy = b.lng - a.lng;
  const bend = 0.12;
  const cx = mx - dy * bend;
  const cy = my + dx * bend;
  const u = 1 - t;
  return {
    lat: u * u * a.lat + 2 * u * t * cx + t * t * b.lat,
    lng: u * u * a.lng + 2 * u * t * cy + t * t * b.lng,
  };
}

export function routePath(a: Place, b: Place, steps = 40): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const p = pointAlong(a, b, i / steps);
    out.push([p.lat, p.lng]);
  }
  return out;
}
