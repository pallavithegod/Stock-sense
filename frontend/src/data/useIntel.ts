import { useCallback, useMemo } from 'react'
import { getSymbolForecast } from '../api/forecasts'
import { getSymbolNews } from '../api/news'
import { getStockHistory, getStockWithMeta } from '../api/stocks'
import { useDashboardQuery, useForecastsQuery, useMarketNewsQuery, useScorecardQuery, useUniverseQuery } from '../query/sharedQueries'
import { useQuery } from '../query/useQuery'
import { normalizeDashboard } from '../utils/dashboardAdapter'
import { buildIntelRows, matchIndex } from './intel'
import type { DirectoryEntry } from './intel'
import { deltaFromPercent } from '../utils/format'
import { SAMPLE_INDICES } from './samples'

export type IndexSlot = {
  key: string
  label: string
  value: number
  pct: number
  /** Change in index points. */
  pts: number
  /** True when the number is a sample, not a live quote. */
  sample: boolean
}

/** Public market data used by the shell, Dashboard, Predictions and Research. Needs no sign-in. */
export function useIntel() {
  const forecasts = useForecastsQuery()
  const universe = useUniverseQuery()
  const dashboard = useDashboardQuery()
  const news = useMarketNewsQuery()
  const scorecard = useScorecardQuery()

  const directory = useMemo(() => {
    const map = new Map<string, DirectoryEntry>()
    for (const stock of universe.data?.data ?? []) map.set(stock.symbol, { name: stock.name, sector: stock.sector })
    return map
  }, [universe.data])

  const forecastPayload = forecasts.data?.data
  const rows = useMemo(() => buildIntelRows(forecastPayload?.forecasts, directory), [forecastPayload, directory])

  const normalized = useMemo(() => normalizeDashboard(dashboard.data?.data), [dashboard.data])
  const indices = useMemo<IndexSlot[]>(
    () =>
      SAMPLE_INDICES.map((slot) => {
        const live = matchIndex(normalized.indices, [slot.label, ...slot.aliases])
        const hasLive = live?.price !== undefined
        const value = hasLive ? (live?.price as number) : slot.value
        const pct = hasLive && live?.changePercent !== undefined ? live.changePercent : hasLive ? 0 : slot.pct
        return {
          key: slot.key,
          label: slot.label,
          value,
          pct,
          pts: hasLive && live?.change !== undefined ? live.change : deltaFromPercent(value, pct),
          sample: !hasLive,
        }
      }),
    [normalized.indices],
  )

  return {
    forecasts,
    forecastPayload,
    universe,
    dashboard,
    news,
    scorecard,
    directory,
    rows,
    indices,
    liveIndexCount: indices.filter((slot) => !slot.sample).length,
    asOf: forecastPayload?.as_of_date,
    horizon: forecastPayload?.horizon_days ?? 5,
    modelVersion: forecastPayload?.model_version,
  }
}

/** Everything the stock-level views need for one symbol. */
export function useSymbolData(symbol: string, options: { history?: boolean; news?: boolean } = {}) {
  const { history: wantHistory = true, news: wantNews = true } = options
  const enabled = Boolean(symbol)
  const loadQuote = useCallback((signal: AbortSignal) => getStockWithMeta(symbol, { signal }), [symbol])
  const loadHistory = useCallback((signal: AbortSignal) => getStockHistory(symbol, { signal }), [symbol])
  const loadNews = useCallback((signal: AbortSignal) => getSymbolNews(symbol, { signal }), [symbol])
  const loadForecast = useCallback((signal: AbortSignal) => getSymbolForecast(symbol, { signal }), [symbol])
  const quote = useQuery({ enabled, key: ['stocks', 'quote', symbol], queryFn: loadQuote, retry: 1, staleMs: 30_000 })
  const history = useQuery({
    enabled: enabled && wantHistory,
    key: ['stocks', 'history', symbol],
    queryFn: loadHistory,
    retry: 1,
    staleMs: 300_000,
  })
  const news = useQuery({
    enabled: enabled && wantNews,
    key: ['news', 'symbol', symbol],
    queryFn: loadNews,
    retry: 1,
    staleMs: 120_000,
  })
  const forecast = useQuery({ enabled, key: ['forecasts', 'symbol', symbol], queryFn: loadForecast, retry: 1, staleMs: 60_000 })
  return { quote, history, news, forecast }
}
