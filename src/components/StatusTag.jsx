import { statusLabel } from '../lib/status';

export default function StatusTag({ p, className = '' }) {
  const t = statusLabel(p);
  return t ? <span className={`status status--${p.status} ${className}`}>{t}</span> : null;
}
