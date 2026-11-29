import { formatNumber, formatPercent } from './format'

/** "-4.10% to +3.90%", or "--" when either end is missing. */
export function formatRangePct(low?: number, high?: number) {
  if (low === undefined || high === undefined) return '--'
  return `${formatPercent(low)} to ${formatPercent(high)}`
}

/** "1,420.5 to 1,560.2", or "--" when either end is missing. */
export function formatRangePrice(low?: number, high?: number) {
  if (low === undefined || high === undefined) return '--'
  return `${formatNumber(low)} to ${formatNumber(high)}`
}

export type RiskLevel = 'Low' | 'Moderate' | 'Elevated'

export function riskLevelOf(value: string | undefined): RiskLevel | undefined {
  const text = (value ?? '').toLowerCase()
  if (text.startsWith('low')) return 'Low'
  if (text.startsWith('moderate')) return 'Moderate'
  if (text.startsWith('elevated') || text.startsWith('high')) return 'Elevated'
  return undefined
}

/** Counts rows by risk label. Rows without a recognised label are not counted. */
export function riskCounts(rows: Array<{ risk?: string }>): Record<RiskLevel, number> {
  const counts: Record<RiskLevel, number> = { Low: 0, Moderate: 0, Elevated: 0 }
  for (const row of rows) {
    const level = riskLevelOf(row.risk)
    if (level) counts[level] += 1
  }
  return counts
}
