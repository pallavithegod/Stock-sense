import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { searchStocks } from '../api/stocks'
import { useQuery } from '../query/useQuery'
import { formatNumber } from '../utils/format'
import { stockChange, stockDisplayName, stockPrice } from '../utils/stockAdapter'
import type { StockSearchResult } from '../types/stock'

const MIN_LENGTH = 2

function baseSymbol(stock: StockSearchResult) {
  return String(stock.symbol || '').replace(/\.(NS|BO)$/i, '')
}

/** Legacy header search box (`.search-box` + `.search-results`), backed by `/api/v1/search`. */
export function LegacySearch({ onSelect }: { onSelect: (stock: StockSearchResult) => void }) {
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(text.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [text])

  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])

  const enabled = query.length >= MIN_LENGTH
  const load = useCallback(
    async (signal: AbortSignal) => ({ query, results: await searchStocks(query, 10, { signal }) }),
    [query],
  )
  const search = useQuery({ enabled, key: ['legacy-search', query], queryFn: load, retry: 0, staleMs: 30_000 })
  const results = enabled && search.data?.query === query ? search.data.results : []
  const showList = open && text.trim().length >= MIN_LENGTH

  function choose(stock: StockSearchResult) {
    onSelect(stock)
    setOpen(false)
    setText('')
    setQuery('')
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') return setOpen(false)
    if (!results.length) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setActive((value) => (value + 1) % results.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((value) => (value - 1 + results.length) % results.length)
    } else if (event.key === 'Enter' && showList) {
      event.preventDefault()
      choose(results[Math.min(active, results.length - 1)])
    }
  }

  return (
    <div className="search-box" ref={rootRef}>
      <i aria-hidden="true" className="fas fa-search" />
      <input
        aria-activedescendant={showList && results.length ? `${listId}-${Math.min(active, results.length - 1)}` : undefined}
        aria-autocomplete="list"
        aria-controls={listId}
        aria-expanded={showList}
        aria-label="Quick stock search"
        autoComplete="off"
        id="globalSearch"
        onChange={(event) => {
          setText(event.target.value)
          setActive(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder="Search stocks (e.g. REL.NS, INFY.BO)"
        role="combobox"
        type="text"
        value={text}
      />
      <div
        aria-label="Stock search results"
        className={showList ? 'search-results nx-open' : 'search-results'}
        id={listId}
        role="listbox"
        style={{
          position: 'absolute',
          width: '100%',
          top: '100%',
          left: 0,
          zIndex: 200,
          maxHeight: '400px',
          overflowY: 'auto',
          background: 'rgba(10, 12, 18, 0.97)',
          border: '1px solid rgba(0, 255, 255, 0.2)',
          borderRadius: '6px',
          backdropFilter: 'blur(10px)',
        }}
      >
        {results.map((stock, index) => {
          const price = stockPrice(stock)
          const change = stockChange(stock)
          return (
            <div
              aria-selected={index === active}
              className={index === active ? 'search-result-item nx-active' : 'search-result-item'}
              id={`${listId}-${index}`}
              key={`${stock.symbol}-${index}`}
              onClick={() => choose(stock)}
              onMouseEnter={() => setActive(index)}
              role="option"
              style={{
                padding: '0.75rem 1rem',
                cursor: 'pointer',
                borderBottom: '1px solid rgba(255,255,255,0.05)',
                transition: 'all 0.2s',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', maxWidth: '65%' }}>
                <div style={{ color: 'var(--electric-yellow)', fontWeight: 700, fontFamily: 'monospace', fontSize: '14px' }}>
                  {baseSymbol(stock)}
                </div>
                <div style={{ color: 'var(--text-muted)', fontSize: '11px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {stockDisplayName(stock)}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ color: 'white', fontWeight: 700, fontFamily: 'monospace', fontSize: '13px' }}>
                  {price === undefined ? '--' : `₹${formatNumber(price)}`}
                </div>
                <div style={{ color: change === undefined ? 'var(--text-muted)' : change >= 0 ? 'var(--electric-green)' : 'var(--electric-red)', fontSize: '11px', fontWeight: 'bold' }}>
                  {change === undefined ? '--' : `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`}
                </div>
              </div>
            </div>
          )
        })}
        {showList && !results.length ? (
          <div aria-disabled="true" role="option" aria-selected={false} style={{ padding: '0.75rem 1rem', color: 'var(--text-muted)', fontSize: '12px' }}>
            {search.error ? 'Search is unavailable right now.' : enabled && search.data?.query !== query ? 'Searching…' : 'No matching stocks.'}
          </div>
        ) : null}
      </div>
    </div>
  )
}
