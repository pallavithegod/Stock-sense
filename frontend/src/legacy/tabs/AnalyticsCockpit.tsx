import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { getStockHistory, getStockWithMeta } from '../../api/stocks'
import { useQuery } from '../../query/useQuery'
import { useDashboardQuery } from '../../query/sharedQueries'
import { statusFromPayload, statusFromProvenance } from '../../utils/dataStatus'
import { formatNumber } from '../../utils/format'
import { riskCounts } from '../../utils/rangeFormat'
import { cockpitGeometry, H, VOLUME_BOTTOM, W } from '../cockpitGeometry'
import { DEMO_DETAIL, NO_BACKEND_DETAIL, SourceTag } from '../SourceTag'
import { useForecastRows } from '../useForecastRows'

const TIMEFRAMES = [
  { label: '1D', bars: 0 },
  { label: '1W', bars: 5 },
  { label: '1M', bars: 21 },
  { label: '3M', bars: 63 },
  { label: '1Y', bars: 252 },
] as const
type Timeframe = (typeof TIMEFRAMES)[number]['label']

function istClock(now: Date) {
  return now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' })
}

export function AnalyticsCockpit({ onClose, onSearch }: { onClose: () => void; onSearch: () => void }) {
  const { rows, status: forecastStatus } = useForecastRows()
  const dashboard = useDashboardQuery()
  const [chosen, setChosen] = useState('')
  const [timeframe, setTimeframe] = useState<Timeframe>('3M')
  const [now, setNow] = useState(() => new Date())
  const rootRef = useRef<HTMLDivElement>(null)

  // Full-window view like the standalone legacy cockpit: take focus, close on Escape.
  useEffect(() => {
    rootRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const symbol = chosen || rows.find((row) => row.symbol === 'LT')?.symbol || rows[0]?.symbol || ''
  const forecast = rows.find((row) => row.symbol === symbol)
  const loadQuote = useCallback((signal: AbortSignal) => getStockWithMeta(symbol, { signal }), [symbol])
  const loadHistory = useCallback((signal: AbortSignal) => getStockHistory(symbol, { signal }), [symbol])
  const quote = useQuery({ enabled: Boolean(symbol), key: ['stocks', 'quote', symbol], queryFn: loadQuote, retry: 1, staleMs: 30_000 })
  const history = useQuery({ enabled: Boolean(symbol), key: ['stocks', 'history', symbol], queryFn: loadHistory, retry: 1, staleMs: 300_000 })

  const quoteData = quote.data?.data
  const price = quoteData?.current_price ?? quoteData?.price
  const change = quoteData?.change_percent
  const quoteStatus = quoteData && price !== undefined ? statusFromProvenance(quote.data?.meta?.provenance) : 'unavailable'
  const marketStatus = dashboard.data ? statusFromProvenance(dashboard.data.meta?.provenance) : 'unavailable'

  const allBars = useMemo(() => history.data?.data.prices ?? [], [history.data])
  const barsWanted = TIMEFRAMES.find((item) => item.label === timeframe)?.bars ?? 63
  const bars = useMemo(() => (barsWanted ? allBars.slice(-barsWanted) : []), [allBars, barsWanted])
  const historyStatus = allBars.length ? statusFromPayload(history.data?.data) : 'unavailable'
  const geometry = useMemo(
    () => cockpitGeometry(bars, { low: forecast?.forecast?.lowPrice, high: forecast?.forecast?.highPrice }),
    [bars, forecast],
  )

  // Market radar: average expected 5-day move per sector, from the published forecasts.
  const sectors = useMemo(() => {
    const groups = new Map<string, { total: number; count: number }>()
    for (const row of rows) {
      const vol = row.forecast?.expectedVolatilityPct
      if (vol === undefined || !row.sector) continue
      const group = groups.get(row.sector) ?? { total: 0, count: 0 }
      group.total += vol
      group.count += 1
      groups.set(row.sector, group)
    }
    return [...groups.entries()]
      .map(([name, { total, count }]) => ({ name, avg: total / count }))
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 4)
  }, [rows])
  const maxSector = Math.max(...sectors.map((item) => item.avg), 0.0001)

  const signalCounts = useMemo(() => {
    const counts = { BUY: 0, HOLD: 0, SELL: 0 }
    for (const row of rows) {
      const signal = row.signal.toUpperCase()
      if (signal.includes('BUY')) counts.BUY += 1
      else if (signal.includes('SELL')) counts.SELL += 1
      else counts.HOLD += 1
    }
    return counts
  }, [rows])
  const totalSignals = Math.max(rows.length, 1)
  const elevated = rows
    .filter((row) => row.risk?.toLowerCase().startsWith('elevated'))
    .sort((a, b) => (b.forecast?.expectedVolatilityPct ?? 0) - (a.forecast?.expectedVolatilityPct ?? 0))
    .slice(0, 3)
  const risk = riskCounts(rows)
  const riskMax = Math.max(risk.Low, risk.Moderate, risk.Elevated, 1)
  const topMoves = [...rows].sort((a, b) => (b.forecast?.expectedVolatilityPct ?? 0) - (a.forecast?.expectedVolatilityPct ?? 0)).slice(0, 5)
  const moveMax = Math.max(...topMoves.map((row) => row.forecast?.expectedVolatilityPct ?? 0), 0.0001)
  const label = forecast?.name ? `${symbol} (${symbol})` : symbol ? `${symbol} (${symbol})` : '--'

  return (
    <div className="tab-content active" id="analytics">
      {createPortal(
      <div aria-label="Analytics cockpit" className="nx-cockpit nx-fullscreen" ref={rootRef} role="region" tabIndex={-1}>
        <div className="header">
          <div className="header-left">
            <div className="logo-section">
              <i aria-hidden="true" className="fas fa-brain logo-icon" />
              <span className="logo-text">NEXUS AI QUANTUM</span>
            </div>
            <div className="stock-ticker">
              <label className="nx-sr-only" htmlFor="cockpit-symbol">
                Cockpit stock
              </label>
              <select
                className="ticker-symbol"
                id="cockpit-symbol"
                onChange={(event) => setChosen(event.target.value)}
                style={{ background: 'transparent', border: 'none', color: 'inherit', font: 'inherit', cursor: 'pointer' }}
                value={symbol}
              >
                {!rows.length ? <option value="">--</option> : null}
                {rows.map((row) => (
                  <option key={row.symbol} style={{ color: '#000' }} value={row.symbol}>
                    {row.symbol} ({row.symbol})
                  </option>
                ))}
              </select>
              <span style={{ color: 'rgba(255, 255, 255, 0.2)' }}>|</span>
              <div className="ticker-details">
                <div className="ticker-detail-item">
                  <span className="ticker-detail-label">Price</span>
                  <span className="ticker-detail-value">{price === undefined ? '--' : `₹${price.toFixed(2)}`}</span>
                </div>
                <div className="ticker-detail-item">
                  <span className="ticker-detail-label">Change</span>
                  <span className="ticker-detail-value" style={{ color: change === undefined ? 'var(--text-muted)' : change >= 0 ? 'var(--accent-green)' : 'var(--accent-red)' }}>
                    {change === undefined ? '--' : `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`}
                  </span>
                </div>
              </div>
              {quote.loading ? null : quoteStatus !== 'live' ? <SourceTag status={quoteStatus} /> : null}
              <span className="exchange-badge">NSE • {symbol || '--'}</span>
              <span style={{ color: 'rgba(255, 255, 255, 0.2)' }}>|</span>
              <span className="exchange-badge" style={{ background: 'rgba(255, 200, 50, 0.1)', borderColor: 'var(--accent-yellow)', color: 'var(--accent-yellow)' }}>
                {forecast?.risk ? `${forecast.risk.toUpperCase()} RISK` : 'AM 2'}
              </span>
              {forecast?.risk ? null : <SourceTag detail={DEMO_DETAIL} status="demo" />}
              <div className="time-display">{istClock(now)}</div>
            </div>
          </div>
          <div className="header-right">
            <div className="live-indicator">
              <div className="pulse-dot" />
              <span className="live-text">{marketStatus === 'live' ? 'LIVE' : marketStatus.toUpperCase()}</span>
            </div>
            <button aria-label="Close cockpit" onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '14px' }} type="button">
              <i aria-hidden="true" className="fas fa-times" />
            </button>
            <button aria-label="Voice input (not available)" disabled style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'not-allowed', fontSize: '14px' }} title={NO_BACKEND_DETAIL} type="button">
              <i aria-hidden="true" className="fas fa-microphone" />
            </button>
            <button aria-label="Search stocks" onClick={onSearch} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '14px' }} type="button">
              <i aria-hidden="true" className="fas fa-search" />
            </button>
            <button aria-label="Add to watchlist (not available)" disabled style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'not-allowed', fontSize: '14px' }} title={NO_BACKEND_DETAIL} type="button">
              <i aria-hidden="true" className="fas fa-plus" />
            </button>
            <button aria-label="Favourite (not available)" disabled style={{ background: 'none', border: 'none', color: 'var(--accent-red)', cursor: 'not-allowed', fontSize: '14px' }} title={NO_BACKEND_DETAIL} type="button">
              <i aria-hidden="true" className="fas fa-star" />
            </button>
          </div>
        </div>

        <div className="main-container">
          <div className="left-panel">
            <div className="panel-section">
              <div className="panel-title">
                <i aria-hidden="true" className="fas fa-chart-bar" />
                Market Radar
                <SourceTag detail="Average expected 5-day move per sector, from the published volatility forecasts." status={sectors.length ? forecastStatus : 'unavailable'} />
              </div>
              <div className="panel-title" style={{ fontSize: '10px', marginBottom: '8px', border: 'none', marginTop: '-8px' }}>
                Sector Trends
              </div>
              <div className="sector-trends">
                {sectors.length ? (
                  sectors.map((item, index) => (
                    <div className="sector-item" key={item.name}>
                      <span className="sector-name">{item.name}</span>
                      <div className="sector-bar-container">
                        <div className={index < 2 ? 'sector-bar' : 'sector-bar negative'} style={{ width: `${(item.avg / maxSector) * 100}%` }} />
                      </div>
                      <span className="sector-percent">±{item.avg.toFixed(1)}%</span>
                    </div>
                  ))
                ) : (
                  <div className="sector-item">
                    <span className="sector-name">No forecasts yet</span>
                  </div>
                )}
              </div>
            </div>

            <div className="panel-section">
              <div className="panel-title">
                <i aria-hidden="true" className="fas fa-flask" />
                AI Signals
                <SourceTag detail="Counts of the published signals. Every forecast is NEUTRAL (shown as HOLD): there is no buy/sell model." status={rows.length ? forecastStatus : 'unavailable'} />
              </div>
              <div className="ai-signals">
                {(
                  [
                    ['BUY', 'fa-arrow-up', signalCounts.BUY, undefined],
                    ['HOLD', 'fa-pause', signalCounts.HOLD, 'var(--accent-blue)'],
                    ['SELL', 'fa-arrow-down', signalCounts.SELL, 'var(--accent-red)'],
                  ] as const
                ).map(([name, icon, count, color]) => (
                  <div className="signal-item" key={name}>
                    <div className="signal-label">
                      <i aria-hidden="true" className={`fas ${icon}`} />
                      {name}
                    </div>
                    <div className="signal-bar">
                      <div className="signal-fill" style={{ width: `${(count / totalSignals) * 100}%`, ...(color ? { background: color } : {}) }} />
                    </div>
                    <div className="signal-count">{count}</div>
                    <div className="signal-percent">{Math.round((count / totalSignals) * 100)}%</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="panel-section">
              <div className="panel-title">
                <i aria-hidden="true" className="fas fa-bell" />
                Live Alerts
                <SourceTag detail="Stocks whose forecast volatility is in the top third. There is no alert engine yet." status={elevated.length ? forecastStatus : 'unavailable'} />
              </div>
              <div className="live-alerts">
                {elevated.length ? (
                  elevated.map((row) => (
                    <div className="alert-item warning" key={row.symbol}>
                      <strong>High volatility forecast: {row.symbol}</strong>
                      <div className="alert-time">
                        ±{formatNumber(row.forecast?.expectedVolatilityPct)}% over 5 days · {row.asOf ?? '--'}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="alert-item warning">
                    <strong>No alerts</strong>
                  </div>
                )}
              </div>
            </div>

            <div className="panel-section">
              <div className="panel-title">
                <i aria-hidden="true" className="fas fa-link" />
                Correlated Assets
                <SourceTag detail={DEMO_DETAIL} status="demo" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', justifyItems: 'center' }}>
                <div className="correlation-widget">
                  <div className="correlation-circle">36%</div>
                  <div className="correlation-text">TECH</div>
                </div>
                <div className="correlation-widget">
                  <div className="correlation-circle" style={{ borderColor: 'var(--accent-orange)', background: 'radial-gradient(circle, rgba(255, 153, 51, 0.2), transparent)' }}>
                    <span style={{ color: 'var(--accent-orange)' }}>29%</span>
                  </div>
                  <div className="correlation-text">ENERGY</div>
                </div>
                <div className="correlation-widget">
                  <div className="correlation-circle" style={{ borderColor: 'var(--accent-red)', background: 'radial-gradient(circle, rgba(255, 68, 68, 0.2), transparent)' }}>
                    <span style={{ color: 'var(--accent-red)' }}>18%</span>
                  </div>
                  <div className="correlation-text">VOLATILITY</div>
                </div>
              </div>
            </div>
          </div>

          <div className="center-panel">
            <div className="chart-area">
              <div className="chart-header">
                <div className="chart-title">
                  <i aria-hidden="true" className="fas fa-chart-line" style={{ color: 'var(--accent-cyan)' }} />
                  <span className="chart-title-text">{label}</span>
                  {change !== undefined ? (
                    <span style={{ color: change >= 0 ? 'var(--accent-green)' : 'var(--accent-red)', fontSize: '12px', fontWeight: 700 }}>{change >= 0 ? '↑' : '↓'}</span>
                  ) : null}
                  {allBars.length ? <SourceTag detail="Daily closes and volume. Dashed lines are the 80% forecast range for the next 5 trading days." status={historyStatus} /> : null}
                </div>
                <div className="chart-timeframe" role="group" aria-label="Chart timeframe">
                  {TIMEFRAMES.map((item) => (
                    <button
                      aria-pressed={timeframe === item.label}
                      className={timeframe === item.label ? 'timeframe-btn active' : 'timeframe-btn'}
                      disabled={item.bars === 0}
                      key={item.label}
                      onClick={() => setTimeframe(item.label)}
                      title={item.bars === 0 ? 'Intraday prices are not stored; only daily bars exist.' : undefined}
                      type="button"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="chart-container">
                <div className="chart-canvas" id="mainChart">
                  <svg aria-label={geometry ? `${symbol} closing price from ${geometry.first} to ${geometry.last}, low ${formatNumber(geometry.min)}, high ${formatNumber(geometry.max)}` : 'No price history'} role="img" style={{ width: '100%', height: '100%', position: 'absolute' }} viewBox={`0 0 ${W} ${H}`}>
                    <defs>
                      <pattern height="20" id="nx-cockpit-grid" patternUnits="userSpaceOnUse" width="40">
                        <path d="M 40 0 L 0 0 0 20" fill="none" stroke="rgba(0,255,255,0.1)" strokeWidth="0.5" />
                      </pattern>
                    </defs>
                    <rect fill="url(#nx-cockpit-grid)" height={H} width={W} />
                    {geometry ? (
                      <>
                        <polyline fill="none" opacity="0.7" points={geometry.line} stroke="#00ff00" strokeWidth="1.5" />
                        {geometry.upper ? <polyline fill="none" opacity="0.6" points={geometry.upper} stroke="#39ff14" strokeDasharray="5,5" strokeWidth="1" /> : null}
                        {geometry.lower ? <polyline fill="none" opacity="0.6" points={geometry.lower} stroke="#ff4444" strokeDasharray="5,5" strokeWidth="1" /> : null}
                        {geometry.hasVolume ? (
                          <g opacity="0.4">
                            {geometry.volume.map((bar, index) => (
                              <rect fill={bar.up ? '#00ffff' : '#ff3333'} height={Math.max(bar.height, 1)} key={index} width={Math.max(2, 600 / geometry.volume.length)} x={bar.x} y={VOLUME_BOTTOM - bar.height} />
                            ))}
                          </g>
                        ) : null}
                      </>
                    ) : (
                      <text fill="#5a6b7a" fontSize="14" textAnchor="middle" x={W / 2} y={H / 2}>
                        {history.loading ? 'Loading price history…' : 'No price history available'}
                      </text>
                    )}
                  </svg>
                </div>
              </div>

              <div className="regime-timeline">
                <div className="regime-title">
                  <i aria-hidden="true" className="fas fa-wave-square" />
                  Regime Shift Timeline
                  <SourceTag detail={DEMO_DETAIL} status="demo" />
                </div>
                <div className="regime-bar">
                  <div className="regime-segment ranging" style={{ width: '15%' }}><span>RANGING</span></div>
                  <div className="regime-segment trending" style={{ width: '45%' }}><span>TRENDING</span></div>
                  <div className="regime-segment volatility" style={{ width: '25%' }}><span>HIGH VOL</span></div>
                  <div className="regime-segment trending" style={{ width: '15%' }}><span>TRENDING</span></div>
                </div>
                <div className="regime-dates">
                  <span>Oct 15</span>
                  <span>Oct 23</span>
                  <span>Oct 21</span>
                  <span>Oct 26</span>
                </div>
              </div>

              <div className="ai-market-memory">
                <div className="memory-title">
                  <i aria-hidden="true" className="fas fa-brain" />
                  AI Market Memory
                  <SourceTag detail={DEMO_DETAIL} status="demo" />
                </div>
                {(
                  [
                    ['fa-history', 'Recall Rate', '38%'],
                    ['fa-network-wired', 'Total Instances', '5'],
                    ['fa-check-circle', 'Success Rate', '4/5'],
                    ['fa-chart-pie', 'Accuracy', 'Advanced'],
                  ] as const
                ).map(([icon, name, value]) => (
                  <div className="memory-stat" key={name}>
                    <div className="memory-icon">
                      <i aria-hidden="true" className={`fas ${icon}`} />
                    </div>
                    <div className="memory-content">
                      <div className="memory-label">{name}</div>
                      <div className="memory-value">{value}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="right-panel">
            <div className="strategy-section">
              <div className="strategy-header">
                <div className="strategy-title">
                  <i aria-hidden="true" className="fas fa-shield-alt" />
                  RL Strategy Actions
                  <SourceTag detail="No reinforcement-learning strategy exists. The old page generated this number at random." status="unavailable" />
                </div>
              </div>
              <div className="confidence-display">
                <span className="confidence-level">CONFIDENT</span>
                <div className="confidence-value">--</div>
              </div>
              <div style={{ fontSize: '9px', color: 'var(--text-muted)', marginTop: '4px', letterSpacing: '0.5px' }}>{forecast?.signal ?? 'HOLD'}</div>
            </div>

            <div className="strategy-section">
              <div className="strategy-title">
                <i aria-hidden="true" className="fas fa-microchip" />
                NEXUS NEURAL LAYERS (28 ENGINES ACTIVE)
                <SourceTag detail={DEMO_DETAIL} status="demo" />
              </div>
              <div className="neural-layers">
                {(
                  [
                    ['Emotional', 'GREED', 'LIVE', true],
                    ['Confidence', '78.5%', 'LIVE', true],
                    ['Futures', 'MULTIWORLD', 'LIVE', true],
                    ['Governance', 'APPROVE', 'LIVE', true],
                    ['Memory', 'RECALL', 'READY', false],
                    ['Contagion', 'LOW', 'MONITORING', false],
                  ] as const
                ).map(([name, value, state, active]) => (
                  <div className={active ? 'neural-card active' : 'neural-card'} key={name}>
                    <div className="neural-label">{name}</div>
                    <div className="neural-value">{value}</div>
                    <div className="neural-status">{state}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="strategy-section">
              <div className="strategy-title">
                <i aria-hidden="true" className="fas fa-chess-rook" />
                Predictive Probability Cone
                <SourceTag detail="80% range for the next 5 trading days, from the volatility forecast. Size of move, not direction." status={forecast?.forecast ? forecastStatus : 'unavailable'} />
              </div>
              <div className="probability-cone">
                <div className="cone-label">Multi-Timeframe Predictions</div>
                <div className="cone-values">
                  <div className="cone-value upside">↑ {forecast?.forecast?.highPct === undefined ? '--' : `${forecast.forecast.highPct.toFixed(1)}%`}</div>
                  <div className="cone-value">{forecast?.price === undefined ? '--' : Math.round(forecast.price)}</div>
                  <div className="cone-value downside">↓ {forecast?.forecast?.lowPct === undefined ? '--' : `${Math.abs(forecast.forecast.lowPct).toFixed(1)}%`}</div>
                </div>
                <div className="trending-section">
                  <div className="trending-tag">5-DAY</div>
                  <div className={forecast?.risk?.toLowerCase().startsWith('elevated') ? 'trending-tag alert' : 'trending-tag'}>{forecast?.risk ? `${forecast.risk.toUpperCase()} VOL` : '--'}</div>
                  <div className="trending-tag">80% RANGE</div>
                </div>
              </div>
            </div>

            <div className="strategy-section">
              <div className="strategy-title">
                <i aria-hidden="true" className="fas fa-chart-area" />
                Risk BtF Memory
                <SourceTag detail="Number of tracked stocks at each forecast risk level." status={rows.length ? forecastStatus : 'unavailable'} />
              </div>
              <div className="risk-chart">
                {(['Low', 'Moderate', 'Elevated'] as const).map((level) => (
                  <div className="risk-bar" key={level} style={{ height: `${Math.max(6, (risk[level] / riskMax) * 70)}%` }} title={`${level}: ${risk[level]}`} />
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '8px', color: 'var(--text-muted)' }}>
                <span>LOW {risk.Low}</span>
                <span>MODERATE {risk.Moderate}</span>
                <span>ELEVATED {risk.Elevated}</span>
              </div>
            </div>

            <div className="strategy-section">
              <div className="strategy-header">
                <div className="evolution-title">
                  Confidence Evolution
                  <SourceTag detail={DEMO_DETAIL} status="demo" />
                </div>
                <div className="evolution-trend">↑ 59.2%</div>
              </div>
              <div className="evolution-line">
                <div className="evolution-path" style={{ width: '59.2%', bottom: '0', left: '0' }} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', marginTop: '6px', fontSize: '9px' }}>
                {topMoves.slice(0, 3).length
                  ? topMoves.slice(0, 3).map((row) => (
                      <div key={row.symbol} style={{ textAlign: 'center' }}>
                        <div style={{ color: 'var(--text-muted)' }}>{row.symbol}</div>
                        <div style={{ color: 'var(--accent-yellow)', fontWeight: 700 }}>
                          ±{formatNumber(row.forecast?.expectedVolatilityPct)}%
                          <span className="nx-sr-only"> expected 5-day move, {Math.round(((row.forecast?.expectedVolatilityPct ?? 0) / moveMax) * 100)}% of the largest</span>
                        </div>
                      </div>
                    ))
                  : null}
              </div>
            </div>

            <div className="strategy-section">
              <div className="console-title">
                <i aria-hidden="true" className="fas fa-terminal" />
                AI Console
                <SourceTag detail={NO_BACKEND_DETAIL} status="unavailable" />
              </div>
              <div className="console-input">
                <span className="console-text">Analyse {symbol || 'LT'} volatility drop vs SMA today...</span>
                <button aria-label="Send (not available)" className="console-btn" disabled title={NO_BACKEND_DETAIL} type="button">
                  <i aria-hidden="true" className="fas fa-paper-plane" />
                </button>
              </div>
              <div style={{ marginTop: '8px' }}>
                <button
                  className="console-btn"
                  disabled
                  style={{ width: '100%', padding: '6px 10px', background: 'rgba(0, 255, 255, 0.2)', borderColor: 'var(--accent-cyan)', color: 'var(--accent-cyan)' }}
                  title={NO_BACKEND_DETAIL}
                  type="button"
                >
                  + Submit
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>,
      document.body,
      )}
    </div>
  )
}
