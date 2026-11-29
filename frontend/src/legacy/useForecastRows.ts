import { useMemo } from 'react'
import { usePredictionsQuery, useUniverseQuery } from '../query/sharedQueries'
import { statusFromProvenance } from '../utils/dataStatus'
import { normalizePredictionRow } from '../utils/predictionAdapter'
import type { PredictionViewRow } from '../utils/predictionAdapter'
import type { DataStatus } from '../types/provenance'
import type { StockSummary } from '../types/stock'

export type ForecastRow = PredictionViewRow & { name?: string; sector?: string }

/** Published forecasts joined with the stock directory (names and sectors). */
export function useForecastRows() {
  const predictions = usePredictionsQuery()
  const universe = useUniverseQuery()
  const directory = useMemo(() => {
    const map = new Map<string, StockSummary>()
    for (const stock of universe.data?.data ?? []) map.set(stock.symbol, stock)
    return map
  }, [universe.data])
  const rows = useMemo<ForecastRow[]>(
    () =>
      (predictions.data?.data.rows ?? []).map((raw) => {
        const row = normalizePredictionRow(raw)
        const stock = directory.get(row.symbol)
        return { ...row, name: stock?.name, sector: stock?.sector }
      }),
    [directory, predictions.data],
  )
  const status: DataStatus = rows.length ? statusFromProvenance(predictions.data?.meta?.provenance) : 'unavailable'
  return { predictions, universe, rows, status, reason: predictions.data?.data.reason, asOf: predictions.data?.data.asOfDate }
}
