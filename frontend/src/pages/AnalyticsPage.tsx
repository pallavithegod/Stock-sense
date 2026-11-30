import { useCallback, useMemo } from 'react'
import { ChartCanvas } from '../components/ChartCanvas'
import { GlobalSearch } from '../components/GlobalSearch'
import { Bar, CardTitle, Loading, PageHeader, RegimeBadge } from '../components/ui'
import { useIntel, useSymbolData } from '../data/useIntel'
import { useEnginesQuery } from '../data/useMarket'
import { useSelection } from '../state/SelectionContext'
import { cx, formatNumber } from '../utils/format'
import { formatRangePct, formatRangePrice } from '../utils/rangeFormat'
import type { EngineStatus } from '../types/market'

const STATUS_TONE: Record<EngineStatus, string> = {
  NOMINAL: 'ok',
  OK: 'ok',
  SAFE: 'ok',
  CAUTION: 'warn',
  WARNING: 'bad',
  UNKNOWN: 'mute',
}



export function AnalyticsPage() {
  const { focusSymbol, setFocusSymbol, openAnalysis } = useSelection()
  const intel = useIntel()
  const data = useSymbolData(focusSymbol, { news: false })
  const row = intel.rows.find((item) => item.symbol === focusSymbol)
  const entry = intel.directory.get(focusSymbol)
  const enginesQuery = useEnginesQuery(focusSymbol)
  const enginesPayload = enginesQuery.data?.data
  const engines = useMemo(() => enginesPayload?.engines ?? [], [enginesPayload])
  const liveCount = engines.filter((engine) => engine.kind !== 'not_modelled' && engine.value !== '--' && engine.value !== 'Pending').length
  const notModelled = engines.filter((engine) => engine.kind === 'not_modelled').length

  const coneBuild = useCallback(
    () => {
      const horizon = row?.horizon ?? 5
      const price = row?.price ?? 0
      const days = Array.from({ length: horizon + 1 }, (_, index) => index)
      const at = (pct: number | undefined) => days.map((t) => (pct === undefined || !price ? null : price * (1 + (pct / 100) * Math.sqrt(t / horizon))))
      const line = (label: string, data: Array<number | null>, color: string, extra: Record<string, unknown> = {}) => ({ label, data, borderColor: color, borderWidth: 1.6, pointRadius: 0, tension: 0.3, ...extra })
      return {
        type: 'line' as const,
        data: {
          labels: days.map((t) => (t === 0 ? 'Now' : `D+${t}`)),
          datasets: [
            line('P95', at(row?.high90Pct), 'rgba(79,209,197,0.5)', { fill: 3, backgroundColor: 'rgba(79,209,197,0.07)' }),
            line('P90', at(row?.high80Pct), '#4fd1c5', { fill: 2, backgroundColor: 'rgba(79,209,197,0.14)' }),
            line('P10', at(row?.low80Pct), '#4fd1c5'),
            line('P5', at(row?.low90Pct), 'rgba(79,209,197,0.5)'),
            line('Last close', days.map(() => price), '#f0c040', { borderDash: [5, 4] }),
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 700 },
          interaction: { mode: 'index' as const, intersect: false },
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: {} },
            y: { grid: {}, ticks: { callback: (v: string | number) => formatNumber(Number(v)) } },
          },
        },
      }
    },
    [row],
  )

  const loading = intel.forecasts.loading || data.history.loading

  return (
    <>
      <PageHeader
        title="AI Intelligence Cockpit"
        subtitle="Engine-by-engine view for one stock. Engines marked no model have no model that passes the release gate, so nothing is published for them."
        actions={<GlobalSearch onSelect={(stock) => setFocusSymbol(stock.symbol)} placeholder="Pick a stock..." />}
      />

      {loading ? (
        <div className="card">
          <CardTitle icon="fa-link">Secure Intelligence Link</CardTitle>
          <div className="nx-bar nx-bar--lg"><div className="nx-bar-fill nx-bar-fill--teal nx-bar-fill--pulse" style={{ width: '60%' }} /></div>
          <Loading>Connecting intelligence engines for {focusSymbol}...</Loading>
        </div>
      ) : null}

      <div className="card">
        <div className="cockpit-head">
          <div>
            <div className="cockpit-symbol">{focusSymbol}</div>
            <div className="muted">{entry?.name ?? 'Company name unavailable'}{entry?.sector ? ` · ${entry.sector}` : ''}</div>
          </div>
          <div className="cockpit-metrics">
            <div><span className="stat-label">Volatility percentile</span><strong className="stat-value">{row ? `${Math.round(row.percentile)}th` : '--'}</strong></div>
            <div><span className="stat-label">Regime</span><RegimeBadge regime={row?.regime} /></div>
            <div><span className="stat-label">Forecast confidence</span><strong className="stat-value">n/a</strong></div>
          </div>
          <button className="btn" onClick={() => openAnalysis(focusSymbol)} type="button">Full stock analysis</button>
        </div>
      </div>

      <div className="card">
        <CardTitle icon="fa-atom" tag={<span className="muted">{liveCount} computed · {notModelled} not modelled</span>}>NEXUS Neural Layers · 28 Engines</CardTitle>
        <div className="engine-grid">
          {engines.map((engine) => (
            <div className={cx('engine', `engine--${STATUS_TONE[engine.status]}`)} key={engine.name}>
              <span className="engine-name">{engine.name}</span>
              <strong className="engine-value">{engine.value}</strong>
              <span className="engine-foot">
                <span className="engine-status">{engine.status}</span>
                {engine.kind === 'not_modelled' ? <span className="muted" title={engine.detail}>no model</span> : engine.value === '--' || engine.value === 'Pending' ? <span className="muted" title={engine.detail}>no data</span> : <span className="live-dot" title={engine.detail} />}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="two-col two-col--wide-left">
        <div className="card">
          <CardTitle icon="fa-chart-area" tag={row ? <span className="meta-badge">Estimated</span> : undefined}>Predictive Probability Cone</CardTitle>
          {row ? (
            <>
              <div className="chart-container" style={{ height: 260 }}><ChartCanvas build={coneBuild} label={`${focusSymbol} probability cone`} /></div>
              <p className="panel-note">Bands widen with the square root of time from the stored 5-day ranges: P5-P95 is the 90% range, P10-P90 the 80% range. They show size of move, not direction.</p>
            </>
          ) : <Loading>No stored forecast for {focusSymbol} yet.</Loading>}
        </div>
        <div className="card">
          <CardTitle icon="fa-brain">AI Reasoning &amp; Strategy</CardTitle>
          <div className="verdict"><span className="stat-label">Strategic verdict</span><strong className="verdict-value">NEUTRAL</strong></div>
          {row ? (
            <ul className="reason-list">
              <li>5-day expected move is {row.expVol.toFixed(2)}% ({row.annVol.toFixed(1)}% annualised).</li>
              <li>80% range {formatRangePct(row.low80Pct, row.high80Pct)}, or {formatRangePrice(row.low80Price, row.high80Price)}.</li>
              <li>Volatility sits at the {Math.round(row.percentile)}th percentile of the universe ({row.regime.toLowerCase()} regime).</li>
              {row.degraded ? <li>The ensemble fell back to a simpler model for this forecast.</li> : null}
              <li>The verdict stays NEUTRAL because the models estimate range, not direction.</li>
            </ul>
          ) : <Loading>Reasoning appears once a forecast is stored for this stock.</Loading>}
          <Bar tone={row?.regime === 'Elevated' ? 'red' : row?.regime === 'Moderate' ? 'orange' : 'green'} value={row?.percentile ?? 0} />
        </div>
      </div>
    </>
  )
}
