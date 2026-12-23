import { useSyncExternalStore } from 'react';
import { Check, Info, X } from 'lucide-react';

interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info';
  title: string;
  detail?: string;
  action?: { label: string; run: () => void };
}

let toasts: Toast[] = [];
const subs = new Set<() => void>();
let n = 0;

function emit() {
  subs.forEach((s) => s());
}

export function toast(title: string, opts: { kind?: Toast['kind']; detail?: string; action?: Toast['action']; ms?: number } = {}) {
  const t: Toast = { id: ++n, kind: opts.kind ?? 'success', title, detail: opts.detail, action: opts.action };
  toasts = [...toasts.slice(-2), t];
  emit();
  window.setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    emit();
  }, opts.ms ?? 3600);
}

export function Toaster() {
  const list = useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => toasts,
  );
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <span className="t-ic">{t.kind === 'success' ? <Check /> : t.kind === 'error' ? <X /> : <Info />}</span>
          <div className="t-body">
            {t.title}
            {t.detail && <small>{t.detail}</small>}
          </div>
          {t.action && (
            <button
              onClick={() => {
                t.action!.run();
                toasts = toasts.filter((x) => x.id !== t.id);
                emit();
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
