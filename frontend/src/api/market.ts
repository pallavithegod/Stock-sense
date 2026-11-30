import { apiClient } from './client'
import type { RequestOptions } from '../types/api'
import type {
  AlertRow,
  AlertsListPayload,
  CommoditiesPayload,
  CorrelationsPayload,
  CryptoPayload,
  EnginesPayload,
  Fundamentals,
  FxPayload,
  MacroPressurePayload,
  RatesPayload,
  ScenariosPayload,
  ScorecardHistoryPayload,
  StressPayload,
  SummaryHistoryPayload,
} from '../types/market'
import type { WithMeta } from '../types/provenance'

// An unavailable provider answers 503 with a status payload that explains why; read it instead of throwing.
const FEED = { timeoutMs: 25000, acceptStatuses: [503] }
const get = <T>(path: string, options?: RequestOptions): Promise<WithMeta<T>> => apiClient.getWithMeta<T>(path, { ...FEED, ...options })

export const getFx = (options?: RequestOptions) => get<FxPayload>('/market/fx', options)
export const getCommodities = (options?: RequestOptions) => get<CommoditiesPayload>('/market/commodities', options)
export const getCrypto = (options?: RequestOptions) => get<CryptoPayload>('/market/crypto', options)
export const getRates = (options?: RequestOptions) => get<RatesPayload>('/market/rates', options)
export const getMacroPressure = (options?: RequestOptions) => get<MacroPressurePayload>('/macro/pressure', options)
export const getScorecardHistory = (bucket: 'week' | 'month', options?: RequestOptions) =>
  get<ScorecardHistoryPayload>(`/forecasts/volatility/scorecard/history?bucket=${bucket}`, options)
export const getSummaryHistory = (options?: RequestOptions) => get<SummaryHistoryPayload>('/forecasts/volatility/summary/history', options)
export const getScenarios = (options?: RequestOptions) => get<ScenariosPayload>('/scenarios', options)
export const getScenarioStress = (id: string, options?: RequestOptions) => get<StressPayload>(`/scenarios/${encodeURIComponent(id)}/stress`, options)
export const getFundamentals = (symbol: string, options?: RequestOptions) =>
  get<Fundamentals>(`/stocks/${encodeURIComponent(symbol)}/fundamentals`, options)
export const getCorrelations = (symbol: string, options?: RequestOptions) =>
  get<CorrelationsPayload>(`/market/correlations?symbol=${encodeURIComponent(symbol)}`, options)
export const getEngines = (symbol: string, options?: RequestOptions) =>
  get<EnginesPayload>(`/analytics/engines/${encodeURIComponent(symbol)}`, options)

export const getUserAlerts = (options?: RequestOptions) => get<AlertsListPayload>('/alerts', options)
export type NewAlert = { symbol: string; condition: AlertRow['condition_code']; target: number }
export const createAlert = (body: NewAlert) => apiClient.post<{ alert: AlertRow }>('/alerts', body)
export const setAlertActive = (id: string, active: boolean) => apiClient.put<{ alert: AlertRow }>(`/alerts/${encodeURIComponent(id)}`, { active })
export const deleteAlert = (id: string) => apiClient.delete<{ deleted: string }>(`/alerts/${encodeURIComponent(id)}`)
