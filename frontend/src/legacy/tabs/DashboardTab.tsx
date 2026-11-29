import { useCallback, useMemo, useState } from 'react'
import type { ChartConfiguration } from 'chart.js'
import { getSymbolForecast } from '../../api/forecasts'
import { useAuth } from '../../auth/useAuth'
import { useQuery } from '../../query/useQuery'
import { useDashboardQuery, useForecastsQuery, useScorecardQuery } from '../../query/sharedQueries'
import { statusFromProvenance } from '../../utils/dataStatus'
import { formatNumber, formatRate } from '../../utils/format'
import type { StockSearchResult } from '../../types/stock'
import { LegacyChart } from '../LegacyChart'
import { NO_BACKEND_DETAIL, SourceTag } from '../SourceTag'
import { useForecastRows } from '../useForecastRows'

type Position = { symbol?: string; quantity?: number; avg_price?: number; current_price?: number; market_value?: number }
type TopStock = { symbol?: string; price?: number; current_price?: number; change_percent?: number; data_quality?: string }

const PALETTE = ['#39FF14', '#00FFFF', '#FFFF00', '#FF1493', '#BF00FF', '#00E5FF']
const COST_BASIS_DETAIL = 'Valued at your average buy price. Live market prices are not applied to holdings yet.'

function inr(value?: number) {
  return value === undefined || !Number.isFinite(value) ? '--' : `₹${value.toFixed(2)}`
}

export function DashboardTab({ onAnalyze }: { onAnalyze: (stock: StockSearchResult) => void }) {
  const { user } = useAuth()
  const dashboard = useDashboardQuery()
  const forecasts = useForecastsQuery()
  const scorecard = useScorecardQuery()
  const { rows, status: forecastStatus, reason, universe } = useForecastRows()
  const [exchange, setExchange] = useState('')
  const [sector, setSector] = useState('')

  const data = (dashboard.data?.data ?? {}) as Record<string, unknown>
  const marketStatus = dashboard.data ? statusFromProvenance(dashboard.data.meta?.provenance) : 'unavailable'
  const portfolio = (data.portfolio ?? {}) as { positions?: Position[]; account_metrics?: Record<string, number> }
  const positions = useMemo(() => (Array.isArray(portfolio.positions) ? portfolio.positions : []), [portfolio.positions])
  const totalValue = portfolio.account_metrics?.total_value
  const topStocks = useMemo(() => {
    const map = new Map<string, TopStock>()
    for (const stock of (Array.isArray(data.top_stocks) ? data.top_stocks : []) as TopStock[]) {
      if (stock.symbol) map.set(stock.symbol, stock)
    }
    return map
  }, [data.top_stocks])
  const board = scorecard.data?.data

  // ---------------------------------------------------------------- recommendations table
  const sectors = useMemo(
    () => [...new Set((universe.data?.data ?? []).map((stock) => stock.sector).filter(Boolean) as string[])].sort(),
    [universe.data],
  )
  const tableRows = rows.filter((row) => (!exchange || exchange === 'NSE') && (!sector || row.sector === sector))

  // ---------------------------------------------------------------- prediction vs reality chart
  const chartSymbol = rows[0]?.symbol ?? ''
  const loadHistory = useCallback((signal: AbortSignal) => getSymbolForecast(chartSymbol, { signal }), [chartSymbol])
  const history = useQuery({ enabled: Boolean(chartSymbol), key: ['forecasts', 'symbol', chartSymbol], queryFn: loadHistory, retry: 1, staleMs: 60_000 })
  const historyRows = useMemo(() => [...(history.data?.data.history ?? [])].reverse(), [history.data])
  const matured = historyRows.filter((item) => item.outcome)
  const predictionConfig = useMemo<ChartConfiguration>(
    () => ({
      type: 'line',
      data: {
        labels: historyRows.map((item) => item.as_of_date.slice(5)),
        datasets: [
          {
            label: '80% range (high)',
            data: historyRows.map((item) => item.ranges['80'].high_pct),
            borderColor: '#39FF14',
            backgroundColor: 'rgba(57, 255, 20, 0.1)',
            tension: 0.4,
          },
          {
            label: '80% range (low)',
            data: historyRows.map((item) => item.ranges['80'].low_pct),
            borderColor: '#FF1493',
            backgroundColor: 'rgba(255, 20, 147, 0.1)',
            tension: 0.4,
          },
          {
            label: 'Reality (5-day return %)',
            data: historyRows.map((item) => item.outcome?.realized_return_pct ?? null),
            borderColor: '#00FFFF',
            backgroundColor: 'rgba(0, 255, 255, 0.1)',
            tension: 0.4,
            borderDash: [5, 5],
            spanGaps: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: '#ffffff', boxWidth: 12, font: { size: 9 } } } },
        scales: {
          y: { ticks: { color: '#8b949e' }, grid: { color: 'rgba(255, 255, 255, 0.1)' } },
          x: { ticks: { color: '#8b949e' }, grid: { color: 'rgba(255, 255, 255, 0.1)' } },
        },
      },
    }),
    [historyRows],
  )

  // ---------------------------------------------------------------- allocation chart
  const sectorOf = useMemo(() => {
    const map = new Map<string, string>()
    for (const stock of universe.data?.data ?? []) map.set(stock.symbol, stock.sector || 'Others')
    return map
  }, [universe.data])
  const allocation = useMemo(() => {
    const totals = new Map<string, number>()
    for (const position of positions) {
      const value = Number(position.market_value ?? Number(position.quantity ?? 0) * Number(position.avg_price ?? 0))
      if (!(value > 0)) continue
      const key = sectorOf.get(String(position.symbol ?? '').toUpperCase()) ?? 'Others'
      totals.set(key, (totals.get(key) ?? 0) + value)
    }
    const entries = [...totals.entries()].sort((a, b) => b[1] - a[1])
    const top = entries.slice(0, 4)
    const others = entries.slice(4).reduce((sum, [, value]) => sum + value, 0)
    return others > 0 ? [...top, ['Others', others] as [string, number]] : top
  }, [positions, sectorOf])
  const allocationConfig = useMemo<ChartConfiguration>(
    () => ({
      type: 'doughnut',
      data: {
        labels: allocation.map(([name]) => name),
        datasets: [{ data: allocation.map(([, value]) => Number(value.toFixed(2))), backgroundColor: allocation.map((_, i) => PALETTE[i % PALETTE.length]), borderWidth: 0 }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom', labels: { color: '#ffffff' } } } },
    }),
    [allocation],
  )

  return (
    <div className="tab-content active" id="dashboard">
      <div className="metrics-grid">
        <article className="metric-card" data-metric="portfolioValue">
          <h3>
            Portfolio Value
            {user && totalValue !== undefined ? <SourceTag detail={COST_BASIS_DETAIL} status="estimated" /> : null}
          </h3>
          <div className="main-value" id="portfolioValue">
            {dashboard.loading ? 'Loading…' : !user ? 'Sign in' : totalValue === undefined ? '--' : `₹${formatNumber(totalValue)}`}
          </div>
          <div className="change" id="portfolioChange">
            {user ? `${positions.length} holdings at cost` : 'Sign in to load your portfolio'}
          </div>
          <div className="additional-metrics">
            <span>
              Day P&amp;L: <strong className="text-success" id="dayPnl">--</strong>
              <SourceTag detail="Needs live valuation of holdings, which the backend does not do yet." status="unavailable" />
            </span>
            <span>
              Risk: <strong className="risk-low" id="riskLevel">--</strong>
              <SourceTag detail={NO_BACKEND_DETAIL} status="unavailable" />
            </span>
          </div>
        </article>

        <article className="metric-card" data-metric="activePositions">
          <h3>Active Positions</h3>
          <div className="main-value" id="activePositions">
            {dashboard.loading ? 'Loading…' : user ? positions.length : '--'}
          </div>
          <div className="change positive" id="positionsChange">
            {user ? 'Open holdings' : 'Sign in to load your portfolio'}
          </div>
          <div className="additional-metrics">
            <span>
              Winners: <strong id="winners">--</strong>
            </span>
            <span>
              Losers: <strong id="losers">--</strong>
              <SourceTag detail="Needs live valuation of holdings, which the backend does not do yet." status="unavailable" />
            </span>
          </div>
        </article>

        <article className="metric-card" data-metric="aiPredictions">
          <h3>
            AI Predictions
            <SourceTag detail="Published 5-day volatility forecasts. They estimate how far prices may move, not the direction." status={forecastStatus} />
          </h3>
          <div className="main-value" id="aiPredictions">
            {forecasts.loading ? 'Loading…' : forecasts.data?.data.forecasts?.length ? forecasts.data.data.forecasts.length : '--'}
          </div>
          <div className="change positive" id="accuracyRate">
            {board?.coverage ? `${formatRate(board.coverage.observed_80)} inside 80% range` : `Scored: ${board?.scored_forecasts ?? 0} of ${board?.min_for_verdict ?? 60} needed`}
          </div>
          <div className="additional-metrics">
            <span>
              Models: <strong id="totalModels">{forecasts.data?.data.model_version ? 3 : '--'}</strong>
            </span>
            <span>
              Updates: <strong>Daily</strong>
            </span>
          </div>
        </article>
      </div>

      <div className="charts-grid">
        <section className="chart-card">
          <h3>
            AI Predictions vs Reality (1D, 3M, 6M)
            <SourceTag
              detail={`Only the 5-day horizon exists. Lines show the forecast 80% range for ${chartSymbol || 'the first stock'}; Reality appears once each forecast's 5 days have passed (${matured.length} so far).`}
              status={historyRows.length ? 'estimated' : 'unavailable'}
            />
          </h3>
          {historyRows.length ? (
            <LegacyChart config={predictionConfig} label={`${chartSymbol} forecast 80% range against realised 5-day return`} />
          ) : (
            <div className="nx-chart-empty">{history.loading ? 'Loading forecast history…' : 'No forecast history yet.'}</div>
          )}
        </section>
        <section className="chart-card">
          <h3>
            Portfolio Allocation
            {allocation.length ? <SourceTag detail={COST_BASIS_DETAIL} status="estimated" /> : null}
          </h3>
          {allocation.length ? (
            <LegacyChart config={allocationConfig} label="Portfolio allocation by sector, at cost" />
          ) : (
            <div className="nx-chart-empty">{user ? 'No holdings yet. Add one on the Portfolio tab.' : 'Sign in on the Portfolio tab to see your allocation.'}</div>
          )}
        </section>
      </div>

      <section className="table-card">
        <div className="table-header">
          <h3>
            AI Stock Recommendations
            <SourceTag detail="Rows are the published volatility forecasts. There is no buy/sell signal: tests found no reliable directional edge." status={forecastStatus} />
          </h3>
          <div className="table-controls">
            <select aria-label="Exchange filter" id="exchangeFilter" onChange={(event) => setExchange(event.target.value)} value={exchange}>
              <option value="">All Exchanges</option>
              <option value="NSE">NSE</option>
              <option value="BSE">BSE</option>
            </select>
            <select aria-label="Sector filter" id="sectorFilter" onChange={(event) => setSector(event.target.value)} value={sector}>
              <option value="">All Sectors</option>
              {sectors.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="table-container">
          <table id="stocksTable">
            <caption className="nx-sr-only">AI stock recommendations with price, change, signal and forecast range</caption>
            <thead>
              <tr>
                <th>Symbol</th>
                <th>Name</th>
                <th>Price</th>
                <th>Change</th>
                <th>
                  Volume <SourceTag detail={NO_BACKEND_DETAIL} status="unavailable" />
                </th>
                <th>AI Signal</th>
                <th>
                  Confidence <SourceTag detail="Forecasts carry no confidence score by design." status="unavailable" />
                </th>
                <th>
                  Target <SourceTag detail="No price target. Shown instead: the 80% range for the next 5 trading days." status="estimated" />
                </th>
                <th>
                  AI Size % <SourceTag detail={NO_BACKEND_DETAIL} status="unavailable" />
                </th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody id="stocksTableBody">
              {tableRows.length ? (
                tableRows.map((row) => {
                  const quote = topStocks.get(row.symbol)
                  const livePrice = quote?.current_price ?? quote?.price
                  const change = quote?.change_percent
                  return (
                    <tr className="nx-click" key={row.symbol} onClick={() => onAnalyze({ symbol: row.symbol, name: row.name })}>
                      <td>
                        <div className="stock-symbol">{row.symbol}</div>
                        <div className="exchange">NSE</div>
                      </td>
                      <td>
                        <div className="company-name">{row.name ?? row.symbol}</div>
                      </td>
                      <td className="price">
                        {inr(livePrice ?? row.price)}
                        {livePrice === undefined ? <SourceTag detail="Last daily close stored with the forecast." status="cached" /> : marketStatus !== 'live' ? <SourceTag status={marketStatus} /> : null}
                      </td>
                      <td className={change === undefined ? 'change' : `change ${change >= 0 ? 'positive' : 'negative'}`}>
                        {change === undefined ? '--' : `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`}
                      </td>
                      <td className="volume">--</td>
                      <td>
                        <span className="prediction-badge hold">{row.signal}</span>
                      </td>
                      <td className="confidence">
                        <div className="confidence-bar">
                          <div className="confidence-fill" style={{ width: '0%' }} />
                        </div>
                        <div className="confidence-value">--</div>
                      </td>
                      <td className="target-price">
                        {row.forecast?.lowPrice === undefined ? '--' : `₹${formatNumber(row.forecast.lowPrice)} – ₹${formatNumber(row.forecast.highPrice)}`}
                      </td>
                      <td className="ai-size" style={{ fontWeight: 'bold', color: 'var(--electric-yellow)' }}>
                        --
                      </td>
                      <td>
                        <button
                          className="btn-detail"
                          onClick={(event) => {
                            event.stopPropagation()
                            onAnalyze({ symbol: row.symbol, name: row.name })
                          }}
                          type="button"
                        >
                          Analyze
                        </button>
                      </td>
                    </tr>
                  )
                })
              ) : (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '2rem' }}>
                    {rows.length ? 'No stocks match these filters.' : reason ?? 'Loading live AI predictions…'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
