import { useCallback, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { AppPage } from '../types/navigation'
import { SelectionContext } from './SelectionContext'

const WATCH_KEY = 'stocksense.watchlist'
const DEFAULT_SYMBOL = 'RELIANCE'

function readWatchlist(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(WATCH_KEY) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function SelectionProvider({ children, navigate }: { children: ReactNode; navigate: (page: AppPage) => void }) {
  const [focusSymbol, setFocusSymbolState] = useState(DEFAULT_SYMBOL)
  const [modalSymbol, setModalSymbol] = useState<string | null>(null)
  const [watchlist, setWatchlist] = useState<string[]>(readWatchlist)

  const setFocusSymbol = useCallback((symbol: string) => {
    const clean = symbol.trim().toUpperCase().replace(/\.(NS|BO)$/, '')
    if (clean) setFocusSymbolState(clean)
  }, [])

  const openAnalysis = useCallback((symbol: string) => {
    const clean = symbol.trim().toUpperCase().replace(/\.(NS|BO)$/, '')
    if (!clean) return
    setFocusSymbolState(clean)
    setModalSymbol(clean)
  }, [])

  const toggleWatch = useCallback((symbol: string) => {
    setWatchlist((current) => {
      const next = current.includes(symbol) ? current.filter((item) => item !== symbol) : [...current, symbol]
      try {
        window.localStorage.setItem(WATCH_KEY, JSON.stringify(next))
      } catch {
        // Storage can be blocked; the watchlist then lasts for this session only.
      }
      return next
    })
  }, [])

  const value = useMemo(
    () => ({
      focusSymbol,
      setFocusSymbol,
      modalSymbol,
      openAnalysis,
      closeAnalysis: () => setModalSymbol(null),
      navigate,
      watchlist,
      toggleWatch,
    }),
    [focusSymbol, modalSymbol, navigate, openAnalysis, setFocusSymbol, toggleWatch, watchlist],
  )
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>
}
