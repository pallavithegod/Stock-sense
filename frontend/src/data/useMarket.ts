import { useCallback } from 'react'
import {
  getCommodities,
  getCorrelations,
  getCrypto,
  getEngines,
  getFundamentals,
  getFx,
  getMacroPressure,
  getRates,
  getScenarios,
  getScenarioStress,
  getScorecardHistory,
  getSummaryHistory,
  getUserAlerts,
} from '../api/market'
import { useQuery } from '../query/useQuery'

const FEED_STALE_MS = 120_000

/** Cross-asset feeds for the Dashboard cards. Each one reports its own status; nothing is substituted. */
export function useFxQuery() {
  const queryFn = useCallback((signal: AbortSignal) => getFx({ signal }), [])
  return useQuery({ key: ['market', 'fx'], queryFn, retry: 1, staleMs: FEED_STALE_MS })
}

export function useCommoditiesQuery() {
  const queryFn = useCallback((signal: AbortSignal) => getCommodities({ signal }), [])
  return useQuery({ key: ['market', 'commodities'], queryFn, retry: 1, staleMs: FEED_STALE_MS })
}

export function useCryptoQuery() {
  const queryFn = useCallback((signal: AbortSignal) => getCrypto({ signal }), [])
  return useQuery({ key: ['market', 'crypto'], queryFn, retry: 1, staleMs: FEED_STALE_MS })
}

export function useRatesQuery() {
  const queryFn = useCallback((signal: AbortSignal) => getRates({ signal }), [])
  return useQuery({ key: ['market', 'rates'], queryFn, retry: 1, staleMs: 600_000 })
}

export function useMacroPressureQuery() {
  const queryFn = useCallback((signal: AbortSignal) => getMacroPressure({ signal }), [])
  return useQuery({ key: ['macro', 'pressure'], queryFn, retry: 1, staleMs: FEED_STALE_MS })
}

export function useScorecardHistoryQuery(bucket: 'week' | 'month') {
  const queryFn = useCallback((signal: AbortSignal) => getScorecardHistory(bucket, { signal }), [bucket])
  return useQuery({ key: ['forecasts', 'scorecard-history', bucket], queryFn, retry: 1, staleMs: 300_000 })
}

export function useSummaryHistoryQuery() {
  const queryFn = useCallback((signal: AbortSignal) => getSummaryHistory({ signal }), [])
  return useQuery({ key: ['forecasts', 'summary-history'], queryFn, retry: 1, staleMs: 300_000 })
}

export function useScenariosQuery() {
  const queryFn = useCallback((signal: AbortSignal) => getScenarios({ signal }), [])
  return useQuery({ key: ['scenarios'], queryFn, retry: 1, staleMs: 600_000 })
}

export function useScenarioStressQuery(id: string) {
  const queryFn = useCallback((signal: AbortSignal) => getScenarioStress(id, { signal }), [id])
  return useQuery({ enabled: Boolean(id), key: ['scenarios', 'stress', id], queryFn, retry: 1, staleMs: 120_000 })
}

export function useFundamentalsQuery(symbol: string) {
  const queryFn = useCallback((signal: AbortSignal) => getFundamentals(symbol, { signal }), [symbol])
  return useQuery({ enabled: Boolean(symbol), key: ['stocks', 'fundamentals', symbol], queryFn, retry: 1, staleMs: 600_000 })
}

export function useCorrelationsQuery(symbol: string) {
  const queryFn = useCallback((signal: AbortSignal) => getCorrelations(symbol, { signal }), [symbol])
  return useQuery({ enabled: Boolean(symbol), key: ['market', 'correlations', symbol], queryFn, retry: 1, staleMs: 600_000 })
}

export function useUserAlertsQuery(userId: string | undefined) {
  const queryFn = useCallback((signal: AbortSignal) => getUserAlerts({ signal }), [])
  // The key carries the user id so one account never sees another's cached alerts.
  return useQuery({ key: ['alerts', 'user', userId ?? 'anonymous'], queryFn, retry: 1, staleMs: 30_000 })
}

export function useEnginesQuery(symbol: string) {
  const queryFn = useCallback((signal: AbortSignal) => getEngines(symbol, { signal }), [symbol])
  return useQuery({ enabled: Boolean(symbol), key: ['analytics', 'engines', symbol], queryFn, retry: 1, staleMs: 120_000 })
}
