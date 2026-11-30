import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { loadStockDirectory, searchDirectory } from '../data/stockDirectory'
import type { DirectoryRow } from '../data/stockDirectory'
import { useForecastsQuery } from '../query/sharedQueries'
import { stockDisplayName, stockDisplaySymbol } from '../utils/stockAdapter'
import type { StockSearchResult } from '../types/stock'

const MIN_QUERY_LENGTH = 1
const MAX_RESULTS = 8

type GlobalSearchProps = {
  onSelect: (stock: StockSearchResult) => void
  placeholder?: string
  className?: string
}

/** Stock search combobox backed by `/api/v1/search`. Used in the top bar and wherever a symbol is picked. */
export function GlobalSearch({ onSelect, placeholder = 'Search any NSE or BSE stock', className }: GlobalSearchProps) {
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  const [directory, setDirectory] = useState<DirectoryRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [wanted, setWanted] = useState(false)
  const forecasts = useForecastsQuery()
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  // The stock list (about 100 kB gzipped) loads when the box is first used, not on page load.
  useEffect(() => {
    if (!wanted) return undefined
    let active = true
    loadStockDirectory()
      .then((rows) => active && setDirectory(rows))
      .catch(() => active && setFailed(true))
    return () => {
      active = false
    }
  }, [wanted])

  useEffect(() => {
    if (!open) return undefined
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  const preferred = useMemo(() => new Set((forecasts.data?.data.forecasts ?? []).map((item) => item.symbol)), [forecasts.data])
  const results = useMemo(() => (directory ? searchDirectory(directory, text, MAX_RESULTS, preferred) : []), [directory, text, preferred])
  const showPanel = open && text.trim().length >= MIN_QUERY_LENGTH

  function choose(stock: StockSearchResult) {
    onSelect(stock)
    setOpen(false)
    setText('')
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false)
      return
    }
    if (!results.length) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setActive((value) => (value + 1) % results.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((value) => (value - 1 + results.length) % results.length)
    } else if (event.key === 'Enter' && showPanel) {
      event.preventDefault()
      choose(results[Math.min(active, results.length - 1)])
    }
  }

  const activeId = showPanel && results.length ? `${listId}-${Math.min(active, results.length - 1)}` : undefined
  return (
    <div className={`global-search ${className ?? ''}`} ref={rootRef}>
      <label className="tb-search">
        <i aria-hidden="true" className="fa-solid fa-magnifying-glass" style={{ fontSize: 12 }} />
        <span className="sr-only">Quick stock search</span>
        <input
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded={showPanel}
          autoComplete="off"
          onChange={(event) => {
            setText(event.target.value)
            setActive(0)
            setOpen(true)
          }}
          onFocus={() => {
            setWanted(true)
            setOpen(true)
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          role="combobox"
          type="search"
          value={text}
        />
      </label>
      {showPanel ? (
        <ul aria-label="Stock search results" className="global-search-list" id={listId} role="listbox">
          {results.map((stock, index) => (
            <li
              aria-selected={index === active}
              className={index === active ? 'active' : ''}
              id={`${listId}-${index}`}
              key={`${stockDisplaySymbol(stock)}-${index}`}
              onClick={() => choose(stock)}
              onMouseEnter={() => setActive(index)}
              role="option"
            >
              <strong>{stockDisplaySymbol(stock)}</strong>
              <span>{stockDisplayName(stock)}</span>
              <em className="search-ex">{stock.exchange}</em>
            </li>
          ))}
          {!results.length ? (
            <li aria-disabled="true" className="global-search-note" role="option">
              {failed ? 'Could not load the stock list. Reload the page.' : !directory ? 'Loading stock list...' : 'No matching NSE or BSE stocks.'}
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  )
}
