import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { searchStocks } from '../api/stocks'
import { useQuery } from '../query/useQuery'
import { stockDisplayName, stockDisplaySymbol } from '../utils/stockAdapter'
import type { StockSearchResult } from '../types/stock'

const MIN_QUERY_LENGTH = 2
const DEBOUNCE_MS = 250
const MAX_RESULTS = 8

type GlobalSearchProps = {
  onSelect: (stock: StockSearchResult) => void
}

/** Header stock search: a keyboard-operable combobox backed by `/api/v1/search`. */
export function GlobalSearch({ onSelect }: GlobalSearchProps) {
  const listId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [text, setText] = useState('')
  const [debounced, setDebounced] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(text.trim()), DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [text])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  const enabled = debounced.length >= MIN_QUERY_LENGTH
  const load = useCallback(
    async (signal: AbortSignal) => ({ query: debounced, results: await searchStocks(debounced, MAX_RESULTS, { signal }) }),
    [debounced],
  )
  const search = useQuery({ enabled, key: ['global-search', debounced], queryFn: load, retry: 0, staleMs: 30_000 })
  const results = enabled && search.data?.query === debounced ? search.data.results : []
  const pending = enabled && !search.error && search.data?.query !== debounced
  const showPanel = open && text.trim().length >= MIN_QUERY_LENGTH

  function choose(stock: StockSearchResult) {
    onSelect(stock)
    setOpen(false)
    setText('')
    setDebounced('')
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
    <div className="global-search" ref={rootRef}>
      <label className="stocksense-search">
        <span aria-hidden="true">⌕</span>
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
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Search NSE stocks"
          role="combobox"
          type="search"
          value={text}
        />
      </label>
      {showPanel ? (
        <ul className="global-search-list" id={listId} role="listbox" aria-label="Stock search results">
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
            </li>
          ))}
          {!results.length ? (
            <li aria-disabled="true" className="global-search-note" role="option">
              {search.error ? 'Search is unavailable right now.' : pending ? 'Searching…' : 'No matching stocks.'}
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  )
}
