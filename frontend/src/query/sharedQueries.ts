import { useCallback } from 'react'
import { getDashboardSnapshotWithMeta } from '../api/dashboard'
import { getVolatilityForecasts, getVolatilityScorecard } from '../api/forecasts'
import { getAlertsWithMeta, getMarketNewsWithMeta } from '../api/news'
import { getPredictionIntelligenceWithMeta, getPredictions } from '../api/predictions'
import type { PredictionsWithStatus } from '../api/predictions'
import { getUniverse } from '../api/stocks'
import type { WithMeta } from '../types/provenance'
import { useQuery } from './useQuery'

// One key per resource, so the shell, dashboard and analytics share a single cached request.

export function useDashboardQuery() {
  const queryFn = useCallback(async (signal: AbortSignal) => {
    const started = performance.now()
    const result = await getDashboardSnapshotWithMeta({ signal })
    // Measured round trip, shown as the legacy sidebar's "Response Time".
    return { ...result, elapsedMs: Math.round(performance.now() - started) }
  }, [])
  return useQuery({ key: ['dashboard', 'snapshot-meta'], queryFn, retry: 1, staleMs: 30_000 })
}

export function useMarketNewsQuery() {
  const queryFn = useCallback((signal: AbortSignal) => getMarketNewsWithMeta({ signal }), [])
  return useQuery({ key: ['news', 'market-meta'], queryFn, retry: 1, staleMs: 60_000 })
}

export function useAlertsQuery() {
  const queryFn = useCallback((signal: AbortSignal) => getAlertsWithMeta({ signal }), [])
  return useQuery({ key: ['alerts', 'meta'], queryFn, retry: 1, staleMs: 30_000 })
}

export function useForecastsQuery() {
  const queryFn = useCallback((signal: AbortSignal) => getVolatilityForecasts({ signal }), [])
  return useQuery({ key: ['forecasts', 'volatility'], queryFn, retry: 1, staleMs: 60_000 })
}

export function useScorecardQuery() {
  const queryFn = useCallback((signal: AbortSignal) => getVolatilityScorecard({ signal }), [])
  return useQuery({ key: ['forecasts', 'scorecard'], queryFn, retry: 1, staleMs: 60_000 })
}

/** Prediction rows (volatility ranges). Falls back to the plain list endpoint if the intelligence route fails. */
async function loadPredictions(signal: AbortSignal): Promise<WithMeta<PredictionsWithStatus>> {
  try {
    return await getPredictionIntelligenceWithMeta({ signal })
  } catch (error) {
    if (signal.aborted) throw error
    return { data: { rows: await getPredictions({ signal }) }, meta: null }
  }
}

export function usePredictionsQuery() {
  const queryFn = useCallback((signal: AbortSignal) => loadPredictions(signal), [])
  return useQuery({ key: ['predictions', 'rows-meta'], queryFn, retry: 1, staleMs: 30_000 })
}

export function useUniverseQuery() {
  const queryFn = useCallback((signal: AbortSignal) => getUniverse({ signal }), [])
  return useQuery({ key: ['stocks', 'universe'], queryFn, retry: 1, staleMs: 300_000 })
}
