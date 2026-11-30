export type StockSearchResult = {
  symbol: string
  display?: string
  name?: string
  sector?: string
  exchange?: string
  /** BSE scrip code, when the stock is listed on BSE. */
  bseCode?: string
  price?: number
  current_price?: number
  change_percent?: number
  change_value?: number
}

export type StockSummary = {
  symbol: string
  name?: string
  current_price?: number
  price?: number
  change_percent?: number
  sector?: string
  signal?: string
  confidence?: number
}

export type StockBar = {
  timestamp: string
  open?: number
  high?: number
  low?: number
  close: number
  volume?: number
}

/** `/stocks/<symbol>/history`. `stale`, `synthetic` and `demo` come from the provider response. */
export type StockHistoryPayload = {
  symbol: string
  prices: StockBar[]
  data_quality?: string
  provider?: string | null
  fetched_at?: string | null
  stale?: boolean
  synthetic?: boolean
  demo?: boolean
}
