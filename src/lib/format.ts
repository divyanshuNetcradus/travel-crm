const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** ₹1,24,500 — Indian digit grouping */
export function money(n: number, opts: { sign?: boolean } = {}): string {
  const v = Math.round(n);
  const s = `₹${inr.format(Math.abs(v))}`;
  if (v < 0) return `−${s}`;
  if (opts.sign && v > 0) return `+${s}`;
  return s;
}

/** ₹1.2L / ₹45.3K for compact spaces */
export function moneyShort(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (a >= 1_00_00_000) return `${sign}₹${(a / 1_00_00_000).toFixed(2)}Cr`;
  if (a >= 1_00_000) return `${sign}₹${(a / 1_00_000).toFixed(2)}L`;
  if (a >= 1_000) return `${sign}₹${(a / 1_000).toFixed(1)}K`;
  return `${sign}₹${Math.round(a)}`;
}

export function num(n: number): string {
  return inr.format(Math.round(n));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function toDate(v: string | Date): Date {
  return typeof v === 'string' ? new Date(v.length === 10 ? v + 'T00:00:00' : v) : v;
}

/** 14 Dec 2026 */
export function fmtDate(v?: string | Date, withYear = true): string {
  if (!v) return '—';
  const d = toDate(v);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${withYear ? ' ' + d.getFullYear() : ''}`;
}

/** Mon, 14 Dec */
export function fmtDay(v: string | Date): string {
  const d = toDate(v);
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** 2:30 pm */
export function fmtTime(v?: string | Date): string {
  if (!v) return '—';
  let h: number, m: number;
  if (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v)) {
    [h, m] = v.split(':').map(Number);
  } else {
    const d = toDate(v);
    h = d.getHours();
    m = d.getMinutes();
  }
  const ap = h >= 12 ? 'pm' : 'am';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(m).padStart(2, '0')} ${ap}`;
}

export function fmtDateTime(v?: string): string {
  if (!v) return '—';
  return `${fmtDate(v)}, ${fmtTime(v)}`;
}

export function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayISO(): string {
  return isoDate(new Date());
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function daysBetween(a: string | Date, b: string | Date): number {
  const ms = startOfDay(toDate(b)).getTime() - startOfDay(toDate(a)).getTime();
  return Math.round(ms / 86_400_000);
}

/** "3 min ago", "Yesterday", "12 Dec" */
export function relTime(v: string): string {
  const d = toDate(v);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 0) {
    const days = daysBetween(new Date(), d);
    if (days === 0) return `Today, ${fmtTime(d)}`;
    if (days === 1) return `Tomorrow, ${fmtTime(d)}`;
    return fmtDate(d, false);
  }
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400 && d.getDate() === new Date().getDate()) return `${Math.floor(diff / 3600)} hr ago`;
  const days = daysBetween(d, new Date());
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  return fmtDate(d, false);
}

export function initials(name: string): string {
  const p = name.replace(/[^A-Za-z ]/g, '').split(' ').filter(Boolean);
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}

export function plural(n: number, one: string, many = one + 's'): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function durationLabel(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  if (h === 0) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}
