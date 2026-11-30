import type { StockBar } from '../types/stock'

/** Plain technical measures computed in the browser from stored daily bars. Nothing here is a forecast. */

export function closesOf(bars: StockBar[]): number[] {
  return bars.map((bar) => bar.close).filter((value) => Number.isFinite(value))
}

export function sma(values: number[], period: number): number | undefined {
  if (values.length < period) return undefined
  const slice = values.slice(-period)
  return slice.reduce((sum, value) => sum + value, 0) / period
}

function emaSeries(values: number[], period: number): number[] {
  if (!values.length) return []
  const k = 2 / (period + 1)
  const out = [values[0]]
  for (let i = 1; i < values.length; i += 1) out.push(values[i] * k + out[i - 1] * (1 - k))
  return out
}

/** Wilder RSI. Needs period + 1 closes. */
export function rsi(values: number[], period = 14): number | undefined {
  if (values.length <= period) return undefined
  let gain = 0
  let loss = 0
  for (let i = 1; i <= period; i += 1) {
    const delta = values[i] - values[i - 1]
    if (delta >= 0) gain += delta
    else loss -= delta
  }
  let avgGain = gain / period
  let avgLoss = loss / period
  for (let i = period + 1; i < values.length; i += 1) {
    const delta = values[i] - values[i - 1]
    avgGain = (avgGain * (period - 1) + Math.max(delta, 0)) / period
    avgLoss = (avgLoss * (period - 1) + Math.max(-delta, 0)) / period
  }
  if (avgLoss === 0) return avgGain === 0 ? 50 : 100
  return 100 - 100 / (1 + avgGain / avgLoss)
}

export function rsiLabel(value: number | undefined): string {
  if (value === undefined) return '--'
  if (value >= 70) return 'Overbought'
  if (value <= 30) return 'Oversold'
  return 'Neutral'
}

export function macd(values: number[]): { macd: number; signal: number } | undefined {
  if (values.length < 35) return undefined
  const fast = emaSeries(values, 12)
  const slow = emaSeries(values, 26)
  const line = values.map((_, index) => fast[index] - slow[index])
  const signal = emaSeries(line, 9)
  return { macd: line[line.length - 1], signal: signal[signal.length - 1] }
}

export function dailyReturns(values: number[]): number[] {
  const out: number[] = []
  for (let i = 1; i < values.length; i += 1) {
    if (values[i - 1] > 0) out.push(Math.log(values[i] / values[i - 1]))
  }
  return out
}

function stdev(values: number[]): number | undefined {
  if (values.length < 2) return undefined
  const m = values.reduce((sum, value) => sum + value, 0) / values.length
  return Math.sqrt(values.reduce((sum, value) => sum + (value - m) ** 2, 0) / (values.length - 1))
}

/** Annualised realised volatility in percent from the last `window` returns (252 trading days). */
export function annualVolatility(values: number[], window = 60): number | undefined {
  const sd = stdev(dailyReturns(values).slice(-window))
  return sd === undefined ? undefined : sd * Math.sqrt(252) * 100
}

/** Percent move over the last `days` bars. */
export function momentum(values: number[], days = 20): number | undefined {
  if (values.length <= days) return undefined
  const base = values[values.length - 1 - days]
  return base > 0 ? (values[values.length - 1] / base - 1) * 100 : undefined
}

/** z-score of the latest daily return against the previous 60. Large absolute values are unusual moves. */
export function lastMoveZ(values: number[]): number | undefined {
  const returns = dailyReturns(values)
  if (returns.length < 30) return undefined
  const history = returns.slice(-61, -1)
  const sd = stdev(history)
  if (!sd) return undefined
  const m = history.reduce((sum, value) => sum + value, 0) / history.length
  return (returns[returns.length - 1] - m) / sd
}

export function volumeRatio(bars: StockBar[], window = 20): number | undefined {
  const volumes = bars.map((bar) => bar.volume).filter((value): value is number => typeof value === 'number' && value > 0)
  if (volumes.length <= window) return undefined
  const base = volumes.slice(-window - 1, -1).reduce((sum, value) => sum + value, 0) / window
  return base > 0 ? volumes[volumes.length - 1] / base : undefined
}

export function yearRange(bars: StockBar[]): { high: number; low: number; position: number } | undefined {
  const closes = closesOf(bars).slice(-252)
  if (closes.length < 2) return undefined
  const high = Math.max(...closes)
  const low = Math.min(...closes)
  const last = closes[closes.length - 1]
  return { high, low, position: high === low ? 50 : ((last - low) / (high - low)) * 100 }
}

export type RegimeSegment = { label: 'RANGING' | 'TRENDING' | 'HIGH VOL'; bars: number }

/**
 * Splits the history into regime segments. HIGH VOL when 10-day realised volatility is in the top
 * quartile of the window, TRENDING when the 20-day move is large relative to that volatility, else RANGING.
 */
export function regimeTimeline(values: number[]): RegimeSegment[] {
  if (values.length < 45) return []
  const returns = dailyReturns(values)
  const vols: number[] = []
  for (let i = 10; i <= returns.length; i += 1) vols.push(stdev(returns.slice(i - 10, i)) ?? 0)
  const sorted = [...vols].sort((a, b) => a - b)
  const highCut = sorted[Math.floor(sorted.length * 0.75)]
  const labels: RegimeSegment['label'][] = []
  for (let i = 0; i < vols.length; i += 1) {
    const end = i + 10 // index into values (returns[i] ends at values[i + 1])
    const move = end >= 20 ? Math.abs(Math.log(values[end] / values[end - 20])) : 0
    const expected = vols[i] * Math.sqrt(20)
    labels.push(vols[i] >= highCut ? 'HIGH VOL' : expected > 0 && move > 1.2 * expected ? 'TRENDING' : 'RANGING')
  }
  const segments: RegimeSegment[] = []
  for (const label of labels) {
    const last = segments[segments.length - 1]
    if (last && last.label === label) last.bars += 1
    else segments.push({ label, bars: 1 })
  }
  // Merge very short blips into the previous segment so the timeline stays readable.
  return segments.reduce<RegimeSegment[]>((acc, segment) => {
    const last = acc[acc.length - 1]
    if (last && (segment.bars < 3 || last.label === segment.label)) last.bars += segment.bars
    else acc.push({ ...segment })
    return acc
  }, [])
}
