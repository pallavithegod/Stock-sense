/** Status carried by every market read endpoint. `unavailable` answers HTTP 503 with this same payload. */
export type FeedStatus = 'ok' | 'partial' | 'stale' | 'unavailable' | 'no_data' | 'signin_required'

export type FeedBase = {
  status: FeedStatus
  reason?: string
  note?: string
  missing?: string[]
  timestamp?: string
}

export type FxItem = { pair: string; rate: number; change: number; change_percent: number; bias: 'Firm' | 'Soft' | 'Flat'; as_of?: string }
export type CommodityItem = { name: string; price: number; change: number; change_percent: number; unit?: string; currency?: string }
export type CryptoItem = { symbol: string; price: number; change: number; change_percent: number; currency?: string }
export type RateItem = { name: string; rate: number; trend?: string | null; source?: string; as_of?: string | null; change_bp?: number; detail?: string }

export type FxPayload = FeedBase & { items: FxItem[] }
export type CommoditiesPayload = FeedBase & { items: CommodityItem[] }
export type CryptoPayload = FeedBase & { items: CryptoItem[] }
export type RatesPayload = FeedBase & { items: RateItem[]; policy_rates?: RateItem[]; yields?: RateItem[] }

export type MacroComponent = { name: string; value: number; score: number; level: 'Low' | 'Moderate' | 'High'; why: string }
export type MacroPressurePayload = FeedBase & { score?: number; label?: 'Low' | 'Moderate' | 'High'; components: MacroComponent[]; method?: string }

export type HistoryPoint = { bucket: string; label: string; forecast_vol_pct: number; realised_vol_pct: number; forecasts: number }
export type ScorecardHistoryPayload = FeedBase & { bucket?: 'week' | 'month'; points: HistoryPoint[] }
export type SummaryPoint = { as_of_date: string; median_annualized_vol_pct: number; spread_pct: number; stocks: number }
export type SummaryHistoryPayload = FeedBase & { points: SummaryPoint[] }

export type Scenario = { id: string; name: string; icon: string; color: string; multiplier: number; description?: string; basis?: string }
export type ScenariosPayload = FeedBase & { scenarios: Scenario[]; basis?: string }
export type StressPayload = FeedBase & {
  scenario?: Scenario
  median_base_vol_pct?: number
  median_stressed_vol_pct?: number
  stocks?: number
}

export type Fundamentals = FeedBase & {
  symbol?: string
  pe?: number | null
  forward_pe?: number | null
  pb?: number | null
  eps?: number | null
  roe?: number | null
  debt_to_equity?: number | null
  dividend_per_share?: number | null
  dividend_yield?: number | null
  market_cap?: number | null
  market_cap_label?: string | null
  roce?: number | null
  face_value?: number | null
  unavailable_fields?: string[]
}

export type Correlation = { label: string; kind: string; symbol: string | null; correlation: number; pct: number; samples: number }
export type CorrelationsPayload = FeedBase & { symbol?: string; top?: Correlation[]; correlations: Correlation[]; window?: string }

export type EngineStatus = 'NOMINAL' | 'OK' | 'SAFE' | 'CAUTION' | 'WARNING' | 'UNKNOWN'
export type EngineCard = { name: string; value: string; status: EngineStatus; kind: 'computed' | 'system' | 'not_modelled'; live: boolean; detail: string }
export type EnginesPayload = FeedBase & { symbol?: string; engines: EngineCard[]; live_count?: number; total?: number; bars_analysed?: number }

export type AlertRow = {
  id: string
  symbol: string
  condition: string
  condition_code: 'price_above' | 'price_below' | 'vol_above' | 'vol_below'
  target_value: number
  current_value: number | null
  active: boolean
  triggered: boolean
  triggered_at?: string | null
}
export type AlertsListPayload = FeedBase & { alerts: AlertRow[]; active_alerts?: number; triggered_today?: number; limit?: number }
