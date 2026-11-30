import type { VolatilityForecast } from '../types/forecast'

/** Volatility regime relative to the tracked universe (percentile of the 5-day expected volatility). */
export type Regime = 'Low' | 'Moderate' | 'Elevated'

export type DirectoryEntry = { name?: string; sector?: string }

export type IntelRow = {
  symbol: string
  name?: string
  sector?: string
  /** Last stored close (as-traded). */
  price: number
  /** 5-day expected volatility, percent. */
  expVol: number
  annVol: number
  low80Pct?: number
  high80Pct?: number
  low80Price?: number
  high80Price?: number
  low90Pct?: number
  high90Pct?: number
  low90Price?: number
  high90Price?: number
  /** 0-100 rank of expVol inside the universe. */
  percentile: number
  regime: Regime
  asOf: string
  degraded: boolean
  samples?: number
  horizon: number
}

export const REGIMES: Regime[] = ['Low', 'Moderate', 'Elevated']

export function regimeOf(percentile: number): Regime {
  if (percentile < 33.34) return 'Low'
  if (percentile < 75) return 'Moderate'
  return 'Elevated'
}

export function median(values: number[]): number | undefined {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b)
  if (!sorted.length) return undefined
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function mean(values: number[]): number | undefined {
  const finite = values.filter((value) => Number.isFinite(value))
  return finite.length ? finite.reduce((sum, value) => sum + value, 0) / finite.length : undefined
}

/** Joins stored forecasts with the stock directory and ranks them. Most volatile first is not implied. */
export function buildIntelRows(
  forecasts: VolatilityForecast[] | undefined,
  directory: Map<string, DirectoryEntry>,
): IntelRow[] {
  const list = (forecasts ?? []).filter((item) => item && Number.isFinite(Number(item.expected_volatility_pct)))
  const vols = list.map((item) => Number(item.expected_volatility_pct))
  return list.map((item) => {
    const vol = Number(item.expected_volatility_pct)
    const below = vols.filter((other) => other < vol).length
    const percentile = list.length > 1 ? (below / (list.length - 1)) * 100 : 50
    const entry = directory.get(item.symbol)
    const r80 = item.ranges?.['80']
    const r90 = item.ranges?.['90']
    return {
      symbol: item.symbol,
      name: entry?.name,
      sector: entry?.sector,
      price: Number(item.last_close),
      expVol: vol,
      annVol: Number(item.annualized_volatility_pct),
      low80Pct: r80?.low_pct ?? undefined,
      high80Pct: r80?.high_pct ?? undefined,
      low80Price: r80?.low_price,
      high80Price: r80?.high_price,
      low90Pct: r90?.low_pct ?? undefined,
      high90Pct: r90?.high_pct ?? undefined,
      low90Price: r90?.low_price,
      high90Price: r90?.high_price,
      percentile,
      regime: regimeOf(percentile),
      asOf: item.as_of_date,
      degraded: Boolean(item.degraded),
      samples: item.calibration_samples ?? undefined,
      horizon: item.horizon_days,
    }
  })
}

/** Share of the universe (percent, summing to 100) in each regime. */
export function regimeMix(rows: IntelRow[]): Record<Regime, number> {
  const mix: Record<Regime, number> = { Low: 0, Moderate: 0, Elevated: 0 }
  if (!rows.length) return mix
  for (const row of rows) mix[row.regime] += 1
  const result = { ...mix }
  for (const regime of REGIMES) result[regime] = Math.round((mix[regime] / rows.length) * 100)
  // Rounding can leave the total at 99 or 101; give the remainder to the largest bucket.
  const total = REGIMES.reduce((sum, regime) => sum + result[regime], 0)
  if (total !== 100) {
    const largest = REGIMES.reduce((a, b) => (result[a] >= result[b] ? a : b))
    result[largest] += 100 - total
  }
  return result
}

export function dominantRegime(rows: IntelRow[]): Regime | undefined {
  if (!rows.length) return undefined
  const mix = regimeMix(rows)
  return REGIMES.reduce((a, b) => (mix[a] >= mix[b] ? a : b))
}

/** Average 5-day expected volatility per sector, highest first. */
export function sectorVolatility(rows: IntelRow[]): Array<{ sector: string; avgVol: number; count: number }> {
  const groups = new Map<string, number[]>()
  for (const row of rows) {
    const key = row.sector || 'Other'
    groups.set(key, [...(groups.get(key) ?? []), row.expVol])
  }
  return [...groups.entries()]
    .map(([sector, vols]) => ({ sector, avgVol: mean(vols) ?? 0, count: vols.length }))
    .sort((a, b) => b.avgVol - a.avgVol)
}

/** Counts of values per equal-width bin. Used for the Signal Quality mini bars. */
export function histogram(values: number[], bins: number): number[] {
  const finite = values.filter((value) => Number.isFinite(value))
  if (!finite.length || bins < 1) return []
  const min = Math.min(...finite)
  const max = Math.max(...finite)
  const width = (max - min) / bins || 1
  const counts = new Array<number>(bins).fill(0)
  for (const value of finite) counts[Math.min(bins - 1, Math.floor((value - min) / width))] += 1
  return counts
}

/** Matches a live index (by name or symbol) to one of the design's named slots. */
export function matchIndex<T extends { name: string; symbol?: string }>(items: T[], aliases: string[]): T | undefined {
  const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
  const wanted = aliases.map(squash)
  return items.find((item) => {
    const name = squash(item.name)
    const symbol = squash(item.symbol ?? '')
    return wanted.some((alias) => name === alias || symbol === alias)
  })
}
