import { useState } from 'react';

const iconPaths = {
  home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-7h6v7"/></>,
  assessment: <><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></>,
  workout: <><path d="M6 9v6M3.5 10.5v3M18 9v6m2.5-4.5v3M6 12h12"/></>,
  running: <><circle cx="15.5" cy="4.5" r="2"/><path d="m13 8-3 4 4 2 2 6m-6-8-4 2-2 5m9-10 4 2 3 1"/></>,
  yoga: <><circle cx="12" cy="4" r="2"/><path d="M12 7v5m0 0-5 4 3 5m2-9 5 4-3 5M6 10l6 2 6-2"/></>,
  nutrition: <><path d="M12 22s8-4 8-12a5 5 0 0 0-8-4 5 5 0 0 0-8 4c0 8 8 12 8 12Z"/><path d="M12 18V9m0 4-3-3m3 5 3-3"/></>,
  progress: <><path d="M3 20h18"/><path d="m5 16 4-5 3 2 6-8"/><path d="M18 5h2v2"/></>,
  recommendations: <><path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/><path d="m19 14 .8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14Z"/></>,
  vision: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></>,
  leaderboard: <><path d="M8 21h8m-4-4v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v2a4 4 0 0 0 4 4m9-6h3v2a4 4 0 0 1-4 4"/></>,
  achievement: <><circle cx="12" cy="8" r="5"/><path d="m8 12-1 9 5-3 5 3-1-9"/></>,
  products: <><path d="m4 7 8-4 8 4v10l-8 4-8-4V7Z"/><path d="m4 7 8 4 8-4m-8 4v10m-4-12 8-4"/></>,
  cart: <><path d="M3 4h2l2.2 11.2a2 2 0 0 0 2 1.6h8.5a2 2 0 0 0 2-1.6L21 8H6"/><circle cx="10" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></>,
  report: <><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7m-7 4h7"/></>,
  profile: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  logout: <><path d="M10 17l5-5-5-5m5 5H3"/><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/></>,
};

export function Icon({ name, size = 18, className = '' }) {
  return <svg className={className} aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{iconPaths[name] ?? iconPaths.home}</svg>;
}

export function PageHeader({ eyebrow, title, description, action }) {
  return <header className="page-header"><div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{description && <p className="page-description">{description}</p>}</div>{action && <div className="page-action">{action}</div>}</header>;
}

export function Button({ children, variant = 'primary', className = '', ...props }) {
  return <button className={`button button-${variant} ${className}`.trim()} {...props}>{children}</button>;
}

export function Field({ label, error, hint, children, className = '' }) {
  return <label className={`field ${className}`.trim()}><span className="field-label">{label}</span>{children}{hint && <span className="field-hint">{hint}</span>}{error && <span className="field-error">{error}</span>}</label>;
}

export function TextInput({ className = '', ...props }) { return <input className={`control ${className}`.trim()} {...props} />; }
export function SelectInput({ className = '', children, ...props }) { return <select className={`control ${className}`.trim()} {...props}>{children}</select>; }
export function TextArea({ className = '', ...props }) { return <textarea className={`control control-area ${className}`.trim()} {...props} />; }

export function Notice({ children, tone = 'info', onDismiss }) {
  if (!children) return null;
  return <div className={`notice notice-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>{children}{onDismiss && <button className="notice-close" aria-label="Dismiss message" onClick={onDismiss}>×</button>}</div>;
}

export function Loading({ label = 'Loading your data…' }) { return <div className="loading-state" role="status"><span className="spinner" aria-hidden="true" />{label}</div>; }
export function EmptyState({ title, children, action }) { return <section className="empty-state"><span className="empty-mark" aria-hidden="true">A</span><h3>{title}</h3><p>{children}</p>{action}</section>; }
export function Card({ children, className = '', ...props }) { return <section className={`panel ${className}`.trim()} {...props}>{children}</section>; }
export function MetricCard({ label, value, detail, icon }) { return <article className="metric-card"><div className="metric-top"><span className="metric-label">{label}</span><span className="metric-icon" aria-hidden="true">{icon ?? '·'}</span></div><strong>{value ?? '—'}</strong>{detail && <span className="metric-detail">{detail}</span>}</article>; }
export function StatusTag({ children, tone = 'neutral' }) { return <span className={`tag tag-${tone}`}>{children}</span>; }
export function ConfirmButton({ children = 'Delete', prompt = 'Delete this item?', onConfirm, variant = 'danger' }) {
  const [confirming, setConfirming] = useState(false);
  return confirming ? <span className="confirm-inline"><span>{prompt}</span><Button variant="danger" onClick={() => { setConfirming(false); onConfirm(); }}>Confirm</Button><Button variant="ghost" onClick={() => setConfirming(false)}>Cancel</Button></span> : <Button variant={variant} onClick={() => setConfirming(true)}>{children}</Button>;
}
export function formatDate(value, options = { dateStyle: 'medium' }) { return value ? new Intl.DateTimeFormat(undefined, options).format(new Date(value)) : 'Not recorded'; }
export function money(value, currency = 'INR') { return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value ?? 0); }
