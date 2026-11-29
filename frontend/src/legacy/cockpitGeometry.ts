import type { StockBar } from '../types/stock'

export const W = 800
export const H = 300
const PRICE_TOP = 20
const PRICE_BOTTOM = 210
export const VOLUME_BOTTOM = 270
const FORECAST_SHARE = 0.14 // right-hand share of the chart used for the 5-day forecast cone


/** Price, volume and forecast cone geometry for the cockpit SVG. Pure, so it can be tested. */
export function cockpitGeometry(bars: StockBar[], range?: { low?: number; high?: number }) {
  const closes = bars.map((bar) => bar.close).filter((value) => Number.isFinite(value))
  if (closes.length < 2) return null
  const extra = [range?.low, range?.high].filter((value): value is number => typeof value === 'number')
  const min = Math.min(...closes, ...extra)
  const max = Math.max(...closes, ...extra)
  const span = max - min || 1
  const plotRight = range?.low !== undefined ? W * (1 - FORECAST_SHARE) : W - 20
  const x = (index: number) => 20 + (index / (closes.length - 1)) * (plotRight - 20)
  const y = (value: number) => PRICE_TOP + (1 - (value - min) / span) * (PRICE_BOTTOM - PRICE_TOP)
  const volumes = bars.map((bar) => Number(bar.volume ?? 0))
  const maxVolume = Math.max(...volumes, 1)
  const lastX = x(closes.length - 1)
  const lastY = y(closes[closes.length - 1])
  return {
    line: closes.map((value, index) => `${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' '),
    upper: range?.high !== undefined ? `${lastX.toFixed(1)},${lastY.toFixed(1)} ${(W - 20).toFixed(1)},${y(range.high).toFixed(1)}` : null,
    lower: range?.low !== undefined ? `${lastX.toFixed(1)},${lastY.toFixed(1)} ${(W - 20).toFixed(1)},${y(range.low).toFixed(1)}` : null,
    volume: bars.map((bar, index) => ({
      x: x(index) - 2,
      height: (Number(bar.volume ?? 0) / maxVolume) * (VOLUME_BOTTOM - PRICE_BOTTOM - 15),
      up: index === 0 ? true : bar.close >= bars[index - 1].close,
    })),
    hasVolume: volumes.some((value) => value > 0),
    first: bars[0].timestamp.slice(0, 10),
    last: bars[bars.length - 1].timestamp.slice(0, 10),
    min,
    max,
  }
}

