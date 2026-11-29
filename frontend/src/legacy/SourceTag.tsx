import { DataStatus } from '../components/DataStatus'
import type { DataStatus as DataStatusValue } from '../types/provenance'

type SourceTagProps = {
  status: DataStatusValue
  /** What the value is, or why it is not real. Shown as a tooltip and to screen readers. */
  detail?: string
}

/**
 * Small tag placed next to legacy UI elements.
 *
 * - Live / Cached: the value came from the backend, as reported by its provenance.
 * - Estimated: calculated in the app or by the forecast model from real inputs.
 * - Demo: kept from the old design for its look; the content is illustrative, not a result.
 * - Unavailable: the old design shows this, but no backend supports it yet.
 */
export function SourceTag({ status, detail }: SourceTagProps) {
  return <DataStatus className="nx-tag" detail={detail} status={status} />
}

export const DEMO_DETAIL = 'Design placeholder from the old UI. The values are illustrative, not a real result.'
export const NO_BACKEND_DETAIL = 'Shown by the old UI, but no backend endpoint supports this yet.'
