import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { searchStocks } from '../../api/stocks'
import { useQuery } from '../../query/useQuery'
import { formatNumber } from '../../utils/format'
import type { PortfolioPosition } from '../../types/portfolio'
import type { FieldErrors, PositionForm } from '../../pages/portfolio/portfolioView'
import { NO_BACKEND_DETAIL, SourceTag } from '../SourceTag'
import { useForecastRows } from '../useForecastRows'

type PortfolioTopProps = {
  errors: FieldErrors<keyof PositionForm>
  form: PositionForm
  onChange: (form: PositionForm) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  positions: PortfolioPosition[]
  saving: boolean
}

type SortKey = 'symbol' | 'current_price' | 'risk'

const labelStyle = { display: 'block', color: 'var(--text-muted)', fontSize: '10px', marginBottom: '0.3rem', textTransform: 'uppercase', letterSpacing: '0.5px' } as const
const inputStyle = { width: '100%', background: 'rgba(0,0,0,0.2)', border: '1px solid rgba(255,255,255,0.1)', color: 'white', padding: '0.5rem', borderRadius: '4px', outline: 'none' } as const
const COST_DETAIL = 'Average buy price. Holdings are not valued at live market prices yet.'
const NO_SIGNAL = 'No trading-signal model exists; tests found no reliable directional edge.'

/** Legacy "Portfolio Management" header, metric cards, ADD controls and AI table. */
export function PortfolioTop({ errors, form, onChange, onSubmit, positions, saving }: PortfolioTopProps) {
  const { rows } = useForecastRows()
  const [showList, setShowList] = useState(false)
  const [debounced, setDebounced] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'symbol', desc: false })

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(form.symbol.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [form.symbol])
  const load = useCallback(async (signal: AbortSignal) => ({ query: debounced, results: await searchStocks(debounced, 8, { signal }) }), [debounced])
  const search = useQuery({ enabled: debounced.length >= 2 && showList, key: ['pf-search', debounced], queryFn: load, retry: 0, staleMs: 30_000 })
  const suggestions = showList && search.data?.query === debounced ? search.data.results : []

  const riskOf = new Map(rows.map((row) => [row.symbol, row.risk]))
  const sorted = [...positions].sort((a, b) => {
    const av = sort.key === 'risk' ? riskOf.get(String(a.symbol)) ?? '' : sort.key === 'symbol' ? String(a.symbol ?? '') : Number(a.avg_price ?? 0)
    const bv = sort.key === 'risk' ? riskOf.get(String(b.symbol)) ?? '' : sort.key === 'symbol' ? String(b.symbol ?? '') : Number(b.avg_price ?? 0)
    const cmp = typeof av === 'string' ? av.localeCompare(String(bv)) : Number(av) - Number(bv)
    return sort.desc ? -cmp : cmp
  })

  function sortHeader(label: string, key?: SortKey, extra?: React.ReactNode) {
    if (!key) return <th>{label} {extra}</th>
    const active = sort.key === key
    return (
      <th aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : 'none'} style={{ padding: '0.5rem' }}>
        <button className="nx-row-button" onClick={() => setSort({ key, desc: active ? !sort.desc : false })} type="button">
          {label} <i aria-hidden="true" className="fas fa-sort" />
        </button>
        {extra}
      </th>
    )
  }

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.8rem' }}>
        <h2 style={{ color: 'var(--electric-green)', margin: 0 }}>Portfolio Management</h2>
      </div>

      <div className="metrics-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1.25rem', marginBottom: '1.2rem' }}>
        {(
          [
            ['Portfolio Edge', 'var(--electric-cyan)', 'rgba(0, 229, 255, 0.03)'],
            ['Portfolio Risk', 'var(--electric-red)', 'rgba(255, 0, 85, 0.03)'],
            ['Regime Fit', 'var(--electric-purple)', 'rgba(191, 0, 255, 0.03)'],
          ] as const
        ).map(([name, color, background]) => (
          <div className="metric-card" key={name} style={{ borderLeft: `3px solid ${color}`, background }}>
            <span className="label">
              {name} <SourceTag detail={NO_BACKEND_DETAIL} status="unavailable" />
            </span>{' '}
            <span className="value" style={{ color }}>
              --
            </span>
          </div>
        ))}
      </div>

      <form
        className="portfolio-controls"
        noValidate
        onSubmit={onSubmit}
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0,1.75fr) repeat(3,minmax(0,0.95fr)) minmax(120px,0.85fr)',
          gap: '0.45rem',
          alignItems: 'end',
          width: '100%',
          maxWidth: '100%',
          boxSizing: 'border-box',
          background: 'linear-gradient(180deg, rgba(0,229,255,0.07), rgba(255,255,255,0.02))',
          padding: '0.68rem',
          borderRadius: '10px',
          border: '1px solid rgba(0,255,255,0.36)',
          marginBottom: '1.35rem',
        }}
      >
        <div className="input-group" style={{ position: 'relative' }}>
          <label htmlFor="pf_symbol" style={{ ...labelStyle, color: 'var(--electric-cyan)', letterSpacing: '0.6px', fontWeight: 700 }}>
            Portfolio Symbol
          </label>
          <input
            aria-describedby={errors.symbol ? 'pf_symbol_error' : undefined}
            aria-invalid={Boolean(errors.symbol)}
            autoComplete="off"
            id="pf_symbol"
            onBlur={() => window.setTimeout(() => setShowList(false), 150)}
            onChange={(event) => {
              onChange({ ...form, symbol: event.target.value.toUpperCase() })
              setShowList(true)
            }}
            placeholder="Search & Select"
            style={{ ...inputStyle, padding: '0.5rem 0.8rem', fontFamily: 'monospace', fontSize: '13px' }}
            type="text"
            value={form.symbol}
          />
          {errors.symbol ? (
            <span id="pf_symbol_error" style={{ color: 'var(--electric-red)', fontSize: '10px' }}>
              {errors.symbol}
            </span>
          ) : null}
          <div
            className={suggestions.length ? 'search-results nx-open' : 'search-results'}
            style={{ position: 'absolute', width: '100%', top: '100%', left: 0, zIndex: 4000, maxHeight: '300px', overflowY: 'auto', background: 'rgba(10, 12, 18, 0.97)', border: '1px solid rgba(0, 255, 255, 0.2)', borderRadius: '6px' }}
          >
            {suggestions.map((stock) => (
              <button
                className="search-result-item nx-row-button"
                key={stock.symbol}
                onMouseDown={(event) => {
                  event.preventDefault()
                  onChange({ ...form, symbol: String(stock.symbol).replace(/\.(NS|BO)$/i, '') })
                  setShowList(false)
                }}
                style={{ display: 'flex', width: '100%', boxSizing: 'border-box', justifyContent: 'space-between', padding: '0.6rem 0.8rem', borderBottom: '1px solid rgba(255,255,255,0.05)' }}
                type="button"
              >
                <span style={{ color: 'var(--electric-yellow)', fontWeight: 700, fontFamily: 'monospace' }}>{String(stock.symbol).replace(/\.(NS|BO)$/i, '')}</span>
                <span style={{ color: 'var(--text-muted)', fontSize: '11px' }}>{stock.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="input-group">
          <label htmlFor="pf_qty" style={labelStyle}>
            Quantity
          </label>
          <input
            aria-invalid={Boolean(errors.quantity)}
            id="pf_qty"
            min="0"
            onChange={(event) => onChange({ ...form, quantity: event.target.value })}
            step="1"
            style={inputStyle}
            type="number"
            value={form.quantity}
          />
        </div>

        <div className="input-group">
          <label htmlFor="pf_price" style={labelStyle}>
            Avg Price
          </label>
          <input
            aria-invalid={Boolean(errors.avgPrice)}
            id="pf_price"
            min="0"
            onChange={(event) => onChange({ ...form, avgPrice: event.target.value })}
            placeholder="Price"
            step="0.01"
            style={inputStyle}
            type="number"
            value={form.avgPrice}
          />
        </div>

        <div className="input-group">
          <label htmlFor="pf_date" style={labelStyle}>
            Date
          </label>
          <input
            id="pf_date"
            onChange={(event) => onChange({ ...form, purchaseDate: event.target.value })}
            style={{ ...inputStyle, fontSize: '12px' }}
            type="date"
            value={form.purchaseDate}
          />
        </div>

        <button
          className="pf-add-btn"
          disabled={saving || !form.symbol.trim()}
          id="pf_add_btn"
          style={{
            background: 'linear-gradient(135deg, #00b2ff, #00e5ff)',
            color: '#031a24',
            border: '1px solid rgba(0,229,255,0.5)',
            padding: '0.5rem 1.1rem',
            borderRadius: '7px',
            cursor: saving || !form.symbol.trim() ? 'not-allowed' : 'pointer',
            fontWeight: 'bold',
            textTransform: 'uppercase',
            letterSpacing: '1px',
            fontSize: '11px',
            transition: 'all 0.3s ease',
            minWidth: '80px',
          }}
          type="submit"
        >
          {saving ? '...' : 'ADD'}
        </button>
      </form>

      <div className="table-card dense-table" style={{ background: 'rgba(10, 11, 13, 0.4)', border: '1px solid rgba(255, 255, 255, 0.05)' }}>
        <table style={{ width: '100%', borderCollapse: 'separate', borderSpacing: '0 4px' }}>
          <caption className="nx-sr-only">Portfolio holdings with the legacy AI columns</caption>
          <thead>
            <tr style={{ textAlign: 'left', fontSize: '0.75rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              {sortHeader('Portfolio', 'symbol')}
              {sortHeader('Market Price', 'current_price', <SourceTag detail={COST_DETAIL} status="estimated" />)}
              {sortHeader('Action', undefined, <SourceTag detail={NO_SIGNAL} status="unavailable" />)}
              {sortHeader('Confidence')}
              {sortHeader('Edge')}
              {sortHeader('Entropy')}
              {sortHeader('Kelly %')}
              {sortHeader('Risk', 'risk', <SourceTag detail="Forecast volatility level for the stock (Low, Moderate, Elevated)." status="estimated" />)}
              {sortHeader('TP', undefined, <SourceTag detail="No take-profit or stop-loss model exists." status="unavailable" />)}
              {sortHeader('SL')}
            </tr>
          </thead>
          <tbody id="portfolioTableBody">
            {sorted.length ? (
              sorted.map((position) => (
                <tr key={String(position.symbol)}>
                  <td style={{ padding: '0.5rem' }}>
                    <div className="stock-symbol">{String(position.symbol)}</div>
                    <div style={{ fontSize: '0.75em', color: 'var(--text-secondary)' }}>
                      {formatNumber(position.quantity)} @ ₹{formatNumber(position.avg_price)}
                    </div>
                  </td>
                  <td className="price">₹{formatNumber(position.avg_price)}</td>
                  <td>--</td>
                  <td>--</td>
                  <td>--</td>
                  <td>--</td>
                  <td>--</td>
                  <td>{riskOf.get(String(position.symbol).toUpperCase()) ?? '--'}</td>
                  <td>--</td>
                  <td>--</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={10} style={{ padding: '1rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                  No holdings yet. Add one above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
