import { useCallback, useMemo, useState } from 'react'
import { getSymbolForecast } from '../../api/forecasts'
import { useQuery } from '../../query/useQuery'
import { useScorecardQuery } from '../../query/sharedQueries'
import { statusFromProvenance } from '../../utils/dataStatus'
import { formatNumber, formatPercent, formatRate } from '../../utils/format'
import { formatRangePct, formatRangePrice } from '../../utils/rangeFormat'
import type { StockSearchResult } from '../../types/stock'
import { NO_BACKEND_DETAIL, SourceTag } from '../SourceTag'
import { useForecastRows } from '../useForecastRows'

type SortKey = 'symbol' | 'current' | 'move'
const NO_TARGET = 'No price targets are produced: walk-forward tests found no reliable directional edge.'

function badgeClass(text: string) {
  const value = text.toUpperCase()
  if (value.includes('BUY') || value.includes('ADD') || value.includes('BULL')) return 'prediction-badge buy'
  if (value.includes('SELL') || value.includes('REDUCE') || value.includes('BEAR')) return 'prediction-badge sell'
  return 'prediction-badge hold'
}

export function PredictionsTab({ onAnalyze }: { onAnalyze: (stock: StockSearchResult) => void }) {
  const { rows, status, reason, predictions, asOf } = useForecastRows()
  const scorecard = useScorecardQuery()
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'move', desc: true })
  const [historySymbol, setHistorySymbol] = useState('')

  const sorted = useMemo(() => {
    const value = (row: (typeof rows)[number]) =>
      sort.key === 'symbol' ? row.symbol : sort.key === 'current' ? row.price ?? -1 : row.forecast?.expectedVolatilityPct ?? -1
    return [...rows].sort((a, b) => {
      const av = value(a)
      const bv = value(b)
      const cmp = typeof av === 'string' ? av.localeCompare(String(bv)) : Number(av) - Number(bv)
      return sort.desc ? -cmp : cmp
    })
  }, [rows, sort])

  const board = scorecard.data?.data
  const boardStatus = scorecard.data ? statusFromProvenance(scorecard.data.meta?.provenance) : 'unavailable'
  const chosen = historySymbol || rows[0]?.symbol || ''
  const loadHistory = useCallback((signal: AbortSignal) => getSymbolForecast(chosen, { signal }), [chosen])
  const history = useQuery({ enabled: Boolean(chosen), key: ['forecasts', 'symbol', chosen], queryFn: loadHistory, retry: 1, staleMs: 60_000 })
  const historyRows = history.data?.data.history ?? []

  function header(label: string, key: SortKey) {
    const active = sort.key === key
    return (
      <th aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : 'none'}>
        <button className="nx-row-button" onClick={() => setSort({ key, desc: active ? !sort.desc : true })} type="button">
          {label} <i aria-hidden="true" className={`fas ${active ? (sort.desc ? 'fa-sort-down' : 'fa-sort-up') : 'fa-sort'}`} />
        </button>
      </th>
    )
  }

  return (
    <div className="tab-content active" id="predictions">
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '2rem' }}>
        <h2 style={{ color: 'var(--electric-pink)', margin: 0 }}>Multi-Timeframe Predictions</h2>
        <SourceTag detail="Only one horizon is forecast: volatility over the next 5 trading days." status={status} />
      </div>
      <div className="metrics-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px', marginBottom: '1.5rem' }}>
        <div className="metric-card" style={{ borderTop: '2px solid #39ff14', background: 'rgba(0, 255, 0, 0.02)' }}>
          <div className="metric-label" style={{ color: '#ffff00', fontWeight: 'bold', fontSize: '0.85rem' }}>
            Global Accuracy
            <SourceTag
              detail={board?.coverage ? 'Share of scored forecasts whose 5-day outcome landed inside the 80% range (target 80%).' : `Needs ${board?.min_for_verdict ?? 60} scored forecasts; ${board?.scored_forecasts ?? 0} so far.`}
              status={board?.coverage ? 'estimated' : 'unavailable'}
            />
          </div>
          <div className="metric-value" id="globalAccuracyValue" style={{ color: '#39ff14', fontWeight: 'bold', fontSize: '1.8rem', margin: '0.4rem 0' }}>
            {board?.coverage ? formatRate(board.coverage.observed_80) : '--'}
          </div>
          <div className="metric-trend" style={{ color: 'rgba(255, 255, 255, 0.7)', fontSize: '0.8rem' }}>
            80% range hit rate
          </div>
        </div>
        <div className="metric-card" style={{ borderTop: '2px solid #00e5ff', background: 'rgba(0, 229, 255, 0.02)' }}>
          <div className="metric-label" style={{ color: '#ffff00', fontWeight: 'bold', fontSize: '0.85rem' }}>
            Active Ensembles
          </div>
          <div className="metric-value" id="activeEnsemblesValue" style={{ color: '#00e5ff', fontWeight: 'bold', fontSize: '1.8rem', margin: '0.4rem 0' }}>
            {rows.length ? 1 : '--'}
          </div>
          <div className="metric-trend" style={{ color: 'rgba(255, 255, 255, 0.7)', fontSize: '0.8rem' }}>
            EWMA + HAR-RV + GARCH
          </div>
        </div>
        <div className="metric-card" style={{ borderTop: '2px solid #BF00FF', background: 'rgba(191, 0, 255, 0.02)' }}>
          <div className="metric-label" style={{ color: '#ffff00', fontWeight: 'bold', fontSize: '0.85rem' }}>
            Market Regime
            <SourceTag detail="No market-regime model exists." status="unavailable" />
          </div>
          <div className="metric-value" id="marketRegimeValue" style={{ color: '#666', fontWeight: 'bold', fontSize: '1.8rem', margin: '0.4rem 0' }}>
            UNKNOWN
          </div>
          <div className="metric-trend" style={{ color: 'rgba(255, 255, 255, 0.7)', fontSize: '0.8rem' }}>
            AI Strategy: <span id="aiStrategyValue">{rows[0]?.signal ?? 'NEUTRAL'}</span>
          </div>
        </div>
      </div>

      <section
        id="predictionsWorldState"
        style={{ marginBottom: '16px', border: '1px solid rgba(0,255,255,0.2)', borderRadius: '10px', background: 'linear-gradient(145deg, rgba(8,14,24,0.85), rgba(12,20,30,0.85))', padding: '10px' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
          <h3 style={{ margin: 0, color: 'var(--electric-cyan)', fontSize: '13px', letterSpacing: '0.4px' }}>
            World State Intelligence (Phase 1)
            <SourceTag detail={NO_BACKEND_DETAIL} status="unavailable" />
          </h3>
          <span id="worldStateUpdatedAt" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
            Not available
          </span>
        </div>
      </section>

      <section className="chart-card" style={{ marginBottom: '20px', border: '1px solid var(--electric-cyan)', background: 'rgba(10, 11, 13, 0.5)', height: 'auto' }}>
        <h3 style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <i aria-hidden="true" className="fas fa-brain" style={{ color: 'var(--electric-cyan)' }} />
          AI Cognitive State
          <SourceTag detail={NO_BACKEND_DETAIL} status="unavailable" />
          <span style={{ fontSize: '10px', color: 'var(--text-muted)', marginLeft: 'auto' }}>LIVE NEURAL LINK</span>
        </h3>
        <div className="cognitive-panel-container" id="aiCognitivePanel">
          <div className="panel-loading">No cognitive-state service is connected.</div>
        </div>
      </section>

      <div id="prediction-cards">
        <div className="tab-section">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
            <h3 style={{ margin: 0 }}>
              Top Predictions
              <SourceTag detail={`Published volatility forecasts${asOf ? `, as of ${asOf}` : ''}.`} status={status} />
            </h3>
            <button
              aria-label="Add ticker (not available)"
              disabled
              id="addTickerBtn"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'not-allowed', padding: '6px 14px', borderRadius: '6px', fontSize: '11px', fontWeight: 700, color: 'var(--accent-cyan, #00e5ff)', letterSpacing: '0.5px', border: '1px solid var(--accent-cyan, #00e5ff)', background: 'rgba(0, 229, 255, 0.08)', boxShadow: '0 0 8px rgba(0, 229, 255, 0.15)', opacity: 0.6 }}
              title="Forecasts cover the fixed tracked universe. Adding tickers needs a backend change."
              type="button"
            >
              <i aria-hidden="true" className="fas fa-plus" /> ADD TICKER
            </button>
          </div>
          <div className="table-card">
            <div id="predictionsTableContent">
              {predictions.loading ? (
                <div className="loading">Generating predictions…</div>
              ) : !rows.length ? (
                <p style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: '2rem' }}>{reason ?? predictions.error ?? 'No prediction data available.'}</p>
              ) : (
                <table className="predictions-table">
                  <caption className="nx-sr-only">Forecast rows: 5-day range, unavailable price targets, trend and signal</caption>
                  <thead>
                    <tr>
                      {header('Stock', 'symbol')}
                      {header('Current Price', 'current')}
                      {header('5D Range (80%)', 'move')}
                      <th>
                        1D Target <SourceTag detail={NO_TARGET} status="unavailable" />
                      </th>
                      <th>15D Target</th>
                      <th>3M Target</th>
                      <th>6M Target</th>
                      <th>1Y Target</th>
                      <th>
                        Confidence <SourceTag detail="Forecasts carry no confidence score by design." status="unavailable" />
                      </th>
                      <th>Market Trend</th>
                      <th>AI Signal</th>
                      <th>
                        AI Size % <SourceTag detail={NO_BACKEND_DETAIL} status="unavailable" />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sorted.map((row) => (
                      <tr className="prediction-row nx-click" key={row.symbol} onClick={() => onAnalyze({ symbol: row.symbol, name: row.name })} style={{ cursor: 'pointer' }}>
                        <td>
                          <div className="stock-symbol">{row.symbol}</div>
                          <div style={{ fontSize: '0.8em', color: 'var(--text-secondary)' }}>
                            {(row.name ?? row.symbol).length > 22 ? `${(row.name ?? row.symbol).substring(0, 22)}...` : row.name ?? row.symbol}
                          </div>
                        </td>
                        <td className="price">{row.price === undefined ? '—' : `₹${row.price.toFixed(2)}`}</td>
                        <td>
                          <div className="text-success">{formatRangePct(row.forecast?.lowPct, row.forecast?.highPct)}</div>
                          <div style={{ fontSize: '0.8em', color: 'var(--text-secondary)' }}>{formatRangePrice(row.forecast?.lowPrice, row.forecast?.highPrice)}</div>
                        </td>
                        {[0, 1, 2, 3, 4].map((index) => (
                          <td key={index}>
                            <span style={{ color: 'var(--text-muted)' }}>—</span>
                          </td>
                        ))}
                        <td>
                          <div className="confidence-bar" style={{ width: '60px', height: '8px', background: 'rgba(255,255,255,0.2)', borderRadius: '4px' }} />
                          <div style={{ marginTop: '2px' }}>--</div>
                        </td>
                        <td style={{ minWidth: '110px' }}>
                          <span className={badgeClass(row.signal)}>{row.signal}</span>
                          <div style={{ fontSize: '0.78em', color: 'var(--text-secondary)', lineHeight: 1.2, whiteSpace: 'nowrap' }}>
                            {row.risk ? `${row.risk} vol · ±${formatNumber(row.forecast?.expectedVolatilityPct)}%` : 'Vol unknown'}
                          </div>
                        </td>
                        <td>
                          <span className="prediction-badge hold">HOLD</span>
                        </td>
                        <td className="ai-size" style={{ fontWeight: 'bold', color: 'var(--electric-yellow)' }}>
                          --
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="charts-grid nx-current-section">
        <section className="table-card">
          <div className="table-header">
            <h3>
              Live Scorecard
              <SourceTag detail="Measured on past forecasts whose 5-day outcome is now known." status={board?.coverage ? boardStatus : 'unavailable'} />
            </h3>
          </div>
          {board?.coverage ? (
            <div className="table-container">
              <table>
                <caption className="nx-sr-only">Forecast scorecard</caption>
                <tbody>
                  <tr><td>80% range hit rate</td><td className="price">{formatRate(board.coverage.observed_80)}</td><td>target 80%</td></tr>
                  <tr><td>90% range hit rate</td><td className="price">{formatRate(board.coverage.observed_90)}</td><td>target 90%</td></tr>
                  <tr>
                    <td>Loss vs EWMA baseline</td>
                    <td className="price">{board.qlike?.improvement_vs_ewma_pct == null ? '--' : formatPercent(board.qlike.improvement_vs_ewma_pct)}</td>
                    <td>QLIKE, positive is better</td>
                  </tr>
                  <tr><td>Scored forecasts</td><td className="price">{board.scored_forecasts}</td><td>{board.first_as_of_date} to {board.last_as_of_date}</td></tr>
                </tbody>
              </table>
            </div>
          ) : (
            <p style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.5rem' }}>
              {scorecard.loading
                ? 'Loading scorecard…'
                : board?.reason ?? `Scorecard not ready: ${board?.scored_forecasts ?? 0} of ${board?.min_for_verdict ?? 60} forecasts scored. Each is scored once its 5 trading days pass.`}
            </p>
          )}
        </section>

        <section className="table-card">
          <div className="table-header">
            <h3>Forecast vs Reality</h3>
            <div className="table-controls">
              <select aria-label="Stock for forecast history" onChange={(event) => setHistorySymbol(event.target.value)} value={chosen}>
                {rows.map((row) => (
                  <option key={row.symbol} value={row.symbol}>
                    {row.symbol}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="table-container">
            {historyRows.length ? (
              <table>
                <caption className="nx-sr-only">Past forecasts for {chosen} with realised outcomes</caption>
                <thead>
                  <tr>
                    <th>Forecast date</th>
                    <th>80% range</th>
                    <th>Actual</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {historyRows.slice(0, 10).map((item) => (
                    <tr key={item.as_of_date}>
                      <td>{item.as_of_date}</td>
                      <td>{formatRangePct(item.ranges['80'].low_pct ?? undefined, item.ranges['80'].high_pct ?? undefined)}</td>
                      <td>{item.outcome ? formatPercent(item.outcome.realized_return_pct) : '--'}</td>
                      <td className={item.outcome ? (item.outcome.inside_80 ? 'text-success' : 'text-danger') : undefined}>
                        {item.outcome ? (item.outcome.inside_80 ? 'Inside range' : 'Outside range') : 'Pending'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.5rem' }}>
                {history.loading ? 'Loading history…' : history.error ?? history.data?.data.reason ?? 'No past forecasts for this stock yet.'}
              </p>
            )}
          </div>
        </section>
      </div>

      <p style={{ color: 'var(--text-muted)', fontSize: '11px', marginTop: '1rem' }}>
        Forecasts estimate how far prices may move over 5 trading days, with a calibrated range. They are informational, not investment advice.
      </p>
    </div>
  )
}
