import { createContext, useContext } from 'react'
import type { AppPage } from '../types/navigation'

export type SelectionValue = {
  /** Symbol shared by Research and Analytics. */
  focusSymbol: string
  setFocusSymbol: (symbol: string) => void
  /** Symbol shown in the global Stock Analysis modal, or null when closed. */
  modalSymbol: string | null
  openAnalysis: (symbol: string) => void
  closeAnalysis: () => void
  navigate: (page: AppPage) => void
  watchlist: string[]
  toggleWatch: (symbol: string) => void
}

export const SelectionContext = createContext<SelectionValue | null>(null)

export function useSelection() {
  const value = useContext(SelectionContext)
  if (!value) throw new Error('useSelection must be used within SelectionProvider.')
  return value
}
