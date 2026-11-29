import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ChartConfiguration } from 'chart.js'
import { getSymbolForecast } from '../../api/forecasts'
import { getEmotionalState, getFuturesAnalysis, getResearchWithMeta } from '../../api/news'
import { getStockHistory, getStockWithMeta } from '../../api/stocks'
import { useAuth } from '../../auth/useAuth'
import { useQuery } from '../../query/useQuery'
import { useAlertsQuery, useDashboardQuery, useMarketNewsQuery, useScorecardQuery } from '../../query/sharedQueries'
import { normalizeInsight } from '../../pages/research/researchView'
import { statusFromPayload, statusFromProvenance } from '../../utils/dataStatus'
import { formatNumber, formatRate } from '../../utils/format'
import { LegacyChart } from '../LegacyChart'
import { DEMO_DETAIL, NO_BACKEND_DETAIL, SourceTag } from '../SourceTag'
import { useForecastRows } from '../useForecastRows'

type TopStock = { symbol?: string; price?: number; current_price?: number; change_percent?: number }

function signed(value?: number | null, digits = 2) {
  return value === undefined || value === null || !Number.isFinite(value) ? '--' : `${value >= 0 ? '+' : ''}${value.toFixed(digits)}%`
}

function Spark({ values, stroke = '#4fd1c5' }: { values: number[]; stroke?: string }) {
  if (values.length < 2) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const points = values.map((value, index) => `${(index / (values.length - 1)) * 100},${28 - ((value - min) / span) * 26}`).join(' ')
  return (
    <svg aria-hidden="true" height="30" preserveAspectRatio="none" viewBox="0 0 100 30" width="100%">
      <polyline fill="none" points={points} stroke={stroke} strokeWidth="1.5" />
    </svg>
  )
}

/** Shown where the reference file lost its markup and no template survived to rebuild it. */
function Lost({ what }: { what: string }) {
  return (
    <div className="nx-lost">
      <SourceTag detail={`The reference file (newresearchAI.html) is missing this markup ("Lines omitted"), so the original ${what} cannot be reproduced.`} status="unavailable" />
      {what}: layout not recoverable
    </div>
  )
}

export function ResearchDesk() {
  const { user } = useAuth()
  const dashboard = useDashboardQuery()
  const news = useMarketNewsQuery()
  const alerts = useAlertsQuery()
  const scorecard = useScorecardQuery()
  const { rows, status: forecastStatus } = useForecastRows()
  const [now, setNow] = useState(() => new Date())
  const [stateSymbol, setStateSymbol] = useState('')
  const [submitted, setSubmitted] = useState('')

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const data = (dashboard.data?.data ?? {}) as Record<string, unknown>
  const marketStatus = dashboard.data ? statusFromProvenance(dashboard.data.meta?.provenance) : 'unavailable'
  const indices = (Array.isArray(data.live_indices) ? data.live_indices : []) as Array<{ symbol?: string; name?: string; price?: number }>
  const nifty = indices.find((row) => row.symbol === '^NSEI' || String(row.name ?? '').toUpperCase().includes('NIFTY'))
  const topStocks = (Array.isArray(data.top_stocks) ? data.top_stocks : []) as TopStock[]
  const pricedTop = topStocks.filter((row) => (row.current_price ?? row.price) !== undefined)
  const portfolio = (data.portfolio ?? {}) as { positions?: unknown[]; account_metrics?: { total_value?: number } }
  const positions = Array.isArray(portfolio.positions) ? portfolio.positions : []
  const board = scorecard.data?.data
  const articles = news.data?.data.articles ?? []
  const newsStatus = articles.length ? statusFromProvenance(news.data?.meta?.provenance) : 'unavailable'
  const alertItems = alerts.data?.data.alerts ?? []

  const symbol = rows.find((row) => row.symbol === 'LT')?.symbol ?? rows[0]?.symbol ?? ''
  const forecast = rows.find((row) => row.symbol === symbol)
  const loadQuote = useCallback((signal: AbortSignal) => getStockWithMeta(symbol, { signal }), [symbol])
  const loadHistory = useCallback((signal: AbortSignal) => getStockHistory(symbol, { signal }), [symbol])
  const loadForecasts = useCallback((signal: AbortSignal) => getSymbolForecast(symbol, { signal }), [symbol])
  const loadResearch = useCallback((signal: AbortSignal) => getResearchWithMeta({ signal }), [])
  const quote = useQuery({ enabled: Boolean(symbol), key: ['stocks', 'quote', symbol], queryFn: loadQuote, retry: 1, staleMs: 30_000 })
  const history = useQuery({ enabled: Boolean(symbol), key: ['stocks', 'history', symbol], queryFn: loadHistory, retry: 1, staleMs: 300_000 })
  const forecastHistory = useQuery({ enabled: Boolean(symbol), key: ['forecasts', 'symbol', symbol], queryFn: loadForecasts, retry: 1, staleMs: 60_000 })
  const research = useQuery({ key: ['research', 'overview-meta'], queryFn: loadResearch, retry: 1, staleMs: 60_000 })
  const loadEmotion = useCallback((signal: AbortSignal) => getEmotionalState(submitted, { signal }), [submitted])
  const loadFutures = useCallback((signal: AbortSignal) => getFuturesAnalysis(submitted, { signal }), [submitted])
  const emotion = useQuery({ enabled: Boolean(submitted), key: ['research', 'emotional', submitted], queryFn: loadEmotion, retry: 1, staleMs: 60_000 })
  const futures = useQuery({ enabled: Boolean(submitted), key: ['research', 'futures', submitted], queryFn: loadFutures, retry: 1, staleMs: 60_000 })

  const quoteData = quote.data?.data
  const price = quoteData?.current_price ?? quoteData?.price
  const change = quoteData?.change_percent
  const quoteStatus = quoteData && price !== undefined ? statusFromProvenance(quote.data?.meta?.provenance) : 'unavailable'
  const bars = useMemo(() => history.data?.data.prices ?? [], [history.data])
  const closes = useMemo(() => bars.slice(-30).map((bar) => bar.close), [bars])
  const historyStatus = bars.length ? statusFromPayload(history.data?.data) : 'unavailable'
  const insights = (research.data?.data.aiinsights ?? []).map(normalizeInsight)
  const researchStatus = insights.length ? statusFromProvenance(research.data?.meta?.provenance) : 'unavailable'

  const miniConfig = useMemo<ChartConfiguration>(
    () => ({
      type: 'line',
      data: { labels: closes.map((_, index) => index + 1), datasets: [{ data: closes, borderColor: '#4ade80', borderWidth: 1.5, pointRadius: 0, tension: 0.4, fill: true, backgroundColor: 'rgba(74,222,128,0.15)' }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { display: false }, y: { display: false } } },
    }),
    [closes],
  )

  const pastForecasts = useMemo(() => [...(forecastHistory.data?.data.history ?? [])].reverse(), [forecastHistory.data])
  const predictionConfig = useMemo<ChartConfiguration>(
    () => ({
      type: 'line',
      data: {
        labels: pastForecasts.map((item) => item.as_of_date.slice(5)),
        datasets: [
          { label: 'AI Prediction (80% high)', data: pastForecasts.map((item) => item.ranges['80'].high_pct), borderColor: '#4fd1c5', backgroundColor: 'rgba(79,209,197,0.08)', borderWidth: 2, pointRadius: 3, pointBackgroundColor: '#4fd1c5', tension: 0.4, fill: false },
          { label: 'AI Prediction (80% low)', data: pastForecasts.map((item) => item.ranges['80'].low_pct), borderColor: 'rgba(79,209,197,0.55)', borderWidth: 1.5, pointRadius: 2, tension: 0.4, fill: false },
          { label: 'Reality', data: pastForecasts.map((item) => item.outcome?.realized_return_pct ?? null), borderColor: '#f0c040', borderWidth: 1.5, borderDash: [4, 3], pointRadius: 3, tension: 0.4, fill: false },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: true, labels: { color: '#888', font: { size: 10 }, boxWidth: 20 } },
          tooltip: { backgroundColor: '#1e1e1e', titleColor: '#4fd1c5', bodyColor: '#ccc', borderColor: '#333', borderWidth: 1 },
        },
        scales: {
          x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#666', font: { size: 10 } } },
          y: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#666', font: { size: 10 } } },
        },
      },
    }),
    [pastForecasts],
  )

  const initials = (user?.email ?? 'AV').slice(0, 2).toUpperCase()

  return (
    <div className="tab-content active" id="research">
      <div className="nx-research" id="researchContent">
        <div className="app-shell">
          <aside className="sidebar">
            <div className="sidebar-header">
              <div className="logo-mark">
                <svg fill="none" height="32" viewBox="0 0 32 32" width="32" aria-hidden="true">
                  <circle cx="16" cy="16" r="15" stroke="#f0c040" strokeWidth="1.5" />
                  <circle cx="16" cy="16" fill="#f0c040" opacity="0.15" r="10" />
                  <path d="M10 20 L14 12 L18 17 L22 10" fill="none" stroke="#f0c040" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
                  <circle cx="22" cy="10" fill="#f0c040" r="2" />
                </svg>
              </div>
              <div className="logo-text">
                <span className="logo-name">
                  NEXUS AI <span className="logo-quantum">QUANTUM</span>
                </span>
              </div>
              <button aria-label="Notifications (not available)" className="logo-bell" disabled title={NO_BACKEND_DETAIL} type="button">
                <svg fill="none" height="16" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="16" aria-hidden="true">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              </button>
            </div>

            <div className="sb-card sb-card--dashboard">
              <div className="sb-card-header">
                <div className="sb-card-icon sb-card-icon--yellow">
                  <svg fill="none" height="14" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="14" aria-hidden="true">
                    <rect height="7" width="7" x="3" y="3" />
                    <rect height="7" width="7" x="14" y="3" />
                    <rect height="7" width="7" x="14" y="14" />
                    <rect height="7" width="7" x="3" y="14" />
                  </svg>
                </div>
                <span className="sb-card-title">Dashboard</span>
                <span className="sb-stat-green">{rows.length ? `+ ${rows.length}` : '--'}</span>
                <span className="sb-badge-green">--</span>
              </div>
              <div className="sb-row">
                <div className="sb-row-icon">
                  <svg fill="none" height="12" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="12" aria-hidden="true">
                    <rect height="14" rx="2" width="20" x="2" y="3" />
                    <line x1="8" x2="16" y1="21" y2="21" />
                    <line x1="12" x2="12" y1="17" y2="21" />
                  </svg>
                </div>
                <span className="sb-row-label">Total Positions</span>
                <span className="sb-row-val">{user ? positions.length : '--'}</span>
                <span className="sb-row-pct">--</span>
              </div>
              <div className="sb-row">
                <div className="sb-row-icon">
                  <svg fill="none" height="12" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" width="12" aria-hidden="true">
                    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                  </svg>
                </div>
                <span className="sb-row-label">Model Accuracy</span>
                <div className="sb-row-right">
                  <span className="sb-tag">{board?.coverage ? formatRate(board.coverage.observed_80) : 'UVC'}</span>
                  {board?.coverage ? <SourceTag detail="80% range hit rate on scored forecasts." status="estimated" /> : <SourceTag detail={DEMO_DETAIL} status="demo" />}
                </div>
              </div>
            </div>

            <div className="sb-card sb-card--chart">
              <div className="sb-chart-header">
                <div className="sb-chart-badge">{nifty?.price !== undefined ? `${nifty.name ?? 'NIFTY 50'} • ${formatNumber(nifty.price)}` : 'Goal 🎯'}</div>
                <div className="sb-chart-stats">
                  <span className="sb-chart-pct">{symbol || '--'}</span>
                  <span className="sb-chart-change-pos">{signed(change)}</span>
                </div>
              </div>
              <div className="sb-chart-wrap" style={{ height: '50px' }}>
                {closes.length > 1 ? <LegacyChart config={miniConfig} label={`${symbol} last 30 daily closes`} /> : null}
              </div>
              <div className="sb-chart-footer">
                <span className="sb-chart-price">{price === undefined ? '--' : formatNumber(price)}</span>
                <div className="sb-chart-tags">
                  <span className="sb-tag-sm">30D</span>
                  {closes.length > 1 ? <SourceTag status={historyStatus} /> : null}
                </div>
              </div>
            </div>

            <div className="sb-section">
              <div className="sb-section-header">
                <div className="sb-section-icon">
                  <svg fill="none" height="14" stroke="#4fd1c5" strokeWidth="2" viewBox="0 0 24 24" width="14" aria-hidden="true">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83" />
                  </svg>
                </div>
                <span className="sb-section-title">AI SEABSISE</span>
                <button className="sb-section-minus" disabled type="button">–</button>
              </div>
              <div className="sb-section-row">
                <span className="sb-section-label">Total Predictions</span>
                <span className="sb-val-cyan">{rows.length || '--'}</span>
              </div>
              <div className="sb-section-row">
                <span className="sb-section-label">Model Accuracy</span>
                <span className="sb-val-cyan">{board?.coverage ? formatRate(board.coverage.observed_80) : '--'}</span>
                <span className="sb-badge-gray">{board ? `(${board.scored_forecasts ?? 0} scored)` : '(--)'}</span>
              </div>
              <div className="sb-section-row">
                <span className="sb-section-label">Commodities</span>
                <span className="sb-val-green">--</span>
                <SourceTag detail={NO_BACKEND_DETAIL} status="unavailable" />
              </div>
            </div>

            <div className="sb-section">
              <div className="sb-section-header">
                <span className="sb-section-title">AI Mark Snapshot</span>
                <SourceTag detail={DEMO_DETAIL} status="demo" />
                <button className="sb-btn-how" disabled type="button">HOW</button>
              </div>
              <div className="sb-section-row">
                <span className="sb-section-label">Monal Accuracy</span>
                <span className="sb-val-green-dot">--</span>
              </div>
              <div className="sb-section-row">
                <span className="sb-section-label">AI Deerage.tny+</span>
                <div id="sparkMini">
                  <Spark values={closes.slice(-10)} />
                </div>
              </div>
              <div className="sb-section-row">
                <span className="sb-section-label">AI Self-Learning</span>
                <span className="sb-badge-cyan">Cycle: --</span>
                <div className="sb-progress-dots" aria-hidden="true">
                  <span className="dot dot--green" />
                  <span className="dot dot--green" />
                  <span className="dot dot--green" />
                  <span className="dot dot--gray" />
                </div>
              </div>
            </div>

            <div className="sb-card sb-card--sync">
              <div className="sb-sync-row">
                <span className="sb-sync-label">Sync-Updating</span>
                <div className="sb-sync-bar">
                  <div className="sb-sync-fill" style={{ width: dashboard.loading ? '30%' : dashboard.data ? '100%' : '0%' }} />
                </div>
              </div>
            </div>
            <div className="sb-card sb-card--selflearn">
              <div className="sb-selflearn-row">
                <span className="sb-section-title">AI Self-Learning</span>
                <SourceTag detail="There is no self-learning loop. Forecasts are refitted once a day by a scheduled job." status="unavailable" />
              </div>
            </div>
            <div className="sb-card sb-card--roverve">
              <div className="sb-roverve-row">
                <span className="sb-roverve-label">
                  A:Roverve <span className="sb-new-badge">NEW</span>
                </span>
                <SourceTag detail={DEMO_DETAIL} status="demo" />
              </div>
            </div>
            <div className="sb-bottom-btns">
              <button className="sb-bottom-btn sb-bottom-btn--active" disabled type="button">Self-Updating</button>
              <button className="sb-bottom-btn" disabled type="button">AI Self-Learning</button>
            </div>
          </aside>

          <div className="main-area">
            <header className="topbar">
              <div className="topbar-left">
                <div className="tb-ip-badge">
                  <span className="tb-ip">
                    {dashboard.data ? 'API' : '--'} <span className="tb-port">{dashboard.data?.elapsedMs !== undefined ? `/${dashboard.data.elapsedMs}ms` : ''}</span>
                  </span>
                </div>
                <div className="tb-sep" />
                <div className="tb-export">
                  <span>{marketStatus === 'live' ? 'Live market feed' : `Market feed: ${marketStatus}`}</span>
                </div>
              </div>
              <div className="topbar-right">
                <div className="tb-notif">
                  <span className="tb-notif-text">{alertItems.length ? `${alertItems.length} alerts` : 'No alerts'}</span>
                  <div className="tb-date-chip" id="liveClock">
                    {now.toLocaleString('en-IN', { day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' })}
                  </div>
                </div>
                <div className="tb-avatar" title={user?.email ?? 'Not signed in'}>
                  {initials}
                </div>
              </div>
            </header>

            <div className="content-grid">
              <div className="row-1">
                <div className="card card--welcome">
                  <div className="welcome-header">
                    <div>
                      <div className="welcome-greeting">Research AI</div>
                      <div className="welcome-title">
                        {symbol || '--'} {price === undefined ? '' : `₹${formatNumber(price)}`}{' '}
                        <span className={change === undefined ? undefined : change >= 0 ? 'change-pos' : 'change-neg'}>{signed(change)}</span>
                        {quote.loading ? null : <SourceTag status={quoteStatus} />}
                      </div>
                    </div>
                    <div className="market-meta-badges">
                      <span className="status-badge status--hold">{forecast?.signal ?? 'NEUTRAL'}</span>
                      {forecast?.risk ? <span className="status-badge status--hold">{forecast.risk.toUpperCase()} RISK</span> : null}
                    </div>
                  </div>
                  <div className="gauge-section">
                    <div className="gauge-labels">
                      <div className="gauge-item">
                        <div className="gauge-label">Expected 5-day move</div>
                        <div className="gauge-big-val">{forecast?.forecast ? `±${formatNumber(forecast.forecast.expectedVolatilityPct)}%` : '--'}</div>
                      </div>
                      <div className="gauge-item">
                        <div className="gauge-label">80% range</div>
                        <div className="gauge-val gauge-val--green">{signed(forecast?.forecast?.highPct, 1)}</div>
                        <div className="gauge-val gauge-val--red">{signed(forecast?.forecast?.lowPct, 1)}</div>
                      </div>
                      <div className="gauge-item">
                        <div className="gauge-label">
                          Sentiment <SourceTag detail="The news feed provides no sentiment scores." status="unavailable" />
                        </div>
                        <div className="gauge-val gauge-val--orange">--</div>
                      </div>
                    </div>
                    {forecast?.forecast ? <SourceTag detail="Volatility forecast for the next 5 trading days." status={forecastStatus} /> : null}
                  </div>
                </div>

                <div className="card card--portfolio">
                  <h3 className="card-title">
                    Portfolio Analytics
                    {user && portfolio.account_metrics?.total_value !== undefined ? <SourceTag detail="Valued at your average buy price." status="estimated" /> : null}
                  </h3>
                  <div className="portfolio-kpi">
                    <span className="kpi-label">Portfolio Value</span>
                    <span className="kpi-value--large" id="portfolioVal">
                      {user && portfolio.account_metrics?.total_value !== undefined ? `₹ ${formatNumber(portfolio.account_metrics.total_value)}` : '--'}
                    </span>
                  </div>
                  <div className="portfolio-divider" />
                  <div className="portfolio-row">
                    <span className="kpi-label">Active Positions</span>
                    <div className="kpi-right">
                      <span className="kpi-mid">{user ? positions.length : '--'}</span>
                    </div>
                  </div>
                  <div className="portfolio-divider" />
                  <div className="portfolio-row">
                    <span className="kpi-label">
                      VaR 95% <SourceTag detail={NO_BACKEND_DETAIL} status="unavailable" />
                    </span>
                    <div className="kpi-right">
                      <span className="kpi-red-lg">--</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="row-2">
                <div className="card card--prediction">
                  <div className="prediction-header">
                    <h3 className="card-title">
                      AI Prediction vs Reality
                      <SourceTag
                        detail={`${symbol}: forecast 80% range for each day, and the realised 5-day return once known. (The old page drew a made-up "Reality" line.)`}
                        status={pastForecasts.length ? 'estimated' : 'unavailable'}
                      />
                    </h3>
                    <div className="pred-controls">
                      <button className="pred-btn pred-btn--active" type="button">5D</button>
                    </div>
                  </div>
                  <div className="chart-container" style={{ height: '200px' }}>
                    {pastForecasts.length ? (
                      <LegacyChart config={predictionConfig} label={`${symbol} forecast range against realised return`} />
                    ) : (
                      <div className="nx-chart-empty">{forecastHistory.loading ? 'Loading…' : 'No forecast history yet.'}</div>
                    )}
                  </div>
                </div>

                <div className="card card--portfolio2">
                  <div className="p2-header">
                    <h3 className="card-title">Portfolio Analytics</h3>
                    <span className="p2-stat">{rows.length ? `↑ ${rows.length}` : '--'}</span>
                  </div>
                  <div className="p2-section">
                    <div className="p2-row">
                      <span className="p2-label">
                        MOTI DIRECTIOCACY <SourceTag detail="No directional-accuracy metric: no directional model is published." status="unavailable" />
                      </span>
                      <span className="p2-val">--</span>
                    </div>
                    <div className="p2-tabs">
                      <div className="p2-tab p2-tab--active">
                        <span className="p2-tab-label">Low</span>
                        <span className="p2-tab-bars">{rows.filter((row) => row.risk === 'Low').length}</span>
                      </div>
                      <div className="p2-tab">
                        <span className="p2-tab-label">Moderate</span>
                        <span className="p2-tab-bars">{rows.filter((row) => row.risk === 'Moderate').length}</span>
                      </div>
                      <div className="p2-tab p2-tab--orange">
                        <span className="p2-tab-label">Elevated</span>
                        <span className="p2-tab-bars">{rows.filter((row) => row.risk === 'Elevated').length}</span>
                      </div>
                    </div>
                  </div>
                  <div className="p2-divider" />
                  <div className="p2-section">
                    <div className="p2-row">
                      <span className="p2-label">
                        Risk mix <SourceTag detail="Number of tracked stocks at each forecast volatility level." status={rows.length ? forecastStatus : 'unavailable'} />
                      </span>
                    </div>
                    <div className="p2-val-row">
                      <div className="p2-sparkline" id="p2Spark">
                        <Spark values={closes} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="row-3">
                <div className="card card--news">
                  <div className="news-header">
                    <h3 className="card-title">
                      News Sentiment &amp; Event Impact
                      <SourceTag status={newsStatus} />
                    </h3>
                    <span className="news-dropdown">Live Feed ▾</span>
                  </div>
                  {articles.slice(0, 2).map((article, index) => (
                    <div className={index === 0 ? 'news-item' : 'news-item news-item--secondary'} key={`${article.title}-${index}`}>
                      <div className={index === 0 ? 'news-item-icon' : 'news-item-icon news-icon--blue'} aria-hidden="true">
                        {index === 0 ? '📰' : '💧'}
                      </div>
                      <div className="news-item-content">
                        <div className="news-item-source">{article.title || 'Live Market Update'}</div>
                        <div className="news-item-desc">{String(article.description ?? article.summary ?? '')}</div>
                        <div className="news-item-meta">
                          <span className="news-sentiment-pos">{article.source || 'Live Feed'}</span>
                          <span className="news-age">{article.published_at ? new Date(String(article.published_at)).toLocaleTimeString() : ''}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                  {!articles.length ? <div className="news-item-desc">{news.loading ? 'Loading news…' : 'No news available.'}</div> : null}
                </div>

                <div className="card card--alerts">
                  <div className="alerts-header">
                    <h3 className="card-title">
                      Smart Alerts
                      <SourceTag detail="No alert rule engine exists yet." status={alertItems.length ? statusFromProvenance(alerts.data?.meta?.provenance) : 'unavailable'} />
                    </h3>
                    <span className="alerts-count">{alertItems.length ? `▲ ${alertItems.length} Active` : '--'}</span>
                  </div>
                  {(alertItems.length ? alertItems.slice(0, 3) : [null, null, null]).map((alert, index) => (
                    <div className="alert-item" key={index}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '2px' }}>
                        <span className={alert?.triggered ? 'alert-dot alert-dot--red' : 'alert-dot alert-dot--yellow'} />
                        <span className="alert-title">{alert ? `${alert.symbol ?? ''} ${String(alert.condition ?? '').toUpperCase()}` : '--'}</span>
                      </div>
                      <div className="alert-desc" style={{ paddingLeft: '16px' }}>
                        {alert ? (alert.triggered ? 'Triggered live market condition.' : 'Active live market condition.') : '--'}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="card card--scenario">
                  <div className="scenario-header">
                    <h3 className="card-title">
                      ScenarioLab <SourceTag detail="Scenario runs and stress tests are not implemented. The rows list real stocks and their day change." status="demo" />
                    </h3>
                  </div>
                  <p className="scenario-desc">Run new scenarios or stress tests.</p>
                  {(pricedTop.length ? pricedTop.slice(0, 3) : [null, null, null]).map((stock, index) => (
                    <div className={index === 0 ? 'scenario-item scenario-item--active' : 'scenario-item'} key={index}>
                      <div className="scenario-bar-icon" aria-hidden="true">↗</div>
                      <div className="scenario-name">{stock?.symbol ?? 'Live Scenario'}</div>
                      <div className="scenario-actions">
                        <button className="sa-btn sa-btn--green" disabled type="button">
                          {signed(stock?.change_percent)}
                        </button>
                        <button className="sa-btn" disabled type="button">
                          LIVE
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="row-4">
                <div className="card card--stocks">
                  <h3 className="card-title">
                    Top Stocks <SourceTag status={pricedTop.length ? marketStatus : 'unavailable'} />
                  </h3>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Symbol</th>
                        <th>Price</th>
                        <th>AI Signal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pricedTop.slice(0, 3).map((row) => (
                        <tr key={row.symbol}>
                          <td className="sym-cell sym--teal">{row.symbol || '--'}</td>
                          <td className="price-cell">₹{formatNumber(row.current_price ?? row.price)}</td>
                          <td>
                            <span className={Number(row.change_percent || 0) >= 0 ? 'change-pos' : 'change-neg'}>{signed(row.change_percent)}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="card card--fx">
                  <h3 className="card-title">
                    Top FX Pairs <SourceTag detail={NO_BACKEND_DETAIL} status="unavailable" />
                  </h3>
                  <table className="data-table">
                    <tbody>
                      <tr>
                        <td className="sym-cell">--</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="card card--bullion">
                  <h3 className="card-title">
                    Bullion &amp; Commodities <SourceTag detail={NO_BACKEND_DETAIL} status="unavailable" />
                  </h3>
                  <table className="data-table">
                    <tbody>
                      <tr>
                        <td className="sym-cell">--</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="card card--scenarioticker">
                  <Lost what="Scenario ticker" />
                </div>
              </div>

              <div className="row-4">
                <div className="card" style={{ gridColumn: '1 / -1' }}>
                  <h3 className="card-title">
                    Research Insights <SourceTag detail="Generated from the published volatility forecasts and scorecard." status={researchStatus} />
                  </h3>
                  {insights.length ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '10px' }}>
                      {insights.map((insight, index) => (
                        <div className="news-item" key={index}>
                          <div className="news-item-content">
                            <div className="news-item-source">{String(insight.insight ?? '')}</div>
                            <div className="news-item-desc">{String(insight.description ?? '')}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="news-item-desc">{research.loading ? 'Loading research…' : research.data?.data.message ?? 'No research insights yet.'}</div>
                  )}
                </div>
              </div>

              <div className="row-4">
                <div className="card" style={{ gridColumn: '1 / -1' }}>
                  <h3 className="card-title">Symbol State &amp; Futures</h3>
                  <form
                    onSubmit={(event) => {
                      event.preventDefault()
                      setSubmitted(stateSymbol.trim().toUpperCase())
                    }}
                    style={{ display: 'flex', gap: '8px', margin: '8px 0' }}
                  >
                    <label className="nx-sr-only" htmlFor="research-symbol">
                      Stock symbol
                    </label>
                    <input
                      id="research-symbol"
                      onChange={(event) => setStateSymbol(event.target.value)}
                      placeholder="RELIANCE, INFY..."
                      style={{ flex: 1, background: 'var(--surface-2)', border: '1px solid var(--border)', color: 'var(--text)', padding: '6px 10px', borderRadius: '6px' }}
                      value={stateSymbol}
                    />
                    <button className="pred-btn pred-btn--active" type="submit">
                      Load
                    </button>
                  </form>
                  {submitted ? (
                    <div className="news-item-desc">
                      {emotion.loading || futures.loading
                        ? `Loading ${submitted}…`
                        : `Emotional state: ${String((emotion.data as Record<string, unknown> | undefined)?.status ?? (emotion.error ? 'error' : 'unavailable'))} · Futures: ${String((futures.data as Record<string, unknown> | undefined)?.status ?? (futures.error ? 'error' : 'unavailable'))}`}{' '}
                      <SourceTag detail="These research endpoints exist but return no analysis yet." status="unavailable" />
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
