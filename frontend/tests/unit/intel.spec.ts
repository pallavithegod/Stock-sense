import { describe, expect, test } from 'vitest'
import { loadStockDirectory, searchDirectory } from '../../src/data/stockDirectory'
import { buildIntelRows, histogram, matchIndex, median, regimeMix, regimeOf, sectorVolatility } from '../../src/data/intel'
import type { VolatilityForecast } from '../../src/types/forecast'
import { marketSession } from '../../src/utils/marketClock'
import { ageLabel, sentimentOf } from '../../src/utils/news'
import { lastMoveZ, macd, momentum, regimeTimeline, rsi, rsiLabel, sma, yearRange } from '../../src/utils/technicals'

const forecast = (symbol: string, vol: number): VolatilityForecast => ({
  symbol,
  as_of_date: '2026-11-27',
  horizon_days: 5,
  model_version: 'ensemble-v1',
  last_close: 100,
  expected_volatility_pct: vol,
  annualized_volatility_pct: vol * 5,
  ranges: {
    '80': { nominal_coverage: 0.8, low_pct: -vol, high_pct: vol, low_price: 100 - vol, high_price: 100 + vol },
    '90': { nominal_coverage: 0.9, low_pct: -vol * 1.3, high_pct: vol * 1.3, low_price: 100 - vol * 1.3, high_price: 100 + vol * 1.3 },
  },
})

describe('intel rows', () => {
  const rows = buildIntelRows(
    [forecast('A', 1), forecast('B', 2), forecast('C', 3), forecast('D', 4)],
    new Map([['A', { name: 'Alpha', sector: 'IT' }]]),
  )
  test('ranks by expected volatility and attaches directory data', () => {
    expect(rows.map((row) => Math.round(row.percentile))).toEqual([0, 33, 67, 100])
    expect(rows[0]).toMatchObject({ name: 'Alpha', sector: 'IT', regime: 'Low' })
    expect(rows[3].regime).toBe('Elevated')
  })
  test('regime mix always sums to 100', () => {
    const mix = regimeMix(rows)
    expect(mix.Low + mix.Moderate + mix.Elevated).toBe(100)
    expect(regimeMix([])).toEqual({ Low: 0, Moderate: 0, Elevated: 0 })
  })
  test('regime thresholds, median and histogram', () => {
    expect(regimeOf(10)).toBe('Low')
    expect(regimeOf(50)).toBe('Moderate')
    expect(regimeOf(90)).toBe('Elevated')
    expect(median([3, 1, 2, 10])).toBe(2.5)
    expect(median([])).toBeUndefined()
    expect(histogram([1, 2, 3, 4], 2)).toEqual([2, 2])
  })
  test('sector volatility is sorted highest first', () => {
    const list = sectorVolatility(buildIntelRows([forecast('A', 1), forecast('B', 5)], new Map([['A', { sector: 'IT' }], ['B', { sector: 'Banks' }]])))
    expect(list.map((item) => item.sector)).toEqual(['Banks', 'IT'])
  })
  test('matches index slots by name or alias', () => {
    const live = [{ name: 'NIFTY 50', symbol: '^NSEI' }, { name: 'S&P 500' }]
    expect(matchIndex(live, ['NIFTY 50', 'nsei'])?.name).toBe('NIFTY 50')
    expect(matchIndex(live, ['SENSEX'])).toBeUndefined()
  })
})

describe('technicals', () => {
  const rising = Array.from({ length: 60 }, (_, i) => 100 + i)
  test('sma, momentum and year range', () => {
    expect(sma([1, 2, 3, 4], 2)).toBe(3.5)
    expect(sma([1], 2)).toBeUndefined()
    expect(momentum(rising, 20)).toBeCloseTo((159 / 139 - 1) * 100)
    expect(yearRange(rising.map((close) => ({ timestamp: '', close })))).toMatchObject({ high: 159, low: 100, position: 100 })
  })
  test('rsi saturates on a one-way move and labels extremes', () => {
    expect(rsi(rising)).toBe(100)
    expect(rsi([1, 2, 3])).toBeUndefined()
    expect(rsiLabel(75)).toBe('Overbought')
    expect(rsiLabel(20)).toBe('Oversold')
  })
  test('macd needs history and is positive in an uptrend', () => {
    expect(macd(rising.slice(0, 20))).toBeUndefined()
    expect(macd(rising)?.macd).toBeGreaterThan(0)
  })
  test('flags an outsized last move', () => {
    const calm = Array.from({ length: 80 }, (_, i) => 100 + Math.sin(i) * 0.2)
    expect(Math.abs(lastMoveZ([...calm, 130]) ?? 0)).toBeGreaterThan(3)
  })
  test('regime timeline covers the whole window and needs enough bars', () => {
    expect(regimeTimeline([1, 2, 3])).toEqual([])
    const series = Array.from({ length: 120 }, (_, i) => 100 + Math.sin(i / 3) * 3 + (i > 90 ? (i % 2 ? 6 : -6) : 0))
    const segments = regimeTimeline(series)
    expect(segments.length).toBeGreaterThan(0)
    expect(segments.reduce((sum, item) => sum + item.bars, 0)).toBe(series.length - 10)
  })
})

describe('market clock and news helpers', () => {
  const ist = (iso: string) => new Date(`${iso}+05:30`)
  test('NSE session', () => {
    expect(marketSession(ist('2026-11-25T10:00:00'))).toMatchObject({ open: true, session: 'Regular' })
    expect(marketSession(ist('2026-11-28T11:00:00'))).toMatchObject({ open: false, session: 'Weekend' })
    expect(marketSession(ist('2026-11-25T15:30:00')).open).toBe(false)
  })
  test('sentiment and age labels', () => {
    expect(sentimentOf({ title: 'x', sentiment: 'Positive' })).toBe('positive')
    expect(sentimentOf({ title: 'x', sentiment_score: -0.6 })).toBe('negative')
    expect(sentimentOf({ title: 'x' })).toBe('unrated')
    expect(ageLabel({ title: 'x', published_at: '2026-01-01T10:00:00Z' }, Date.parse('2026-01-01T13:00:00Z'))).toBe('3h ago')
    expect(ageLabel({ title: 'x' })).toBe('')
  })
})

describe('stock directory search', () => {
  const rows = [['INFY', 'Infosys Limited'], ['INFIBEAM', 'Infibeam Avenues Limited'], ['TCS', 'Tata Consultancy Services Limited'], ['TATAMOTORS', 'Tata Motors Limited'], ['HDFCBANK', 'HDFC Bank Limited']] as const
  test('ranks exact symbol, then prefix, then name matches', () => {
    expect(searchDirectory(rows, 'infy')[0].symbol).toBe('INFY')
    expect(searchDirectory(rows, 'inf').map((item) => item.symbol)).toEqual(['INFY', 'INFIBEAM'])
    expect(searchDirectory(rows, 'consultancy')[0].symbol).toBe('TCS')
    expect(searchDirectory(rows, 'tata motors')[0].symbol).toBe('TATAMOTORS')
    expect(searchDirectory(rows, 'hdfcbank.ns')[0].symbol).toBe('HDFCBANK')
  })
  test('empty or unmatched queries return nothing, preferred symbols win ties', () => {
    expect(searchDirectory(rows, '  ')).toEqual([])
    expect(searchDirectory(rows, 'zzzz')).toEqual([])
    expect(searchDirectory(rows, 'tata', 8, new Set(['TATAMOTORS']))[0].symbol).toBe('TATAMOTORS')
  })
  test('the bundled directory covers NSE and BSE, including BSE-only stocks and scrip codes', async () => {
    const all = await loadStockDirectory()
    expect(all.length).toBeGreaterThan(5000)
    expect(searchDirectory(all, 'reliance')[0]).toMatchObject({ symbol: 'RELIANCE', exchange: 'NSE, BSE' })
    expect(searchDirectory(all, '500325')[0]).toMatchObject({ symbol: 'RELIANCE', bseCode: '500325' })
    const bseOnly = all.find((row) => row[2] === 'B')
    expect(bseOnly).toBeDefined()
    expect(searchDirectory(all, bseOnly![0])[0]).toMatchObject({ exchange: 'BSE' })
    expect(searchDirectory(all, bseOnly![0])[0].display).toMatch(/\.BO$/)
  })
})
