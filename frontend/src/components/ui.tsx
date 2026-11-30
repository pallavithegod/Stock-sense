import type { ReactNode } from 'react'
import type { Regime } from '../data/intel'
import { cx } from '../utils/format'

/** Card heading with the reference's small teal icon. */
export function CardTitle({ icon, color = '#4fd1c5', children, tag }: { icon: string; color?: string; children: ReactNode; tag?: ReactNode }) {
  return (
    <h3 className="card-title">
      <i aria-hidden="true" className={`fa-solid ${icon}`} style={{ color, marginRight: 6, fontSize: 11 }} />
      <span>{children}</span>
      {tag ? <span className="card-title-tag">{tag}</span> : null}
    </h3>
  )
}

/** Small marker for values that are sample data, not a live result. */
export function SampleTag({ detail = 'Sample data. No backend source yet.' }: { detail?: string }) {
  return (
    <span className="sample-tag" data-status="demo" title={detail}>
      Sample
    </span>
  )
}

export function LiveTag({ label = 'Live', detail }: { label?: string; detail?: string }) {
  return (
    <span className="live-badge" title={detail}>
      <i aria-hidden="true" className="fa-solid fa-circle" style={{ fontSize: 7 }} />
      {label}
    </span>
  )
}

const REGIME_CLASS: Record<Regime, string> = { Low: 'sbadge-b', Moderate: 'sbadge-h', Elevated: 'sbadge-s' }

export function RegimeBadge({ regime }: { regime: Regime | undefined }) {
  if (!regime) return <span className="muted">--</span>
  return <span className={cx('sbadge', REGIME_CLASS[regime])}>{regime.toUpperCase()}</span>
}

export function Bar({ value, tone = 'teal' }: { value: number; tone?: 'teal' | 'green' | 'red' | 'orange' | 'yellow' | 'purple' }) {
  const width = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  return (
    <div aria-hidden="true" className="nx-bar">
      <div className={cx('nx-bar-fill', `nx-bar-fill--${tone}`)} style={{ width: `${width}%` }} />
    </div>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="page-header">
      <div>
        <h2 className="page-title">{title}</h2>
        {subtitle ? <p className="page-sub">{subtitle}</p> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </div>
  )
}

export function Stat({ label, value, tone, sub }: { label: string; value: ReactNode; tone?: 'pos' | 'neg' | 'warn'; sub?: ReactNode }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <strong className={cx('stat-value', tone && `stat-${tone}`)}>{value}</strong>
      {sub ? <em className="stat-sub">{sub}</em> : null}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty-note">{children}</div>
}

export function Loading({ children = 'Loading...' }: { children?: ReactNode }) {
  return (
    <div className="empty-note" role="status">
      {children}
    </div>
  )
}
