/** Contracts for `/api/v1/forecasts/volatility*` (verified against backend/domain/predictions/volatility.py). */

export type ForecastStatus = 'ok' | 'stale' | 'no_data' | 'unavailable'

export type ForecastRange = {
  nominal_coverage: number
  low_pct: number | null
  high_pct: number | null
  low_price: number
  high_price: number
}

export type ForecastOutcome = {
  target_date: string | null
  realized_return_pct: number | null
  realized_volatility_pct: number
  inside_80: boolean | null
  inside_90: boolean | null
}

export type VolatilityForecast = {
  symbol: string
  as_of_date: string
  horizon_days: number
  model_version: string
  last_close: number
  expected_volatility_pct: number
  annualized_volatility_pct: number
  ranges: { '80': ForecastRange; '90': ForecastRange }
  calibration_samples?: number | null
  degraded?: boolean
  outcome?: ForecastOutcome
}

export type ForecastListPayload = {
  status: ForecastStatus
  reason?: string
  as_of_date?: string
  lag_trading_days?: number
  model_version?: string
  horizon_days?: number
  forecasts: VolatilityForecast[]
  disclaimer?: string
}

export type ForecastSymbolPayload = {
  status: ForecastStatus
  reason?: string
  symbol: string
  latest?: VolatilityForecast
  history: VolatilityForecast[]
  disclaimer?: string
}

export type ScorecardPayload = {
  status: 'available' | 'insufficient_data' | 'unavailable'
  reason?: string
  scored_forecasts?: number
  min_for_verdict?: number
  note?: string
  model_version?: string
  first_as_of_date?: string
  last_as_of_date?: string
  coverage?: {
    nominal_80: number
    observed_80: number
    nominal_90: number
    observed_90: number
  }
  by_horizon?: Array<{ horizon_days: number; label: string; scored_forecasts: number; observed_80: number; observed_90: number }>
  qlike?: {
    model: number
    ewma: number
    naive: number
    improvement_vs_ewma_pct: number | null
    improvement_vs_naive_pct: number | null
  }
  disclaimer?: string
}
