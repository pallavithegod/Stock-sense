import { useCallback, useMemo, useState } from 'react'
import { ChartCanvas } from '../components/ChartCanvas'
import { GlobalSearch } from '../components/GlobalSearch'
import { Bar, CardTitle, PageHeader, RegimeBadge, SampleTag, Stat } from '../components/ui'
import { REGIMES, dominantRegime, median, regimeMix, sectorVolatility } from '../data/intel'
import type { IntelRow, Regime } from '../data/intel'
import { useMacroPressureQuery } from '../data/useMarket'
import { useIntel } from '../data/useIntel'
import { useSelection } from '../state/SelectionContext'
import { cx, formatNumber, formatRate } from '../utils/format'
import { marketSession } from '../utils/marketClock'
import { formatRangePct } from '../utils/rangeFormat'
import { sentimentOf } from '../utils/news'

type SortKey = 'symbol' | 'price' | 'expVol' | 'range' | 'percentile'
const PAGE_SIZE = 20

function heat(value: number) {
  return <Bar tone={value > 70 ? 'red' : value > 40 ? 'orange' : 'green'} value={value} />
}

export function PredictionsPage() {
  const intel = useIntel()
  const { openAnalysis, watchlist, toggleWatch } = useSelection()
  const { rows } = intel
  const [sector, setSector] = useState('')
  const [regime, setRegime] = useState<'' | Regime>('')
  const [text, setText] = useState('')
  const [onlyWatch, setOnlyWatch] = useState(false)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'percentile', dir: -1 })
  const [page, setPage] = useState(0)

  const mix = useMemo(() => regimeMix(rows), [rows])
  const dominant = dominantRegime(rows)
  const medianVol = median(rows.map((row) => row.expVol))
  const medianAnn = median(rows.map((row) => row.annVol))
  const medianSamples = median(rows.map((row) => row.samples ?? NaN))
  const sectors = useMemo(() => sectorVolatility(rows), [rows])
  const session = marketSession()
  const scoreboard = intel.scorecard.data?.data
  const macro = useMacroPressureQuery().data?.data
  const byHorizon = useMemo(() => scoreboard?.by_horizon ?? [], [scoreboard])
  // Shannon entropy of the regime mix, scaled 0-1: 0 when every stock is in one regime, 1 when evenly split.
  const entropy = rows.length ? -[mix.Low, mix.Moderate, mix.Elevated].map((share) => share / 100).filter((share) => share > 0).reduce((sum, share) => sum + share * Math.log(share), 0) / Math.log(3) : undefined
  const articles = intel.news.data?.data.articles ?? []
  const rated = articles.map(sentimentOf).filter((item) => item !== 'unrated')
  const posShare = rated.length ? Math.round((rated.filter((item) => item === 'positive').length / rated.length) * 100) : undefined
  const avgMove = intel.indices.reduce((sum, slot) => sum + Math.abs(slot.pct), 0) / Math.max(1, intel.indices.length)
  const moveClass = avgMove < 0.4 ? 'Calm' : avgMove < 0.9 ? 'Normal' : 'High'
  const posture = mix.Elevated > 30 ? 'REDUCE' : mix.Elevated < 10 ? 'GO' : 'BALANCED'
  const stance = mix.Elevated > 30 ? 'Defensive' : mix.Elevated < 10 ? 'Pro-Growth' : 'Balanced'
  const radar = useMemo(() => [...rows].sort((a, b) => b.percentile - a.percentile).slice(0, 10), [rows])
  const sectorOptions = useMemo(() => [...new Set(rows.map((row) => row.sector).filter((item): item is string => Boolean(item)))].sort(), [rows])

  const filtered = useMemo(() => {
    const needle = text.trim().toLowerCase()
    const list = rows.filter(
      (row) =>
        (!sector || row.sector === sector) &&
        (!regime || row.regime === regime) &&
        (!onlyWatch || watchlist.includes(row.symbol)) &&
        (!needle || row.symbol.toLowerCase().includes(needle) || (row.name ?? '').toLowerCase().includes(needle)),
    )
    const value = (row: IntelRow) =>
      sort.key === 'symbol' ? row.symbol : sort.key === 'price' ? row.price : sort.key === 'expVol' ? row.expVol : sort.key === 'range' ? (row.high80Pct ?? 0) - (row.low80Pct ?? 0) : row.percentile
    return list.sort((a, b) => {
      const av = value(a)
      const bv = value(b)
      return (typeof av === 'string' ? av.localeCompare(String(bv)) : Number(av) - Number(bv)) * sort.dir
    })
  }, [onlyWatch, regime, rows, sector, sort, text, watchlist])
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, pages - 1)
  const visible = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE)

  function sortBy(key: SortKey) {
    setSort((current) => ({ key, dir: current.key === key ? (current.dir === 1 ? -1 : 1) : key === 'symbol' ? 1 : -1 }))
    setPage(0)
  }
  const th = (key: SortKey, label: string) => (
    <th aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button className="th-btn" onClick={() => sortBy(key)} type="button">{label}{sort.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</button>
    </th>
  )

  const accuracyBuild = useCallback(
    () => ({
      type: 'bar' as const,
      data: {
        labels: byHorizon.map((item) => item.label),
        datasets: [
          { type: 'line' as const, label: 'Range hit rate (%)', data: byHorizon.map((item) => Math.round(item.observed_80 * 1000) / 10), borderColor: '#4fd1c5', backgroundColor: '#4fd1c5', yAxisID: 'y', tension: 0.35, borderWidth: 2.2, pointRadius: 4 },
          { label: 'Forecast count', data: byHorizon.map((item) => item.scored_forecasts), backgroundColor: 'rgba(167,139,250,0.35)', yAxisID: 'y1', borderRadius: 4 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: true, position: 'top' as const, align: 'end' as const, labels: { boxWidth: 12, boxHeight: 5 } } },
        scales: {
          x: { grid: {} },
          y: { min: 60, max: 100, grid: {}, ticks: { callback: (v: string | number) => `${v}%` } },
          y1: { position: 'right' as const, grid: { display: false } },
        },
      },
    }),
    [byHorizon],
  )

  const worldState = [
    { title: 'Market Session', value: session.status, sub: `${session.session} · next open ${session.nextOpen}`, heat: session.open ? 80 : 25, sample: false },
    { title: 'AI Regime', value: dominant ?? '--', sub: `${rows.length} forecasts · 3-model ensemble`, heat: mix.Elevated + mix.Moderate / 2, sample: false },
    { title: 'Macro Pulse', value: moveClass, sub: `Avg index move ${avgMove.toFixed(2)}%`, heat: Math.min(100, avgMove * 80), sample: intel.liveIndexCount === 0 },
    { title: 'Sentiment', value: posShare === undefined ? 'Unrated' : posShare >= 55 ? 'Positive' : posShare <= 45 ? 'Negative' : 'Neutral', sub: posShare === undefined ? 'Feed has no sentiment scores' : `${posShare}% positive headlines`, heat: posShare ?? 50, sample: false },
    { title: 'Risk Climate', value: mix.Elevated > 30 ? 'Fragile' : mix.Elevated > 15 ? 'Watch' : 'Stable', sub: `${mix.Elevated}% of names elevated`, heat: mix.Elevated * 2, sample: false },
    { title: 'Allocation Stance', value: stance, sub: 'From the elevated-volatility share', heat: mix.Elevated * 2, sample: false },
    macro?.score !== undefined
      ? { title: 'Macro Pressure', value: macro.label ?? '--', sub: `${macro.score.toFixed(0)}% market stress`, heat: macro.score, sample: false }
      : { title: 'Macro Pressure', value: '--', sub: macro?.reason ?? 'Waiting for market data', heat: 0, sample: false },
    { title: 'Sector Pulse', value: sectors[0]?.sector ?? '--', sub: sectors[0] ? `Most volatile · ${sectors[0].avgVol.toFixed(2)}% avg` : 'Waiting for sectors', heat: sectors[0] ? Math.min(100, sectors[0].avgVol * 30) : 0, sample: false },
  ]

  return (
    <>
      <PageHeader title="Multi-Timeframe Predictions" subtitle={`Stored ${intel.horizon}-day volatility ranges for ${rows.length || 'the tracked'} NSE stocks. They estimate the size of a move, not its direction.`} />

      <div className="metric-trio">
        <div className="card"><Stat label="Global Accuracy" sub={`80% range hit rate · ${scoreboard?.scored_forecasts ?? 0} scored`} value={scoreboard?.coverage ? formatRate(scoreboard.coverage.observed_80) : 'Pending'} /></div>
        <div className="card"><Stat label="Active Ensembles" sub="EWMA + HAR + GARCH, equal weight" value={rows.length ? '3 models' : '--'} /></div>
        <div className="card"><Stat label="Market Regime" sub={`Median move ${medianVol?.toFixed(2) ?? '--'}% · strategy range-only`} value={dominant ?? '--'} /></div>
      </div>

      <div className="card">
        <CardTitle icon="fa-globe">World State Intelligence</CardTitle>
        <div className="world-grid">
          {worldState.map((item) => (
            <div className="world-card" key={item.title}>
              <span className="stat-label">{item.title} {item.sample ? <SampleTag /> : null}</span>
              <strong className="stat-value">{item.value}</strong>
              <em className="stat-sub">{item.sub}</em>
              {heat(item.heat)}
            </div>
          ))}
        </div>
      </div>

      <div className="two-col">
        <div className="card">
          <CardTitle icon="fa-compass" tag={<span className="meta-badge" title="Direction is not modelled, so there are no conviction scores. The bars show the live volatility regime mix of the tracked stocks.">Regime mix</span>}>Futures Compass</CardTitle>
          {([['Low-volatility share', mix.Low, 'green'], ['Moderate share', mix.Moderate, 'orange'], ['Elevated share', mix.Elevated, 'red']] as const).map(([label, value, tone]) => (
            <div className="conviction" key={label}><span>{label}</span><Bar tone={tone} value={value} /><b>{value}%</b></div>
          ))}
          <div className="posture"><span className="stat-label">Risk posture</span><strong className={cx('posture-value', `posture-${posture.toLowerCase()}`)}>{posture}</strong></div>
          <div className="chip-row">
            <span className="chip">Sentiment {posShare === undefined ? 'n/a' : `${posShare}%`}</span>
            <span className="chip">Risk {mix.Elevated}%</span>
            <span className="chip" title="Spread of stocks across the three volatility regimes, 0 to 1">Entropy {entropy === undefined ? 'n/a' : entropy.toFixed(2)}</span>
            <span className="chip" title="Market-wide stress composite from VIX, dollar, oil, rupee and US yields">Macro {macro?.score === undefined ? 'n/a' : `${macro.score.toFixed(0)}%`}</span>
          </div>
        </div>
        <div className="card">
          <CardTitle icon="fa-link" tag={<span className="live-badge">Live feed</span>}>AI Cognitive State</CardTitle>
          <div className="stat-grid">
            <Stat label="Regime" value={dominant ?? '--'} />
            <Stat label="Volatility" value={medianAnn === undefined ? '--' : `${medianAnn.toFixed(1)}%`} />
            <Stat label="AI Mode" value="Range only" />
            <Stat label="Calibration" value={medianSamples === undefined ? '--' : `${Math.round(medianSamples)} samples`} />
          </div>
        </div>
      </div>

      <div className="card">
        <CardTitle icon="fa-crosshairs" tag={<span className="muted">Ranked by volatility percentile</span>}>Opportunity Radar · Watch List</CardTitle>
        <div className="table-wrap">
          <table className="data-table data-table--wide">
            <thead><tr><th>Rank</th><th>Asset</th><th>Move</th><th>Percentile</th><th>Risk</th><th>Action</th></tr></thead>
            <tbody>
              {radar.map((row, index) => (
                <tr className="row-click" key={row.symbol} onClick={() => openAnalysis(row.symbol)}>
                  <td>{index + 1}</td><td className="sym sym-t">{row.symbol}</td><td>±{row.expVol.toFixed(2)}%</td>
                  <td><Bar tone="orange" value={row.percentile} /></td><td><RegimeBadge regime={row.regime} /></td><td><span className="sbadge sbadge-h">NEUTRAL</span></td>
                </tr>
              ))}
              {!radar.length ? <tr><td className="table-note" colSpan={6}>Forecasts publish after market close.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <CardTitle icon="fa-chart-column" tag={<span className="muted">only the 5-day horizon is modelled</span>}>AI Model Performance Across Timeframes</CardTitle>
        {byHorizon.length ? (
          <div className="chart-container" style={{ height: 220 }}><ChartCanvas build={accuracyBuild} label="Range hit rate and forecast count by horizon" /></div>
        ) : (
          <div className="empty-note" role="status">{intel.scorecard.loading ? 'Loading scorecard...' : 'No forecast has been scored yet. Hit rates appear once forecasts are 5 trading days old.'}</div>
        )}
      </div>

      <div className="card">
        <div className="toolbar">
          <CardTitle icon="fa-list-check">Top Predictions</CardTitle>
          <div className="toolbar-right">
            <GlobalSearch onSelect={(stock) => { const symbol = stock.symbol.replace(/\.(NS|BO)$/i, ''); if (!watchlist.includes(symbol)) toggleWatch(symbol) }} placeholder="+ Add ticker to watchlist" />
          </div>
        </div>
        {watchlist.length ? (
          <div className="chip-row">
            {watchlist.map((symbol) => (
              <span className="chip chip--removable" key={symbol}>{symbol}<button aria-label={`Remove ${symbol}`} onClick={() => toggleWatch(symbol)} type="button">×</button></span>
            ))}
          </div>
        ) : null}
        <div className="filters">
          <label>Search<input onChange={(event) => { setText(event.target.value); setPage(0) }} placeholder="Symbol or name" value={text} /></label>
          <label>Sector<select onChange={(event) => { setSector(event.target.value); setPage(0) }} value={sector}><option value="">All Sectors</option>{sectorOptions.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Risk regime<select onChange={(event) => { setRegime(event.target.value as '' | Regime); setPage(0) }} value={regime}><option value="">All</option>{REGIMES.map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="check"><input checked={onlyWatch} onChange={(event) => { setOnlyWatch(event.target.checked); setPage(0) }} type="checkbox" />Watchlist only</label>
        </div>
        <div className="table-wrap">
          <table className="data-table data-table--wide">
            <caption className="sr-only">Stored volatility forecasts per stock</caption>
            <thead><tr>{th('symbol', 'Stock')}{th('price', 'Last Close')}{th('expVol', `${intel.horizon}D Move`)}{th('range', '80% Range')}<th>90% Range</th>{th('percentile', 'Vol Percentile')}<th>Risk</th><th>Signal</th><th>Action</th></tr></thead>
            <tbody>
              {visible.map((row) => (
                <tr className="row-click" key={row.symbol} onClick={() => openAnalysis(row.symbol)}>
                  <td><span className="sym sym-t">{row.symbol}</span><div className="sub-line">{row.name ?? ''}</div></td>
                  <td className="price-cell">₹{formatNumber(row.price)}</td>
                  <td>±{row.expVol.toFixed(2)}%</td>
                  <td>{formatRangePct(row.low80Pct, row.high80Pct)}<div className="sub-line">₹{formatNumber(row.low80Price)} to ₹{formatNumber(row.high80Price)}</div></td>
                  <td>{formatRangePct(row.low90Pct, row.high90Pct)}</td>
                  <td className="pct-cell"><Bar tone="teal" value={row.percentile} /><span className="sub-line">{Math.round(row.percentile)}th</span></td>
                  <td><RegimeBadge regime={row.regime} /></td>
                  <td><span className="sbadge sbadge-h">NEUTRAL</span></td>
                  <td><button className="btn btn--sm" onClick={(event) => { event.stopPropagation(); openAnalysis(row.symbol) }} type="button">Analyze</button></td>
                </tr>
              ))}
              {!visible.length ? <tr><td className="table-note" colSpan={9}>{intel.forecasts.loading ? 'Loading forecasts...' : 'No forecasts match the filters.'}</td></tr> : null}
            </tbody>
          </table>
        </div>
        <div className="pager">
          <button className="btn btn--sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} type="button">Previous</button>
          <span>Page {safePage + 1} of {pages} · {filtered.length} stocks</span>
          <button className="btn btn--sm" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)} type="button">Next</button>
        </div>
      </div>
    </>
  )
}
