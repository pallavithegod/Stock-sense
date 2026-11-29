import { useCallback, useMemo, useState } from 'react'
import { getSymbolForecast } from '../api/forecasts'
import { DataStatus } from '../components/DataStatus'
import { IconButton } from '../components/IconButton'
import { SectionHeader } from '../components/SectionHeader'
import { StatePanel } from '../components/StatePanel'
import { useQuery } from '../query/useQuery'
import { usePredictionsQuery, useScorecardQuery } from '../query/sharedQueries'
import { statusFromProvenance } from '../utils/dataStatus'
import { normalizePredictionRow } from '../utils/predictionAdapter'
import { cx, formatNumber, formatPercent, formatRate } from '../utils/format'
import { formatRangePct, formatRangePrice, riskLevelOf } from '../utils/rangeFormat'
import type { StockSearchResult } from '../types/stock'
import type { DataStatus as DataStatusValue } from '../types/provenance'

type PredictionsPageProps = {
  onSelectStock?: (stock: StockSearchResult) => void
}

function signalClass(signal: string) {
  const normalized = signal.toUpperCase()
  if (normalized.includes('BUY')) return 'bg-emerald-400/10 text-emerald-200'
  if (normalized.includes('SELL')) return 'bg-rose-400/10 text-rose-200'
  return 'bg-cyan-300/10 text-cyan-200'
}

function riskClass(risk?: string) {
  const level = riskLevelOf(risk)
  if (level === 'Elevated') return 'risk-pill risk-elevated'
  if (level === 'Moderate') return 'risk-pill risk-moderate'
  if (level === 'Low') return 'risk-pill risk-low'
  return 'risk-pill'
}

export function PredictionsPage({ onSelectStock }: PredictionsPageProps) {
  const predictions = usePredictionsQuery()
  const scorecard = useScorecardQuery()
  const [historySymbol, setHistorySymbol] = useState('')

  const rows = useMemo(() => (predictions.data?.data.rows ?? []).map(normalizePredictionRow), [predictions.data])
  const hasLegacyColumns = rows.some((row) => row.target !== undefined || row.confidence !== undefined)
  const rangeRows = rows.filter((row) => row.forecast)
  const sourceLabel = rows.find((row) => row.sourceType)?.sourceType ?? (predictions.error ? 'unavailable' : 'none')
  const status: DataStatusValue = rows.length ? statusFromProvenance(predictions.data?.meta?.provenance) : 'unavailable'
  const asOf = predictions.data?.data.asOfDate ?? rows.find((row) => row.asOf)?.asOf

  const chosenSymbol = historySymbol || rows[0]?.symbol || ''
  const loadHistory = useCallback((signal: AbortSignal) => getSymbolForecast(chosenSymbol, { signal }), [chosenSymbol])
  const history = useQuery({
    enabled: Boolean(chosenSymbol),
    key: ['forecasts', 'symbol', chosenSymbol],
    queryFn: loadHistory,
    retry: 1,
    staleMs: 60_000,
  })
  const historyRows = history.data?.data.history ?? []
  const board = scorecard.data?.data
  const boardStatus: DataStatusValue = scorecard.data ? statusFromProvenance(scorecard.data.meta?.provenance) : 'unavailable'

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-sm font-medium uppercase text-cyan-300">Forecasts</div>
          <h1 className="mt-1 text-2xl font-semibold text-white">Prediction Console</h1>
        </div>
        <IconButton disabled={predictions.refreshing} label="Refresh predictions" onClick={predictions.refetch} tone="primary">
          {predictions.refreshing ? 'Syncing' : 'Refresh'}
        </IconButton>
      </div>

      <p className="honesty-note">
        StockSense forecasts how far a stock may move over the next 5 trading days, with a calibrated range. It does not
        call direction: walk-forward tests found no reliable edge, so signals stay NEUTRAL and there are no price
        targets or confidence scores. Forecasts are informational, not investment advice.
      </p>

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
          <div className="text-xs uppercase text-slate-500">Stocks covered</div>
          <div className="mt-2 text-2xl font-semibold text-white">{formatNumber(rows.length)}</div>
        </div>
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
          <div className="text-xs uppercase text-slate-500">Forecast date</div>
          <div className="mt-2 flex items-center gap-3 text-2xl font-semibold text-white">
            {asOf ?? '--'} <DataStatus status={status} detail="Volatility estimated by a model (EWMA, HAR-RV and GARCH ensemble) from stored daily prices. Ranges are calibrated on recent outcomes." />
          </div>
        </div>
        <div className="rounded-lg border border-white/10 bg-white/[0.04] p-4">
          <div className="text-xs uppercase text-slate-500">Source</div>
          <div className="mt-2 text-2xl font-semibold text-white">{sourceLabel.replaceAll('_', ' ')}</div>
        </div>
      </div>

      <section className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
        <SectionHeader action={<DataStatus status={status} />} eyebrow="Table" title="Volatility range forecasts" />
        {predictions.loading ? (
          <div className="mt-5">
            <StatePanel description="Loading forecasts." title="Syncing" />
          </div>
        ) : rows.length ? (
          <div className="mt-5 overflow-x-auto rounded-lg border border-white/10">
            <table className="w-full min-w-[980px] text-left text-sm">
              <caption className="sr-only">
                Forecast rows with signal, risk, last close, expected 5-day move, 80 percent and 90 percent ranges, and source
              </caption>
              <thead className="bg-white/[0.04] text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-3">Symbol</th>
                  <th className="px-3 py-3">Signal</th>
                  <th className="px-3 py-3">Risk</th>
                  <th className="px-3 py-3 text-right">Last close</th>
                  <th className="px-3 py-3 text-right">Expected move</th>
                  <th className="px-3 py-3 text-right">80% range</th>
                  <th className="px-3 py-3 text-right">80% range (price)</th>
                  <th className="px-3 py-3 text-right">90% range (price)</th>
                  {hasLegacyColumns ? <th className="px-3 py-3 text-right">Target</th> : null}
                  {hasLegacyColumns ? <th className="px-3 py-3 text-right">Confidence</th> : null}
                  <th className="px-3 py-3">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {rows.map((row) => (
                  <tr key={row.fingerprint ?? `${row.symbol}-${row.signal}-${row.target ?? ''}`}>
                    <td className="px-3 py-3 font-medium text-white">
                      {onSelectStock ? (
                        <button className="link-button" onClick={() => onSelectStock({ symbol: row.symbol })} type="button">
                          {row.symbol}
                        </button>
                      ) : (
                        row.symbol
                      )}
                    </td>
                    <td className="px-3 py-3">
                      <span className={cx('rounded px-2 py-1 text-xs', signalClass(row.signal))}>{row.signal}</span>
                    </td>
                    <td className="px-3 py-3">
                      <span className={riskClass(row.risk)}>{row.risk ?? '--'}</span>
                    </td>
                    <td className="px-3 py-3 text-right text-slate-300">{formatNumber(row.price)}</td>
                    <td className="px-3 py-3 text-right text-slate-300">
                      {row.forecast ? `±${formatNumber(row.forecast.expectedVolatilityPct)}%` : formatPercent(row.expectedReturn)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-300">
                      {formatRangePct(row.forecast?.lowPct, row.forecast?.highPct)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-300">
                      {formatRangePrice(row.forecast?.lowPrice, row.forecast?.highPrice)}
                    </td>
                    <td className="px-3 py-3 text-right text-slate-300">
                      {formatRangePrice(row.forecast?.low90Price, row.forecast?.high90Price)}
                    </td>
                    {hasLegacyColumns ? <td className="px-3 py-3 text-right text-slate-300">{formatNumber(row.target)}</td> : null}
                    {hasLegacyColumns ? <td className="px-3 py-3 text-right text-slate-300">{formatNumber(row.confidence)}</td> : null}
                    <td className="px-3 py-3 text-xs text-slate-400">
                      <div>{(row.sourceType ?? 'unavailable').replaceAll('_', ' ')}</div>
                      {row.provider ? <div className="text-slate-500">{row.provider}</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-5">
            <StatePanel
              description={
                predictions.error ?? predictions.data?.data.reason ?? 'No forecasts are available yet. They are published once a day after market close.'
              }
              title="No forecasts"
            />
          </div>
        )}
        {rangeRows.length ? (
          <p className="panel-note">
            Expected move is the forecast volatility over 5 trading days. The 80% range is where the 5-day return should
            land 8 times in 10 if the model is calibrated; the scorecard below checks that against outcomes.
          </p>
        ) : null}
      </section>

      <div className="mt-5 grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
          <SectionHeader
            action={<DataStatus detail="Measured on past forecasts whose 5-day outcome is now known." status={boardStatus} />}
            eyebrow="Accuracy"
            title="Live scorecard"
          />
          {board?.coverage ? (
            <dl className="scorecard-grid">
              <div>
                <dt>80% range hit rate</dt>
                <dd>{formatRate(board.coverage.observed_80)}</dd>
                <small>target 80%</small>
              </div>
              <div>
                <dt>90% range hit rate</dt>
                <dd>{formatRate(board.coverage.observed_90)}</dd>
                <small>target 90%</small>
              </div>
              <div>
                <dt>Loss vs EWMA baseline</dt>
                <dd>{board.qlike?.improvement_vs_ewma_pct == null ? '--' : formatPercent(board.qlike.improvement_vs_ewma_pct)}</dd>
                <small>QLIKE, lower loss is better</small>
              </div>
              <div>
                <dt>Scored forecasts</dt>
                <dd>{board.scored_forecasts}</dd>
                <small>{board.first_as_of_date} to {board.last_as_of_date}</small>
              </div>
            </dl>
          ) : (
            <StatePanel
              description={
                scorecard.loading
                  ? 'Loading scorecard.'
                  : board?.reason ??
                    `Not enough scored forecasts yet (${board?.scored_forecasts ?? 0} of ${board?.min_for_verdict ?? 60}). Each forecast is scored once its 5 trading days have passed.`
              }
              title="Scorecard not ready"
            />
          )}
          {board?.note ? <p className="panel-note">{board.note}</p> : null}
        </section>

        <section className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
          <SectionHeader eyebrow="Forecast vs reality" title="Past forecasts and outcomes" />
          {chosenSymbol ? (
            <>
              <label className="mt-3 block text-sm text-slate-400" htmlFor="history-symbol">
                Stock
              </label>
              <select
                className="mt-1 h-10 w-full rounded-md border border-white/10 bg-slate-950 px-3 text-sm text-white"
                id="history-symbol"
                onChange={(event) => setHistorySymbol(event.target.value)}
                value={chosenSymbol}
              >
                {rows.map((row) => (
                  <option key={row.symbol} value={row.symbol}>
                    {row.symbol}
                  </option>
                ))}
              </select>
              {history.loading ? (
                <div className="mt-4">
                  <StatePanel description="Loading history." title="Syncing" />
                </div>
              ) : historyRows.length ? (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <caption className="sr-only">Past forecasts for {chosenSymbol} with realised outcomes</caption>
                    <thead className="text-xs uppercase text-slate-400">
                      <tr>
                        <th className="px-2 py-2">Forecast date</th>
                        <th className="px-2 py-2 text-right">80% range</th>
                        <th className="px-2 py-2 text-right">Actual</th>
                        <th className="px-2 py-2">Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {historyRows.slice(0, 10).map((item) => (
                        <tr key={item.as_of_date}>
                          <td className="px-2 py-2 text-slate-300">{item.as_of_date}</td>
                          <td className="px-2 py-2 text-right text-slate-300">
                            {formatRangePct(item.ranges['80'].low_pct ?? undefined, item.ranges['80'].high_pct ?? undefined)}
                          </td>
                          <td className="px-2 py-2 text-right text-slate-300">
                            {item.outcome ? formatPercent(item.outcome.realized_return_pct) : '--'}
                          </td>
                          <td className="px-2 py-2 text-slate-300">
                            {item.outcome ? (item.outcome.inside_80 ? 'Inside range' : 'Outside range') : 'Pending'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mt-4">
                  <StatePanel
                    description={history.error ?? history.data?.data.reason ?? 'No past forecasts for this stock yet.'}
                    title="No history"
                  />
                </div>
              )}
            </>
          ) : (
            <div className="mt-4">
              <StatePanel description="History appears once forecasts are published." title="No history" />
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
