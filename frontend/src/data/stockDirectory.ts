import type { StockSearchResult } from '../types/stock'

/**
 * [symbol, company name, exchanges, BSE scrip code]. Exchanges is "N" (NSE), "B" (BSE) or "NB" (both).
 * Sources: NSE equity list (EQUITY_L.csv) and the BSE equity instruments dump. Bundled so search works offline and instantly.
 */
export type DirectoryRow = readonly [string, string, string?, string?]

let cache: Promise<DirectoryRow[]> | null = null

/** Loads the bundled NSE directory once, in its own chunk. */
export function loadStockDirectory(): Promise<DirectoryRow[]> {
  cache ??= import('./stockDirectory.json').then((module) => module.default as unknown as DirectoryRow[])
  return cache
}

const squash = (text: string) => text.toUpperCase().replace(/\.(NS|BO)$/, '').replace(/[^A-Z0-9]/g, '')

/**
 * Lower is better, 99 means no match. Ranks exact symbol, symbol prefix, name prefix,
 * word prefix, symbol substring, name substring, then all-words-present.
 */
export function matchRank(query: string, symbol: string, name: string, code?: string): number {
  const q = squash(query)
  if (!q) return 99
  if (code && /^\d+$/.test(q) && code.startsWith(q)) return code === q ? 0 : 1
  const sym = squash(symbol)
  const nm = squash(name)
  if (sym === q) return 0
  if (sym.startsWith(q)) return 1
  if (nm.startsWith(q)) return 2
  const words = name.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean)
  if (words.some((word) => word.startsWith(q))) return 3
  if (sym.includes(q)) return 4
  if (nm.includes(q)) return 5
  const tokens = query.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean)
  if (tokens.length > 1 && tokens.every((token) => nm.includes(token) || sym.includes(token))) return 6
  return 99
}

/**
 * Suggestions by string matching over every NSE and BSE listed equity (symbol, name or BSE scrip code).
 * `preferred` symbols (the tracked forecast universe) win ties so stocks with data come first.
 */
export function searchDirectory(rows: readonly DirectoryRow[], query: string, limit = 8, preferred?: ReadonlySet<string>): StockSearchResult[] {
  if (!squash(query)) return []
  const scored: Array<{ rank: number; boost: number; row: DirectoryRow }> = []
  for (const row of rows) {
    const rank = matchRank(query, row[0], row[1], row[3])
    if (rank < 99) scored.push({ rank, boost: preferred?.has(row[0]) ? 0 : 1, row })
  }
  scored.sort((a, b) => a.rank - b.rank || a.boost - b.boost || a.row[0].length - b.row[0].length || a.row[0].localeCompare(b.row[0]))
  return scored.slice(0, limit).map(({ row }) => {
    const flags = row[2] ?? 'N'
    return {
      symbol: row[0],
      display: `${row[0]}.${flags.includes('N') ? 'NS' : 'BO'}`,
      name: row[1],
      exchange: flags === 'NB' ? 'NSE, BSE' : flags === 'B' ? 'BSE' : 'NSE',
      bseCode: row[3] || undefined,
    }
  })
}
