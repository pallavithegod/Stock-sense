import { cx } from '../utils/format'
import { STATUS_EXPLANATION, STATUS_LABEL } from '../utils/dataStatus'
import type { DataStatus as DataStatusValue } from '../types/provenance'

// A shape accompanies the colour so the status is never conveyed by colour alone.
const GLYPH: Record<DataStatusValue, string> = {
  live: '●',
  cached: '◐',
  estimated: '≈',
  demo: '◇',
  unavailable: '○',
}

type DataStatusProps = {
  status: DataStatusValue
  /** Short, specific explanation (for example the calculation behind an estimate). Replaces the default. */
  detail?: string
  className?: string
}

/** Small label that says how trustworthy a value is: Live, Cached, Estimated, Demo or Unavailable. */
export function DataStatus({ status, detail, className }: DataStatusProps) {
  const explanation = detail ?? STATUS_EXPLANATION[status]
  return (
    <span
      className={cx('data-status', `data-status-${status}`, className)}
      data-status={status}
      title={explanation}
    >
      <span aria-hidden="true">{GLYPH[status]}</span>
      <span>{STATUS_LABEL[status]}</span>
      <span className="sr-only">{`. ${explanation}`}</span>
    </span>
  )
}
