import { describe, expect, test } from 'vitest'
import { normalizeInsight } from '../../src/pages/research/researchView'
import { normalizeLivePrediction, normalizePredictionRow } from '../../src/utils/predictionAdapter'
import { formatRangePct, formatRangePrice, riskCounts, riskLevelOf } from '../../src/utils/rangeFormat'

// Shape of a row from /api/v1/predictions/intelligence (backend/domain/predictions/volatility.py).
const rangeRow = {
  symbol: 'INFY',
  horizon: '1w',
  as_of: '2026-11-27',
  signal: 'NEUTRAL',
  confidence: null,
  current_price: 1500,
  target_price: null,
  expected_return: null,
  risk: 'Elevated',
  risk_basis: 'volatility_rank_vs_tracked_universe',
  forecast_kind: 'volatility_range',
  expected_volatility_pct: 4.6,
  annualized_volatility_pct: 32.8,
  range_nominal_coverage: 0.8,
  range_low: 1410.5,
  range_high: 1580.25,
  range_low_pct: -6.0,
  range_high_pct: 5.35,
  range_90_low: 1380,
  range_90_high: 1610,
  range_90_low_pct: -8,
  range_90_high_pct: 7.3,
  source_type: 'statistical_forecast',
  provider: 'stored_volatility_forecasts',
  data_quality: 'stored_forecast',
}

describe('volatility range prediction rows', () => {
  test('keep the range and never invent a target, return or confidence', () => {
    const row = normalizePredictionRow(rangeRow as never)
    expect(row.signal).toBe('NEUTRAL')
    expect(row.confidence).toBeUndefined()
    expect(row.target).toBeUndefined()
    expect(row.expectedReturn).toBeUndefined()
    expect(row.risk).toBe('Elevated')
    expect(row.forecast).toMatchObject({
      expectedVolatilityPct: 4.6,
      lowPct: -6,
      highPct: 5.35,
      lowPrice: 1410.5,
      highPrice: 1580.25,
      low90Price: 1380,
      high90Price: 1610,
    })
  })

  test('rows without a forecast kind carry no forecast block', () => {
    expect(normalizePredictionRow({ symbol: 'TCS', signal: 'HOLD', confidence: 0.6 } as never).forecast).toBeUndefined()
  })
})

describe('live prediction payload', () => {
  test('reads range horizons from the backend `horizons` object', () => {
    const view = normalizeLivePrediction({
      symbol: 'INFY',
      status: 'ok',
      current_price: 1500,
      volatility: 'Moderate',
      horizons: {
        '1w': {
          target_price: null,
          return_percent: null,
          range_low: 1410.5,
          range_high: 1580.25,
          range_low_pct: -6,
          range_high_pct: 5.35,
          nominal_coverage: 0.8,
        },
      },
    } as never)
    expect(view?.horizons).toHaveLength(1)
    expect(view?.horizons[0]).toMatchObject({ label: '1w', rangeLow: 1410.5, rangeHigh: 1580.25, nominalCoverage: 0.8 })
    expect(view?.horizons[0].target).toBeUndefined()
    expect(view?.volatility).toBe('Moderate')
  })

  test('an empty horizons object stays empty and keeps the backend reason', () => {
    const view = normalizeLivePrediction({
      symbol: 'NOSUCH',
      status: 'no_data',
      reason: 'No volatility forecast is published for this symbol.',
      horizons: {},
    } as never)
    expect(view?.horizons).toEqual([])
    expect(view?.reason).toContain('No volatility forecast')
  })

  test('still reads the older `predictions` shape', () => {
    const view = normalizeLivePrediction({
      symbol: 'INFY',
      data: { predictions: { '1m': { target_price: 1600, return_percent: 6.5 } } },
    } as never)
    expect(view?.horizons[0]).toMatchObject({ label: '1m', target: 1600, returnPercent: 6.5 })
  })
})

describe('range helpers', () => {
  test('format ranges and treat missing ends as unavailable', () => {
    expect(formatRangePct(-6, 5.35)).toBe('-6.00% to +5.35%')
    expect(formatRangePct(undefined, 5)).toBe('--')
    expect(formatRangePrice(1410.5, 1580.25)).toBe('1,410.5 to 1,580.25')
    expect(formatRangePrice(1410.5, undefined)).toBe('--')
  })

  test('count risk labels and ignore unknown ones', () => {
    expect(riskLevelOf('Elevated')).toBe('Elevated')
    expect(riskLevelOf('HIGH')).toBe('Elevated')
    expect(riskLevelOf('weird')).toBeUndefined()
    expect(riskCounts([{ risk: 'Low' }, { risk: 'Low' }, { risk: 'Moderate' }, { risk: 'Elevated' }, { risk: 'n/a' }, {}])).toEqual({
      Low: 2,
      Moderate: 1,
      Elevated: 1,
    })
  })
})

describe('research insights', () => {
  test('map the backend title/summary onto the fields the cards render', () => {
    const insight = normalizeInsight({ title: 'Volatility outlook', summary: '84 stocks have a forecast.' })
    expect(insight.insight).toBe('Volatility outlook')
    expect(insight.description).toBe('84 stocks have a forecast.')
  })

  test('keep the legacy insight and description fields when present', () => {
    const insight = normalizeInsight({ insight: 'Legacy', description: 'Old shape' })
    expect(insight.insight).toBe('Legacy')
    expect(insight.description).toBe('Old shape')
  })
})
