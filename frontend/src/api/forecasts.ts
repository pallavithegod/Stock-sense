import { apiClient } from './client'
import type { RequestOptions } from '../types/api'
import type { ForecastListPayload, ForecastSymbolPayload, ScorecardPayload } from '../types/forecast'
import type { WithMeta } from '../types/provenance'

// The backend answers 503 with a normal status payload ("unavailable") when the forecast
// store is not reachable. The payload is the explanation, so it is read instead of thrown.
const FORECAST_OPTIONS = { timeoutMs: 20000, acceptStatuses: [503] }

export function getVolatilityForecasts(options?: RequestOptions): Promise<WithMeta<ForecastListPayload>> {
  return apiClient.getWithMeta<ForecastListPayload>('/forecasts/volatility', { ...FORECAST_OPTIONS, ...options })
}

export function getSymbolForecast(symbol: string, options?: RequestOptions): Promise<WithMeta<ForecastSymbolPayload>> {
  return apiClient.getWithMeta<ForecastSymbolPayload>(`/forecasts/volatility/${encodeURIComponent(symbol)}`, {
    ...FORECAST_OPTIONS,
    ...options,
  })
}

export function getVolatilityScorecard(options?: RequestOptions): Promise<WithMeta<ScorecardPayload>> {
  return apiClient.getWithMeta<ScorecardPayload>('/forecasts/volatility/scorecard', {
    ...FORECAST_OPTIONS,
    ...options,
  })
}
