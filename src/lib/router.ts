import { useSyncExternalStore } from 'react';

/** Tiny hash router: #/admin/trips?trip=t4 */
export interface Route {
  path: string;
  query: URLSearchParams;
  segments: string[];
}

function parse(): Route {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path, query: new URLSearchParams(qs), segments: path.split('/').filter(Boolean) };
}

let current = parse();
const listeners = new Set<() => void>();
window.addEventListener('hashchange', () => {
  current = parse();
  listeners.forEach((l) => l());
});

export function useRoute(): Route {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
  );
}

export function navigate(to: string, opts: { replace?: boolean } = {}): void {
  const target = '#' + to;
  if (opts.replace) {
    history.replaceState(null, '', target);
    current = parse();
    listeners.forEach((l) => l());
  } else if (window.location.hash !== target) {
    window.location.hash = to;
  }
}

/** Update a single query param on the current path (null removes it). */
export function setQuery(patch: Record<string, string | null>, replace = true): void {
  const q = new URLSearchParams(current.query);
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === '') q.delete(k);
    else q.set(k, v);
  }
  const s = q.toString();
  navigate(current.path + (s ? '?' + s : ''), { replace });
}
