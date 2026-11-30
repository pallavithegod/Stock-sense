import { Fragment, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { API_BASE_URL } from '../../config/env'
import { Bar, CardTitle, Empty, Loading, RegimeBadge, SampleTag, Stat } from '../../components/ui'
import type { IntelRow } from '../../data/intel'
import { SAMPLE_INTELLIGENCE } from '../../data/samples'
import { useFundamentalsQuery } from '../../data/useMarket'
import { useSymbolData } from '../../data/useIntel'
import { cx, formatNumber, formatPercent } from '../../utils/format'
import { formatRangePct } from '../../utils/rangeFormat'
import { ageLabel, articleSource, articleUrl } from '../../utils/news'
import { closesOf, macd, rsi, rsiLabel, sma, yearRange } from '../../utils/technicals'
import {
  asRecord,
  gainValue,
  lotDate,
  lotId,
  lotPrice,
  lotQuantity,
  positionAverage,
  positionPnl,
  positionPnlPercent,
  positionQuantity,
  positionValue,
} from './portfolioView'
import type { FieldErrors, PositionForm, SellForm } from './portfolioView'
import type { PortfolioCollection, PortfolioLot, PortfolioPosition, RealizedGain } from '../../types/portfolio'

export type QueryLike<T> = { data?: T; error: string | null; loading: boolean }
export type SymbolOption = { symbol: string; name?: string; sector?: string }

const norm = (symbol: string) => symbol.toUpperCase().replace(/\.(NS|BO)$/, '')

/* ───────── Add position ───────── */
export function AddPositionCard({ errors, form, onChange, onSubmit, options, saving }: {
  errors: FieldErrors<keyof PositionForm>
  form: PositionForm
  onChange: (form: PositionForm) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  options: SymbolOption[]
  saving: boolean
}) {
  const groups = useMemo(() => {
    const map = new Map<string, SymbolOption[]>()
    for (const option of options) map.set(option.sector || 'Other', [...(map.get(option.sector || 'Other') ?? []), option])
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [options])
  return (
    <div className="card">
      <CardTitle icon="fa-plus">Add Portfolio Position (Record Buy)</CardTitle>
      <form className="form-grid" onSubmit={onSubmit}>
        <label>Stock symbol
          <select aria-invalid={Boolean(errors.symbol)} onChange={(event) => onChange({ ...form, symbol: event.target.value })} required value={form.symbol}>
            <option value="">Select a stock...</option>
            {groups.map(([sector, list]) => (
              <optgroup key={sector} label={sector}>{list.map((item) => <option key={item.symbol} value={item.symbol}>{item.symbol}{item.name ? ` · ${item.name}` : ''}</option>)}</optgroup>
            ))}
          </select>
          {errors.symbol ? <span className="field-error">{errors.symbol}</span> : null}
        </label>
        <label>Quantity (shares)
          <input aria-invalid={Boolean(errors.quantity)} min="0" onChange={(event) => onChange({ ...form, quantity: event.target.value })} placeholder="e.g. 10" required step="any" type="number" value={form.quantity} />
          {errors.quantity ? <span className="field-error">{errors.quantity}</span> : null}
        </label>
        <label>Average buy price (₹ per share)
          <input aria-invalid={Boolean(errors.avgPrice)} min="0" onChange={(event) => onChange({ ...form, avgPrice: event.target.value })} placeholder="e.g. 1450.50" required step="any" type="number" value={form.avgPrice} />
          {errors.avgPrice ? <span className="field-error">{errors.avgPrice}</span> : null}
        </label>
        <label>Purchase date
          <input onChange={(event) => onChange({ ...form, purchaseDate: event.target.value })} type="date" value={form.purchaseDate} />
        </label>
        <button className="btn btn--primary" disabled={saving} type="submit">{saving ? 'Saving...' : 'ADD'}</button>
      </form>
    </div>
  )
}

/* ───────── Summary cards ───────── */
export function SummaryCards({ positions, rows, totalPnl, totalValue, pnlPercent }: {
  positions: PortfolioPosition[]
  rows: Map<string, IntelRow>
  totalPnl: number
  totalValue: number
  pnlPercent?: number
}) {
  let weighted = 0
  let covered = 0
  let calm = 0
  for (const position of positions) {
    const value = positionValue(position) ?? 0
    const row = rows.get(norm(position.symbol))
    if (!row || value <= 0) continue
    weighted += row.percentile * value
    covered += value
    if (row.regime !== 'Elevated') calm += value
  }
  const risk = covered ? weighted / covered : undefined
  return (
    <div className="metric-quad">
      <div className="card"><Stat label="Portfolio value" sub={`${positions.length} positions`} value={`₹${formatNumber(totalValue)}`} /></div>
      <div className="card"><Stat label="Unrealised P&L" sub={formatPercent(pnlPercent)} tone={totalPnl >= 0 ? 'pos' : 'neg'} value={`₹${formatNumber(totalPnl)}`} /></div>
      <div className="card"><Stat label="Portfolio risk" sub="Value-weighted volatility percentile" tone={risk !== undefined && risk > 75 ? 'neg' : undefined} value={risk === undefined ? '--' : `${Math.round(risk)}th`} /></div>
      <div className="card"><Stat label="Regime fit" sub="Value outside elevated volatility" value={covered ? `${Math.round((calm / covered) * 100)}%` : '--'} /></div>
    </div>
  )
}

/* ───────── Capital allocation + execution window ───────── */
export function AllocationCard({ positions, rows, sectorOf }: { positions: PortfolioPosition[]; rows: Map<string, IntelRow>; sectorOf: (symbol: string) => string }) {
  const total = positions.reduce((sum, position) => sum + (positionValue(position) ?? 0), 0)
  const bySector = new Map<string, number>()
  const regimes = { Low: 0, Moderate: 0, Elevated: 0 }
  for (const position of positions) {
    const value = positionValue(position) ?? 0
    bySector.set(sectorOf(position.symbol), (bySector.get(sectorOf(position.symbol)) ?? 0) + value)
    const row = rows.get(norm(position.symbol))
    if (row) regimes[row.regime] += 1
  }
  const sectorList = [...bySector.entries()].sort((a, b) => b[1] - a[1])
  return (
    <div className="card">
      <CardTitle icon="fa-arrows-rotate">Capital Allocation</CardTitle>
      <div className="stat-grid stat-grid--3">
        <Stat label="Low risk" value={regimes.Low} />
        <Stat label="Moderate" value={regimes.Moderate} />
        <Stat label="Elevated" tone={regimes.Elevated ? 'neg' : undefined} value={regimes.Elevated} />
      </div>
      {sectorList.length && total > 0 ? sectorList.slice(0, 5).map(([sector, value]) => (
        <div className="radar-row" key={sector}><span>{sector}</span><Bar tone="teal" value={(value / total) * 100} /><b>{((value / total) * 100).toFixed(0)}%</b></div>
      )) : <Empty>Add a position to see allocation by sector.</Empty>}
    </div>
  )
}

export function ExecutionCard({ positions, rows, session }: { positions: PortfolioPosition[]; rows: Map<string, IntelRow>; session: string }) {
  const percentiles = positions.map((position) => rows.get(norm(position.symbol))?.percentile).filter((value): value is number => value !== undefined)
  const avg = percentiles.length ? percentiles.reduce((a, b) => a + b, 0) / percentiles.length : undefined
  const rating = avg === undefined ? '--' : avg < 40 ? 'Smooth' : avg < 70 ? 'Selective' : 'Defensive'
  const guidance = rating === 'Smooth' ? 'Normal order sizes are reasonable.' : rating === 'Selective' ? 'Stagger larger orders over the session.' : rating === 'Defensive' ? 'Prefer smaller, limit-priced orders.' : 'Add holdings to see guidance.'
  return (
    <div className="card">
      <CardTitle icon="fa-clock">Execution Window Advisor</CardTitle>
      <div className="stat-grid stat-grid--3">
        <Stat label="Window rating" value={rating} />
        <Stat label="Avg risk percentile" value={avg === undefined ? '--' : `${Math.round(avg)}th`} />
        <Stat label="NSE session" value={session} />
      </div>
      <Bar tone={rating === 'Defensive' ? 'red' : rating === 'Selective' ? 'orange' : 'green'} value={avg ?? 0} />
      <div className="chip-row"><span className="chip">Smooth</span><span className="chip">Selective</span><span className="chip">Defensive</span></div>
      <p className="panel-note">{guidance}</p>
    </div>
  )
}

/* ───────── Capital intelligence ───────── */
/** "#12 x 5, #14 x 3": the lots a sell consumed, oldest first (FIFO). */
function matchedLots(gain: RealizedGain): string {
  const list = Array.isArray(gain.matched_lots) ? (gain.matched_lots as Array<Record<string, unknown>>) : []
  return list.length ? list.map((item) => `#${String(item.lot_id)} x ${formatNumber(item.quantity)}`).join(', ') : '--'
}

export function IntelligenceCards({ data }: { data: Record<string, unknown> | null | undefined }) {
  const forecast = asRecord(data?.forecast)
  const horizons = Object.entries(asRecord(forecast.horizons)).slice(0, 3)
  const survival = asRecord(data?.survival)
  const governance = asRecord(data?.governance)
  const scorecard = Array.isArray(data?.scorecard) ? (data.scorecard as Array<Record<string, unknown>>) : []
  const alerts = Array.isArray(governance.alerts) ? (governance.alerts as Array<Record<string, unknown>>) : []
  const S = SAMPLE_INTELLIGENCE
  const liveForecast = horizons.length > 0
  const explain = asRecord(data?.explainability)
  const reasons = Array.isArray(explain.reasons) && explain.reasons.length ? (explain.reasons as unknown[]).map(String) : S.explainability.reasons
  const liveSurvival = typeof survival.score === 'number'
  const liveScore = scorecard.length > 0
  return (
    <div className="card">
      <CardTitle icon="fa-brain">Capital Intelligence</CardTitle>
      <div className="intel-grid">
        <section className="sub-card">
          <h4>Portfolio Forecast {liveForecast ? null : <SampleTag />}</h4>
          {liveForecast ? horizons.map(([label, raw]) => {
            const item = asRecord(raw)
            return <dl className="kv" key={label}><dt>{label} expected</dt><dd>{formatNumber(item.expected_value)}</dd><dt>P05 / P95</dt><dd>{formatNumber(item.p05_value)} / {formatNumber(item.p95_value)}</dd><dt>Range</dt><dd>{formatNumber(item.p05_pct)}% / +{formatNumber(item.p95_pct)}%</dd></dl>
          }) : (
            <dl className="kv"><dt>90D expected move</dt><dd>{S.forecast.expectedMove90}%</dd><dt>30D P05 / P95</dt><dd>{S.forecast.p05_30}% / {S.forecast.p95_30}%</dd><dt>1Y P05 / P95</dt><dd>{S.forecast.p05_1y}% / {S.forecast.p95_1y}%</dd><dt>Survival (90D)</dt><dd>{S.forecast.survival90}%</dd><dt>Drawdown risk</dt><dd>{S.forecast.drawdownRisk}%</dd></dl>
          )}
        </section>
        <section className="sub-card">
          <h4>Survival + Governance {liveSurvival ? null : <SampleTag />}</h4>
          <dl className="kv">
            <dt>Survival score</dt><dd>{liveSurvival ? formatNumber(survival.score) : S.survival.score}/100</dd>
            <dt>Capital depletion</dt><dd>{liveSurvival ? `${formatNumber(survival.depletion_probability ?? survival.capital_depletion_probability)}%` : `${S.survival.depletion}%`}</dd>
            <dt>Drift status</dt><dd>{liveSurvival ? String(asRecord(data?.drift).status ?? '--') : S.survival.drift}</dd>
            <dt>Worst stress</dt><dd>{liveSurvival ? String(survival.worst_scenario ?? '--') : `${S.survival.worstScenario} (${S.survival.worstDrawdown}%)`}</dd>
            <dt>Governance</dt><dd>{governance.status ? String(governance.status) : S.survival.governance}</dd>
          </dl>
        </section>
        <section className="sub-card">
          <h4>Backtesting + Scorecard {liveScore ? null : <SampleTag />}</h4>
          <table className="data-table"><thead><tr><th>Module</th><th>Cal</th><th>Drift</th><th>Status</th></tr></thead>
            <tbody>{(liveScore ? scorecard.slice(0, 4).map((item) => ({ module: String(item.module ?? '--'), cal: item.calibration ?? item.cal, drift: String(item.drift ?? '--'), status: String(item.status ?? '--') })) : S.scorecard).map((item) => (
              <tr key={item.module}><td>{item.module}</td><td>{item.cal === undefined ? '--' : formatNumber(item.cal)}</td><td>{item.drift}</td><td>{item.status}</td></tr>
            ))}</tbody>
          </table>
        </section>
        <section className="sub-card">
          <h4>Explainability {liveSurvival ? null : <SampleTag />}</h4>
          <dl className="kv"><dt>Recommended stance</dt><dd>{String(asRecord(data?.explainability).stance ?? S.explainability.stance)}</dd></dl>
          <ul className="reason-list">{reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
          <div className="chip-row">{(alerts.length ? alerts.slice(0, 3).map((a) => String(a.severity ?? a.message ?? 'Alert')) : liveSurvival ? ['No alerts'] : S.explainability.alerts).map((label) => <span className="chip" key={label}>{label}</span>)}</div>
        </section>
      </div>
    </div>
  )
}

/* ───────── Holdings table + expanded detail ───────── */
type SortKey = 'symbol' | 'value' | 'pnl' | 'percentile' | 'weight'

export function HoldingsTable({ expanded, loading, onExpand, onRetry, onLots, onSell, onView, positions, rows, total, error, children }: {
  expanded: string
  loading: boolean
  error: string | null
  onExpand: (symbol: string) => void
  onRetry: () => void
  onLots: (symbol: string) => void
  onSell: (position: PortfolioPosition) => void
  onView: (symbol: string) => void
  positions: PortfolioPosition[]
  rows: Map<string, IntelRow>
  total: { invested: number; value: number; pnl: number; pct?: number }
  children: (symbol: string) => ReactNode
}) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'value', dir: -1 })
  const sorted = useMemo(() => {
    const val = (p: PortfolioPosition) => {
      const row = rows.get(norm(p.symbol))
      return sort.key === 'symbol' ? p.symbol : sort.key === 'value' || sort.key === 'weight' ? (positionValue(p) ?? 0) : sort.key === 'pnl' ? (positionPnl(p) ?? 0) : (row?.percentile ?? -1)
    }
    return [...positions].sort((a, b) => {
      const av = val(a)
      const bv = val(b)
      return (typeof av === 'string' ? av.localeCompare(String(bv)) : Number(av) - Number(bv)) * sort.dir
    })
  }, [positions, rows, sort])
  const th = (key: SortKey, label: string) => (
    <th aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button className="th-btn" onClick={() => setSort((c) => ({ key, dir: c.key === key ? (c.dir === 1 ? -1 : 1) : key === 'symbol' ? 1 : -1 }))} type="button">{label}{sort.key === key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}</button>
    </th>
  )
  return (
    <div className="card">
      <CardTitle icon="fa-briefcase">Holdings</CardTitle>
      {loading ? <Loading>Loading holdings...</Loading> : error ? <Empty>Could not load holdings. {error} <span className="muted">(API: {API_BASE_URL})</span> <button className="btn btn--sm" onClick={onRetry} type="button">Retry</button></Empty> : positions.length ? (
        <div className="table-wrap">
          <table className="data-table data-table--wide">
            <caption className="sr-only">Open positions with value, profit and loss, risk and forecast range</caption>
            <thead><tr>{th('symbol', 'Portfolio')}{th('value', 'Market Price')}<th>Qty × Avg</th>{th('pnl', 'P&L')}{th('weight', 'Weight')}{th('percentile', 'Risk')}<th>5D 80% Range</th></tr></thead>
            <tbody>
              {sorted.map((position) => {
                const symbol = position.symbol
                const row = rows.get(norm(symbol))
                const pnl = positionPnl(position)
                const value = positionValue(position)
                const open = expanded === symbol
                return (
                  <Fragment key={symbol}>
                    <tr className={cx('row-click', open && 'row-open')}>
                      <td>
                        <button aria-expanded={open} className="link-btn sym sym-t" onClick={() => onExpand(open ? '' : symbol)} type="button">{symbol}</button>
                        <div className="row-actions">
                          <button className="btn btn--xs" onClick={() => onView(symbol)} type="button">View</button>
                          <button className="btn btn--xs" onClick={() => onLots(symbol)} type="button">Lots</button>
                          <button className="btn btn--xs btn--danger" onClick={() => onSell(position)} type="button">Sell</button>
                        </div>
                      </td>
                      <td className="price-cell">₹{formatNumber(position.current_price)}</td>
                      <td>{formatNumber(positionQuantity(position))} × ₹{formatNumber(positionAverage(position))}</td>
                      <td className={(pnl ?? 0) >= 0 ? 'chg-g' : 'chg-r'}>₹{formatNumber(pnl)}<div className="sub-line">{formatPercent(positionPnlPercent(position))}</div></td>
                      <td>{total.value && value !== undefined ? `${((value / total.value) * 100).toFixed(1)}%` : '--'}</td>
                      <td><RegimeBadge regime={row?.regime} /></td>
                      <td>{row ? formatRangePct(row.low80Pct, row.high80Pct) : '--'}</td>
                    </tr>
                    {open ? <tr className="detail-row"><td colSpan={7}>{children(symbol)}</td></tr> : null}
                  </Fragment>
                )
              })}
              <tr className="total-row">
                <td>Total Portfolio</td>
                <td>Invested ₹{formatNumber(total.invested)}</td>
                <td>Current ₹{formatNumber(total.value)}</td>
                <td className={total.pnl >= 0 ? 'chg-g' : 'chg-r'}>₹{formatNumber(total.pnl)}</td>
                <td colSpan={3} className={total.pnl >= 0 ? 'chg-g' : 'chg-r'}>{formatPercent(total.pct)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : <Empty>No holdings yet. Use the form above to record your first buy.</Empty>}
    </div>
  )
}

function daysHeld(date: string): number | undefined {
  const parsed = new Date(date)
  return Number.isNaN(parsed.getTime()) ? undefined : Math.floor((Date.now() - parsed.getTime()) / 86_400_000)
}

export function HoldingDetail({ position, row, lots, realized, taxSummary, sector, name }: {
  position: PortfolioPosition
  row?: IntelRow
  lots: QueryLike<PortfolioCollection<PortfolioLot>>
  realized: QueryLike<PortfolioCollection<RealizedGain>>
  taxSummary: QueryLike<Record<string, unknown>>
  sector?: string
  name?: string
}) {
  const symbol = position.symbol
  const data = useSymbolData(norm(symbol))
  const fundamentalsQuery = useFundamentalsQuery(norm(symbol))
  const fundamentals = fundamentalsQuery.data?.data
  const fundamentalsOk = fundamentals?.status === 'ok'
  const fund = (value: number | null | undefined, digits = 2) => (value == null ? '--' : value.toFixed(digits))
  const [tab, setTab] = useState<'summary' | 'pnl' | 'fundamental' | 'technical' | 'news'>('summary')
  const [more, setMore] = useState(6)
  const bars = useMemo(() => data.history.data?.data.prices ?? [], [data.history.data])
  const closes = useMemo(() => closesOf(bars), [bars])
  const range = yearRange(bars)
  const last = bars[bars.length - 1]
  const mine = (lots.data?.data ?? []).filter((lot) => (!lot.symbol || norm(String(lot.symbol)) === norm(symbol)) && String(lot.lot_status ?? '') !== 'CLOSED')
  const dates = mine.map(lotDate).filter((date) => date !== '--').sort()
  const remaining = mine.map((lot) => daysHeld(lotDate(lot))).filter((d): d is number => d !== undefined).map((d) => Math.max(0, 365 - d))
  const gains = realized.data?.data ?? []
  const rsiValue = rsi(closes)
  const macdValue = macd(closes)
  const articles = data.news.data?.articles ?? []
  const stcg = gains.reduce((sum, gain) => sum + (Number(gain.realized_stcg) || 0), 0)
  const ltcg = gains.reduce((sum, gain) => sum + (Number(gain.realized_ltcg) || 0), 0)
  const tabs = [['summary', 'Summary'], ['pnl', 'P&L'], ['fundamental', 'Fundamental'], ['technical', 'Technical'], ['news', 'Live News']] as const
  return (
    <div className="holding-detail">
      <div className="holding-head"><strong>{name ?? symbol}</strong><span className="muted">{sector ?? ''}</span><span className="muted">{dates.length ? `First buy ${dates[0]}` : ''}</span></div>
      <div className="tabs" role="tablist">{tabs.map(([id, label]) => <button aria-selected={tab === id} className={cx('tab', tab === id && 'tab--active')} key={id} onClick={() => setTab(id)} role="tab" type="button">{label}</button>)}</div>

      {tab === 'summary' ? (
        <dl className="kv kv--cols">
          <dt>Invested</dt><dd>₹{formatNumber((positionAverage(position) ?? 0) * (positionQuantity(position) ?? 0))}</dd>
          <dt>Current value</dt><dd>₹{formatNumber(positionValue(position))}</dd>
          <dt>Open lots</dt><dd>{lots.loading ? '...' : mine.length}</dd>
          <dt>Quantity</dt><dd>{formatNumber(positionQuantity(position))}</dd>
          <dt>First / last purchase</dt><dd>{dates.length ? `${dates[0]} / ${dates[dates.length - 1]}` : '--'}</dd>
          <dt>LTCG hint</dt><dd>{remaining.length ? (Math.min(...remaining) === 0 ? 'Some lots are LTCG-eligible' : `${Math.min(...remaining)} days to first LTCG lot`) : '--'}</dd>
          <dt>Day high / low</dt><dd>{last?.high !== undefined && last?.low !== undefined ? `${formatNumber(last.high)} / ${formatNumber(last.low)}` : '--'}</dd>
          <dt>52W high / low</dt><dd>{range ? `${formatNumber(range.high)} / ${formatNumber(range.low)}` : '--'}</dd>
          <dt>Forecast risk</dt><dd><RegimeBadge regime={row?.regime} /></dd>
        </dl>
      ) : null}

      {tab === 'pnl' ? (
        <>
          <dl className="kv kv--cols">
            <dt>Unrealised P&L</dt><dd>₹{formatNumber(positionPnl(position))} ({formatPercent(positionPnlPercent(position))})</dd>
            <dt>STCG realised</dt><dd>₹{formatNumber(stcg)}</dd>
            <dt>LTCG realised</dt><dd>₹{formatNumber(ltcg)}</dd>
            <dt>FY realised total</dt><dd>₹{formatNumber(taxSummary.data?.realized_total)}</dd>
          </dl>
          <h4 className="sub-title">Purchase Ledger ({mine.length})</h4>
          <div className="table-wrap"><table className="data-table"><thead><tr><th>Buy date</th><th>Lot</th><th>Open qty</th><th>Buy price</th><th>Status</th></tr></thead>
            <tbody>{mine.slice(0, 12).map((lot) => <tr key={String(lotId(lot))}><td>{lotDate(lot)}</td><td>{String(lotId(lot))}</td><td>{formatNumber(lotQuantity(lot))}</td><td>{formatNumber(lot.sold_quantity)}</td><td>₹{formatNumber(lotPrice(lot))}</td><td>{String(lot.lot_status ?? lot.status ?? 'OPEN').toUpperCase()}</td></tr>)}
              {!mine.length ? <tr><td className="table-note" colSpan={5}>{lots.loading ? 'Loading lots...' : 'No open lots.'}</td></tr> : null}</tbody></table></div>
          <h4 className="sub-title">Realised Sell Journal ({gains.length})</h4>
          <div className="table-wrap"><table className="data-table"><thead><tr><th>Date</th><th>Qty</th><th>Sell price</th><th>STCG</th><th>LTCG</th><th>Total</th><th>Matched lots</th></tr></thead>
            <tbody>{gains.slice(0, more).map((gain, index) => <tr key={index}><td>{String(gain.sell_date ?? '--').slice(0, 10)}</td><td>{formatNumber(gain.quantity)}</td><td>₹{formatNumber(gain.sell_price)}</td><td>{formatNumber(gain.realized_stcg)}</td><td>{formatNumber(gain.realized_ltcg)}</td><td className={(gainValue(gain) ?? 0) >= 0 ? 'chg-g' : 'chg-r'}>{formatNumber(gainValue(gain))}</td><td>{matchedLots(gain)}</td></tr>)}
              {!gains.length ? <tr><td className="table-note" colSpan={7}>{realized.loading ? 'Loading journal...' : 'No sells recorded yet.'}</td></tr> : null}</tbody></table></div>
          {gains.length > more ? <button className="btn btn--sm" onClick={() => setMore((n) => n + 6)} type="button">Load more</button> : null}
        </>
      ) : null}

      {tab === 'fundamental' ? (
        fundamentalsOk ? (
          <>
            <dl className="kv kv--cols">
              <dt>P/E</dt><dd>{fund(fundamentals?.pe)}</dd><dt>P/B</dt><dd>{fund(fundamentals?.pb)}</dd><dt>ROCE</dt><dd>n/a</dd>
              <dt>D/E</dt><dd>{fund(fundamentals?.debt_to_equity)}</dd><dt>Dividend yield</dt><dd>{fundamentals?.dividend_yield == null ? '--' : `${fund(fundamentals.dividend_yield)}%`}</dd><dt>Market cap</dt><dd>{fundamentals?.market_cap_label ?? '--'}</dd>
              <dt>ROE</dt><dd>{fundamentals?.roe == null ? '--' : `${fund(fundamentals.roe)}%`}</dd><dt>Face value</dt><dd>n/a</dd><dt>EPS</dt><dd>{fundamentals?.eps == null ? '--' : `₹${fund(fundamentals.eps)}`}</dd>
            </dl>
            <p className="panel-note">From Yahoo Finance. ROCE and face value are not published for Indian listings there, so they stay n/a.</p>
          </>
        ) : <Loading>{fundamentalsQuery.loading ? 'Loading fundamentals...' : fundamentals?.reason ?? fundamentalsQuery.error ?? 'Fundamentals are unavailable right now.'}</Loading>
      ) : null}
      {tab === 'technical' ? (
        <dl className="kv kv--cols">
          <dt>RSI (14)</dt><dd>{rsiValue ? `${rsiValue.toFixed(1)} · ${rsiLabel(rsiValue)}` : '--'}</dd>
          <dt>MACD / signal</dt><dd>{macdValue ? `${macdValue.macd.toFixed(2)} / ${macdValue.signal.toFixed(2)}` : '--'}</dd>
          <dt>MA20 / MA50</dt><dd>{sma(closes, 20) ? `${formatNumber(sma(closes, 20))} / ${sma(closes, 50) ? formatNumber(sma(closes, 50)) : '--'}` : '--'}</dd>
          <dt>52W position</dt><dd>{range ? `${range.position.toFixed(0)}%` : '--'}</dd>
          <dt>5D expected move</dt><dd>{row ? `±${row.expVol.toFixed(2)}%` : '--'}</dd>
          <dt>Vol percentile</dt><dd>{row ? `${Math.round(row.percentile)}th` : '--'}</dd>
        </dl>
      ) : null}

      {tab === 'news' ? (
        data.news.loading ? <Loading>Loading headlines...</Loading> : articles.length ? articles.slice(0, 6).map((article, index) => {
          const url = articleUrl(article)
          return <div className="mini-news-item" key={index}>{url ? <a href={url} rel="noreferrer noopener" target="_blank">{article.title}</a> : <span>{article.title}</span>}<small>{articleSource(article)} {ageLabel(article)}</small></div>
        }) : <Empty>No headlines for {symbol} in the feed right now.</Empty>
      ) : null}
    </div>
  )
}

/* ───────── Modals ───────── */
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-overlay" onClick={onClose} role="presentation">
      <div aria-label={title} aria-modal="true" className="modal" onClick={(event) => event.stopPropagation()} role="dialog">
        <div className="modal-head"><div className="modal-title">{title}</div><button aria-label="Close" className="modal-close" onClick={onClose} type="button">×</button></div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

export function SellModal({ symbols, errors, form, onChange, onClose, onRecord, onSimulate, result, saving }: {
  symbols: string[]
  errors: FieldErrors<keyof SellForm>
  form: SellForm
  onChange: (form: SellForm) => void
  onClose: () => void
  onRecord: () => void
  onSimulate: (event: FormEvent<HTMLFormElement>) => void
  result: Record<string, unknown> | null
  saving: boolean
}) {
  const scenarios = Array.isArray(result?.scenarios) ? (result.scenarios as Array<Record<string, unknown>>) : []
  return (
    <Modal onClose={onClose} title={`Sell Workflow${form.symbol ? ` · ${form.symbol}` : ''}`}>
      <form className="form-grid" onSubmit={onSimulate}>
        <label>Stock symbol
          <select onChange={(event) => onChange({ ...form, symbol: event.target.value })} required value={form.symbol}>
            <option value="">Select holding...</option>{symbols.map((symbol) => <option key={symbol}>{symbol}</option>)}
          </select>
          {errors.symbol ? <span className="field-error">{errors.symbol}</span> : null}
        </label>
        <label>Quantity to sell (shares)
          <input min="0" onChange={(event) => onChange({ ...form, quantity: event.target.value })} required step="any" type="number" value={form.quantity} />
          {errors.quantity ? <span className="field-error">{errors.quantity}</span> : null}
        </label>
        <label>Sell price (₹ per share)
          <input min="0" onChange={(event) => onChange({ ...form, sellPrice: event.target.value })} required step="any" type="number" value={form.sellPrice} />
          {errors.sellPrice ? <span className="field-error">{errors.sellPrice}</span> : null}
        </label>
        <label>Fees (₹)
          <input min="0" onChange={(event) => onChange({ ...form, fees: event.target.value })} step="any" type="number" value={form.fees} />
        </label>
        <label>Sell date
          <input onChange={(event) => onChange({ ...form, sellDate: event.target.value })} type="date" value={form.sellDate} />
        </label>
        <label>Lot method
          <select disabled value="FIFO"><option value="FIFO">FIFO (used for the recorded sale)</option></select>
        </label>
        <div className="form-actions">
          <button className="btn" disabled={saving} type="submit">Simulate</button>
          <button className="btn btn--danger" disabled={saving} onClick={onRecord} type="button">Record FIFO Sale</button>
        </div>
      </form>
      <p className="panel-note">Recorded sales always use FIFO. LIFO and HIFO appear below as what-if comparisons only.</p>
      {result ? (
        <>
          <div className="stat-grid stat-grid--3"><Stat label="Lowest tax proxy" value={String(result.recommended_method ?? '--')} /><Stat label="Sell qty" value={formatNumber(result.sell_quantity)} /><Stat label="Sell price" value={`₹${formatNumber(result.sell_price)}`} /></div>
          <div className="table-wrap"><table className="data-table"><thead><tr><th>Method</th><th>Realised</th><th>STCG</th><th>LTCG</th><th>Tax proxy</th></tr></thead>
            <tbody>{scenarios.map((item) => <tr key={String(item.method)}><td>{String(item.method)}{item.method === 'FIFO' ? ' (recorded)' : ' (what-if)'}</td><td className={Number(item.realized_gain) >= 0 ? 'chg-g' : 'chg-r'}>{formatNumber(item.realized_gain)}</td><td>{formatNumber(item.realized_stcg)}</td><td>{formatNumber(item.realized_ltcg)}</td><td>{formatNumber(item.tax_impact_proxy)}</td></tr>)}</tbody></table></div>
        </>
      ) : null}
    </Modal>
  )
}

export function LotsModal({ symbol, lots, form, onChange, onClose, onSubmit, saving }: {
  symbol: string
  lots: QueryLike<PortfolioCollection<PortfolioLot>>
  form: PositionForm
  onChange: (form: PositionForm) => void
  onClose: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  saving: boolean
}) {
  const [page, setPage] = useState(0)
  const list = (lots.data?.data ?? []).filter((lot) => !lot.symbol || norm(String(lot.symbol)) === norm(symbol))
  const pages = Math.max(1, Math.ceil(list.length / 8))
  const safe = Math.min(page, pages - 1)
  return (
    <Modal onClose={onClose} title={`Purchase Lots · ${symbol}`}>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Lot</th><th>Buy date</th><th>Open qty</th><th>Sold qty</th><th>Price</th><th>Status</th></tr></thead>
        <tbody>{list.slice(safe * 8, safe * 8 + 8).map((lot) => <tr key={String(lotId(lot))}><td>{String(lotId(lot))}</td><td>{lotDate(lot)}</td><td>{formatNumber(lotQuantity(lot))}</td><td>{formatNumber(lot.sold_quantity)}</td><td>₹{formatNumber(lotPrice(lot))}</td><td>{String(lot.lot_status ?? lot.status ?? 'OPEN').toUpperCase()}</td></tr>)}
          {!list.length ? <tr><td className="table-note" colSpan={6}>{lots.loading ? 'Loading lots...' : 'No lots.'}</td></tr> : null}</tbody></table></div>
      <div className="pager"><button className="btn btn--sm" disabled={safe === 0} onClick={() => setPage(safe - 1)} type="button">Previous</button><span>Page {safe + 1} of {pages} · {list.length} lots</span><button className="btn btn--sm" disabled={safe >= pages - 1} onClick={() => setPage(safe + 1)} type="button">Next</button></div>
      <h4 className="sub-title">Add New Lot (records a buy)</h4>
      <form className="form-grid" onSubmit={onSubmit}>
        <label>Buy date<input onChange={(event) => onChange({ ...form, symbol, purchaseDate: event.target.value })} type="date" value={form.purchaseDate} /></label>
        <label>Quantity (shares)<input min="0" onChange={(event) => onChange({ ...form, symbol, quantity: event.target.value })} required step="any" type="number" value={form.quantity} /></label>
        <label>Buy price (₹ per share)<input min="0" onChange={(event) => onChange({ ...form, symbol, avgPrice: event.target.value })} required step="any" type="number" value={form.avgPrice} /></label>
        <div className="form-actions"><button className="btn btn--primary" disabled={saving} type="submit">Add Lot</button><button className="btn" onClick={onClose} type="button">Done</button></div>
      </form>
      <p className="panel-note">Lots are ledger entries. To change a past purchase, record a new buy or sell.</p>
    </Modal>
  )
}
