import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { STATUS_LABEL } from '../lib/format.js';

const PATHS = {
  grid: (
    <>
      <rect x="3" y="3" width="7.5" height="7.5" rx="1.8" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.8" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.8" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.8" />
    </>
  ),
  history: (
    <>
      <path d="M3.2 12a8.8 8.8 0 1 0 2.9-6.5" />
      <path d="M3 4.5V9h4.5" />
      <path d="M12 7.8V12l3 1.9" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.3" />
      <path d="M3 20a6 6 0 0 1 12 0" />
      <path d="M16.2 5.4a3.2 3.2 0 0 1 0 5.2" />
      <path d="M18.4 20a6.2 6.2 0 0 0-2.9-5.3" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11.4A8 8 0 0 0 6.4 6L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 12.6A8 8 0 0 0 17.6 18L20 16" />
      <path d="M20 20v-4h-4" />
    </>
  ),
  pulse: <path d="M2.5 12h4l2.6-6.4 4.3 12.8L15.8 12h5.7" />,
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.6" />
      <path d="M15.8 15.8 21 21" />
    </>
  ),
  upload: (
    <>
      <path d="M12 16.5V4.5" />
      <path d="M7.8 8.7 12 4.5l4.2 4.2" />
      <path d="M4 16v2.6A1.9 1.9 0 0 0 5.9 20.5h12.2A1.9 1.9 0 0 0 20 18.6V16" />
    </>
  ),
  folder: (
    <path d="M3 7.6A1.6 1.6 0 0 1 4.6 6h3.9l2 2.6h8.9A1.6 1.6 0 0 1 21 10.2v7.2A1.6 1.6 0 0 1 19.4 19H4.6A1.6 1.6 0 0 1 3 17.4V7.6z" />
  ),
  file: (
    <>
      <path d="M6.2 3h6.6l5 5v13H6.2z" />
      <path d="M12.8 3v5h5" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16" />
      <path d="M9.2 7V4.8h5.6V7" />
      <path d="M6.3 7l.9 12.3A1.7 1.7 0 0 0 8.9 21h6.2a1.7 1.7 0 0 0 1.7-1.7L17.7 7" />
    </>
  ),
  external: (
    <>
      <path d="M14 4h6v6" />
      <path d="M20 4l-8.5 8.5" />
      <path d="M19 14v4.6A1.7 1.7 0 0 1 17.3 20.3H5.7A1.7 1.7 0 0 1 4 18.6V6.9A1.7 1.7 0 0 1 5.7 5.2H10.4" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11.5" height="11.5" rx="2.2" />
      <path d="M5.6 15H4.8A1.8 1.8 0 0 1 3 13.2V4.8A1.8 1.8 0 0 1 4.8 3h8.4A1.8 1.8 0 0 1 15 4.8v.8" />
    </>
  ),
  x: (
    <>
      <path d="M6 6l12 12" />
      <path d="M18 6 6 18" />
    </>
  ),
  check: <path d="M4.5 12.5 9.5 17.5 19.5 6.8" />,
  alert: (
    <>
      <path d="M12 3.6 2.7 20.1h18.6L12 3.6z" />
      <path d="M12 9.8v4.6" />
      <path d="M12 17.4h.01" />
    </>
  ),
  logout: (
    <>
      <path d="M14.6 4H17a1.8 1.8 0 0 1 1.8 1.8v12.4A1.8 1.8 0 0 1 17 20h-2.4" />
      <path d="M9.5 8.2 5.5 12l4 3.8" />
      <path d="M5.5 12h9" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3.2 19 6v5.6c0 4.3-2.9 8.1-7 9.4-4.1-1.3-7-5.1-7-9.4V6l7-2.8z" />
      <path d="M9.2 12.1l2 2 3.6-3.9" />
    </>
  ),
  link: (
    <>
      <path d="M10.6 13.4a4.2 4.2 0 0 0 6 0l2.4-2.4a4.2 4.2 0 1 0-6-6l-1 1" />
      <path d="M13.4 10.6a4.2 4.2 0 0 0-6 0l-2.4 2.4a4.2 4.2 0 1 0 6 6l1-1" />
    </>
  ),
  sparkles: (
    <>
      <path d="M11 3.6l1.6 4.2 4.2 1.6-4.2 1.6L11 15.2 9.4 11 5.2 9.4l4.2-1.6z" />
      <path d="M18.2 15l.8 2.1 2.1.8-2.1.8-.8 2.1-.8-2.1-2.1-.8 2.1-.8z" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 2.8v2.4" />
      <path d="M12 18.8v2.4" />
      <path d="M4 7.6l2.1 1.2" />
      <path d="M17.9 15.2l2.1 1.2" />
      <path d="M4 16.4l2.1-1.2" />
      <path d="M17.9 8.8L20 7.6" />
    </>
  ),
  send: (
    <>
      <path d="M21 3 10.6 13.4" />
      <path d="M21 3l-6.7 18-3.7-7.6L3 9.7z" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.4" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </>
  ),
  chevronDown: <path d="M6 9.5l6 6 6-6" />,
  chevronUp: <path d="M6 14.5l6-6 6 6" />,
};

export function Icon({ name, size = 16 }) {
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name] || null}
    </svg>
  );
}

/* ---------------- Toast ---------------- */

const ToastCtx = createContext(() => {});

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);

  const push = useCallback((message, tone = 'info') => {
    const id = `t${Date.now()}${Math.random().toString(36).slice(2, 6)}`;
    setItems((prev) => [...prev, { id, message: String(message), tone }]);
    setTimeout(() => setItems((prev) => prev.filter((i) => i.id !== id)), 4200);
  }, []);

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toast-wrap">
        {items.map((i) => (
          <div key={i.id} className={`toast ${i.tone}`}>
            <Icon name={i.tone === 'bad' ? 'alert' : i.tone === 'ok' ? 'check' : 'pulse'} size={15} />
            <span>{i.message}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

/* ---------------- 基础组件 ---------------- */

export function Modal({ open, title, subtitle, onClose, children, footer, width = 540, busy }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;
  return (
    <div
      className="mask"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose?.();
      }}
    >
      <div className="modal" style={{ width }} role="dialog" aria-modal="true">
        <header className="modal-head">
          <div>
            <h3>{title}</h3>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} disabled={busy} title="关闭">
            <Icon name="x" />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer ? <footer className="modal-foot">{footer}</footer> : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  text,
  confirmText = '确认',
  danger,
  busy,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal
      open={open}
      title={title}
      width={440}
      busy={busy}
      onClose={onCancel}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>
            取消
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'danger' : 'primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? '处理中…' : confirmText}
          </button>
        </>
      }
    >
      <p className="confirm-text">{text}</p>
    </Modal>
  );
}

export function StatusPill({ status }) {
  const tone = status === 'online' ? 'ok' : status === 'offline' ? 'bad' : 'idle';
  return (
    <span className={`pill ${tone}`}>
      <i className="dot" />
      {STATUS_LABEL[status] || '待巡检'}
    </span>
  );
}

export function Field({ label, hint, required, children }) {
  return (
    <label className="field">
      <span className="field-label">
        {label}
        {required ? <em>*</em> : null}
        {hint ? <span className="field-hint">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

export function Empty({ text = '暂无数据', icon = 'grid' }) {
  return (
    <div className="empty">
      <Icon name={icon} size={22} />
      <span>{text}</span>
    </div>
  );
}

export function Spinner({ text = '加载中…' }) {
  return (
    <div className="spinner">
      <i />
      <span>{text}</span>
    </div>
  );
}
