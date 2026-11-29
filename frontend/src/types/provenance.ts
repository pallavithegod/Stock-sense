/** Provenance block the backend attaches to every `/api/v1` response (`meta.provenance`). */
export type Provenance = {
  provider?: string
  fetched_at?: string
  stale?: boolean
  synthetic?: boolean
  demo?: boolean
  quality_status?: string
}

export type ApiMeta = {
  version?: string
  timestamp?: string
  provenance?: Provenance
  [key: string]: unknown
}

export type WithMeta<T> = {
  data: T
  meta: ApiMeta | null
}

/** How trustworthy and how fresh a displayed value is. Shown next to the data it describes. */
export type DataStatus = 'live' | 'cached' | 'estimated' | 'demo' | 'unavailable'
