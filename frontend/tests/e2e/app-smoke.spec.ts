import { mkdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { Page, Route } from '@playwright/test'

type MockOptions = {
  failDashboardAfterFirst?: boolean
  emptyAlerts?: boolean
  cachedHistory?: boolean
  hangDashboard?: boolean
}

const stockRows = [
  { symbol: 'INFY.NS', display: 'INFY', name: 'Infosys Limited', exchange: 'NSE', current_price: 1500, change_percent: 1.2, sector: 'IT' },
  { symbol: 'TATAMOTORS.NS', display: 'TATAMOTORS', name: 'Tata Motors Limited', exchange: 'NSE', current_price: 920, change_percent: -0.4, sector: 'Auto' },
  { symbol: 'TCS', display: 'TCS', name: 'Tata Consultancy Services', exchange: 'NSE', sector: 'IT' },
  { symbol: 'KOTAKBANK.NS', display: 'KOTAKBANK', name: 'Kotak Mahindra Bank', exchange: 'NSE', current_price: 1720, change_percent: 0.6, sector: 'Banking' },
]

test('legacy preloader reports real start-up progress, then leaves', async ({ page }) => {
  await mockApis(page)
  await page.goto('/')
  await expect(page.locator('#globalLoader')).toHaveCount(0, { timeout: 10_000 })
  await expect(page.locator('.header .logo')).toHaveText(/NEXUS AI QUANTUM/)
  const nav = page.getByRole('navigation', { name: 'Primary' })
  await expect(nav.getByRole('link')).toHaveText(['Dashboard', 'Analytics', 'Predictions', 'Portfolio', 'Alerts', 'News', 'Research AI', 'Stocks'])
})

test('preloader never traps the user when the backend hangs', async ({ page }) => {
  await mockApis(page, { hangDashboard: true })
  await page.goto('/')
  await expect(page.locator('#globalLoaderStatus')).toBeVisible()
  await expect(page.locator('#globalLoader')).toHaveCount(0, { timeout: 12_000 })
  await expect(page.locator('#dashboard')).toBeVisible()
})

test('dashboard keeps the legacy layout and tags values that are not real results', async ({ page, isMobile }) => {
  await mockApis(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Portfolio Value/ })).toBeVisible()
  await expect(page.locator('#portfolioValue')).toHaveText('₹6,000')
  // Holdings are valued at cost, so the value is an estimate, not a live result.
  await expect(page.locator('[data-metric="portfolioValue"] [data-status="estimated"]')).toBeVisible()
  const table = page.getByRole('table', { name: /AI stock recommendations/ })
  const tcs = table.getByRole('row', { name: /TCS/ })
  await expect(tcs.getByText('NEUTRAL')).toBeVisible()
  await expect(tcs.getByText('₹3,790 – ₹4,010')).toBeVisible()
  await expect(table.getByRole('columnheader', { name: /Volume/ }).locator('[data-status="unavailable"]')).toBeVisible()
  // Sidebar (the legacy layout hides it below 768px): NIFTY is live; BANK NIFTY is not served by the backend.
  if (isMobile) return
  await expect(page.locator('.index-item', { hasText: 'NIFTY 50' }).locator('.index-value')).toHaveText('22,000')
  await expect(page.locator('.index-item', { hasText: 'BANK NIFTY' }).locator('[data-status="unavailable"]')).toBeVisible()
})

test('header search selects a stock and the stock page shows quote, chart and range', async ({ page }) => {
  await mockApis(page)
  await page.goto('/')
  await page.getByRole('combobox', { name: 'Quick stock search' }).fill('INFY')
  await page.getByRole('option', { name: /INFY/ }).first().click()
  await expect(page).toHaveURL(/\/stocks$/)
  await expect(page.getByRole('img', { name: /closing price/ })).toBeVisible()
  await expect(page.getByText('Next 5 trading days', { exact: true })).toBeVisible()
  await expect(page.getByText('1,410.5 to 1,580.25')).toBeVisible()
})

test('search finds exact symbols and NSE variants on the stocks page', async ({ page }) => {
  await mockApis(page)
  await page.goto('/stocks')
  const search = page.getByLabel('Search stocks', { exact: true })
  await search.fill('INFY')
  await expect(page.getByRole('button', { name: /INFY/ })).toBeVisible()
  await search.fill('KOTAK')
  await expect(page.getByRole('button', { name: /KOTAKBANK/ })).toBeVisible()
})

test('cached price history is labelled cached, not live', async ({ page }) => {
  await mockApis(page, { cachedHistory: true })
  await page.goto('/stocks')
  await page.getByLabel('Search stocks', { exact: true }).fill('INFY')
  await page.getByRole('button', { name: /INFY/ }).first().click()
  const priceHeader = page.locator('.stocksense-section-header', { hasText: 'One-year close' })
  await expect(priceHeader.locator('[data-status="cached"]')).toBeVisible()
  await expect(priceHeader.locator('[data-status="live"]')).toHaveCount(0)
})

test('predictions tab shows ranges, NEUTRAL signals and no invented targets', async ({ page }) => {
  await mockApis(page)
  await page.goto('/predictions')
  await expect(page.getByRole('heading', { name: /Multi-Timeframe Predictions/ })).toBeVisible()
  const row = page.getByRole('table', { name: /Forecast rows/ }).getByRole('row', { name: /TCS/ })
  await expect(row.getByText('-2.80% to +2.80%')).toBeVisible()
  await expect(row.getByText('NEUTRAL')).toBeVisible()
  await expect(row.getByText(/BUY|SELL/)).toHaveCount(0)
  await expect(page.locator('#globalAccuracyValue')).toHaveText('--')
  await expect(page.getByText(/Scorecard not ready/)).toBeVisible()
})

test('analytics cockpit uses real forecasts and tags design placeholders as demo', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The legacy cockpit hides its side panels on small screens.')
  await mockApis(page)
  await page.goto('/analytics')
  const cockpit = page.locator('.nx-cockpit')
  await expect(cockpit.locator('.sector-item', { hasText: 'IT' })).toBeVisible()
  await expect(cockpit.locator('.panel-section', { hasText: 'Correlated Assets' }).locator('[data-status="demo"]')).toBeVisible()
  await expect(cockpit.locator('.strategy-section', { hasText: 'RL Strategy Actions' }).locator('.confidence-value')).toHaveText('--')
  await expect(cockpit.locator('.cone-value.upside')).toContainText('2.8%')
  await expect(cockpit.getByRole('img', { name: /closing price/ })).toBeVisible()
})

test('portfolio: legacy ADD controls record a buy; FIFO sell flow still works', async ({ page }) => {
  await mockApis(page)
  await page.goto('/portfolio')
  await expect(page.getByRole('heading', { name: 'Portfolio Management' })).toBeVisible()
  await page.getByLabel('Portfolio Symbol').fill('TEST')
  await page.getByLabel('Quantity', { exact: true }).fill('2')
  await page.getByLabel('Avg Price').fill('100')
  await page.getByRole('button', { name: 'ADD' }).click()
  await expect(page.getByText('BUY recorded for TEST.')).toBeVisible()

  const holdingsTable = page.locator('table', { hasText: 'Open portfolio positions' })
  await expect(holdingsTable.getByRole('cell', { name: 'TEST', exact: true })).toBeVisible()
  await expect(holdingsTable.getByRole('cell', { name: 'INFY', exact: true })).toBeVisible()

  await page.getByLabel('Sell symbol').fill('TEST')
  await page.getByLabel('Sell quantity').fill('1')
  await page.getByLabel('Sell price').fill('120')
  await page.getByRole('button', { name: 'Simulate FIFO/LIFO/HIFO' }).click()
  await expect(page.getByText('Recommended')).toBeVisible()
  const sellRequest = page.waitForRequest((request) => request.url().endsWith('/api/v1/portfolio/sell') && request.method() === 'POST')
  await page.getByRole('button', { name: 'Record FIFO sell' }).click()
  await expect(page.getByText('FIFO SELL recorded for TEST.')).toBeVisible()
  expect((await sellRequest).postDataJSON()).toMatchObject({ symbol: 'TEST', method: 'FIFO' })
})

test('alerts tab says alerts are unavailable instead of implying a working engine', async ({ page }) => {
  await mockApis(page, { emptyAlerts: true })
  await page.goto('/alerts')
  await expect(page.getByRole('heading', { name: 'Smart Alerts' })).toBeVisible()
  await expect(page.getByText(/Price alerts are not available yet/)).toBeVisible()
  await expect(page.locator('.tab-section', { hasText: 'Active Alerts' }).locator('[data-status="unavailable"]').first()).toBeVisible()
})

test('news and research tabs render the legacy layouts with honest tags', async ({ page }) => {
  await mockApis(page)
  await page.goto('/news')
  await expect(page.getByRole('heading', { name: 'Market News & Sentiment' })).toBeVisible()
  await expect(page.locator('.news-card').first()).toContainText('UNRATED')
  await expect(page.getByLabel('Stock symbol')).toBeVisible()

  await page.goto('/research')
  const desk = page.locator('.nx-research')
  await expect(desk.getByRole('heading', { name: /AI Prediction vs Reality/ })).toBeVisible()
  await expect(desk.locator('.card--fx [data-status="unavailable"]')).toBeVisible()
  await expect(desk.getByText(/layout not recoverable/)).toBeVisible()
  await expect(page.getByLabel('Stock symbol')).toBeVisible()
})

test('theme toggle switches the legacy light theme and remembers it', async ({ page }) => {
  await mockApis(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Switch to light theme' }).click()
  await expect(page.locator('body')).toHaveClass(/light-theme/)
  await page.reload()
  await expect(page.locator('body')).toHaveClass(/light-theme/)
})

test('skip link is the first tab stop', async ({ page }) => {
  await mockApis(page)
  await page.goto('/')
  await expect(page.locator('#globalLoader')).toHaveCount(0, { timeout: 10_000 })
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
})

test('captures legacy UI screenshots', async ({ page }, testInfo) => {
  await mockApis(page)
  mkdirSync('../.dev-runtime/screenshots', { recursive: true })
  for (const [name, path] of [
    ['dashboard', '/'],
    ['analytics', '/analytics'],
    ['predictions', '/predictions'],
    ['portfolio', '/portfolio'],
    ['alerts', '/alerts'],
    ['news', '/news'],
    ['research', '/research'],
    ['stocks', '/stocks'],
  ]) {
    await page.goto(path)
    await expect(page.locator('#globalLoader')).toHaveCount(0, { timeout: 10_000 })
    await page.waitForLoadState('networkidle')
    await page.screenshot({ fullPage: true, path: `../.dev-runtime/screenshots/legacy-${name}-${testInfo.project.name}.png` })
  }
})

async function mockApis(page: Page, options: MockOptions = {}) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'sb-e2e-project-auth-token',
      JSON.stringify({
        access_token: 'e2e-user-access-token',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: 'e2e-refresh-token',
        user: {
          id: 'bca7b100-f77f-4f82-99ee-38bfc12a53d4',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'e2e@example.com',
          app_metadata: { provider: 'email', providers: ['email'] },
          user_metadata: {},
          created_at: new Date().toISOString(),
        },
      }),
    )
  })
  const positions = [
    {
      symbol: 'INFY',
      quantity: 4,
      open_qty: 4,
      avg_price: 1400,
      current_price: 1500,
      current_value: 6000,
      pnl: 400,
      action: 'WATCH',
      confidence: 0.62,
    },
  ]
  let dashboardCalls = 0

  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (!url.pathname.startsWith('/api/v1/')) {
      await route.continue()
      return
    }
    const path = url.pathname.replace(/^\/api\/v1/, '')

    if (path.startsWith('/dashboard')) {
      if (options.hangDashboard) return // never answer: the loader must still let the user in
      dashboardCalls += 1
      if (options.failDashboardAfterFirst && dashboardCalls > 1) {
        await json(route, { error: 'fixture outage' }, 503)
        return
      }
      await json(route, envelope(dashboardPayload(), 'live'))
      return
    }
    if (path === '/stocks') {
      await json(route, { stocks: stockRows })
      return
    }

    if (/^\/stocks\/[^/]+\/history$/.test(path)) {
      const closes = Array.from({ length: 30 }, (_, index) => 1400 + index * 3 + (index % 4) * 2)
      await json(
        route,
        envelope(
          {
            symbol: 'INFY',
            prices: closes.map((close, index) => ({ timestamp: `2026-10-${String((index % 28) + 1).padStart(2, '0')}T00:00:00Z`, close })),
            data_quality: options.cachedHistory ? 'cached_stale' : 'live',
            stale: Boolean(options.cachedHistory),
            synthetic: false,
            demo: false,
          },
          options.cachedHistory ? 'cached_stale' : 'live',
        ),
      )
      return
    }
    if (/^\/stocks\/[^/]+$/.test(path)) {
      await json(route, envelope({ ...stockRows[0], current_price: 1510, change_percent: 1.4 }, 'live'))
      return
    }
    if (path === '/forecasts/volatility/scorecard') {
      await json(route, envelope({ status: 'insufficient_data', scored_forecasts: 12, min_for_verdict: 60, note: 'Overlap note.' }, 'unavailable', true))
      return
    }
    if (path === '/forecasts/volatility') {
      await json(route, envelope(forecastList(), 'stored_forecast'))
      return
    }
    if (path.startsWith('/forecasts/volatility/')) {
      await json(route, envelope({ status: 'ok', symbol: 'INFY', latest: forecastList().forecasts[0], history: forecastList().forecasts }, 'stored_forecast'))
      return
    }
    if (path.startsWith('/search')) {
      await json(route, { results: stockRows })
      return
    }

    if (path.startsWith('/predictions/live/')) {
      await json(route, envelope({
        symbol: decodeURIComponent(path.split('/').pop() ?? 'INFY'),
        current_price: 1500,
        status: 'ok',
        volatility: 'Moderate',
        data_quality: 'stored_forecast',
        horizons: {
          '1w': { target_price: null, return_percent: null, range_low: 1410.5, range_high: 1580.25, range_low_pct: -6, range_high_pct: 5.35, nominal_coverage: 0.8 },
        },
      }, 'stored_forecast'))
      return
    }

    if (path === '/predictions/intelligence') {
      await json(route, envelope({
        status: 'ok',
        as_of_date: '2026-11-27',
        rows: [
          {
            symbol: 'TCS',
            horizon: '1w',
            as_of: '2026-11-27',
            signal: 'NEUTRAL',
            confidence: null,
            current_price: 3900,
            target_price: null,
            expected_return: null,
            risk: 'Low',
            forecast_kind: 'volatility_range',
            expected_volatility_pct: 2.9,
            range_nominal_coverage: 0.8,
            range_low: 3790,
            range_high: 4010,
            range_low_pct: -2.8,
            range_high_pct: 2.8,
            range_90_low: 3760,
            range_90_high: 4040,
            source_type: 'statistical_forecast',
            provider: 'stored_volatility_forecasts',
            data_quality: 'stored_forecast',
          },
          {
            symbol: 'INFY',
            signal: 'BUY',
            current_price: 1500,
            target_price: 1650,
            confidence: 0.72,
            risk: 'LOW',
            source_type: 'ml_model',
            provider: 'fixture_provider',
            model_version: 'fixture-v1',
          },
        ],
      }, 'stored_forecast'))
      return
    }
    if (path === '/predictions') {
      await json(route, { rows: [] })
      return
    }

    if (path === '/portfolio' && request.method() === 'GET') {
      await json(route, portfolioState(positions))
      return
    }

    if (path === '/portfolio/positions' && request.method() === 'GET') {
      await json(route, { positions })
      return
    }

    if (path === '/portfolio' && request.method() === 'POST') {
      const body = request.postDataJSON() as { symbol?: string; quantity?: number; avg_price?: number }
      positions.push({
        symbol: String(body.symbol ?? 'TEST'),
        quantity: Number(body.quantity ?? 1),
        open_qty: Number(body.quantity ?? 1),
        avg_price: Number(body.avg_price ?? 100),
        current_price: 120,
        current_value: Number(body.quantity ?? 1) * 120,
        pnl: 20,
        action: 'WATCH',
        confidence: 0.5,
      })
      await json(route, { status: 'success', data: { exchange_symbol: body.symbol } })
      return
    }

    if (path.startsWith('/portfolio/') && request.method() === 'PUT') {
      const symbol = decodeURIComponent(path.split('/').pop() ?? '')
      const body = request.postDataJSON() as { quantity?: number; avg_price?: number }
      const position = positions.find((item) => item.symbol === symbol)
      if (position) {
        position.quantity = Number(body.quantity ?? position.quantity)
        position.open_qty = Number(body.quantity ?? position.open_qty)
        position.avg_price = Number(body.avg_price ?? position.avg_price)
        position.current_value = Number(position.open_qty ?? 0) * Number(position.current_price ?? 0)
        position.pnl = Number(position.current_value ?? 0) - Number(position.open_qty ?? 0) * Number(position.avg_price ?? 0)
      }
      await json(route, { status: 'success' })
      return
    }

    if (path.startsWith('/portfolio/') && request.method() === 'DELETE') {
      const symbol = decodeURIComponent(path.split('/').pop() ?? '')
      const index = positions.findIndex((position) => position.symbol === symbol)
      if (index >= 0) positions.splice(index, 1)
      await json(route, { status: 'success' })
      return
    }

    if (path === '/portfolio/lots') {
      await json(route, { data: [{ id: 1, symbol: 'INFY', open_qty: 4, buy_price: 1400, buy_date: '2026-01-01' }] })
      return
    }

    if (path === '/portfolio/realized-gains') {
      await json(route, { data: [] })
      return
    }

    if (path === '/portfolio/tax-summary') {
      await json(route, { status: 'success', data: { fy: '2026-27', transactions: 0, realized_total: 0 } })
      return
    }

    if (path === '/portfolio/lot-insights') {
      await json(route, { status: 'success', data: { fy_summary: { holding_period: 'long term' } } })
      return
    }

    if (path === '/portfolio/intelligence-suite') {
      await json(route, {
        status: 'success',
        data: {
          forecast: { current_value: 6000 },
          survival: { score: 91 },
          governance: { status: 'OK', alerts: [] },
        },
      })
      return
    }

    if (path === '/portfolio/sell' && request.method() === 'POST') {
      await json(route, { status: 'ok', data: { status: 'ok', method: 'FIFO', realized_gain: 20 } })
      return
    }

    if (path === '/portfolio/sell/simulate') {
      await json(route, {
        status: 'success',
        data: {
          recommended_method: 'FIFO',
          sell_quantity: 1,
          sell_price: 120,
          scenarios: [{ method: 'FIFO', realized_gain: 20, realized_stcg: 20, realized_ltcg: 0, tax_impact_proxy: 3, matched_lots: [{}] }],
        },
      })
      return
    }

    if (path === '/news/market') {
      await json(route, { label: 'positive', articles: [{ title: 'Market breadth improves', source: 'Fixture' }] })
      return
    }

    if (path === '/alerts') {
      if (options.emptyAlerts) {
        await json(route, envelope({ active_alerts: 0, triggered_today: 0, alerts: [] }, 'unavailable', true))
        return
      }
      await json(route, { triggered_today: 0, active_alerts: 1, alerts: [{ symbol: 'INFY', condition: 'above', target_value: 1500, current_value: 1510 }] })
      return
    }

    if (path.startsWith('/news/symbol/')) {
      await json(route, { articles: [{ title: 'Symbol coverage', source: 'Fixture' }] })
      return
    }

    if (path === '/research') {
      await json(route, {
        researchreports: [{ title: 'Fixture research', confidence: 0.8, findings: ['Model stable'] }],
        aiinsights: [{ insight: 'Fixture insight', probability: 0.7, model_confidence: 0.8 }],
        model_performance: { directional_accuracy: 0.6 },
        live_stats: { total_symbols_analyzed: 3, total_predictions: 5, avg_confidence: 0.7, bullish_ratio: 0.66 },
      })
      return
    }

    if (path.startsWith('/emotional-state/')) {
      await json(route, { emotional_state: { fear_index: 40, greed_index: 60 } })
      return
    }

    if (path.startsWith('/futures-analysis/')) {
      await json(route, { futures: { worlds: [{ name: 'Base', probability: 0.6, expected_return: 4, target: 1600 }] } })
      return
    }

    await json(route, { error: `Unhandled fixture route ${path}` }, 404)
  })
}

function envelope(data: unknown, quality: string, stale = false) {
  return {
    success: true,
    data,
    meta: { version: 'v1', provenance: { provider: 'fixture', fetched_at: '2026-11-27T10:00:00Z', stale, synthetic: false, demo: false, quality_status: quality } },
  }
}
function forecastList() {
  const range = (low: number, high: number, lowPrice: number, highPrice: number) => ({
    nominal_coverage: 0.8, low_pct: low, high_pct: high, low_price: lowPrice, high_price: highPrice,
  })
  return {
    status: 'ok',
    as_of_date: '2026-11-27',
    horizon_days: 5,
    forecasts: ['INFY', 'TCS'].map((symbol) => ({
      symbol,
      as_of_date: '2026-11-27',
      horizon_days: 5,
      model_version: 'vol-ensemble-v1',
      last_close: 1500,
      expected_volatility_pct: 4.6,
      annualized_volatility_pct: 32.8,
      ranges: { '80': range(-6, 5.35, 1410.5, 1580.25), '90': range(-8, 7.3, 1380, 1610) },
    })),
  }
}
function dashboardPayload() {
  return {
    portfolio: { positions: [{ symbol: 'INFY', quantity: 4, avg_price: 1500, current_price: 1500, market_value: 6000 }], account_metrics: { total_value: 6000 } },
    source: 'fixture',
    live_indices: [{ name: 'NIFTY 50', symbol: '^NSEI', price: 22000, change_percent: 0.45 }],
    top_stocks: [{ symbol: 'INFY', current_price: 1500, change_percent: 1.2, signal: 'BUY', confidence: 0.72 }],
    alerts: [{ title: 'Provider healthy', detail: 'Fixture cache warmed' }],
    news: [{ title: 'Market breadth improves', source: 'Fixture' }],
    portfolio_value: 6000,
    active_positions: 1,
    directional_accuracy: 62,
    liquidity_score: 78,
    bull: 7,
    bear: 3,
  }
}

function portfolioState(positions: Array<Record<string, unknown>>) {
  const totalValue = positions.reduce((sum, position) => sum + Number(position.current_value ?? 0), 0)
  const totalPnl = positions.reduce((sum, position) => sum + Number(position.pnl ?? 0), 0)
  return {
    success: true,
    positions,
    account_metrics: {
      total_value: totalValue,
      total_pnl: totalPnl,
      total_cost: Math.max(totalValue - totalPnl, 1),
    },
  }
}

async function json(route: Route, body: unknown, status = 200) {
  await route.fulfill({
    body: JSON.stringify(body),
    contentType: 'application/json',
    status,
  })
}
