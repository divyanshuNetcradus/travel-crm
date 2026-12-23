import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, FileText, Inbox, Upload, X } from 'lucide-react';
import { cx, initials, money } from '../lib/format';
import type { Attachment } from '../data/types';
import { fileToAttachment } from '../data/store';
import { toast } from './toast';

/* ------------------------------ avatar ------------------------------ */

const AV_COLORS = ['#2f5d50', '#5b4b8a', '#8a4b3b', '#3b5f8a', '#6d6a2c', '#7a3b5e', '#2c6d6a', '#875b1f', '#4a5160', '#365f2f'];

export function Avatar({ name, size, square }: { name: string; size?: 'sm' | 'lg' | 'xl'; square?: boolean }) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (
    <span className={cx('avatar', size, square && 'sq')} style={{ background: AV_COLORS[h % AV_COLORS.length] }} aria-hidden>
      {initials(name)}
    </span>
  );
}

export function Plate({ reg }: { reg: string }) {
  return <span className="plate">{reg}</span>;
}

export function Money({ value, className, sign }: { value: number; className?: string; sign?: boolean }) {
  return <span className={cx('money', className)}>{money(value, { sign })}</span>;
}

export function Route({ from, to, compact }: { from: string; to: string; compact?: boolean }) {
  return (
    <span className="route" title={`${from} → ${to}`}>
      <span className="ellipsis" style={{ maxWidth: compact ? 120 : 190 }}>{from}</span>
      <span className="arrow"><ArrowRight /></span>
      <span className="ellipsis" style={{ maxWidth: compact ? 120 : 190 }}>{to}</span>
    </span>
  );
}

export function Empty({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="e-ic">{icon ?? <Inbox />}</div>
      <h4>{title}</h4>
      {body && <p>{body}</p>}
      {action && <div style={{ marginTop: 12 }}>{action}</div>}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={cx('switch', on && 'on')} onClick={() => onChange(!on)} />;
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => (
        <button key={o.value} type="button" role="tab" aria-selected={value === o.value} className={value === o.value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ value, tabs, onChange }: { value: T; tabs: { value: T; label: string; count?: number; alert?: boolean }[]; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.value} role="tab" aria-selected={value === t.value} className={value === t.value ? 'on' : ''} onClick={() => onChange(t.value)}>
          {t.label}
          {t.count !== undefined && <span className={cx('count', t.alert && t.count > 0 && 'alert')}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, error, children, className }: { label?: ReactNode; hint?: ReactNode; error?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx('field', className)}>
      {label && <label>{label}</label>}
      {children}
      {error ? <span className="err">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

export function RupeeInput({ value, onChange, placeholder, invalid, autoFocus, id }: { value: string; onChange: (v: string) => void; placeholder?: string; invalid?: boolean; autoFocus?: boolean; id?: string }) {
  return (
    <div className="input-affix rupee">
      <span className="affix" style={{ fontSize: 13.5 }}>₹</span>
      <input
        id={id}
        className={cx('input', 'num', invalid && 'invalid')}
        inputMode="numeric"
        value={value}
        autoFocus={autoFocus}
        placeholder={placeholder ?? '0'}
        onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ''))}
      />
    </div>
  );
}

/* ------------------------------ overlays ------------------------------ */

function useEscape(onClose: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
}

export function Drawer({
  open,
  onClose,
  eyebrow,
  title,
  actions,
  footer,
  children,
  size,
}: {
  open: boolean;
  onClose: () => void;
  eyebrow?: ReactNode;
  title: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  size?: 'wide' | 'narrow';
}) {
  if (!open) return null;
  return createPortal(<DrawerInner {...{ onClose, eyebrow, title, actions, footer, size }}>{children}</DrawerInner>, document.body);
}

function DrawerInner({ onClose, eyebrow, title, actions, footer, children, size }: { onClose: () => void; eyebrow?: ReactNode; title: ReactNode; actions?: ReactNode; footer?: ReactNode; children: ReactNode; size?: 'wide' | 'narrow' }) {
  useEscape(onClose);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className={cx('drawer', size)} role="dialog" aria-modal="true">
        <header className="drawer-head">
          <div className="titles">
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            <h2>{title}</h2>
          </div>
          {actions}
          <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Close">
            <X />
          </button>
        </header>
        <div className="drawer-body">{children}</div>
        {footer && <footer className="drawer-foot">{footer}</footer>}
      </aside>
    </>
  );
}

export function Modal({ open, onClose, title, description, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return createPortal(<ModalInner {...{ onClose, title, description, footer, wide }}>{children}</ModalInner>, document.body);
}

function ModalInner({ onClose, title, description, children, footer, wide }: { onClose: () => void; title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEscape(onClose);
  return (
    <>
      <div className="scrim" style={{ zIndex: 69 }} onClick={onClose} />
      <div className="modal-wrap" onClick={onClose}>
        <div className={cx('modal', wide && 'wide')} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
          <div className="modal-head">
            <h3>{title}</h3>
            {description && <p>{description}</p>}
          </div>
          {children && <div className="modal-body">{children}</div>}
          {footer && <div className="modal-foot">{footer}</div>}
        </div>
      </div>
    </>
  );
}

/** Text prompt modal (reasons, notes) */
export function PromptModal({
  open,
  onClose,
  title,
  description,
  label,
  placeholder,
  confirmLabel,
  danger,
  suggestions,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  label: string;
  placeholder?: string;
  confirmLabel: string;
  danger?: boolean;
  suggestions?: string[];
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState('');
  useEffect(() => {
    if (open) setText('');
  }, [open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button
            className={cx('btn', danger ? 'btn-danger-solid' : 'btn-primary')}
            disabled={text.trim().length < 3}
            onClick={() => {
              onSubmit(text.trim());
              onClose();
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      <Field label={label}>
        <textarea className="textarea" autoFocus value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} />
      </Field>
      {suggestions && (
        <div className="row wrap" style={{ marginTop: 10 }}>
          {suggestions.map((s) => (
            <button key={s} type="button" className="btn btn-secondary btn-xs" onClick={() => setText(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}

/** Small anchored menu */
export function Menu({ trigger, children, align = 'right', width }: { trigger: (open: () => void, isOpen: boolean) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right'; width?: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => {
      document.removeEventListener('mousedown', h);
      document.removeEventListener('keydown', k);
    };
  }, [open]);
  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-flex' }}>
      {trigger(() => setOpen((o) => !o), open)}
      {open && (
        <div className="menu" style={{ top: 'calc(100% + 6px)', [align]: 0, width }}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ uploads ------------------------------ */

export function FileDrop({ value, onChange, label = 'Upload bill or receipt', capture, accept = 'image/*,application/pdf' }: { value?: Attachment; onChange: (a?: Attachment) => void; label?: string; capture?: boolean; accept?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  async function take(f?: File | null) {
    if (!f) return;
    if (f.size > 12_000_000) {
      toast('File is larger than 12 MB', { kind: 'error' });
      return;
    }
    setBusy(true);
    try {
      onChange(await fileToAttachment(f));
    } catch {
      toast('Could not read that file', { kind: 'error' });
    } finally {
      setBusy(false);
    }
  }
  if (value) {
    return (
      <div className="file-chip">
        {value.dataUrl && value.type.startsWith('image/') ? <img src={value.dataUrl} alt="" /> : <span className="fc-ic">{value.type.includes('pdf') ? 'PDF' : 'FILE'}</span>}
        <div className="grow">
          <div className="name">{value.name}</div>
          <div className="muted" style={{ fontSize: 12 }}>{value.dataUrl ? 'Ready to submit' : 'Attached (preview not stored in demo)'}</div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(undefined)}>Remove</button>
      </div>
    );
  }
  return (
    <label
      className={cx('drop', over && 'over')}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files[0]);
      }}
    >
      <span className="drop-ic"><Upload /></span>
      <span>
        <strong>{busy ? 'Processing…' : label}</strong>
        <span>{capture ? 'Take a photo or choose a file · JPG, PNG or PDF' : 'Drag & drop or click to browse · JPG, PNG or PDF'}</span>
      </span>
      <input ref={input} type="file" accept={accept} capture={capture ? 'environment' : undefined} hidden onChange={(e) => take(e.target.files?.[0])} />
    </label>
  );
}

export function ProofThumb({ a }: { a?: Attachment }) {
  if (!a) return <span className="proof-thumb" title="No proof"><FileText style={{ opacity: 0.35 }} /></span>;
  if (a.dataUrl && a.type.startsWith('image/')) return <span className="proof-thumb"><img src={a.dataUrl} alt="" /></span>;
  return <span className="proof-thumb" title={a.name}><FileText /></span>;
}
