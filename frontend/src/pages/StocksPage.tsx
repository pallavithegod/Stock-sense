import { useCallback, useMemo, useState } from 'react'
import { getLivePredictionWithMeta } from '../api/predictions'
import { getStockHistory, getStocks, getStockWithMeta, searchStocks } from '../api/stocks'
import { DataStatus } from '../components/DataStatus'
import { PriceChart } from '../components/PriceChart'
import { SectionHeader } from '../components/SectionHeader'
import { StatePanel } from '../components/StatePanel'
import { useQuery } from '../query/useQuery'
import { statusFromPayload, statusFromProvenance } from '../utils/dataStatus'
import { normalizeLivePrediction } from '../utils/predictionAdapter'
import { stockChange, stockDisplayName, stockDisplaySymbol, stockMetaLine, stockPrice } from '../utils/stockAdapter'
import { cx, formatNumber, formatPercent } from '../utils/format'
import { formatRangePct, formatRangePrice } from '../utils/rangeFormat'
import type { DataStatus as DataStatusValue } from '../types/provenance'
import type { StockSearchResult, StockSummary } from '../types/stock'

/** A stock chosen elsewhere (header search, prediction table). `nonce` makes repeat picks of one stock register. */
export type StockFocus = { stock: StockSearchResult; nonce: number }

function changeClass(value?: number) {
  if (value === undefined) return 'text-slate-400'
  return value >= 0 ? 'text-emerald-300' : 'text-rose-300'
}

export function StocksPage({ focus }: { focus?: StockFocus | null }) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<StockSearchResult | StockSummary | null>(focus?.stock ?? null)
  const [seenFocus, setSeenFocus] = useState(focus?.nonce ?? 0)
  if (focus && focus.nonce !== seenFocus) {
    // Adjust state while rendering (the supported pattern for reacting to a changed prop).
    setSeenFocus(focus.nonce)
    setSelected(focus.stock)
  }
  const normalizedQuery = query.trim()
  const selectedSymbol = selected ? stockDisplaySymbol(selected) : ''

  const loadPopular = useCallback((signal: AbortSignal) => getStocks(20, { signal }), [])
  const loadSearch = useCallback(
    async (signal: AbortSignal) => ({
      query: normalizedQuery,
      results: normalizedQuery.length >= 2 ? await searchStocks(normalizedQuery, 30, { signal }) : [],
    }),
    [normalizedQuery],
  )
  const loadPrediction = useCallback((signal: AbortSignal) => getLivePredictionWithMeta(selectedSymbol, { signal }), [selectedSymbol])
  const loadQuote = useCallback((signal: AbortSignal) => getStockWithMeta(selectedSymbol, { signal }), [selectedSymbol])
  const loadHistory = useCallback((signal: AbortSignal) => getStockHistory(selectedSymbol, { signal }), [selectedSymbol])

  const popular = useQuery({ key: ['stocks', 'popular'], queryFn: loadPopular, retry: 1, staleMs: 60_000 })
  const search = useQuery({
    enabled: normalizedQuery.length >= 2,
    key: ['stocks', 'search', normalizedQuery],
    queryFn: loadSearch,
    retry: 1,
    staleMs: 30_000,
  })
  const livePrediction = useQuery({
    enabled: Boolean(selectedSymbol),
    key: ['predictions', 'live-meta', selectedSymbol],
    queryFn: loadPrediction,
    retry: 1,
    staleMs: 30_000,
  })
  const quote = useQuery({
    enabled: Boolean(selectedSymbol),
    key: ['stocks', 'quote', selectedSymbol],
    queryFn: loadQuote,
    retry: 1,
    staleMs: 30_000,
  })
  const history = useQuery({
    enabled: Boolean(selectedSymbol),
    key: ['stocks', 'history', selectedSymbol],
    queryFn: loadHistory,
    retry: 1,
    staleMs: 300_000,
  })

  const searchResults = normalizedQuery.length >= 2 && search.data?.query === normalizedQuery ? search.data.results : []
  const results = normalizedQuery.length >= 2 ? searchResults : popular.data ?? []
  const searchHasError = normalizedQuery.length >= 2 && Boolean(search.error)
  const searchIsPending = normalizedQuery.length >= 2 && !searchHasError && search.data?.query !== normalizedQuery

  const prediction = useMemo(
    () => normalizeLivePrediction(livePrediction.data?.data ?? null),
    [livePrediction.data],
  )
  const predictionStatus: DataStatusValue = prediction?.horizons.length
    ? statusFromProvenance(livePrediction.data?.meta?.provenance)
    : 'unavailable'

  // The directory rows carry no prices. Quote and change come from the single-stock endpoint.
  const quoteData = quote.data?.data
  const quoteStatus: DataStatusValue = quoteData && stockPrice(quoteData) !== undefined
    ? statusFromProvenance(quote.data?.meta?.provenance)
    : 'unavailable'
  const price = quoteData ? stockPrice(quoteData) : selected ? stockPrice(selected) : undefined
  const change = quoteData ? stockChange(quoteData) : selected ? stockChange(selected) : undefined

  const bars = history.data?.data.prices ?? []
  const historyStatus: DataStatusValue = bars.length ? statusFromPayload(history.data?.data) : 'unavailable'
  const rangeHorizon = prediction?.horizons.find((horizon) => horizon.rangeLow !== undefined)

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6">
        <div className="text-sm font-medium uppercase text-cyan-300">Universe</div>
        <h1 className="mt-1 text-2xl font-semibold text-white">Stock Search</h1>
      </div>
      <div className="grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
        <section className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
          <SectionHeader eyebrow="Search" title="Find a stock" />
          <label className="sr-only" htmlFor="stock-search">
            Search stocks
          </label>
          <input
            id="stock-search"
            className="mt-4 h-11 w-full rounded-md border border-white/10 bg-slate-950 px-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-cyan-300/50"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search RELIANCE, TCS, INFY..."
            value={query}
          />
          <div className="mt-4 space-y-2">
            {searchIsPending || (popular.loading && normalizedQuery.length < 2) ? (
              <StatePanel description="Loading stock universe." title="Syncing" />
            ) : searchHasError ? (
              <StatePanel
                description={`Search failed: ${search.error}. Confirm the backend is running.`}
                title="Search unavailable"
              />
            ) : results.length ? (
              results.map((stock) => (
                <button
                  className={cx(
                    'stock-result w-full rounded-md border p-3 text-left transition',
                    selected && stockDisplaySymbol(selected) === stockDisplaySymbol(stock)
                      ? 'border-cyan-300/40 bg-cyan-300/10'
                      : 'border-white/10 bg-slate-950/40 hover:border-white/20',
                  )}
                  key={`${stockDisplaySymbol(stock)}-${stockDisplayName(stock)}`}
                  onClick={() => setSelected(stock)}
                  type="button"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-white">{stockDisplaySymbol(stock)}</div>
                      <div className="mt-1 line-clamp-1 text-sm text-slate-400">{stockDisplayName(stock)}</div>
                    </div>
                    <div className={cx('text-sm font-medium', changeClass(stockChange(stock)))}>
                      {formatPercent(stockChange(stock))}
                    </div>
                  </div>
                  <div className="mt-2 text-xs text-slate-500">{stockMetaLine(stock)}</div>
                </button>
              ))
            ) : (
              <StatePanel
                description={normalizedQuery.length >= 2 ? 'No matching stocks found.' : 'Type at least two characters to search.'}
                title="No results"
              />
            )}
          </div>
        </section>
        <section className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
          <SectionHeader eyebrow="Detail" title={selected ? stockDisplaySymbol(selected) : 'Select a stock'} />
          {selected ? (
            <div className="mt-5">
              <div className="rounded-lg border border-white/10 bg-slate-950/50 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xl font-semibold text-white">{stockDisplayName(quoteData ?? selected)}</div>
                    <div className="mt-2 text-sm text-slate-400">
                      {[('exchange' in selected ? selected.exchange : undefined), (quoteData ?? selected).sector]
                        .filter(Boolean)
                        .join(' | ') || stockMetaLine(selected)}
                    </div>
                  </div>
                  {quote.loading ? <span className="data-status">Checking…</span> : <DataStatus status={quoteStatus} />}
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-md bg-white/[0.04] p-3">
                    <div className="text-xs uppercase text-slate-500">Price</div>
                    <div className="mt-2 text-lg font-semibold text-white">{formatNumber(price)}</div>
                  </div>
                  <div className="rounded-md bg-white/[0.04] p-3">
                    <div className="text-xs uppercase text-slate-500">Change</div>
                    <div className={cx('mt-2 text-lg font-semibold', changeClass(change))}>{formatPercent(change)}</div>
                  </div>
                  <div className="rounded-md bg-white/[0.04] p-3">
                    <div className="text-xs uppercase text-slate-500">Exchange</div>
                    <div className="mt-2 text-lg font-semibold text-white">
                      {'exchange' in selected ? selected.exchange ?? '--' : '--'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 rounded-lg border border-white/10 bg-slate-950/50 p-4">
                <SectionHeader
                  action={bars.length ? <DataStatus status={historyStatus} /> : undefined}
                  eyebrow="Price"
                  title="One-year close"
                />
                {history.loading ? (
                  <div className="mt-4 text-sm text-slate-400">Loading price history...</div>
                ) : bars.length > 1 ? (
                  <PriceChart
                    bars={bars}
                    rangeHigh={rangeHorizon?.rangeHigh}
                    rangeLow={rangeHorizon?.rangeLow}
                    symbol={stockDisplaySymbol(selected)}
                  />
                ) : (
                  <StatePanel
                    description={history.error ?? 'No price history is available for this stock right now.'}
                    title="History unavailable"
                  />
                )}
                {rangeHorizon ? (
                  <p className="panel-note">The shaded band at the right edge is the 80% forecast range for the next 5 trading days.</p>
                ) : null}
              </div>

              <div className="mt-4 rounded-lg border border-white/10 bg-slate-950/50 p-4">
                <SectionHeader
                  action={
                    livePrediction.loading ? undefined : (
                      <DataStatus
                        detail="5-day range estimated by a volatility model from stored daily prices. It does not predict direction."
                        status={predictionStatus}
                      />
                    )
                  }
                  eyebrow="Forecast"
                  title="Live horizons"
                />
                {livePrediction.loading ? (
                  <div className="mt-4 text-sm text-slate-400">Loading prediction...</div>
                ) : prediction && prediction.horizons.length ? (
                  <div className="mt-4">
                    <div className="mb-4 flex flex-wrap gap-2 text-xs text-slate-400">
                      <span>Risk: {prediction.volatility ?? '--'}</span>
                      {prediction.momentum ? <span>Momentum: {prediction.momentum}</span> : null}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {prediction.horizons.map((horizon) => (
                        <div className="rounded-md bg-white/[0.04] p-3" key={horizon.label}>
                          <div className="text-xs uppercase text-slate-500">{horizon.label === '1w' ? 'Next 5 trading days' : horizon.label}</div>
                          {horizon.rangeLow !== undefined ? (
                            <>
                              <div className="mt-2 text-lg font-semibold text-white">
                                {formatRangePrice(horizon.rangeLow, horizon.rangeHigh)}
                              </div>
                              <div className="mt-1 text-sm text-slate-300">
                                {formatRangePct(horizon.rangeLowPct, horizon.rangeHighPct)}
                              </div>
                              <div className="mt-1 text-xs text-slate-500">
                                {formatNumber((horizon.nominalCoverage ?? 0.8) * 100)}% range
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="mt-2 text-lg font-semibold text-white">{formatNumber(horizon.target)}</div>
                              <div className={cx('mt-1 text-sm', changeClass(horizon.returnPercent))}>
                                {formatPercent(horizon.returnPercent)}
                              </div>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <StatePanel
                    description={prediction?.reason ?? livePrediction.error ?? 'No forecast is available for this symbol yet.'}
                    title="Forecast unavailable"
                  />
                )}
              </div>
            </div>
          ) : (
            <StatePanel
              description="Choose a stock from search results to load its detail and prediction horizons."
              title="No stock selected"
            />
          )}
        </section>
      </div>
    </div>
  )
}
