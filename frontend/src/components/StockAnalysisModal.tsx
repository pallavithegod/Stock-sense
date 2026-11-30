import { useEffect, useMemo, useRef } from 'react'
import { Bar, RegimeBadge } from './ui'
import { useFundamentalsQuery } from '../data/useMarket'
import { useIntel, useSymbolData } from '../data/useIntel'
import { useSelection } from '../state/SelectionContext'
import { cx, formatNumber, formatPercent } from '../utils/format'
import { formatRangePct, formatRangePrice } from '../utils/rangeFormat'
import { stockChange, stockPrice } from '../utils/stockAdapter'
import { annualVolatility, closesOf, macd, rsi, rsiLabel, sma, volumeRatio, yearRange } from '../utils/technicals'

type Factor = { name: string; status: 'Positive' | 'Negative' | 'Neutral'; detail: string }

function sentimentMood(articles: Array<{ sentiment?: string }>): string {
  const rated = articles.filter((article) => article.sentiment)
  if (!rated.length) return 'UNRATED'
  const score = rated.reduce((sum, a) => sum + (/pos|bull/i.test(a.sentiment ?? '') ? 1 : /neg|bear/i.test(a.sentiment ?? '') ? -1 : 0), 0)
  return score > 0 ? 'POSITIVE' : score < 0 ? 'NEGATIVE' : 'NEUTRAL'
}

/** The single stock-inspection view. Opened from search, Dashboard, Predictions and Portfolio. */
export function StockAnalysisModal({ symbol }: { symbol: string }) {
  const { closeAnalysis, navigate, setFocusSymbol, watchlist, toggleWatch } = useSelection()
  const intel = useIntel()
  const data = useSymbolData(symbol)
  const fundamentalsQuery = useFundamentalsQuery(symbol)
  const fundamentals = fundamentalsQuery.data?.data
  const fundamentalsOk = fundamentals?.status === 'ok'
  const fund = (value: number | null | undefined, digits = 2) => (value === null || value === undefined ? '--' : value.toFixed(digits))
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeAnalysis()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [closeAnalysis])

  const row = intel.rows.find((item) => item.symbol === symbol)
  const entry = intel.directory.get(symbol)
  const quote = data.quote.data?.data
  const bars = useMemo(() => data.history.data?.data.prices ?? [], [data.history.data])
  const closes = useMemo(() => closesOf(bars), [bars])
  const last = bars[bars.length - 1]
  const price = (quote ? stockPrice(quote) : undefined) ?? last?.close ?? row?.price
  const change = quote ? stockChange(quote) : undefined
  const changeAbs = price !== undefined && change !== undefined ? (price * change) / (100 + change) : undefined
  const ma20 = sma(closes, 20)
  const ma50 = sma(closes, 50)
  const rsiValue = rsi(closes)
  const macdValue = macd(closes)
  const realised = annualVolatility(closes)
  const range = yearRange(bars)
  const volRatio = volumeRatio(bars)
  const articles = data.news.data?.articles ?? []
  const mood = sentimentMood(articles)

  const factors: Factor[] = []
  if (row) {
    factors.push({
      name: 'Volatility regime',
      status: row.regime === 'Elevated' ? 'Negative' : row.regime === 'Low' ? 'Positive' : 'Neutral',
      detail: `5-day expected move ${row.expVol.toFixed(2)}% sits at the ${Math.round(row.percentile)}th percentile of the tracked universe.`,
    })
  }
  if (ma50 !== undefined && price !== undefined) {
    factors.push({ name: 'Trend vs 50-day average', status: price >= ma50 ? 'Positive' : 'Negative', detail: `Price is ${price >= ma50 ? 'above' : 'below'} the 50-day average of ${formatNumber(ma50)}.` })
  }
  if (rsiValue !== undefined) {
    factors.push({ name: 'RSI (14)', status: rsiValue >= 70 ? 'Negative' : rsiValue <= 30 ? 'Positive' : 'Neutral', detail: `RSI is ${rsiValue.toFixed(1)} (${rsiLabel(rsiValue)}).` })
  }
  if (volRatio !== undefined) {
    factors.push({ name: 'Volume', status: 'Neutral', detail: `Latest volume is ${volRatio.toFixed(2)}x the 20-day average.` })
  }

  const watched = watchlist.includes(symbol)
  const reasoning = row
    ? `${entry?.name ?? symbol} has a stored ${row.horizon}-day volatility forecast of ${row.expVol.toFixed(2)}% (${row.annVol.toFixed(1)}% annualised). The 80% range is ${formatRangePct(row.low80Pct, row.high80Pct)} (${formatRangePrice(row.low80Price, row.high80Price)}). The model estimates how far the price may move, not which way, so the stance stays NEUTRAL.`
    : `No stored volatility forecast exists for ${symbol} yet, so only price-based indicators are shown.`

  return (
    <div className="modal-overlay" onClick={closeAnalysis} role="presentation">
      <div aria-label={`${symbol} analysis`} aria-modal="true" className="modal modal--wide" onClick={(event) => event.stopPropagation()} role="dialog">
        <div className="modal-head">
          <div>
            <div className="modal-title">
              {entry?.name ?? quote?.name ?? symbol}
              {entry?.sector ?? quote?.sector ? <span className="meta-badge" style={{ marginLeft: 8 }}>{entry?.sector ?? quote?.sector}</span> : null}
            </div>
            <div className="modal-sub">{symbol} · NSE · {bars.length ? `${bars.length} daily bars analysed` : 'loading history'} · {row ? 'EWMA + HAR + GARCH ensemble' : 'price indicators only'}</div>
          </div>
          <div className="modal-price">
            <strong>{price === undefined ? '--' : `₹${formatNumber(price)}`}</strong>
            <span className={cx(change !== undefined && (change >= 0 ? 'chg-g' : 'chg-r'))}>
              {change === undefined ? '' : `${formatPercent(change)} (${changeAbs !== undefined ? `${changeAbs >= 0 ? '+' : ''}₹${formatNumber(changeAbs)}` : '--'})`}
            </span>
          </div>
          <button aria-label="Close analysis" className="modal-close" onClick={closeAnalysis} ref={closeRef} type="button">×</button>
        </div>

        <div className="modal-body">
          <div className="stat-grid">
            <div className="stat"><span className="stat-label">Signal</span><strong className="stat-value">NEUTRAL</strong><em className="stat-sub">Direction is not modelled</em></div>
            <div className="stat"><span className="stat-label">Forecast confidence</span><strong className="stat-value">n/a</strong><em className="stat-sub">{row?.samples ? `${row.samples} calibration samples` : 'Not published'}</em></div>
            <div className="stat"><span className="stat-label">80% range (5D)</span><strong className="stat-value">{row ? formatRangePrice(row.low80Price, row.high80Price) : '--'}</strong><em className="stat-sub">{row ? formatRangePct(row.low80Pct, row.high80Pct) : ''}</em></div>
            <div className="stat"><span className="stat-label">Expected move (5D)</span><strong className="stat-value">{row ? `${row.expVol.toFixed(2)}%` : '--'}</strong><em className="stat-sub">{row ? `${row.annVol.toFixed(1)}% annualised` : ''}</em></div>
          </div>

          <div className="two-col">
            <section className="sub-card">
              <h4>Day range</h4>
              {last?.low !== undefined && last?.high !== undefined && price !== undefined ? (
                <>
                  <div className="range-line"><span>{formatNumber(last.low)}</span><span>{formatNumber(price)}</span><span>{formatNumber(last.high)}</span></div>
                  <Bar tone="teal" value={last.high === last.low ? 50 : ((price - last.low) / (last.high - last.low)) * 100} />
                </>
              ) : <div className="muted">Loading latest bar...</div>}
              <h4 style={{ marginTop: 12 }}>Price information</h4>
              <dl className="kv">
                <dt>Volume</dt><dd>{last?.volume ? formatNumber(last.volume) : '--'}</dd>
                <dt>52W high</dt><dd>{range ? formatNumber(range.high) : '--'}</dd>
                <dt>52W low</dt><dd>{range ? formatNumber(range.low) : '--'}</dd>
                <dt>52W position</dt><dd>{range ? `${range.position.toFixed(0)}%` : '--'}</dd>
                <dt>Volume ratio</dt><dd>{volRatio ? `${volRatio.toFixed(2)}x` : '--'}</dd>
              </dl>
            </section>
            <section className="sub-card">
              <h4>Technical indicators</h4>
              <dl className="kv">
                <dt>MA20</dt><dd>{ma20 ? formatNumber(ma20) : '--'}</dd>
                <dt>MA50</dt><dd>{ma50 ? formatNumber(ma50) : '--'}</dd>
                <dt>RSI (14)</dt><dd>{rsiValue ? `${rsiValue.toFixed(1)} · ${rsiLabel(rsiValue)}` : '--'}</dd>
                <dt>Realised volatility</dt><dd>{realised ? `${realised.toFixed(1)}%` : '--'}</dd>
                <dt>MACD</dt><dd>{macdValue ? macdValue.macd.toFixed(2) : '--'}</dd>
                <dt>Signal line</dt><dd>{macdValue ? macdValue.signal.toFixed(2) : '--'}</dd>
              </dl>
              <h4 style={{ marginTop: 12 }}>Fundamentals {fundamentalsQuery.loading ? <span className="muted">loading...</span> : null}</h4>
              {fundamentalsOk ? (
                <dl className="kv">
                  <dt>P/E ratio</dt><dd>{fund(fundamentals?.pe)}</dd>
                  <dt>EPS</dt><dd>{fundamentals?.eps === null || fundamentals?.eps === undefined ? '--' : `₹${fund(fundamentals.eps)}`}</dd>
                  <dt>Market cap</dt><dd>{fundamentals?.market_cap_label ?? '--'}</dd>
                </dl>
              ) : fundamentalsQuery.loading ? null : <div className="muted">{fundamentals?.reason ?? fundamentalsQuery.error ?? 'Fundamentals are unavailable right now.'}</div>}
            </section>
          </div>

          <div className="two-col">
            <section className="sub-card">
              <h4>Key factors</h4>
              {factors.length ? factors.map((factor) => (
                <div className="factor" key={factor.name}>
                  <span className={cx('sbadge', factor.status === 'Positive' ? 'sbadge-b' : factor.status === 'Negative' ? 'sbadge-s' : 'sbadge-h')}>{factor.status.toUpperCase()}</span>
                  <div><strong>{factor.name}</strong><p>{factor.detail}</p></div>
                </div>
              )) : <div className="muted">Waiting for price history...</div>}
            </section>
            <section className="sub-card">
              <h4>Risk assessment</h4>
              <dl className="kv">
                <dt>Risk level</dt><dd><RegimeBadge regime={row?.regime} /></dd>
                <dt>Volatility percentile</dt><dd>{row ? `${Math.round(row.percentile)}th` : '--'}</dd>
                <dt>Predicted return</dt><dd>Not modelled</dd>
              </dl>
              {row ? <Bar tone={row.regime === 'Elevated' ? 'red' : row.regime === 'Moderate' ? 'orange' : 'green'} value={row.percentile} /> : null}
              <h4 style={{ marginTop: 12 }}>Market sentiment</h4>
              <dl className="kv">
                <dt>News sentiment</dt><dd>{mood}</dd>
                <dt>Articles</dt><dd>{data.news.loading ? '...' : articles.length}</dd>
              </dl>
              {articles.slice(0, 2).map((article, index) => (
                <p className="mini-news" key={index}>{article.title}</p>
              ))}
            </section>
          </div>

          <section className="sub-card">
            <h4>AI reasoning</h4>
            <p className="reasoning">{reasoning}</p>
          </section>
        </div>

        <div className="modal-foot">
          <button className="btn" onClick={() => toggleWatch(symbol)} type="button">
            <i aria-hidden="true" className={`fa-${watched ? 'solid' : 'regular'} fa-star`} /> {watched ? 'Watching' : 'Add to watchlist'}
          </button>
          <button className="btn" onClick={() => { setFocusSymbol(symbol); closeAnalysis(); navigate('analytics') }} type="button">Open in Analytics</button>
          <button className="btn btn--primary" onClick={() => { setFocusSymbol(symbol); closeAnalysis(); navigate('research') }} type="button">Open in Research</button>
        </div>
      </div>
    </div>
  )
}
