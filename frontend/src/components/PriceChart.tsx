import { useId, useMemo } from 'react'
import { formatNumber } from '../utils/format'
import type { StockBar } from '../types/stock'

type PriceChartProps = {
  bars: StockBar[]
  symbol: string
  /** Optional 80% range to mark at the right edge (prices). */
  rangeLow?: number
  rangeHigh?: number
}

const WIDTH = 640
const HEIGHT = 220
const PAD = { top: 12, right: 12, bottom: 22, left: 12 }

/** Dependency-free close-price line chart. Draws only the bars it is given. */
export function PriceChart({ bars, symbol, rangeHigh, rangeLow }: PriceChartProps) {
  const titleId = useId()
  const geometry = useMemo(() => {
    const closes = bars.map((bar) => bar.close).filter((value) => Number.isFinite(value))
    if (closes.length < 2) return null
    const extra = [rangeLow, rangeHigh].filter((value): value is number => typeof value === 'number')
    const min = Math.min(...closes, ...extra)
    const max = Math.max(...closes, ...extra)
    const span = max - min || 1
    const innerW = WIDTH - PAD.left - PAD.right
    const innerH = HEIGHT - PAD.top - PAD.bottom
    const x = (index: number) => PAD.left + (index / (closes.length - 1)) * innerW
    const y = (value: number) => PAD.top + (1 - (value - min) / span) * innerH
    return {
      closes,
      min,
      max,
      path: closes.map((value, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(value).toFixed(1)}`).join(' '),
      rangeTop: typeof rangeHigh === 'number' ? y(rangeHigh) : undefined,
      rangeBottom: typeof rangeLow === 'number' ? y(rangeLow) : undefined,
      lastX: x(closes.length - 1),
      lastY: y(closes[closes.length - 1]),
    }
  }, [bars, rangeHigh, rangeLow])

  if (!geometry) return null
  const first = bars[0]?.timestamp?.slice(0, 10)
  const last = bars[bars.length - 1]?.timestamp?.slice(0, 10)
  const summary = `${symbol} closing price from ${first} to ${last}: low ${formatNumber(geometry.min)}, high ${formatNumber(geometry.max)}, last ${formatNumber(geometry.closes[geometry.closes.length - 1])}.`

  return (
    <figure className="price-chart">
      <svg aria-labelledby={titleId} role="img" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        <title id={titleId}>{summary}</title>
        {geometry.rangeTop !== undefined && geometry.rangeBottom !== undefined ? (
          <rect
            className="price-chart-range"
            height={Math.max(geometry.rangeBottom - geometry.rangeTop, 1)}
            width={48}
            x={WIDTH - PAD.right - 48}
            y={geometry.rangeTop}
          />
        ) : null}
        <path className="price-chart-line" d={geometry.path} fill="none" />
        <circle className="price-chart-dot" cx={geometry.lastX} cy={geometry.lastY} r={3.5} />
      </svg>
      <figcaption>
        <span>{first}</span>
        <span>
          Low {formatNumber(geometry.min)} · High {formatNumber(geometry.max)}
        </span>
        <span>{last}</span>
      </figcaption>
    </figure>
  )
}
