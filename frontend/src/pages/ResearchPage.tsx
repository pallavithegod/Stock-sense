import { useCallback, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { ChartCanvas } from '../components/ChartCanvas'
import { GlobalSearch } from '../components/GlobalSearch'
import { Bar, CardTitle, Loading, RegimeBadge } from '../components/ui'
import { REGIMES, regimeMix, sectorVolatility } from '../data/intel'
import type { IntelRow } from '../data/intel'
import type { StockBar } from '../types/stock'
import { useCorrelationsQuery } from '../data/useMarket'
import { useIntel, useSymbolData } from '../data/useIntel'
import { useSelection } from '../state/SelectionContext'
import { cx, formatNumber, formatPercent, formatRate } from '../utils/format'
import { marketSession } from '../utils/marketClock'
import { formatRangePct, formatRangePrice } from '../utils/rangeFormat'
import { ageLabel, articleSource, articleUrl, sentimentOf } from '../utils/news'
import { closesOf, regimeTimeline } from '../utils/technicals'
import { stockChange, stockPrice } from '../utils/stockAdapter'

const FRAMES = [
  { id: '1W', bars: 5 },
  { id: '1M', bars: 21 },
  { id: '3M', bars: 63 },
  { id: '1Y', bars: 252 },
] as const

const SEGMENT_COLOR = { RANGING: '#60a5fa', TRENDING: '#4ade80', 'HIGH VOL': '#f87171' } as const

type Answer = { question: string; answer: string }

function buildResearchChart(bars: StockBar[], frame: string, row: IntelRow | undefined) {
  const size = FRAMES.find((item) => item.id === frame)?.bars ?? 63
  const slice = bars.slice(-size).filter((bar) => Number.isFinite(bar.close))
  const horizon = row?.horizon ?? 5
  const past = slice.map((bar) => bar.timestamp.slice(0, 10))
  const future = row ? Array.from({ length: horizon }, (_, index) => `D+${index + 1}`) : []
  const labels = [...past, ...future]
  const closes = [...slice.map((bar) => bar.close), ...future.map(() => null)]
  const lastIndex = slice.length - 1
  const band = (pct: number | undefined) =>
    labels.map((_, index) => (!row || pct === undefined || index < lastIndex ? null : row.price * (1 + (pct / 100) * Math.sqrt((index - lastIndex) / horizon))))
  const base = { pointRadius: 0, borderWidth: 1.4, tension: 0.2, spanGaps: false }
  return {
    type: 'line' as const,
    data: {
      labels,
      datasets: [
        { ...base, label: 'Close', data: closes, borderColor: '#4fd1c5', borderWidth: 2, backgroundColor: 'rgba(79,209,197,0.08)', fill: true },
        { ...base, label: 'P95', data: band(row?.high90Pct), borderColor: 'rgba(240,192,64,0.55)', borderDash: [4, 4] },
        { ...base, label: 'P90', data: band(row?.high80Pct), borderColor: '#f0c040', borderDash: [4, 4] },
        { ...base, label: 'P10', data: band(row?.low80Pct), borderColor: '#f0c040', borderDash: [4, 4] },
        { ...base, label: 'P5', data: band(row?.low90Pct), borderColor: 'rgba(240,192,64,0.55)', borderDash: [4, 4] },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 600 },
      interaction: { mode: 'index' as const, intersect: false },
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: {}, ticks: { maxTicksLimit: 6 } },
        y: { grid: {}, ticks: { callback: (v: string | number) => formatNumber(Number(v)) } },
      },
    },
  }
}

export function ResearchPage() {
  const { focusSymbol, setFocusSymbol, navigate, watchlist, toggleWatch, openAnalysis } = useSelection()
  const intel = useIntel()
  const data = useSymbolData(focusSymbol)
  const [frame, setFrame] = useState<(typeof FRAMES)[number]['id']>('3M')
  const [prompt, setPrompt] = useState('')
  const [answers, setAnswers] = useState<Answer[]>([])

  const row = intel.rows.find((item) => item.symbol === focusSymbol)
  const entry = intel.directory.get(focusSymbol)
  const quote = data.quote.data?.data
  const bars = useMemo(() => data.history.data?.data.prices ?? [], [data.history.data])
  const allCloses = useMemo(() => closesOf(bars), [bars])
  const price = (quote ? stockPrice(quote) : undefined) ?? row?.price
  const change = quote ? stockChange(quote) : undefined
  const mix = useMemo(() => regimeMix(intel.rows), [intel.rows])
  const sectors = useMemo(() => sectorVolatility(intel.rows), [intel.rows])
  const maxSector = Math.max(0.01, ...sectors.map((item) => item.avgVol))
  const elevated = useMemo(() => intel.rows.filter((item) => item.regime === 'Elevated').sort((a, b) => b.percentile - a.percentile).slice(0, 3), [intel.rows])
  const timeline = useMemo(() => regimeTimeline(allCloses), [allCloses])
  const timelineTotal = timeline.reduce((sum, segment) => sum + segment.bars, 0)
  const articles = data.news.data?.articles ?? []
  const session = marketSession()
  const hitRate = intel.scorecard.data?.data.coverage?.observed_80
  const scoredCount = intel.scorecard.data?.data.scored_forecasts
  const correlations = useCorrelationsQuery(focusSymbol)
  const correlated = correlations.data?.data.top ?? []
  const watched = watchlist.includes(focusSymbol)
  const rated = articles.map(sentimentOf).filter((item) => item !== 'unrated')
  const mood = !rated.length ? 'UNRATED' : rated.filter((item) => item === 'positive').length > rated.filter((item) => item === 'negative').length ? 'POSITIVE' : rated.filter((item) => item === 'negative').length > rated.filter((item) => item === 'positive').length ? 'NEGATIVE' : 'NEUTRAL'

  // The React Compiler cannot prove the row is immutable here, though it is only read.

  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const chartBuild = useCallback(() => buildResearchChart(bars, frame, row), [bars, frame, row])

  function ask(event: FormEvent) {
    event.preventDefault()
    const question = prompt.trim() || `Analyse ${focusSymbol} volatility...`
    const answer = row
      ? `${focusSymbol}: expected ${row.horizon}-day move ±${row.expVol.toFixed(2)}% (${row.annVol.toFixed(1)}% annualised), ${row.regime.toLowerCase()} regime at the ${Math.round(row.percentile)}th percentile. 80% range ${formatRangePct(row.low80Pct, row.high80Pct)} (${formatRangePrice(row.low80Price, row.high80Price)}). ${articles.length} recent headlines, sentiment ${mood.toLowerCase()}. This is a rule-based summary of stored forecasts, not a language model, and it gives no buy or sell view.`
      : `${focusSymbol} has no stored volatility forecast yet, so there is nothing to summarise.`
    setAnswers((current) => [{ question, answer }, ...current].slice(0, 4))
    setPrompt('')
  }

  return (
    <>
      <div className="card research-head">
        <div className="research-id">
          <span className="logo-name">NEXUS AI<span className="logo-quantum">QUANTUM</span></span>
          <strong className="cockpit-symbol">{focusSymbol}</strong>
          <span className="muted">{entry?.name ?? quote?.name ?? ''}</span>
        </div>
        <div className="research-price">
          <strong>{price === undefined ? '--' : `₹${formatNumber(price)}`}</strong>
          <span className={cx(change !== undefined && (change >= 0 ? 'chg-g' : 'chg-r'))}>{change === undefined ? '' : formatPercent(change)}</span>
          <span className="meta-badge">NSE</span>
          <span className="meta-badge">LTP</span>
          <span className="meta-badge">{session.session}</span>
          <span className="live-badge"><i aria-hidden="true" className="fa-solid fa-circle" style={{ fontSize: 7 }} />{session.open ? 'LIVE' : 'CLOSED'}</span>
        </div>
        <div className="research-tools">
          <GlobalSearch onSelect={(stock) => setFocusSymbol(stock.symbol)} placeholder="Switch stock..." />
          <button aria-label={watched ? 'Remove from watchlist' : 'Add to watchlist'} aria-pressed={watched} className="icon-btn" onClick={() => toggleWatch(focusSymbol)} type="button"><i aria-hidden="true" className={`fa-${watched ? 'solid' : 'regular'} fa-star`} /></button>
          <button className="btn btn--sm" onClick={() => openAnalysis(focusSymbol)} type="button">Full analysis</button>
          <button aria-label="Close research" className="icon-btn" onClick={() => navigate('dashboard')} type="button"><i aria-hidden="true" className="fa-solid fa-xmark" /></button>
        </div>
      </div>

      <div className="research-grid">
        <div className="research-col">
          <div className="card">
            <CardTitle icon="fa-satellite-dish" tag={<span className="muted">Avg 5D move</span>}>Sector Trends</CardTitle>
            {sectors.slice(0, 5).map((item) => (
              <div className="radar-row" key={item.sector}><span>{item.sector}</span><Bar tone="teal" value={(item.avgVol / maxSector) * 100} /><b>{item.avgVol.toFixed(2)}%</b></div>
            ))}
            {!sectors.length ? <Loading>Waiting for forecasts...</Loading> : null}
          </div>
          <div className="card">
            <CardTitle icon="fa-signal">Risk Regimes</CardTitle>
            {REGIMES.map((regime) => (
              <div className="radar-row" key={regime}><span>{regime}</span><Bar tone={regime === 'Low' ? 'green' : regime === 'Moderate' ? 'orange' : 'red'} value={mix[regime]} /><b>{mix[regime]}%</b></div>
            ))}
          </div>
          <div className="card">
            <CardTitle color="#f0c040" icon="fa-bolt">Live Alerts</CardTitle>
            {elevated.length ? elevated.map((item) => (
              <button className="alert-item alert-item--btn" key={item.symbol} onClick={() => setFocusSymbol(item.symbol)} type="button">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><div className="alert-dot alert-dot--red" /><span className="alert-title">High volatility: {item.symbol}</span></div>
                <div className="alert-desc" style={{ paddingLeft: 16 }}>±{item.expVol.toFixed(1)}% expected over {item.horizon} days</div>
              </button>
            )) : <div className="alert-empty">No elevated-volatility names right now.</div>}
          </div>
          <div className="card">
            <CardTitle icon="fa-diagram-project" tag={correlated.length ? <span className="muted" title={correlations.data?.data.window}>1Y daily returns</span> : undefined}>Correlated Assets</CardTitle>
            {correlated.length ? <div className="chip-row">{correlated.map((item) => <span className="chip" key={item.label} title={`${item.kind} · ${item.samples} days`}>{item.label} {item.pct > 0 ? '+' : ''}{item.pct}%</span>)}</div> : <div className="muted">{correlations.loading ? 'Computing correlations...' : correlations.data?.data.reason ?? correlations.error ?? 'No correlation data.'}</div>}
          </div>
        </div>

        <div className="research-col">
          <div className="card">
            <div className="toolbar">
              <CardTitle icon="fa-chart-line">{focusSymbol} · Price &amp; Probability Range</CardTitle>
              <div className="pred-controls">
                {FRAMES.map((item) => <button className={cx('pred-btn', frame === item.id && 'pred-btn--active')} key={item.id} onClick={() => setFrame(item.id)} type="button">{item.id}</button>)}
              </div>
            </div>
            {data.history.loading ? <Loading>Loading price history...</Loading> : bars.length > 1 ? (
              <>
                <div className="chart-container" style={{ height: 280 }}><ChartCanvas build={chartBuild} label={`${focusSymbol} price history with forecast range`} /></div>
                <p className="panel-note">Dashed lines are the stored 80% (P10-P90) and 90% (P5-P95) ranges for the next {row?.horizon ?? 5} trading days. {data.history.data?.data.stale ? 'Price history is cached.' : ''}</p>
              </>
            ) : <Loading>No price history for {focusSymbol} yet. Pick another stock.</Loading>}
            <div className="range-summary">
              <span>Risk <RegimeBadge regime={row?.regime} /></span>
              <span>Vol percentile <b>{row ? `${Math.round(row.percentile)}th` : '--'}</b></span>
              <span>80% range <b>{row ? formatRangePct(row.low80Pct, row.high80Pct) : '--'}</b></span>
            </div>
          </div>
          <div className="card">
            <CardTitle icon="fa-timeline">Regime Shift Timeline</CardTitle>
            {timeline.length ? (
              <>
                <div className="timeline" role="img" aria-label="Regime timeline">
                  {timeline.map((segment, index) => (
                    <div key={index} style={{ width: `${(segment.bars / timelineTotal) * 100}%`, background: SEGMENT_COLOR[segment.label] }} title={`${segment.label}: ${segment.bars} days`} />
                  ))}
                </div>
                <div className="chip-row">{Object.entries(SEGMENT_COLOR).map(([label, color]) => <span className="chip" key={label}><i className="legend-dot" style={{ background: color }} />{label}</span>)}</div>
              </>
            ) : <Loading>Needs about 45 trading days of history.</Loading>}
          </div>
          <div className="card">
            <CardTitle icon="fa-memory">AI Market Memory</CardTitle>
            <div className="stat-grid">
              <div className="stat"><span className="stat-label">Forecasts scored</span><strong className="stat-value">{scoredCount ?? '--'}</strong></div>
              <div className="stat"><span className="stat-label">Success Rate (80% range)</span><strong className="stat-value">{hitRate === undefined ? 'Pending' : formatRate(hitRate)}</strong></div>
            </div>
          </div>
        </div>

        <div className="research-col">
          <div className="card">
            <CardTitle icon="fa-sliders">Strategy Stance</CardTitle>
            <div className="verdict"><span className="stat-label">Range-based stance</span><strong className="verdict-value">NEUTRAL</strong></div>
            <div className="range-line"><span>Range width</span><span>{row ? `${Math.round(row.percentile)}th percentile` : '--'}</span></div>
            <Bar tone="teal" value={row?.percentile ?? 0} />
          </div>
          <div className="card">
            <CardTitle icon="fa-atom">NEXUS Neural Layers</CardTitle>
            <div className="stat-grid stat-grid--3">
              <div className="stat"><span className="stat-label">Emotional</span><strong className="stat-value">{mood}</strong></div>
              <div className="stat"><span className="stat-label">Confidence</span><strong className="stat-value">{row?.samples ? `${row.samples} samples` : 'n/a'}</strong></div>
              <div className="stat"><span className="stat-label">Futures</span><strong className="stat-value">{row ? `${row.horizon}-day` : '--'}</strong></div>
            </div>
          </div>
          <div className="card">
            <CardTitle icon="fa-terminal" tag={<span className="muted">Rule-based</span>}>AI Console</CardTitle>
            <form className="console" onSubmit={ask}>
              <input aria-label="Ask about the selected stock" onChange={(event) => setPrompt(event.target.value)} placeholder={`Analyse ${focusSymbol} volatility...`} value={prompt} />
              <button aria-label="Send" className="btn btn--primary btn--sm" type="submit"><i aria-hidden="true" className="fa-solid fa-paper-plane" /></button>
            </form>
            {answers.map((item, index) => (
              <div className="console-answer" key={index}><b>{item.question}</b><p>{item.answer}</p></div>
            ))}
          </div>
          <div className="card">
            <CardTitle icon="fa-newspaper">{focusSymbol} News</CardTitle>
            {data.news.loading ? <Loading>Loading headlines...</Loading> : articles.length ? articles.slice(0, 5).map((article, index) => {
              const url = articleUrl(article)
              return (
                <div className="mini-news-item" key={index}>
                  {url ? <a href={url} rel="noreferrer noopener" target="_blank">{article.title}</a> : <span>{article.title}</span>}
                  <small>{articleSource(article)} {ageLabel(article)}</small>
                </div>
              )
            }) : <Loading>No headlines for {focusSymbol} in the feed right now.</Loading>}
          </div>
        </div>
      </div>
    </>
  )
}
