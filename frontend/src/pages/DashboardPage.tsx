import { useCallback, useMemo, useState } from 'react'
import { ChartCanvas } from '../components/ChartCanvas'
import { cssVar } from '../data/charts'
import { CardTitle, LiveTag, RegimeBadge, SampleTag } from '../components/ui'
import { dominantRegime, histogram, median, regimeMix } from '../data/intel'
import { useIntel } from '../data/useIntel'
import {
  useCommoditiesQuery,
  useCryptoQuery,
  useFxQuery,
  useRatesQuery,
  useScenarioStressQuery,
  useScenariosQuery,
  useScorecardHistoryQuery,
} from '../data/useMarket'
import { useAuth } from '../auth/useAuth'
import { useSelection } from '../state/SelectionContext'
import { useTheme } from '../state/theme'
import { cx, deltaFromPercent, formatNumber, formatPercent, formatRate, formatSigned } from '../utils/format'
import { ageLabel, articleSource, articleInsight, articleUrl, sentimentOf, sentimentScore } from '../utils/news'

const cls = (value: number) => (value >= 0 ? 'chg-g' : 'chg-r')

type FeedQuery = {
  loading: boolean
  error: string | null
  refetch: () => void
  data?: { data: { status: string; reason?: string; missing?: string[]; note?: string } }
}

/** Empty, loading and error row for a market card. Never shows placeholder numbers. */
function FeedNote({ query, count, colSpan }: { query: FeedQuery; count: number; colSpan: number }) {
  if (count) return null
  const text = query.loading ? 'Loading...' : query.data?.data.reason ?? query.error ?? 'No data right now.'
  return (
    <tr>
      <td className="table-note" colSpan={colSpan}>
        {text}
        {!query.loading ? <> <button className="btn btn--xs" onClick={query.refetch} type="button">Retry</button></> : null}
      </td>
    </tr>
  )
}

/** Live badge for a feed, or a Delayed badge when the server is serving its last good snapshot. */
function feedTag(query: FeedQuery, count: number) {
  if (!count) return undefined
  const payload = query.data?.data
  if (payload?.status === 'stale') return <span className="meta-badge" title="The data provider is not answering. This is the last good snapshot.">Delayed</span>
  const missing = payload?.missing?.length ? ` Not returned: ${payload.missing.join(', ')}.` : ''
  return <LiveTag detail={`Live from the market data provider.${missing}${payload?.note ? ` ${payload.note}` : ''}`} />
}

function heatCells(score: number) {
  // Four cells: red, orange, yellow, green. The cell matching the score is lit.
  const lit = score <= -0.5 ? 0 : score < 0 ? 1 : score < 0.5 ? 2 : 3
  return ['red', 'orange', 'yellow', 'green'].map((tone, index) => (
    <span className={`heat-cell heat-cell--${tone}`} key={tone} style={{ opacity: index === lit ? 1 : 0.25 }} />
  ))
}

export function DashboardPage() {
  const intel = useIntel()
  const { user } = useAuth()
  const { openAnalysis, watchlist } = useSelection()
  const { rows, indices } = intel
  const theme = useTheme()
  const [predTab, setPredTab] = useState<'monthly' | 'weekly'>('monthly')
  const [hiddenScenarios, setHiddenScenarios] = useState<string[]>([])
  const [chosenScenario, setChosenScenario] = useState('')
  const [alertIndex, setAlertIndex] = useState(0)
  const fx = useFxQuery()
  const commodities = useCommoditiesQuery()
  const crypto = useCryptoQuery()
  const rates = useRatesQuery()
  const history = useScorecardHistoryQuery(predTab === 'monthly' ? 'month' : 'week')
  const scenarios = useScenariosQuery()
  const scenarioDefs = useMemo(() => scenarios.data?.data.scenarios ?? [], [scenarios.data])
  const scenarioList = scenarioDefs.filter((item) => !hiddenScenarios.includes(item.id))
  const activeScenario = scenarioList.some((item) => item.id === chosenScenario) ? chosenScenario : (scenarioList[0]?.id ?? '')
  const stress = useScenarioStressQuery(activeScenario)
  const fxItems = fx.data?.data.items ?? []
  const commodityItems = commodities.data?.data.items ?? []
  const cryptoItems = crypto.data?.data.items ?? []
  const rateItems = rates.data?.data.items ?? []
  const historyPoints = useMemo(() => history.data?.data.points ?? [], [history.data])

  const liveMix = useMemo(() => regimeMix(rows), [rows])
  // Until forecasts load, draw a sample split so the half-circle is never empty.
  const mixIsSample = rows.length === 0
  const mix = useMemo(() => (mixIsSample ? { Low: 58, Moderate: 24, Elevated: 18 } : liveMix), [liveMix, mixIsSample])
  const medianVol = median(rows.map((row) => row.expVol))
  const medianAnn = median(rows.map((row) => row.annVol))
  const elevated = useMemo(() => rows.filter((row) => row.regime === 'Elevated').sort((a, b) => b.percentile - a.percentile), [rows])
  const dominant = dominantRegime(rows)
  const scoreboard = intel.scorecard.data?.data
  const hitRate = scoreboard?.coverage?.observed_80
  const bins = useMemo(() => histogram(rows.map((row) => row.expVol), 10), [rows])
  const topStocks = useMemo(() => {
    const watched = rows.filter((row) => watchlist.includes(row.symbol))
    const rest = [...rows].sort((a, b) => b.expVol - a.expVol)
    return [...watched, ...rest.filter((row) => !watched.includes(row))].slice(0, 6)
  }, [rows, watchlist])
  const quotes = useMemo(() => new Map((intel.universe.data?.data ?? []).map((stock) => [stock.symbol, stock])), [intel.universe.data])
  const articles = intel.news.data?.data.articles ?? []
  const liveNews = articles.length > 0
  const news = liveNews ? articles.slice(0, 4) : []
  const stressed = stress.data?.data
  const spotlight = elevated.length ? elevated[alertIndex % elevated.length] : undefined
  const nifty = indices[0]

  const gaugeBuild = useCallback(
    () => ({
      type: 'doughnut' as const,
      data: {
        labels: ['Low', 'Moderate', 'Elevated'],
        datasets: [{ data: [mix.Low, mix.Moderate, mix.Elevated], backgroundColor: ['#4ade80', '#fb923c', '#f87171'], borderWidth: 0, circumference: 180, rotation: 270, cutout: '72%', hoverOffset: 4 }],
      },
      options: {
        responsive: false,
        plugins: { legend: { display: false }, tooltip: { enabled: true, callbacks: { label: (ctx: { label: string; parsed: number }) => ` ${ctx.label}: ${ctx.parsed}%` } } },
        animation: { duration: 900 },
      },
    }),
    [mix],
  )

  const predBuild = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const d = {
        labels: historyPoints.map((point) => point.label),
        forecast: historyPoints.map((point) => point.forecast_vol_pct),
        realised: historyPoints.map((point) => point.realised_vol_pct),
      }
      const fillA = ctx.createLinearGradient(0, 0, 0, 220)
      fillA.addColorStop(0, 'rgba(79,209,197,0.25)')
      fillA.addColorStop(1, 'rgba(79,209,197,0)')
      const fillB = ctx.createLinearGradient(0, 0, 0, 220)
      fillB.addColorStop(0, 'rgba(167,139,250,0.18)')
      fillB.addColorStop(1, 'rgba(167,139,250,0)')
      const point = { pointRadius: 6, pointBorderColor: cssVar('--surface-2'), pointBorderWidth: 2, pointHoverRadius: 9, tension: 0.42, fill: true }
      return {
        type: 'line' as const,
        data: {
          labels: d.labels,
          datasets: [
            { label: 'Forecast volatility', data: d.forecast, borderColor: '#4fd1c5', backgroundColor: fillA, borderWidth: 2.5, pointBackgroundColor: '#4fd1c5', order: 1, ...point },
            { label: 'Realised volatility', data: d.realised, borderColor: '#a78bfa', backgroundColor: fillB, borderWidth: 2.2, borderDash: [6, 4], pointBackgroundColor: '#a78bfa', order: 2, ...point },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index' as const, intersect: false },
          animation: { duration: 900 },
          plugins: {
            legend: { display: true, position: 'top' as const, align: 'end' as const, labels: { font: { size: 11, weight: '600' as const }, boxWidth: 14, boxHeight: 5, padding: 16 } },
            tooltip: { callbacks: { label: (c: { dataset: { label?: string }; parsed: { y: number | null } }) => ` ${c.dataset.label}: ${(c.parsed.y ?? 0).toFixed(2)}%` } },
          },
          scales: {
            x: { grid: {}, ticks: { font: { size: 11 } } },
            y: { beginAtZero: true, grid: {}, ticks: { font: { size: 11 }, callback: (v: string | number) => `${Number(v).toFixed(1)}%` } },
          },
        },
      }
    },
    // The point ring colour comes from the theme, so rebuild when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [historyPoints, theme],
  )

  const miniBars = bins.length ? bins : []
  const maxBin = Math.max(1, ...miniBars)

  return (
    <>
      {/* ROW 1 */}
      <div className="row-1">
        <div className="card card--mkt-indices">
          <div className="mkt-head">
            <CardTitle icon="fa-earth-asia">Market Indices</CardTitle>
            {intel.liveIndexCount > 0 ? <LiveTag detail={`${intel.liveIndexCount} of ${indices.length} indices are live. The rest are sample values.`} /> : <SampleTag detail="Index quotes are sample values until the dashboard feed returns them." />}
          </div>
          <div className="mkt-indices-grid">
            {indices.map((slot) => (
              <div className={cx('mkt-index-item', slot.sample && 'mkt-index-item--sample')} key={slot.key} title={slot.sample ? 'Sample value' : 'Live'}>
                <span>{slot.label}{slot.sample ? ' *' : ''}</span>
                <strong>{formatNumber(slot.value)}</strong>
                <em className={cx('idx-change', slot.pct >= 0 ? 'pos-badge' : 'neg-badge')}>
                  <span className="idx-pts">{formatSigned(slot.pts)}</span>
                  <span>{formatPercent(slot.pct)}</span>
                </em>
              </div>
            ))}
          </div>
        </div>

        <div className="card card--welcome-portfolio">
          <div className="wp-top">
            <div className="wp-welcome">
              <p className="welcome-greeting">{user ? `Welcome, ${user.email?.split('@')[0] ?? 'back'}` : 'Welcome to StockSense'}</p>
              <h2 className="welcome-title">Market Risk <span className="accent-teal">Snapshot</span></h2>
              <div className="market-meta-badges">
                <span className="meta-badge"><i aria-hidden="true" className="fa-solid fa-calendar-day" style={{ fontSize: 9, marginRight: 3 }} />Horizon: {intel.horizon}-day</span>
                {mixIsSample ? <SampleTag detail="Regime split is a sample until forecasts load." /> : null}
                <span className={cx('meta-badge', elevated.length > 0 && 'meta-badge--red')}>
                  <i aria-hidden="true" className="fa-solid fa-triangle-exclamation" style={{ fontSize: 9, marginRight: 3 }} />Elevated: {elevated.length}
                </span>
              </div>
            </div>
            <div className="gauge-section">
              <div style={{ position: 'relative', width: 200, height: 110, flexShrink: 0 }}>
                <ChartCanvas build={gaugeBuild} height={110} label="Volatility regime mix" width={200} />
                <div className="gauge-overlay">
                  <div className="gauge-big-val">Low <span>{mix.Low}</span>%</div>
                  <div className="gauge-sub-val">Moderate {mix.Moderate}%</div>
                </div>
              </div>
              <div className="gauge-labels">
                <div className="gauge-item"><span className="gauge-label">Low</span><span className="gauge-val gauge-val--green">{mix.Low}%</span></div>
                <div className="gauge-item"><span className="gauge-label">Moderate</span><span className="gauge-val gauge-val--orange">{mix.Moderate}%</span></div>
                <div className="gauge-item"><span className="gauge-label">Elevated</span><span className="gauge-val gauge-val--red">{mix.Elevated}%</span></div>
              </div>
            </div>
          </div>
          <div className="wp-portfolio">
            <div className="wp-port-item"><span>Stocks Tracked</span><strong>{rows.length || '--'}</strong></div>
            <div className="wp-port-item">
              <span>Median {intel.horizon}D Move</span>
              <div><b>{medianVol === undefined ? '--' : `${medianVol.toFixed(2)}%`}</b><em>{dominant ?? '--'} regime</em></div>
            </div>
            <div className="wp-port-item no-border">
              <span>Median Annualised Vol</span>
              <div><b className="red-val">{medianAnn === undefined ? '--' : `${medianAnn.toFixed(1)}%`}</b><em>{intel.asOf ?? '--'}</em></div>
            </div>
          </div>
        </div>
      </div>

      {/* ROW 2 */}
      <div className="row-2">
        <div className="card card--prediction">
          <div className="prediction-header">
            <CardTitle icon="fa-chart-area" tag={historyPoints.length ? <LiveTag detail="Average stored 5-day volatility forecast against the volatility that followed, per period." /> : undefined}>Forecast vs Reality</CardTitle>
            <div className="pred-controls">
              <button className={cx('pred-btn', predTab === 'monthly' && 'pred-btn--active')} onClick={() => setPredTab('monthly')} type="button">Monthly</button>
              <button className={cx('pred-btn', predTab === 'weekly' && 'pred-btn--active')} onClick={() => setPredTab('weekly')} type="button">Weekly</button>
            </div>
          </div>
          {historyPoints.length ? (
            <div className="chart-container" style={{ height: 220 }}><ChartCanvas build={predBuild} label="Forecast versus realised volatility" /></div>
          ) : (
            <div className="empty-note" role="status">
              {history.loading ? 'Loading scored forecasts...' : history.data?.data.reason ?? history.error ?? 'No forecast has been scored yet. Each forecast is scored once its 5 trading days have passed.'}
            </div>
          )}
        </div>

        <div className="card card--portfolio2">
          <div className="p2-header">
            <CardTitle icon="fa-signal">Signal Quality</CardTitle>
            <span className="p2-stat">{scoreboard?.scored_forecasts !== undefined ? `${scoreboard.scored_forecasts} scored` : 'Scoring'}</span>
          </div>
          <div className="p2-section">
            <div className="p2-row"><span className="p2-label">80% Range Hit Rate</span><span className="p2-val">{hitRate === undefined ? 'Pending' : formatRate(hitRate)}</span></div>
            <div className="p2-tabs">
              <span className="p2-tab p2-tab--active">D5</span>
              <span className="p2-tab-label">Nominal 80%</span>
              <div className="p2-tab-bars"><span className="bar-blue" /><span className="bar-blue" /><span className="bar-teal" /></div>
            </div>
          </div>
          <div className="p2-divider" />
          <div className="p2-section">
            <div className="p2-row"><span className="p2-label">Vol Distribution</span></div>
            <div className="p2-val-row">
              <span className="p2-big-val">{medianVol === undefined ? '--' : `${medianVol.toFixed(2)}%`}</span>
              <span className="p2-change-pos">median</span>
              <div className="p2-mini-bars">
                {miniBars.map((count, index) => <span key={index} style={{ height: `${Math.max(3, (count / maxBin) * 22)}px` }} />)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ROW 3 */}
      <div className="row-3">
        <div className="card card--news">
          <div className="news-header">
            <CardTitle icon="fa-newspaper">News &amp; Event Impact</CardTitle>
            <span className="news-dropdown">Latest Feed</span>
          </div>
          {liveNews
            ? news.map((article, index) => {
                const url = articleUrl(article)
                const sentiment = sentimentOf(article)
                const body = (
                  <>
                    <div className="news-item-icon"><i aria-hidden="true" className="fa-solid fa-chart-line" style={{ fontSize: 13, color: '#4fd1c5' }} /></div>
                    <div className="news-item-content">
                      <div className="news-item-source">{article.title}{url ? <i aria-hidden="true" className="fa-solid fa-arrow-up-right-from-square news-ext" /> : null}</div>
                      <div className="news-item-meta">
                        <span className="news-sentiment-pos">Sentiment: {sentiment === 'unrated' ? 'Unrated' : sentiment[0].toUpperCase() + sentiment.slice(1)}</span>
                        <div className="news-heat-bar">{heatCells(sentimentScore(article))}</div>
                      </div>
                      <div className="news-item-desc">{articleInsight(article) || 'Headline from the live market feed.'}</div>
                      <div className="news-item-stats"><span className="news-stat">{articleSource(article)}</span><span className="news-age">{ageLabel(article)}</span></div>
                    </div>
                  </>
                )
                return url ? (
                  <a className="news-item news-item--link" href={url} key={`${article.title}-${index}`} rel="noreferrer noopener" target="_blank" title={`Open on ${articleSource(article)}`}>{body}</a>
                ) : (
                  <div className="news-item" key={`${article.title}-${index}`}>{body}</div>
                )
              })
            : (
                <div className="news-empty" role="status">
                  {intel.news.loading
                    ? 'Loading headlines...'
                    : intel.news.error
                      ? `Could not load headlines: ${intel.news.error}`
                      : 'No headlines in the live feed right now.'}
                  {!intel.news.loading ? <> <button className="btn btn--xs" onClick={() => intel.news.refetch()} type="button">Retry</button></> : null}
                </div>
              )}
        </div>

        <div className="card card--alerts">
          <div className="alerts-header alerts-hd">
            <CardTitle color="#f0c040" icon="fa-bolt">Risk Alerts</CardTitle>
            <span className="alerts-count">{elevated.length} Active</span>
          </div>
          {elevated.length ? (
            elevated.slice(0, 4).map((row) => (
              <button className="alert-item alert-item--btn" key={row.symbol} onClick={() => openAnalysis(row.symbol)} type="button">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                  <div className="alert-dot alert-dot--red" />
                  <span className="alert-title">{row.symbol}</span>
                  <span style={{ marginLeft: 'auto', fontSize: 10.5, fontWeight: 600, color: 'var(--red)' }}>±{row.expVol.toFixed(1)}%</span>
                </div>
                <div className="alert-desc" style={{ paddingLeft: 16 }}>Expected {row.horizon}-day move is in the top quartile ({Math.round(row.percentile)}th percentile).</div>
              </button>
            ))
          ) : (
            <div className="alert-empty">No elevated-volatility names right now.</div>
          )}
        </div>

        <div className="card card--scenario">
          <div className="scenario-header">
            <CardTitle color="#fb923c" icon="fa-flask" tag={<span className="meta-badge" title="The multipliers are stated assumptions applied to live stored forecasts. They are not estimated from past shocks.">Assumption</span>}>Scenario Lab</CardTitle>
          </div>
          <p className="scenario-desc">Stress the live median {intel.horizon}-day move under a macro shock.</p>
          {!scenarioList.length ? <div className="empty-note" role="status">{scenarios.loading ? 'Loading scenarios...' : scenarios.error ?? 'No scenarios available.'}</div> : null}
          {scenarioList.map((item) => (
            <div className={cx('scenario-item', activeScenario === item.id && 'scenario-item--active')} key={item.id}>
              <div className="scenario-bar-icon"><i aria-hidden="true" className={`fa-solid ${item.icon}`} style={{ fontSize: 10, color: item.color }} /></div>
              <span className="scenario-name">{item.name}</span>
              <div className="scenario-actions">
                <button aria-label={`Run ${item.name}`} className="sa-btn sa-btn--green" onClick={() => setChosenScenario(item.id)} type="button"><i aria-hidden="true" className="fa-solid fa-play" /></button>
                <button aria-label={`Remove ${item.name}`} className="sa-btn sa-btn--red-hover" onClick={() => setHiddenScenarios((ids) => [...ids, item.id])} type="button"><i aria-hidden="true" className="fa-solid fa-xmark" /></button>
              </div>
            </div>
          ))}
          {stressed?.scenario && stressed.median_base_vol_pct !== undefined && stressed.median_stressed_vol_pct !== undefined ? (
            <p className="scenario-result">{stressed.scenario.name}: median move {stressed.median_base_vol_pct.toFixed(2)}% → ±{stressed.median_stressed_vol_pct.toFixed(2)}% (×{stressed.scenario.multiplier})</p>
          ) : activeScenario && !stress.loading ? (
            <p className="scenario-result">{stressed?.reason ?? stress.error ?? 'Forecasts are needed to run a scenario.'}</p>
          ) : null}
        </div>
      </div>

      {/* ROW 4 */}
      <div className="row-4">
        <div className="card card--stocks">
          <CardTitle icon="fa-indian-rupee-sign">Top Stocks</CardTitle>
          <table className="data-table">
            <thead><tr><th>Symbol</th><th>Price</th><th>Risk</th></tr></thead>
            <tbody>
              {topStocks.length ? topStocks.map((row) => {
                const quote = quotes.get(row.symbol)
                const price = quote?.current_price ?? quote?.price ?? row.price
                const pct = quote?.change_percent
                return (
                  <tr className="row-click" key={row.symbol} onClick={() => openAnalysis(row.symbol)}>
                    <td className="sym sym-t">{row.symbol}</td>
                    <td className="price-cell">
                      ₹{formatNumber(price)}
                      {pct !== undefined ? <div className={cx('sub-line', cls(pct))}>{formatSigned(deltaFromPercent(price, pct))} ({formatPercent(pct)})</div> : null}
                    </td>
                    <td><RegimeBadge regime={row.regime} /></td>
                  </tr>
                )
              }) : <tr><td colSpan={3} className="table-note">{intel.forecasts.loading ? 'Loading forecasts...' : 'Forecasts publish after market close.'}</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="card card--fx">
          <CardTitle icon="fa-dollar-sign" tag={feedTag(fx, fxItems.length)}>Top FX Pairs</CardTitle>
          <table className="data-table">
            <thead><tr><th>Pair</th><th>Move</th><th>Bias</th></tr></thead>
            <tbody>
              <FeedNote colSpan={3} count={fxItems.length} query={fx} />
              {fxItems.map((row) => (
                <tr key={row.pair}><td className="sym sym-t">{row.pair}</td><td className={cls(row.change_percent)}>{formatPercent(row.change_percent)}<div className="sub-line">{formatNumber(row.rate)} ({formatSigned(row.change)})</div></td><td><span className={cx('sbadge', row.bias === 'Firm' ? 'sbadge-b' : row.bias === 'Soft' ? 'sbadge-s' : 'sbadge-h')}>{row.bias.toUpperCase()}</span></td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card card--bullion">
          <CardTitle color="#f0c040" icon="fa-coins" tag={feedTag(commodities, commodityItems.length)}>Bullion &amp; Commodities</CardTitle>
          <table className="data-table">
            <thead><tr><th>Asset</th><th>Price</th><th>Move %</th></tr></thead>
            <tbody>
              <FeedNote colSpan={3} count={commodityItems.length} query={commodities} />
              {commodityItems.map((row) => (
                <tr key={row.name}><td className="sym" title={row.unit}>{row.name}</td><td className="price-cell">${formatNumber(row.price)}</td><td><span className={cls(row.change_percent)}>{formatPercent(row.change_percent)}</span><div className="sub-line">{formatSigned(row.change)}</div></td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card card--rates">
          <CardTitle color="#a78bfa" icon="fa-building-columns" tag={feedTag(rates, rateItems.length)}>Interest Rates</CardTitle>
          <table className="data-table">
            <thead><tr><th>Rate</th><th>Level</th><th>Trend</th></tr></thead>
            <tbody>
              <FeedNote colSpan={3} count={rateItems.length} query={rates} />
              {rateItems.map((row) => (
                <tr key={row.name}>
                  <td className="sym" title={[row.detail, row.as_of ? `as of ${row.as_of}` : ''].filter(Boolean).join(' · ')}>{row.name}</td>
                  <td className="price-cell">{row.rate.toFixed(2)}%</td>
                  <td>{row.trend ? <span className={row.trend === 'Cut' ? 'chg-g' : row.trend === 'Hold' ? '' : 'chg-r'}>{row.trend}</span> : row.change_bp !== undefined ? <span className={row.change_bp <= 0 ? 'chg-g' : 'chg-r'}>{formatSigned(row.change_bp)} bp</span> : '--'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rates.data?.data.note ? <p className="panel-note">{rates.data.data.note}</p> : null}
        </div>

        <div className="card card--crypto">
          <CardTitle color="#f0c040" icon="fa-bitcoin-sign" tag={feedTag(crypto, cryptoItems.length)}>Crypto Markets</CardTitle>
          <table className="data-table">
            <thead><tr><th>Asset</th><th>Price</th><th>24h %</th></tr></thead>
            <tbody>
              <FeedNote colSpan={3} count={cryptoItems.length} query={crypto} />
              {cryptoItems.map((row) => (
                <tr key={row.symbol}><td className="sym sym-t">{row.symbol}</td><td className="price-cell">${formatNumber(row.price)}</td><td><span className={cls(row.change_percent)}>{formatPercent(row.change_percent)}</span><div className="sub-line">{formatSigned(row.change)}</div></td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card card--scenarioticker">
          <div className="ticker-row">
            <div className="ticker-icon"><i aria-hidden="true" className="fa-solid fa-atom" style={{ fontSize: 20, color: '#f0c040' }} /></div>
            <div className="ticker-data">
              <div className="ticker-price">{formatNumber(nifty.value)} <span className={nifty.pct >= 0 ? 'ticker-change-pos' : 'ticker-change-neg'}>{formatPercent(nifty.pct)}</span></div>
              <div className="ticker-label">{nifty.label} · Updated: <span className="ticker-time">{intel.asOf ?? '--'}</span></div>
            </div>
          </div>
          <div className="ticker-footer">
            <div className="ticker-footer-icon"><i aria-hidden="true" className="fa-solid fa-flask" style={{ fontSize: 11, color: '#fb923c' }} /></div>
            <span className="ticker-footer-text">{spotlight ? spotlight.symbol : 'Watchlist'}</span>
            <span className="ticker-footer-sub">{spotlight ? `High-volatility name, ±${spotlight.expVol.toFixed(1)}% expected.` : 'No elevated names to flag.'}</span>
            <div className="ticker-footer-btns">
              <button aria-label="Previous alert" className="tfb" disabled={elevated.length < 2} onClick={() => setAlertIndex((i) => (i - 1 + elevated.length) % Math.max(1, elevated.length))} type="button"><i aria-hidden="true" className="fa-solid fa-backward-step" style={{ fontSize: 8 }} /></button>
              <button aria-label="Open analysis" className="tfb" disabled={!spotlight} onClick={() => spotlight && openAnalysis(spotlight.symbol)} type="button"><i aria-hidden="true" className="fa-solid fa-play" style={{ fontSize: 8 }} /></button>
              <button aria-label="Next alert" className="tfb" disabled={elevated.length < 2} onClick={() => setAlertIndex((i) => (i + 1) % Math.max(1, elevated.length))} type="button"><i aria-hidden="true" className="fa-solid fa-forward-step" style={{ fontSize: 8 }} /></button>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
