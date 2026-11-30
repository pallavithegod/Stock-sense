import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import App from '../../src/App'
import { clearQueryCache } from '../../src/query/queryClient'

const forecast = (symbol: string, vol: number) => ({
  symbol, as_of_date: '2026-11-27', horizon_days: 5, model_version: 'v1', last_close: 100, expected_volatility_pct: vol, annualized_volatility_pct: vol * 5,
  ranges: { '80': { nominal_coverage: 0.8, low_pct: -vol, high_pct: vol, low_price: 90, high_price: 110 }, '90': { nominal_coverage: 0.9, low_pct: -vol * 1.3, high_pct: vol * 1.3, low_price: 88, high_price: 112 } },
})

function respond(url: string) {
  if (url.includes('/forecasts/volatility/scorecard')) return { data: { status: 'insufficient_data', scored_forecasts: 3, min_for_verdict: 60 } }
  if (url.includes('/forecasts/volatility')) return { data: { status: 'ok', as_of_date: '2026-11-27', horizon_days: 5, forecasts: [forecast('INFY', 1), forecast('TCS', 2), forecast('RELIANCE', 4)] } }
  if (url.includes('/stocks?')) return { data: [{ symbol: 'INFY', name: 'Infosys', sector: 'IT' }, { symbol: 'TCS', name: 'TCS', sector: 'IT' }, { symbol: 'RELIANCE', name: 'Reliance', sector: 'Energy' }] }
  if (url.includes('/news')) return { data: { articles: [{ title: 'Markets rally', source: 'Wire' }] } }
  if (url.includes('/dashboard')) return { data: { live_indices: [{ name: 'NIFTY 50', price: 24000, change_percent: 0.5 }] } }
  return { data: {} }
}

describe('guest app smoke', () => {
  beforeEach(() => {
    clearQueryCache()
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ ok: true, status: 200, json: async () => respond(String(url)) })))
  })
  afterEach(() => vi.unstubAllGlobals())

  test('dashboard is public, shows live regime data and has no Stocks link', async () => {
    window.history.pushState(null, '', '/')
    render(<App />)
    expect(await screen.findByText('Market Indices')).toBeVisible()
    expect(screen.getByText(/Market Risk/)).toBeVisible()
    await waitFor(() => expect(screen.getAllByText('INFY').length).toBeGreaterThan(0))
    expect(screen.queryByRole('link', { name: 'Stocks' })).toBeNull()
    expect(screen.queryByText(/Portfolio Value/)).toBeNull()
    expect(screen.getAllByRole('link', { name: /Dashboard|Analytics|Predictions|Portfolio|Alerts|News|Research/ }).length).toBeGreaterThanOrEqual(7)
  })

  test.each([
    ['/analytics', 'AI Intelligence Cockpit'],
    ['/predictions', 'Multi-Timeframe Predictions'],
    ['/alerts', 'Smart Alerts'],
    ['/news', 'Market News & Sentiment'],
    ['/research', 'AI Console'],
    ['/portfolio', 'Sign in to StockSense'],
    ['/stocks', 'Market Indices'],
  ])('%s renders', async (path, text) => {
    window.history.pushState(null, '', path)
    render(<App />)
    expect(await screen.findByText(text)).toBeVisible()
  })
})
