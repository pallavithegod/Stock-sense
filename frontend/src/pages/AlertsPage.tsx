import { useCallback, useMemo } from 'react'
import { getAlertsWithMeta } from '../api/news'
import { DataStatus } from '../components/DataStatus'
import { MetricCard } from '../components/MetricCard'
import { SectionHeader } from '../components/SectionHeader'
import { StatePanel } from '../components/StatePanel'
import { useQuery } from '../query/useQuery'
import { usePredictionsQuery } from '../query/sharedQueries'
import { statusFromProvenance } from '../utils/dataStatus'
import { formatNumber } from '../utils/format'
import { normalizePredictionRow } from '../utils/predictionAdapter'
import { formatRangePct } from '../utils/rangeFormat'
import type { DataStatus as DataStatusValue } from '../types/provenance'

export function AlertsPage() {
  const loadAlerts = useCallback((signal: AbortSignal) => getAlertsWithMeta({ signal }), [])
  const alerts = useQuery({ key: ['alerts', 'meta'], queryFn: loadAlerts, retry: 1, staleMs: 30_000 })
  const predictions = usePredictionsQuery()

  const items = alerts.data?.data.alerts ?? []
  // The alerts endpoint is a placeholder that always reports zero rules. Say so, rather than
  // present "0 active alerts" as if a working alert engine had checked and found nothing.
  const alertsStatus: DataStatusValue = items.length ? statusFromProvenance(alerts.data?.meta?.provenance) : 'unavailable'

  const watch = useMemo(
    () =>
      (predictions.data?.data.rows ?? [])
        .map(normalizePredictionRow)
        .filter((row) => row.forecast && row.risk?.toLowerCase().startsWith('elevated'))
        .sort((a, b) => (b.forecast?.expectedVolatilityPct ?? 0) - (a.forecast?.expectedVolatilityPct ?? 0))
        .slice(0, 12),
    [predictions.data],
  )
  const watchStatus: DataStatusValue = watch.length ? statusFromProvenance(predictions.data?.meta?.provenance) : 'unavailable'

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-6">
        <div className="text-sm font-medium uppercase text-cyan-300">Alerts</div>
        <h1 className="mt-1 text-2xl font-semibold text-white">Alerts & Watchlist</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
          Price alerts and triggers need a backend alert engine, which does not exist yet. The watchlist below is derived
          from the volatility forecasts.
        </p>
      </div>

      <div className="mb-5 grid gap-3 md:grid-cols-3">
        <MetricCard metric={{ label: 'Alert rules', value: items.length ? formatNumber(alerts.data?.data.active_alerts) : '--', detail: items.length ? 'Reported by the backend' : 'Not supported by the backend yet' }} />
        <MetricCard metric={{ label: 'Triggered today', value: items.length ? formatNumber(alerts.data?.data.triggered_today) : '--' }} />
        <MetricCard metric={{ label: 'Elevated-volatility stocks', value: formatNumber(watch.length), detail: 'From the latest forecasts', tone: watch.length ? 'warning' : 'neutral' }} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
          <SectionHeader action={<DataStatus status={alertsStatus} />} eyebrow="Rules" title="Price alerts" />
          {items.length ? (
            <ul className="mt-4 space-y-2">
              {items.map((item, index) => (
                <li className="rounded-md border border-white/10 bg-slate-950/40 p-3 text-sm text-slate-200" key={`${item.symbol ?? 'alert'}-${index}`}>
                  <strong>{item.symbol ?? 'Alert'}</strong> {item.message ?? item.condition ?? ''}
                  {item.triggered ? <span className="ml-2 text-amber-200">Triggered</span> : null}
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-4">
              <StatePanel
                description={
                  alerts.error ??
                  'The alert service returned no rules. Creating alerts and delivering notifications is not available yet.'
                }
                title="Alerts unavailable"
              />
            </div>
          )}
        </section>

        <section className="rounded-lg border border-white/10 bg-white/[0.04] p-5">
          <SectionHeader
            action={<DataStatus detail="Stocks in the top third of forecast 5-day volatility. A heads-up that larger moves are likely, in either direction." status={watchStatus} />}
            eyebrow="Watchlist"
            title="Elevated volatility"
          />
          {watch.length ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Stocks with elevated forecast volatility</caption>
                <thead className="text-xs uppercase text-slate-400">
                  <tr>
                    <th className="px-3 py-2">Stock</th>
                    <th className="px-3 py-2 text-right">Expected move</th>
                    <th className="px-3 py-2 text-right">80% range</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {watch.map((row) => (
                    <tr key={row.symbol}>
                      <td className="px-3 py-2 text-white">{row.symbol}</td>
                      <td className="px-3 py-2 text-right text-slate-300">±{formatNumber(row.forecast?.expectedVolatilityPct)}%</td>
                      <td className="px-3 py-2 text-right text-slate-300">{formatRangePct(row.forecast?.lowPct, row.forecast?.highPct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-4">
              <StatePanel
                description={predictions.loading ? 'Loading forecasts.' : predictions.data?.data.reason ?? 'No forecasts are published yet.'}
                title="Nothing to watch"
              />
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
