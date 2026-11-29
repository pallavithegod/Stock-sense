import type { DataStatus, Provenance } from '../types/provenance'

export const STATUS_LABEL: Record<DataStatus, string> = {
  live: 'Live',
  cached: 'Cached',
  estimated: 'Estimated',
  demo: 'Demo',
  unavailable: 'Unavailable',
}

export const STATUS_EXPLANATION: Record<DataStatus, string> = {
  live: 'Fetched from the market data provider and not marked stale.',
  cached: 'Last known value. The provider could not be reached or the value is out of date.',
  estimated: 'Calculated from real inputs by a model or formula. It is an estimate, not a market quote.',
  demo: 'Illustrative sample data. Not a real result.',
  unavailable: 'No valid result, or the backend does not support this yet.',
}

/** Quality strings that mean "a model produced this from stored real data". */
const ESTIMATE_QUALITIES = new Set(['stored_forecast'])
const CACHE_QUALITIES = new Set(['cached_stale', 'stale', 'local_cache'])

/**
 * Maps backend provenance to a display status. Conservative on purpose: only an explicit
 * `quality_status: "live"` is shown as live. The `stale` flag is not used for market data
 * because several routes leave it at its default (true); `quality_status` comes from the
 * provider response itself. Stored forecasts do set `stale` deliberately, so it applies there.
 */
export function statusFromProvenance(provenance: Provenance | null | undefined): DataStatus {
  if (!provenance) return 'unavailable'
  const quality = String(provenance.quality_status ?? '').toLowerCase()
  if (provenance.demo || provenance.synthetic || quality === 'demo') return 'demo'
  if (!quality || quality === 'unavailable') return 'unavailable'
  if (quality === 'live') return 'live'
  if (ESTIMATE_QUALITIES.has(quality)) return provenance.stale ? 'cached' : 'estimated'
  if (CACHE_QUALITIES.has(quality)) return 'cached'
  return 'unavailable'
}

/** Same mapping for payloads that carry their own `data_quality` / `stale` flags. */
export function statusFromPayload(payload: unknown): DataStatus {
  if (!payload || typeof payload !== 'object') return 'unavailable'
  const record = payload as Record<string, unknown>
  return statusFromProvenance({
    quality_status: typeof record.data_quality === 'string' ? record.data_quality : undefined,
    stale: record.stale === true,
    synthetic: record.synthetic === true,
    demo: record.demo === true,
  })
}
