import { useCallback, useMemo } from 'react'
import { getUniverse } from '../api/stocks'
import { DataStatus } from '../components/DataStatus'
import { MetricCard } from '../components/MetricCard'
import { SectionHeader } from '../components/SectionHeader'
import { StatePanel } from '../components/StatePanel'
import { useQuery } from '../query/useQuery'
import { usePredictionsQuery, useScorecardQuery } from '../query/sharedQueries'
import { statusFromProvenance } from '../utils/dataStatus'
import { formatNumber, formatRate } from '../utils/format'
import { normalizePredictionRow } from '../utils/predictionAdapter'
import { riskCounts } from '../utils/rangeFormat'
import type { DataStatus as DataStatusValue } from '../types/provenance'

type SectorRow = { sector: string; stocks: number; forecasted: number; avgMove?: number; elevated: number }

const ESTIMATE_DETAIL =
  'Aggregated from the published 5-day volatility forecasts. Averages are simple means across the stocks in each sector.'

// Legacy analytics the backend has no data for. Listed so the gap is visible instead of faked.
const UNSUPPORTED = [
  ['Market trends over time', 'No historical market-trend endpoint exists.'],
  ['Confidence distribution', 'Forecasts carry no confidence score by design.'],
  ['Prediction accuracy by timeframe', 'Only the 5-day horizon is forecast and scored.'],
  ['Technical indicators and key factors', 'The stock analysis endpoint returns empty indicators.'],
  ['Top model features', 'No feature-importance data is published.'],
] as const

export function AnalyticsPage() {
  const predictions = usePredictionsQuery()
  const scorecard = useScorecardQuery()
  const loadUniverse = useCallback((signal: AbortSignal) => getUniverse({ signal }), [])
  const universe = useQuery({ key: ['stocks', 'universe'], queryFn: loadUniverse, retry: 1, staleMs: 300_000 })

  const rows = useMemo(
    () => (predictions.data?.data.rows ?? []).map(normalizePredictionRow).filter((row) => row.forecast),
    [predictions.data],
  )
  const status: DataStatusValue = rows.length ? statusFromProvenance(predictions.data?.meta?.provenance) : 'unavailable'
  const risk = riskCounts(rows)
  const board = scorecard.data?.data
  const boardStatus: DataStatusValue = scorecard.data ? statusFromProvenance(scorecard.data.meta?.provenance) : 'unavailable'

  const sectors = useMemo<SectorRow[]>(() => {
    const byRow = new Map(rows.map((row) => [row.symbol, row]))
    const groups = new Map<string, SectorRow & { total: number }>()
    for (const stock of universe.data?.data ?? []) {
      const sector = stock.sector || 'Other'
      const group = groups.get(sector) ?? { sector, stocks: 0, forecasted: 0, avgMove: undefined, elevated: 0, total: 0 }
      group.stocks += 1
      const row = byRow.get(stock.symbol)
      if (row?.forecast?.expectedVolatilityPct !== undefined) {
        group.forecasted += 1
        group.total += row.forecast.expectedVolatilityPct
        if (row.risk?.toLowerCase().startsWith('elevated')) group.elevated += 1
      }
      groups.set(sector, group)
    }
    return [...groups.values()]
      .map(({ total, ...group }) => ({ ...group, avgMove: group.forecasted ? total / group.forecasted : undefined }))
      .sort((a, b) => (b.avgMove ?? -1) - (a.avgMove ?? -1))
  }, [rows, universe.data])

  const topMoves = useMemo(
    () => [...rows].sort((a, b) => (b.forecast?.expectedVolatilityPct ?? 0) - (a.forecast?.expectedVolatilityPct ?? 0)).slice(0, 10),
    [rows],
  )
  const maxMove = Math.max(...topMoves.map((row) => row.forecast?.expectedVolatilityPct ?? 0), 0.0001)

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6">
        <div className="text-sm font-medium uppercase text-cyan-300">Analytics</div>
        <h1 className="mt-1 text-2xl font-semibold text-white">Market Analytics</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
          Where volatility is concentrated across sectors and stocks, and how well the forecasts have held up so far.
        </p>
      </div>

      <div className="mb-5 grid gap-3 md:grid-cols-4">
        <MetricCard metric={{ label: 'Stocks forecast', value: formatNumber(rows.length), detail: 'Out of the tracked universe' }} />
        <MetricCard metric={{ label: 'Low risk', value: formatNumber(risk.Low), detail: 'Lowest third by forecast volatility' }} />
        <MetricCard metric={{ label: 'Moderate risk', value: formatNumber(risk.Moderate) }} />
        <MetricCard metric={{ label: 'Elevated risk', value: formatNumber(risk.Elevated), detail: 'Highest third by forecast volatility', tone: 'warning' }} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <section className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
          <SectionHeader action={<DataStatus detail={ESTIMATE_DETAIL} status={status} />} eyebrow="Sectors" title="Volatility by sector" />
          {sectors.length ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Sector summary of forecast 5-day volatility</caption>
                <thead className="text-xs uppercase text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Sector</th>
                    <th className="px-3 py-2 text-right">Stocks</th>
                    <th className="px-3 py-2 text-right">Avg expected move</th>
                    <th className="px-3 py-2 text-right">Elevated risk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {sectors.map((sector) => (
                    <tr key={sector.sector}>
                      <td className="px-3 py-2 text-white">{sector.sector}</td>
                      <td className="px-3 py-2 text-right text-slate-300">{sector.stocks}</td>
                      <td className="px-3 py-2 text-right text-slate-300">
                        {sector.avgMove === undefined ? '--' : `±${formatNumber(sector.avgMove)}%`}
                      </td>
                      <td className="px-3 py-2 text-right text-slate-300">
                        {sector.forecasted ? `${sector.elevated} of ${sector.forecasted}` : '--'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-4">
              <StatePanel
                description={universe.error ?? predictions.data?.data.reason ?? (universe.loading || predictions.loading ? 'Loading.' : 'Sector data needs the stock list and published forecasts.')}
                title="No sector data"
              />
            </div>
          )}
        </section>

        <section className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
          <SectionHeader action={<DataStatus detail={ESTIMATE_DETAIL} status={status} />} eyebrow="Ranking" title="Largest expected moves" />
          {topMoves.length ? (
            <ol className="bar-list">
              {topMoves.map((row) => (
                <li key={row.symbol}>
                  <span>{row.symbol}</span>
                  <div aria-hidden="true" className="bar-track">
                    <i style={{ width: `${((row.forecast?.expectedVolatilityPct ?? 0) / maxMove) * 100}%` }} />
                  </div>
                  <b>±{formatNumber(row.forecast?.expectedVolatilityPct)}%</b>
                </li>
              ))}
            </ol>
          ) : (
            <div className="mt-4">
              <StatePanel description="No forecasts are published yet." title="No ranking" />
            </div>
          )}
        </section>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
          <SectionHeader
            action={<DataStatus detail="Measured on past forecasts whose 5-day outcome is known." status={boardStatus} />}
            eyebrow="Accuracy"
            title="Range calibration"
          />
          {board?.coverage ? (
            <div className="mt-4 space-y-4">
              {([
                ['80% range', board.coverage.nominal_80, board.coverage.observed_80],
                ['90% range', board.coverage.nominal_90, board.coverage.observed_90],
              ] as const).map(([label, nominal, observed]) => (
                <div key={label}>
                  <div className="flex justify-between text-sm text-slate-300">
                    <span>{label} should hold {formatRate(nominal)}</span>
                    <b>{formatRate(observed)} held</b>
                  </div>
                  <div aria-hidden="true" className="calibration-track">
                    <i style={{ width: `${observed * 100}%` }} />
                    <em style={{ left: `${nominal * 100}%` }} />
                  </div>
                </div>
              ))}
              <p className="panel-note">{board.scored_forecasts} forecasts scored. {board.note}</p>
            </div>
          ) : (
            <div className="mt-4">
              <StatePanel
                description={
                  board?.reason ??
                  `Only ${board?.scored_forecasts ?? 0} of ${board?.min_for_verdict ?? 60} forecasts have been scored. Coverage is shown once there are enough to mean something.`
                }
                title="Not enough outcomes yet"
              />
            </div>
          )}
        </section>

        <section className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
          <SectionHeader eyebrow="Gaps" title="Not available yet" />
          <ul className="gap-list">
            {UNSUPPORTED.map(([name, reason]) => (
              <li key={name}>
                <div>
                  <strong>{name}</strong>
                  <span>{reason}</span>
                </div>
                <DataStatus status="unavailable" />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
