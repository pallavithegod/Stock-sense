import { useMemo } from 'react'
import { DataStatus } from '../components/DataStatus'
import { IconButton } from '../components/IconButton'
import { MetricCard } from '../components/MetricCard'
import { SectionHeader } from '../components/SectionHeader'
import { StatePanel } from '../components/StatePanel'
import { useDashboardQuery, useForecastsQuery, usePredictionsQuery, useScorecardQuery } from '../query/sharedQueries'
import { normalizeDashboard } from '../utils/dashboardAdapter'
import { statusFromProvenance } from '../utils/dataStatus'
import { cx, formatNumber, formatPercent, formatRate } from '../utils/format'
import { normalizePredictionRow } from '../utils/predictionAdapter'
import { formatRangePct, riskCounts } from '../utils/rangeFormat'
import type { DashboardMetric } from '../types/dashboard'
import type { DataStatus as DataStatusValue } from '../types/provenance'

function toneForChange(value?: number) {
  if (value === undefined) return 'muted'
  return value >= 0 ? 'positive' : 'negative'
}

function displayChange(value?: number) {
  return value === undefined ? '--' : formatPercent(value)
}

export function DashboardPage() {
  const dashboardQuery = useDashboardQuery()
  const predictionsQuery = usePredictionsQuery()
  const forecastsQuery = useForecastsQuery()
  const scorecardQuery = useScorecardQuery()
  const { error, isStale, loading, refetch, refreshing } = dashboardQuery

  const dashboard = normalizeDashboard(dashboardQuery.data?.data)
  const marketStatus: DataStatusValue = dashboardQuery.data
    ? statusFromProvenance(dashboardQuery.data.meta?.provenance)
    : 'unavailable'
  const featuredIndex = dashboard.indices[0]
  const secondaryIndex = dashboard.indices[1]

  const rows = useMemo(
    () => (predictionsQuery.data?.data.rows ?? []).map(normalizePredictionRow).filter((row) => row.forecast),
    [predictionsQuery.data],
  )
  const forecastStatus: DataStatusValue = predictionsQuery.data?.data.rows.length
    ? statusFromProvenance(predictionsQuery.data.meta?.provenance)
    : 'unavailable'
  const radarRows = useMemo(
    () => [...rows].sort((a, b) => (b.forecast?.expectedVolatilityPct ?? 0) - (a.forecast?.expectedVolatilityPct ?? 0)).slice(0, 6),
    [rows],
  )
  const maxVol = Math.max(...radarRows.map((row) => row.forecast?.expectedVolatilityPct ?? 0), 0.0001)
  const risk = riskCounts(rows)

  const sampled = dashboard.signals.filter((signal) => signal.changePercent !== undefined)
  const advancers = sampled.filter((signal) => (signal.changePercent ?? 0) > 0).length
  const decliners = sampled.filter((signal) => (signal.changePercent ?? 0) < 0).length
  const board = scorecardQuery.data?.data
  const forecastList = forecastsQuery.data?.data

  const metrics: DashboardMetric[] = [
    dashboard.metrics[0],
    {
      label: 'Market breadth',
      value: sampled.length ? `${advancers} up / ${decliners} down` : '--',
      detail: sampled.length ? `Estimated from the ${sampled.length} stocks in the dashboard feed` : 'No priced stocks in the feed',
    },
    {
      label: 'Forecasts published',
      value: forecastList?.forecasts?.length ? formatNumber(forecastList.forecasts.length) : '--',
      detail: forecastList?.as_of_date ? `5-day volatility, as of ${forecastList.as_of_date}` : forecastList?.reason ?? 'Not published yet',
    },
    {
      label: '80% range hit rate',
      value: board?.coverage ? formatRate(board.coverage.observed_80) : '--',
      detail: board?.coverage
        ? `Target 80%, from ${board.scored_forecasts} scored forecasts`
        : `Needs ${board?.min_for_verdict ?? 60} scored forecasts (${board?.scored_forecasts ?? 0} so far)`,
    },
  ]

  return (
    <div className="stocksense-dashboard-page">
      <div className="dashboard-command-row">
        <section className="command-panel command-panel-hero">
          <div className="command-grid-bg" aria-hidden="true" />
          <div className="panel-overline">Command center</div>
          <div className="hero-command-content">
            <div>
              <h2>Market Dashboard</h2>
              <p>
                Index flow, calibrated volatility ranges, risk levels, alerts and news in one trading desk. Every
                figure carries a status label so you can tell live data from estimates.
              </p>
            </div>
            <IconButton disabled={refreshing} label="Refresh dashboard" onClick={refetch} tone="primary">
              {refreshing ? 'Syncing' : 'Refresh'}
            </IconButton>
          </div>
          <div className="command-status-strip">
            <div>
              <span>Market data</span>
              <b>{loading || refreshing ? 'Syncing' : <DataStatus status={marketStatus} />}</b>
            </div>
            <div>
              <span>Primary index</span>
              <b>{featuredIndex?.name ?? '--'}</b>
            </div>
            <div>
              <span>Last update</span>
              <b>{dashboard.lastUpdate ?? '--'}</b>
            </div>
          </div>
        </section>
        <section className="command-panel market-pulse-panel">
          <SectionHeader action={<DataStatus status={marketStatus} />} eyebrow="NSE/BSE" title="Market pulse" />
          <div className="pulse-score">
            <span>{featuredIndex ? formatNumber(featuredIndex.price) : '--'}</span>
            <b className={toneForChange(featuredIndex?.changePercent)}>{displayChange(featuredIndex?.changePercent)}</b>
          </div>
          <div className="pulse-secondary">
            <span>{secondaryIndex?.name ?? 'Second index'}</span>
            <b className={toneForChange(secondaryIndex?.changePercent)}>{displayChange(secondaryIndex?.changePercent)}</b>
          </div>
        </section>
      </div>

      {error ? (
        <div className="stocksense-alert-panel" role="alert">
          Market data is not reachable yet: {error}.{' '}
          {isStale ? 'Showing the last successful snapshot.' : 'Start the backend, then refresh this page.'}
        </div>
      ) : null}

      <div className="stocksense-metrics-grid">
        {metrics.map((metric) => (
          <MetricCard key={metric.label} metric={metric} />
        ))}
      </div>

      <div className="dashboard-grid-main">
        <section className="command-panel market-board-panel">
          <SectionHeader action={<DataStatus status={marketStatus} />} eyebrow="Market" title="Indices board" />
          <div className="index-tile-grid">
            {dashboard.indices.length ? (
              dashboard.indices.slice(0, 4).map((index) => (
                <div className="index-tile" key={`${index.name}-${index.symbol ?? ''}`}>
                  <div>
                    <strong>{index.name}</strong>
                    <span>{index.symbol ?? 'INDEX'}</span>
                  </div>
                  <b>{formatNumber(index.price)}</b>
                  <em className={toneForChange(index.changePercent)}>{displayChange(index.changePercent)}</em>
                </div>
              ))
            ) : (
              <StatePanel
                description={loading || refreshing ? 'Loading index data.' : 'No index data available yet.'}
                title="No indices"
              />
            )}
          </div>
          <div className="stocksense-table-wrap">
            <table>
              <caption className="sr-only">Market index prices and percentage change</caption>
              <thead>
                <tr>
                  <th>Index</th>
                  <th>Price</th>
                  <th>Change</th>
                </tr>
              </thead>
              <tbody>
                {dashboard.indices.length ? (
                  dashboard.indices.map((index) => (
                    <tr key={`${index.name}-${index.symbol ?? ''}`}>
                      <td>
                        <div className="table-primary">{index.name}</div>
                        <div className="table-secondary">{index.symbol}</div>
                      </td>
                      <td className="numeric">{formatNumber(index.price)}</td>
                      <td className={cx('numeric', toneForChange(index.changePercent))}>{displayChange(index.changePercent)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="empty-cell" colSpan={3}>
                      {loading || refreshing ? 'Loading index data...' : 'No index data available yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="command-panel signal-radar-panel">
          <SectionHeader action={<DataStatus detail="Volatility forecast from stored daily prices. It estimates size of moves, not direction." status={forecastStatus} />} eyebrow="Forecasts" title="Volatility radar" />
          <div className="radar-stage" aria-hidden="true">
            <div className="radar-ring ring-one" />
            <div className="radar-ring ring-two" />
            <div className="radar-sweep" />
            {radarRows.map((row, index) => {
              const share = (row.forecast?.expectedVolatilityPct ?? 0) / maxVol
              const angle = (index / radarRows.length) * Math.PI * 2
              return (
                <span
                  className="radar-dot"
                  key={row.symbol}
                  style={{
                    left: `${50 + Math.cos(angle) * (14 + share * 30)}%`,
                    top: `${50 + Math.sin(angle) * (14 + share * 30)}%`,
                  }}
                />
              )
            })}
          </div>
          <p className="panel-note">Dots sit farther from the centre the larger the expected 5-day move. They show size, not direction.</p>
          <div className="opportunity-list">
            {radarRows.length ? (
              radarRows.map((row) => (
                <div className="opportunity-row" key={row.symbol}>
                  <div>
                    <strong>{row.symbol}</strong>
                    <span>{row.risk ?? 'Risk n/a'}</span>
                  </div>
                  <div>
                    <b>±{formatNumber(row.forecast?.expectedVolatilityPct)}%</b>
                    <em className="muted">5-day</em>
                  </div>
                  <small>80%: {formatRangePct(row.forecast?.lowPct, row.forecast?.highPct)}</small>
                </div>
              ))
            ) : (
              <StatePanel
                description={
                  predictionsQuery.loading
                    ? 'Forecasts are loading.'
                    : predictionsQuery.data?.data.reason ?? 'No volatility forecasts are published yet.'
                }
                title="No forecasts"
              />
            )}
          </div>
        </section>
      </div>

      <div className="dashboard-grid-secondary">
        <section className="command-panel ai-allocation-panel">
          <SectionHeader
            action={<DataStatus detail="Counted from the published forecasts. Low, Moderate and Elevated are terciles of forecast volatility among the tracked stocks." status={forecastStatus} />}
            eyebrow="Risk"
            title="Risk mix"
          />
          {rows.length ? (
            <div className="risk-mix">
              {(['Low', 'Moderate', 'Elevated'] as const).map((level) => (
                <div className="risk-mix-row" key={level}>
                  <span>{level}</span>
                  <div aria-hidden="true" className="risk-mix-bar">
                    <i className={`risk-${level.toLowerCase()}`} style={{ width: `${(risk[level] / rows.length) * 100}%` }} />
                  </div>
                  <b>{risk[level]}</b>
                </div>
              ))}
            </div>
          ) : (
            <StatePanel description="Risk levels appear once forecasts are published." title="No risk data" />
          )}
        </section>
        <section className="command-panel">
          <SectionHeader eyebrow="Alerts" title="Dashboard alerts" />
          <div className="stack-list">
            {dashboard.alerts.length ? (
              dashboard.alerts.map((alert) => (
                <div className="stack-item" key={alert.title}>
                  <div className="stack-item-title">{alert.title}</div>
                  <p>{alert.detail ?? alert.symbol}</p>
                </div>
              ))
            ) : (
              <StatePanel
                description="The dashboard feed reported no alerts. Alert rules are not available yet; see the Alerts page."
                title="No alerts reported"
              />
            )}
          </div>
        </section>
        <section className="command-panel">
          <SectionHeader action={<DataStatus status={marketStatus} />} eyebrow="Stocks" title="Stocks snapshot" />
          <div className="stack-list">
            {sampled.length ? (
              sampled.map((stock) => (
                <div className="stack-item" key={stock.symbol}>
                  <div className="stack-item-title">
                    {stock.symbol} <span className={toneForChange(stock.changePercent)}>{displayChange(stock.changePercent)}</span>
                  </div>
                  <p>Price {formatNumber(stock.price)}</p>
                </div>
              ))
            ) : (
              <StatePanel description="No priced stocks came with the dashboard feed. Headlines are on the News page." title="No snapshot" />
            )}
            {dashboard.news.map((item) => (
              <div className="stack-item" key={item.title}>
                <div className="stack-item-title">{item.title}</div>
                <p>{item.detail}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
